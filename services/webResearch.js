// Live Web & Review Research + Gemini 3.5 Flash Lite Thinking Engine

async function fetchWebSnippets(query) {
  const results = [];
  try {
    // 1. DuckDuckGo Instant Answer JSON (fast, zero-key)
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const r1 = await fetch(ddgUrl, { signal: AbortSignal.timeout(3500) });
    if (r1.ok) {
      const j = await r1.json();
      if (j.AbstractText) results.push(j.AbstractText);
      if (Array.isArray(j.RelatedTopics)) {
        j.RelatedTopics.slice(0, 3).forEach((t) => {
          if (t && t.Text) results.push(t.Text);
        });
      }
    }
  } catch {
    // ignore timeout
  }

  try {
    // 2. Wikipedia OpenSearch summary for product/tech facts
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=2`;
    const r2 = await fetch(wikiUrl, { signal: AbortSignal.timeout(3500) });
    if (r2.ok) {
      const w = await r2.json();
      const hits = w?.query?.search || [];
      hits.forEach((h) => {
        if (h.snippet) {
          results.push(h.snippet.replace(/<[^>]+>/g, ''));
        }
      });
    }
  } catch {
    // ignore timeout
  }

  return results.join(' | ').slice(0, 1200);
}

async function generateWebGroundedAnswer({
  questionText,
  master,
  listing,
  targetLanguageLabel,
}) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const searchQuery = `${master.title} ${questionText} review specs`;
  const webContext = await fetchWebSnippets(searchQuery);

  if (geminiKey) {
    try {
      const prompt = `You are an AI Shop Host on ShopOn live commerce.
Product: ${master.title}
Category: ${master.category}
Price: ₹${listing.price} (Stock: ${listing.stock})
Description: ${master.description}
Features: ${master.features.join(', ')}
Live Web & Review Context: ${webContext || 'Use general verified product knowledge & YouTube tech review consensus.'}

Buyer Question: "${questionText}"

Instructions:
1. Answer the EXACT question asked by the buyer using the product specs and real-world/YouTube review knowledge. Do NOT give a generic template.
2. Reply naturally in ${targetLanguageLabel} using its NATIVE SCRIPT (e.g., தமிழ் script for Tamil, తెలుగు script for Telugu, हिन्दी Devanagari for Hindi, বাংলা for Bengali, ಕನ್ನಡ for Kannada, മലയാളം for Malayalam — NEVER write Indian or non-Latin languages in Roman/English letters!). Keep it concise (2-3 short sentences, under 45 words, conversational tone).
3. Also pick the single best visual clipKey from: overview, camera, battery, build, box.
4. Return STRICT JSON only: {"answerScript":"...","clipKey":"..."}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
          signal: AbortSignal.timeout(8000),
        }
      );

      if (res.ok) {
        const j = await res.json();
        const raw = j?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.answerScript) {
            return {
              answerScript: parsed.answerScript.trim(),
              clipKey: parsed.clipKey || 'overview',
              usedWeb: true,
            };
          }
        }
        if (raw.trim()) {
          return {
            answerScript: raw.replace(/```json|```/g, '').trim(),
            clipKey: 'overview',
            usedWeb: true,
          };
        }
      }
    } catch {
      // Fall back to web snippet + localized answer below
    }
  }

  return {
    answerScript: webContext
      ? `${master.title}: ${webContext.slice(0, 180)}`
      : null,
    clipKey: null,
    usedWeb: Boolean(webContext),
  };
}

module.exports = { fetchWebSnippets, generateWebGroundedAnswer };
