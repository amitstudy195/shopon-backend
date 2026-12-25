// Complete 25 Indian Languages (22 Schedule 8 + Bhojpuri, Magahi, Rajasthani)
// + 5 English Regional Accents + 14 International Languages

const SUPPORTED_LANGUAGES = [
  // 22 Eighth Schedule Indian Languages + Bhojpuri, Magahi, Rajasthani (25)
  { code: 'hi', label: 'Hindi (हिंदी)', ttsLocale: 'hi-IN', voiceArtist: 'Ananya (Hindi Natural)', group: 'India' },
  { code: 'bho', label: 'Bhojpuri (भोजपुरी)', ttsLocale: 'hi-IN', voiceArtist: 'Ravi (Bhojpuri Studio)', group: 'India' },
  { code: 'mag', label: 'Magahi (मगही)', ttsLocale: 'hi-IN', voiceArtist: 'Suman (Magahi Studio)', group: 'India' },
  { code: 'raj', label: 'Rajasthani (राजस्थानी)', ttsLocale: 'hi-IN', voiceArtist: 'Meera (Rajasthani Studio)', group: 'India' },
  { code: 'mai', label: 'Maithili (मैथिली)', ttsLocale: 'hi-IN', voiceArtist: 'Kajal (Maithili Studio)', group: 'India' },
  { code: 'bn', label: 'Bengali (বাংলা)', ttsLocale: 'bn-IN', voiceArtist: 'Anwesha (Bengali Natural)', group: 'India' },
  { code: 'te', label: 'Telugu (తెలుగు)', ttsLocale: 'te-IN', voiceArtist: 'Divya (Telugu Natural)', group: 'India' },
  { code: 'mr', label: 'Marathi (मराठी)', ttsLocale: 'mr-IN', voiceArtist: 'Aarohi (Marathi Natural)', group: 'India' },
  { code: 'ta', label: 'Tamil (தமிழ்)', ttsLocale: 'ta-IN', voiceArtist: 'Kavya (Tamil Natural)', group: 'India' },
  { code: 'ur', label: 'Urdu (اردو)', ttsLocale: 'ur-IN', voiceArtist: 'Zoya (Urdu Natural)', group: 'India' },
  { code: 'gu', label: 'Gujarati (ગુજરાતી)', ttsLocale: 'gu-IN', voiceArtist: 'Dhvani (Gujarati Natural)', group: 'India' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)', ttsLocale: 'kn-IN', voiceArtist: 'Spoorthi (Kannada Natural)', group: 'India' },
  { code: 'or', label: 'Odia (ଓଡ଼ିଆ)', ttsLocale: 'or-IN', voiceArtist: 'Subhashree (Odia Natural)', group: 'India' },
  { code: 'ml', label: 'Malayalam (മലയാളം)', ttsLocale: 'ml-IN', voiceArtist: 'Nithya (Malayalam Natural)', group: 'India' },
  { code: 'pa', label: 'Punjabi (ਪੰਜਾਬੀ)', ttsLocale: 'pa-IN', voiceArtist: 'Simran (Punjabi Natural)', group: 'India' },
  { code: 'as', label: 'Assamese (অসমীয়া)', ttsLocale: 'as-IN', voiceArtist: 'Barsha (Assamese Studio)', group: 'India' },
  { code: 'ne', label: 'Nepali (नेपाली)', ttsLocale: 'ne-NP', voiceArtist: 'Prakriti (Nepali Natural)', group: 'India' },
  { code: 'kok', label: 'Konkani (कोंकणी)', ttsLocale: 'mr-IN', voiceArtist: 'Sonia (Konkani Studio)', group: 'India' },
  { code: 'sd', label: 'Sindhi (سنڌي)', ttsLocale: 'hi-IN', voiceArtist: 'Kiran (Sindhi Studio)', group: 'India' },
  { code: 'doi', label: 'Dogri (डोगरी)', ttsLocale: 'hi-IN', voiceArtist: 'Neha (Dogri Studio)', group: 'India' },
  { code: 'mni', label: 'Manipuri (মৈতৈলোন্)', ttsLocale: 'bn-IN', voiceArtist: 'Thoibi (Manipuri Studio)', group: 'India' },
  { code: 'brx', label: 'Bodo (बड़ो)', ttsLocale: 'as-IN', voiceArtist: 'Ritu (Bodo Studio)', group: 'India' },
  { code: 'sat', label: 'Santali (ᱥᱟᱱᱛᱟᱲᱤ)', ttsLocale: 'hi-IN', voiceArtist: 'Baha (Santali Studio)', group: 'India' },
  { code: 'ks', label: 'Kashmiri (कॉशुर)', ttsLocale: 'ur-IN', voiceArtist: 'Sana (Kashmiri Studio)', group: 'India' },
  { code: 'sa', label: 'Sanskrit (संस्कृतम्)', ttsLocale: 'hi-IN', voiceArtist: 'Vedika (Sanskrit Studio)', group: 'India' },

  // English Accents (India, US, UK, Australia, Canada)
  { code: 'en-IN', label: 'English (India)', ttsLocale: 'en-IN', voiceArtist: 'Riya (Indian English)', group: 'English' },
  { code: 'en-US', label: 'English (US)', ttsLocale: 'en-US', voiceArtist: 'Samantha (American English)', group: 'English' },
  { code: 'en-GB', label: 'English (UK)', ttsLocale: 'en-GB', voiceArtist: 'Charlotte (British English)', group: 'English' },
  { code: 'en-AU', label: 'English (Australia)', ttsLocale: 'en-AU', voiceArtist: 'Karen (Australian English)', group: 'English' },
  { code: 'en-CA', label: 'English (Canada)', ttsLocale: 'en-CA', voiceArtist: 'Emma (Canadian English)', group: 'English' },

  // Major Global Languages
  { code: 'es', label: 'Spanish (Español)', ttsLocale: 'es-ES', voiceArtist: 'Lucia (Spanish Natural)', group: 'Global' },
  { code: 'zh', label: 'Chinese (中文)', ttsLocale: 'zh-CN', voiceArtist: 'Xiaoxiao (Chinese Natural)', group: 'Global' },
  { code: 'it', label: 'Italian (Italiano)', ttsLocale: 'it-IT', voiceArtist: 'Elsa (Italian Natural)', group: 'Global' },
  { code: 'ru', label: 'Russian (Русский)', ttsLocale: 'ru-RU', voiceArtist: 'Svetlana (Russian Natural)', group: 'Global' },
  { code: 'fr', label: 'French (Français)', ttsLocale: 'fr-FR', voiceArtist: 'Denise (French Natural)', group: 'Global' },
  { code: 'de', label: 'German (Deutsch)', ttsLocale: 'de-DE', voiceArtist: 'Katja (German Natural)', group: 'Global' },
  { code: 'ja', label: 'Japanese (日本語)', ttsLocale: 'ja-JP', voiceArtist: 'Nanami (Japanese Natural)', group: 'Global' },
  { code: 'ko', label: 'Korean (한국어)', ttsLocale: 'ko-KR', voiceArtist: 'SunHi (Korean Natural)', group: 'Global' },
  { code: 'ar', label: 'Arabic (العربية)', ttsLocale: 'ar-SA', voiceArtist: 'Zariyah (Arabic Natural)', group: 'Global' },
  { code: 'pt', label: 'Portuguese (Português)', ttsLocale: 'pt-BR', voiceArtist: 'Francisca (Portuguese Natural)', group: 'Global' },
  { code: 'th', label: 'Thai (ไทย)', ttsLocale: 'th-TH', voiceArtist: 'Premwadee (Thai Natural)', group: 'Global' },
  { code: 'vi', label: 'Vietnamese (Tiếng Việt)', ttsLocale: 'vi-VN', voiceArtist: 'HoaiMy (Vietnamese Natural)', group: 'Global' },
  { code: 'id', label: 'Indonesian (Bahasa)', ttsLocale: 'id-ID', voiceArtist: 'Gadis (Indonesian Natural)', group: 'Global' },
  { code: 'tr', label: 'Turkish (Türkçe)', ttsLocale: 'tr-TR', voiceArtist: 'Emel (Turkish Natural)', group: 'Global' },
];

