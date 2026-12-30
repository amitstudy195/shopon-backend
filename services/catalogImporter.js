const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const XLSX = require('xlsx');
const AdmZip = require('adm-zip');
const { GENERATED_DIR } = require('./avatarMedia');

const IMPORT_IMG_DIR = path.join(GENERATED_DIR, 'imported');
if (!fs.existsSync(IMPORT_IMG_DIR)) {
  fs.mkdirSync(IMPORT_IMG_DIR, { recursive: true });
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePriceNumber(val) {
  const num = Number(String(val || '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 999;
}

function normalizeImageUrls(raw, origin = '') {
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : String(raw).split(/[,|;\n]+/);
  return arr
    .map((u) => String(u || '').trim())
    .filter(Boolean)
    .map((u) => {
      if (u.startsWith('//')) return `https:${u}`;
      if (u.startsWith('/') && origin) return `${origin}${u}`;
      return u;
    })
    .filter((u) => /^https?:\/\//i.test(u));
}

function normalizeRow(row, idx, zipMap = new Map()) {
  const pick = (...keys) => {
    for (const k of keys) {
      for (const rk of Object.keys(row || {})) {
        if (rk.trim().toLowerCase() === k.toLowerCase() && row[rk] !== undefined && String(row[rk]).trim() !== '') {
          return String(row[rk]).trim();
        }
      }
    }
    return '';
  };

  const title = pick('title', 'name', 'product_name', 'product title', 'item') || `Imported Product ${idx + 1}`;
  const rawSku = pick('sku', 'id', 'product_id', 'code') || `IMP-${Date.now().toString().slice(-4)}-${idx + 1}`;
  const skuKey = rawSku.toLowerCase().replace(/[^a-z0-9]/g, '');
  const titleKey = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const category = pick('category', 'type', 'product_type', 'department') || 'General';
  const price = parsePriceNumber(pick('price', 'selling_price', 'mrp', 'amount') || '999');
  const stock = Math.max(1, parseInt(pick('stock', 'qty', 'quantity', 'inventory') || '10', 10) || 10);
  const description = stripHtml(pick('description', 'desc', 'details', 'body_html') || `${title} — Premium quality available on ShopOn.`);
  const featuresRaw = pick('features', 'highlights', 'tags');
  const features = featuresRaw
    ? featuresRaw.split(/[,|;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 5)
    : ['Top Quality', 'Fast Delivery', 'ShopOn Verified'];

  let images = normalizeImageUrls(pick('image_urls', 'images', 'image_url', 'image', 'photo', 'thumbnail'));
  if (zipMap.size > 0) {
    const matched = [];
    for (const [fname, url] of zipMap.entries()) {
      const cleanName = fname.toLowerCase().replace(/[^a-z0-9]/g, '');
      if ((skuKey && cleanName.includes(skuKey)) || (titleKey && cleanName.includes(titleKey.slice(0, 8)))) {
        matched.push(url);
      }
    }
    if (matched.length > 0) images = [...matched, ...images];
  }
  let needsAiImage = false;
  if (images.length === 0) {
    needsAiImage = true;
    images = ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=80'];
  }

  return {
    tempId: `draft_${Date.now()}_${idx}`,
    sku: rawSku,
    title,
    category,
    price,
    stock,
    description,
    features,
    images: images.slice(0, 5),
    needsAiImage,
  };
}

function extractZipImages(zipBuffer, baseUrl) {
  const zipMap = new Map();
  if (!zipBuffer) return zipMap;
  const batchId = `zip_${Date.now()}`;
  const outDir = path.join(IMPORT_IMG_DIR, batchId);
  fs.mkdirSync(outDir, { recursive: true });

  const zip = new AdmZip(zipBuffer);
  for (const entry of zip.getEntries()) {
    if (entry.isDirectory) continue;
    const baseName = path.basename(entry.entryName);
    if (!/\.(jpg|jpeg|png|webp)$/i.test(baseName)) continue;
    const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const dest = path.join(outDir, safeName);
    fs.writeFileSync(dest, entry.getData());
    zipMap.set(baseName, `${baseUrl}/generated/imported/${batchId}/${encodeURIComponent(safeName)}`);
  }
  return zipMap;
}

function parseSpreadsheetBuffer(buffer, zipMap = new Map()) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
  return rows.slice(0, 5000).map((row, idx) => normalizeRow(row, idx, zipMap));
}

async function scrapeWebsiteProducts(rawUrl) {
  const cleanUrl = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    throw new Error('Please enter a valid http:// or https:// website link.');
  }
  const parsed = new URL(cleanUrl);
  const origin = parsed.origin;

  // 1. Direct CSV / Asset Sheet URL
  if (/\.csv(\?|$)|output=csv|format=csv/i.test(cleanUrl)) {
    const resp = await fetch(cleanUrl);
    if (!resp.ok) throw new Error(`Could not fetch CSV link (${resp.status})`);
    const buf = Buffer.from(await resp.arrayBuffer());
    return { sourceType: 'csv_link', products: parseSpreadsheetBuffer(buf) };
  }

  // 2. Try Shopify /products.json
  try {
    const shopifyRes = await fetch(`${origin}/products.json?limit=50`, {
      headers: { 'User-Agent': 'ShopOnImporter/1.0' },
    });
    if (shopifyRes.ok) {
      const data = await shopifyRes.json().catch(() => null);
      if (data?.products?.length > 0) {
        const mapped = data.products.map((p, idx) => ({
          tempId: `shop_${idx}_${p.id}`,
          sku: p.variants?.[0]?.sku || `SHOP-${p.id}`,
          title: p.title,
          category: p.product_type || 'Fashion',
          price: parsePriceNumber(p.variants?.[0]?.price || '999'),
          stock: Number(p.variants?.[0]?.inventory_quantity || 10) || 10,
          description: stripHtml(p.body_html) || p.title,
          features: (p.tags ? (Array.isArray(p.tags) ? p.tags : String(p.tags).split(',')) : ['Shopify Import', 'Verified Seller']).slice(0, 4),
          images: (p.images || []).map((im) => im.src).filter(Boolean).slice(0, 5),
        }));
        return { sourceType: 'shopify', products: mapped };
      }
    }
  } catch {}

  // 3. Try WooCommerce Store API (/wp-json/wc/store/v1/products)
  try {
    const wooRes = await fetch(`${origin}/wp-json/wc/store/v1/products?per_page=50`, {
      headers: { 'User-Agent': 'ShopOnImporter/1.0' },
    });
    if (wooRes.ok) {
      const data = await wooRes.json().catch(() => null);
      if (Array.isArray(data) && data.length > 0) {
        const mapped = data.map((p, idx) => {
          const minor = Number(p.prices?.currency_minor_unit ?? 2);
          const rawP = Number(p.prices?.price || 0);
          const price = rawP > 0 ? Math.round(rawP / Math.pow(10, minor)) : 999;
          return {
            tempId: `woo_${idx}_${p.id}`,
            sku: p.sku || `WOO-${p.id}`,
            title: stripHtml(p.name),
            category: p.categories?.[0]?.name || 'General',
            price,
            stock: 10,
            description: stripHtml(p.short_description || p.description || p.name),
            features: ['WooCommerce Import', 'ShopOn Ready'],
            images: (p.images || []).map((im) => im.src).filter(Boolean).slice(0, 5),
          };
        });
        return { sourceType: 'woocommerce', products: mapped };
      }
    }
  } catch {}

  // 4. General Website HTML Scraper (JSON-LD Product + OpenGraph + IMG tags)
  const pageRes = await fetch(cleanUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ShopOnBot/1.0)' },
  });
  if (!pageRes.ok) {
    throw new Error(`Website returned HTTP ${pageRes.status}. Try uploading CSV/Excel instead.`);
  }
  const ctype = pageRes.headers.get('content-type') || '';
  if (ctype.includes('text/csv')) {
    const buf = Buffer.from(await pageRes.arrayBuffer());
    return { sourceType: 'csv_link', products: parseSpreadsheetBuffer(buf) };
  }
  const html = await pageRes.text();
  const products = [];

  // Parse JSON-LD Product schemas
  const ldMatches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of ldMatches) {
    try {
      const json = JSON.parse(m[1].trim());
      const items = Array.isArray(json) ? json : json['@graph'] ? json['@graph'] : [json];
      for (const item of items) {
        if (item?.['@type'] === 'Product' && item?.name) {
          const offer = Array.isArray(item.offers) ? item.offers[0] : item.offers;
          products.push({
            tempId: `ld_${products.length}_${Date.now()}`,
            sku: item.sku || `WEB-${crypto.randomInt(1000, 9999)}`,
            title: stripHtml(item.name),
            category: item.category || 'General',
            price: parsePriceNumber(offer?.price || '999'),
            stock: 10,
            description: stripHtml(item.description || item.name),
            features: ['Website Import', 'Genuine Listing'],
            images: normalizeImageUrls(item.image, origin).slice(0, 5),
          });
        }
      }
    } catch {}
  }

  // Fallback to OpenGraph meta tags on the page
  if (products.length === 0) {
    const getMeta = (prop) => {
      const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
      return html.match(re)?.[1] || '';
    };
    const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || '';
    const title = stripHtml(getMeta('og:title') || titleTag || parsed.hostname);
    const desc = stripHtml(getMeta('og:description') || getMeta('description') || `${title} imported from ${parsed.hostname}`);
    const ogImg = normalizeImageUrls(getMeta('og:image'), origin);
    const priceAmt = parsePriceNumber(getMeta('product:price:amount') || html.match(/[₹$]\s?([0-9,]{2,7})/)?.[1] || '999');

    const imgTags = [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)]
      .map((m) => m[1])
      .filter((s) => !/logo|icon|sprite|svg/i.test(s));
    const allImgs = [...ogImg, ...normalizeImageUrls(imgTags.slice(0, 4), origin)];

    products.push({
      tempId: `og_${Date.now()}`,
      sku: `WEB-${crypto.randomInt(1000, 9999)}`,
      title: title.slice(0, 120),
      category: 'General',
      price: priceAmt,
      stock: 10,
      description: desc.slice(0, 320),
      features: ['Website Import', 'Fast Shipping'],
      images: allImgs.length ? allImgs.slice(0, 5) : ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700&q=80'],
    });
  }

  return { sourceType: 'website_scrape', products };
}

async function generateAiProductImage(title, category = 'General', baseUrl = '') {
  const cleanTitle = String(title || 'ShopOn Product').trim();
  const prompt = `Studio e-commerce product photography of ${cleanTitle} (${category}), clean soft pink-white minimal studio background, crisp lighting, centered product shot, no text, 4k`;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  // 1. Try Gemini Native Image Generation (Nano Banana / gemini-2.5-flash-image)
  if (apiKey && baseUrl) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((pt) => pt.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          const fname = `ai_prod_${Date.now()}_${crypto.randomInt(100, 999)}.png`;
          const outPath = path.join(IMPORT_IMG_DIR, fname);
          fs.writeFileSync(outPath, Buffer.from(imgPart.inlineData.data, 'base64'));
          return `${baseUrl}/generated/imported/${fname}`;
        }
      }
    } catch {}
  }

  // 2. Free zero-key AI image generator fallback (Pollinations)
  const encoded = encodeURIComponent(prompt);
  return `https://image.pollinations.ai/prompt/${encoded}?width=700&height=700&nologo=true`;
}

async function aiEnhanceProducts(products = [], baseUrl = '') {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const list = Array.isArray(products) ? products.slice(0, 25) : [];
  if (list.length === 0) return [];

  let enhanced = list;
  if (apiKey) {
    try {
      const prompt = `You are a ShopOn India e-commerce copywriter. Fill any missing title, category, description, or features and enhance these products for high conversion. Return ONLY a JSON array matching the input length with keys: title, description, features (array of 3 short highlights), category. Input: ${JSON.stringify(
        list.map((p) => ({ title: p.title, category: p.category, price: p.price, description: p.description }))
      )}`;
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (resp.ok) {
        const data = await resp.json();
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const cleaned = rawText.replace(/```json|```/gi, '').trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed) && parsed.length === list.length) {
          enhanced = list.map((orig, i) => ({
            ...orig,
            title: parsed[i]?.title || orig.title || 'ShopOn Featured Item',
            description: parsed[i]?.description || orig.description || `${orig.title} — ShopOn Verified.`,
            category: parsed[i]?.category || orig.category || 'General',
            features: Array.isArray(parsed[i]?.features) ? parsed[i].features.slice(0, 4) : orig.features,
            aiEnhanced: true,
          }));
        }
      }
    } catch {}
  }

  if (enhanced === list) {
    enhanced = list.map((p, idx) => {
      const safeTitle = (p.title && !/^Imported Product/i.test(p.title))
        ? p.title
        : `ShopOn ${p.category || 'Trending'} Drop #${idx + 1}`;
      return {
        ...p,
        title: safeTitle.length < 40 ? `${safeTitle} — ShopOn Verified Edition` : safeTitle,
        description:
          p.description && p.description.length > 25
            ? p.description
            : `${safeTitle} ab ₹${Number(p.price || 999).toLocaleString('en-IN')} mein available hai! Top-notch quality, ShopOn Buyer Protection, aur fast pan-India delivery ke saath.`,
        features: p.features?.length ? p.features : ['ShopOn Quality Checked', 'Express Dispatch', 'Easy Returns'],
        aiEnhanced: true,
      };
    });
  }

  // Generate AI product images for any item missing an image
  const withImages = await Promise.all(
    enhanced.map(async (item) => {
      const hasMissingImg =
        item.needsAiImage ||
        !item.images?.length ||
        !item.images[0] ||
        item.images[0].includes('photo-1523275335684-37898b6baf30');
      if (hasMissingImg) {
        const aiUrl = await generateAiProductImage(item.title, item.category, baseUrl);
        return { ...item, images: [aiUrl], needsAiImage: false, aiEnhanced: true };
      }
      return item;
    })
  );

  return withImages;
}

module.exports = {
  extractZipImages,
  parseSpreadsheetBuffer,
  scrapeWebsiteProducts,
  aiEnhanceProducts,
  generateAiProductImage,
};