const LANG_MAP = Object.fromEntries(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));

function detectLanguageCode(text, preferredLang = 'auto') {
  if (preferredLang && preferredLang !== 'auto' && LANG_MAP[preferredLang]) {
    return preferredLang;
  }

  const t = (text || '').trim();
  const lower = t.toLowerCase();

  // Unicode Script Detection
  if (/[\u0400-\u04FF]/.test(t)) return 'ru'; // Cyrillic (Russian)
  if (/[\u4E00-\u9FFF]/.test(t)) return 'zh'; // Chinese Hanzi
  if (/[\u3040-\u30FF]/.test(t)) return 'ja'; // Japanese Kana
  if (/[\uAC00-\uD7AF]/.test(t)) return 'ko'; // Korean Hangul
  if (/[\u0600-\u06FF]/.test(t)) return /پ|ٹ|ڈ|ڑ|ے|ہے/.test(t) ? 'ur' : 'ar';
  if (/[\u0B80-\u0BFF]/.test(t)) return 'ta'; // Tamil
  if (/[\u0C00-\u0C7F]/.test(t)) return 'te'; // Telugu
  if (/[\u0C80-\u0CFF]/.test(t)) return 'kn'; // Kannada
  if (/[\u0D00-\u0D7F]/.test(t)) return 'ml'; // Malayalam
  if (/[\u0B00-\u0B7F]/.test(t)) return 'or'; // Odia
  if (/[\u0A80-\u0AFF]/.test(t)) return 'gu'; // Gujarati
  if (/[\u0A00-\u0A7F]/.test(t)) return 'pa'; // Punjabi
  if (/[\u0980-\u09FF]/.test(t)) return /ৰ|ৱ/.test(t) ? 'as' : 'bn'; // Bengali/Assamese
  if (/[\u1C50-\u1C7F]/.test(t)) return 'sat'; // Santali
  if (/[\u0E00-\u0E7F]/.test(t)) return 'th'; // Thai

  // Devanagari script: distinguish Bhojpuri, Magahi, Marathi, Nepali, Hindi
  if (/[\u0900-\u097F]/.test(t)) {
    if (/रउआ|बाटे|हवे|काहे|हमरा|तोहरा|बिया/.test(t)) return 'bho';
    if (/हमनी|हई|केतना|हथिन|काहें/.test(t)) return 'mag';
    if (/आहे|नाही|कसे|किती|तुम्ही|पाहिजे/.test(t)) return 'mr';
    if (/छैन|तपाईं|कस्तो|छ|होइन/.test(t)) return 'ne';
    return 'hi';
  }

  // Romanized Indian & Global keyword detection
  if (/\b(magahi|hathin|ketna he|hamni)\b/i.test(lower)) return 'mag';
  if (/\b(raua|ka hal ba|kaisan ba|baate|hamra|bhojpuri)\b/i.test(lower)) return 'bho';
  if (/\b(ghani khamma|marwari|mhare|padharo)\b/i.test(lower)) return 'raj';
  if (/\b(kaisa|kaisi|kitna|kitne|kya|hai|hain|dikhao|batao|milta|milega|chalega|iska|iski|accha)\b/i.test(lower)) return 'hi';
  if (/\b(eppadi|epdi|evlo|irukku|iruku|nalla|enna|sollunga|sollu|kaattu|tamil|vanakkam|patti)\b/i.test(lower)) return 'ta';
  if (/\b(ela|entha|bagunda|cheppandi|cheppu|undi|telugu|gurinchi|namaskaram|baagunda)\b/i.test(lower)) return 'te';
  if (/\b(kemon|koto|bhalo|bolun)\b/i.test(lower)) return 'bn';
  if (/\b(kasa|kashi|kiti|aahe|dakhva)\b/i.test(lower)) return 'mr';
  if (/\b(kem cho|ketla|saru|chhe)\b/i.test(lower)) return 'gu';
  if (/\b(hege|eshtu|chennagide)\b/i.test(lower)) return 'kn';
  if (/\b(engane|ethra|nalla)\b/i.test(lower)) return 'ml';
  if (/\b(kiven|kinna|vadiya|dass)\b/i.test(lower)) return 'pa';

  // European / Global Romanized keywords
  if (/\b(hola|como|cuanto|precio|camara|bateria|bueno)\b/i.test(lower)) return 'es';
  if (/\b(ciao|quanto|prezzo|come|buono|italiano)\b/i.test(lower)) return 'it';
  if (/\b(bonjour|combien|prix|comment|merci)\b/i.test(lower)) return 'fr';
  if (/\b(hallo|wieviel|preis|kamera|akku)\b/i.test(lower)) return 'de';
  if (/\b(privet|skolko|kak|tsena|khorosho)\b/i.test(lower)) return 'ru';

  return 'en-IN';
}

function getVoiceProfile(code) {
  return LANG_MAP[code] || LANG_MAP['en-IN'];
}

function detectIntent(q) {
  const lower = (q || '').toLowerCase();
  if (/camera|photo|video|zoom|कैमरा|फ़ोटो|फोटो|கேமரா|camara|fotocamera|камера/.test(lower)) return 'camera';
  if (/battery|charge|backup|बैटरी|चार्ज|பேட்டரி|bateria|batteria|батарея/.test(lower)) return 'battery';
  if (/build|back|quality|material|dikhao|बिल्ड|क्वालिटी|दिखाओ|தரம்|காட்டு|calidad|qualita|качество/.test(lower)) return 'build';
  if (/box|unbox|inside|milega|बॉक्स|मिलेगा|பெட்டி|caja|scatola|коробка/.test(lower)) return 'box';
  return 'overview';
}

function buildLocalizedAnswer(lang, intent, master, listing) {
  const priceStr = listing.price.toLocaleString('en-IN');
  const featuresStr = master.features.slice(0, 3).join(', ');

  const templates = {
    hi: {
      camera: `${master.title} में प्रो-ग्रेड कैमरा और बेहतरीन क्लैरिटी मिलती है। ${featuresStr} के साथ लो-लाइट में भी शानदार फ़ोटो और वीडियो आते हैं।`,
      battery: `${master.title} में पूरे दिन चलने वाला बैटरी बैकअप और तेज़ चार्जिंग सपोर्ट मिलता है।`,
      build: `यह देखिए ${master.title} की प्रीमियम बिल्ड क्वालिटी। इसमें ${featuresStr} जैसे फीचर्स हैं।`,
      box: `सील्ड बॉक्स में आपको ${master.title}, ओरिजिनल एक्सेसरीज़ और ShopOn वारंटी कार्ड मिलता है।`,
      overview: `${master.title} अभी ₹${priceStr} में उपलब्ध है और ${listing.stock} पीस स्टॉक में हैं।`,
    },
    bho: {
      camera: `${master.title} के कैमरा बहुते शानदार बा! कम रोशनी में भी एकदम साफ फोटो आ वीडियो आवेला।`,
      battery: `${master.title} में दिन भर चले वाला बैटरी बैकअप आ फास्ट चार्जिंग मिलत बा।`,
      build: `ई देखीं ${master.title} के मजबूत बिल्ड क्वालिटी — ${featuresStr} के साथ एकदम दमदार बाटे।`,
      box: `बॉक्स में ${master.title}, ओरिजिनल सामान आ ShopOn वारंटी कार्ड मिली।`,
      overview: `${master.title} अभी मात्र ₹${priceStr} में मिलत बा आ ${listing.stock} गो पीस स्टॉक में बा।`,
    },
    mag: {
      camera: `${master.title} के कैमरा बड़ा बढ़िया हई! अन्हार में भी एकदम साफ फोटो आ वीडियो बनऽ हई।`,
      battery: `${master.title} में पूरा दिन चले वाला बैटरी आ फास्ट चार्जिंग के सुविधा हई।`,
      build: `ई देखऽ ${master.title} के बढ़िया क्वालिटी — ${featuresStr} से भरल हई।`,
      box: `सील्ड डिब्बा में ${master.title}, ओरिजिनल चार्जर-केबल आ वारंटी कार्ड मिलतौ।`,
      overview: `${master.title} अभी ₹${priceStr} में उपलब्ध हई, ${listing.stock} पीस बचल हई।`,
    },
    ta: {
      camera: `${master.title}-இல் மிகத் தெளிவான கேமரா தரம் உள்ளது. ${featuresStr} வசதிகளுடன் இரவிலும் அருமையான புகைப்படம் எடுக்கலாம்.`,
      battery: `${master.title} முழு நாள் பேட்டரி பேக்கப் மற்றும் வேகமான சார்ஜிங் வசதியுடன் வருகிறது.`,
      build: `இதோ ${master.title}-இன் உயர்தர வடிவமைப்பு — ${featuresStr} சிறப்பம்சங்களுடன் மிகவும் உறுதியானது.`,
      box: `பெட்டியில் ${master.title}, அசல் உதிரிபாகங்கள் மற்றும் ShopOn உத்தரவாத அட்டை இருக்கும்.`,
      overview: `${master.title} இப்போது ₹${priceStr} விலையில் கிடைக்கிறது (${listing.stock} கையிருப்பில் உள்ளது).`,
    },
    te: {
      camera: `${master.title} లో అద్భుతమైన కెమెరా క్లారిటీ ఉంది. ${featuresStr} ఫీచర్లతో తక్కువ వెలుతురులో కూడా స్పష్టమైన ఫోటోలు వస్తాయి.`,
      battery: `${master.title} రోజంతా వచ్చే బ్యాటరీ బ్యాకప్ మరియు ఫాస్ట్ ఛార్జింగ్‌తో వస్తుంది.`,
      build: `ఇదిగో ${master.title} ప్రీమియం బిల్డ్ క్వాలిటీ (${featuresStr}).`,
      box: `బాక్స్‌లో ${master.title}, ఒరిజినల్ యాక్సెసరీస్ మరియు ShopOn వారంటీ కార్డ్ ఉంటాయి.`,
      overview: `${master.title} ఇప్పుడు ₹${priceStr} ధరలో అందుబాటులో ఉంది (${listing.stock} స్టాక్‌లో ఉన్నాయి).`,
    },
    bn: {
      camera: `${master.title}-এ দারুণ ক্যামেরা কোয়ালিটি রয়েছে। ${featuresStr} সহ কম আলোতেও ঝকঝকে ছবি ও ভিডিও ওঠে।`,
      battery: `${master.title}-এ সারাদিন চলার মতো ব্যাটারি ব্যাকআপ ও ফাস্ট চার্জিং সাপোর্ট পাবেন।`,
      build: `দেখুন ${master.title}-এর প্রিমিয়াম বিল্ড কোয়ালিটি (${featuresStr})।`,
      box: `সিলড বক্সে ${master.title}, আসল অ্যাক্সেসরিজ এবং ShopOn ওয়ারেন্টি কার্ড পাবেন।`,
      overview: `${master.title} এখন ₹${priceStr} দামে পাওয়া যাচ্ছে (${listing.stock}টি স্টকে আছে)।`,
    },
    mr: {
      camera: `${master.title} मध्ये प्रो-लेव्हल कॅमेरा आहे. ${featuresStr} मुळे कमी प्रकाशातही उत्तम फोटो येतात.`,
      battery: `${master.title} ला दिवसभर चालणारी बॅटरी आणि फास्ट चार्जिंग आहे.`,
      build: `ही पहा ${master.title} ची मजबूत बिल्ड क्वालिटी (${featuresStr}).`,
      box: `बॉक्समध्ये ${master.title}, ओरिजिनल ॲक्सेसरीज आणि ShopOn वॉरंटी कार्ड मिळेल.`,
      overview: `${master.title} आता ₹${priceStr} मध्ये उपलब्ध आहे (${listing.stock} शिल्लक).`,
    },
    gu: {
      camera: `${master.title} માં પ્રો-લેવલ કેમેરા છે. ${featuresStr} સાથે ઓછા પ્રકાशમાં પણ સ્પષ્ટ ફોટા અને વીડિયો મળે છે.`,
      battery: `${master.title} માં આખો દિવસ ચાલે તેવી બેટરી અને ફાસ્ટ ચાર્જિંગ સપોર્ટ છે.`,
      build: `આ જુઓ ${master.title} ની પ્રીમિયમ બિલ્ડ ક્વોલિટી (${featuresStr}).`,
      box: `સીલ્ડ બોક્સમાં ${master.title}, ઓરિજિનલ એક્સેસરીઝ અને ShopOn વોરંટી કાર્ડ મળે છે.`,
      overview: `${master.title} અત્યારે ₹${priceStr} માં ઉપલબ્ધ છે (${listing.stock} સ્ટોકમાં છે).`,
    },
    es: {
      camera: `${master.title} ofrece una cámara profesional con gran claridad incluso con poca luz (${featuresStr}).`,
      battery: `${master.title} cuenta con batería para todo el día y carga rápida.`,
      build: `Aquí tienes la calidad de construcción premium de ${master.title} con ${featuresStr}.`,
      box: `La caja sellada incluye ${master.title}, accesorios originales y garantía ShopOn.`,
      overview: `${master.title} está disponible ahora por ₹${priceStr} (${listing.stock} en stock).`,
    },
    it: {
      camera: `${master.title} offre una fotocamera professionale nitida anche con poca luce (${featuresStr}).`,
      battery: `${master.title} garantisce una batteria per tutto il giorno con ricarica rapida.`,
      build: `Ecco la qualità costruttiva premium di ${master.title} con ${featuresStr}.`,
      box: `Nella confezione trovi ${master.title}, accessori originali e garanzia ShopOn.`,
      overview: `${master.title} è disponibile ora a ₹${priceStr} (${listing.stock} disponibili).`,
    },
    zh: {
      camera: `${master.title} 配备专业级高清摄像头，暗光环境下也能拍出清晰大片（${featuresStr}）。`,
      battery: `${master.title} 支持全天长续航与快速充电。`,
      build: `这是 ${master.title} 的精致做工展示，搭载 ${featuresStr}。`,
      box: `原装包装内含 ${master.title}、原装配件及 ShopOn 官方质保卡。`,
      overview: `${master.title} 现价 ₹${priceStr}，库存仅剩 ${listing.stock} 件。`,
    },
    ru: {
      camera: `${master.title} оснащён профессиональной камерой, которая снимает чёткие фото и видео даже при слабом освещении (${featuresStr}).`,
      battery: `${master.title} работает целый день без подзарядки и поддерживает быструю зарядку.`,
      build: `Посмотрите на премиальное качество сборки ${master.title}: ${featuresStr}.`,
      box: `В запечатанной коробке ${master.title}, оригинальные аксессуары и гарантия ShopOn.`,
      overview: `${master.title} сейчас стоит ₹${priceStr} (в наличии ${listing.stock} шт.).`,
    },
    fr: {
      overview: `${master.title} est disponible dès maintenant à ₹${priceStr} (${listing.stock} en stock). Caractéristiques : ${featuresStr}.`,
    },
    de: {
      overview: `${master.title} ist jetzt für ₹${priceStr} erhältlich (${listing.stock} auf Lager). Highlights: ${featuresStr}.`,
    },
    ja: {
      overview: `${master.title} は現在 ₹${priceStr} で販売中です（在庫 ${listing.stock} 点）。主な特徴：${featuresStr}。`,
    },
    ko: {
      overview: `${master.title} 현재 ₹${priceStr}에 구매 가능합니다 (재고 ${listing.stock}개). 주요 특징: ${featuresStr}.`,
    },
  };

  const langPack = templates[lang];
  if (langPack && (langPack[intent] || langPack.overview)) {
    return langPack[intent] || langPack.overview;
  }

  // English variants (en-IN, en-US, en-GB, en-AU, en-CA) & remaining languages
  switch (intent) {
    case 'camera':
      return `${master.title} delivers crisp pro-grade camera clarity even in low light, backed by ${featuresStr}.`;
    case 'battery':
      return `${master.title} gives you full-day battery backup with fast charging support.`;
    case 'build':
      return `Here is a close-up of ${master.title}'s build quality — crafted with ${featuresStr}.`;
    case 'box':
      return `Inside the sealed box you get ${master.title}, official accessories, and ShopOn Buyer Protection warranty.`;
    default:
      return `${master.title} is available right now for ₹${priceStr} from ${listing.sellerName} (${listing.stock} left in stock).`;
  }
}

module.exports = {
  SUPPORTED_LANGUAGES,
  detectLanguageCode,
  getVoiceProfile,
  detectIntent,
  buildLocalizedAnswer,
};
