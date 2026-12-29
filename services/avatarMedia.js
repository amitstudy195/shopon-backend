const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const GENERATED_DIR = path.join(__dirname, '..', 'generated');
if (!fs.existsSync(GENERATED_DIR)) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
}

// Strict same-language, same-gender Edge-TTS voices (shared with lipSyncEngine.py)
const NODE_VOICE_CANDIDATES = {
  hi: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  bho: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  mag: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  raj: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  mai: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  sa: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  sd: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  doi: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  sat: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  brx: { female: ['hi-IN-SwaraNeural'], male: ['hi-IN-MadhurNeural'] },
  bn: { female: ['bn-IN-TanishaaNeural'], male: ['bn-IN-BashkarNeural'] },
  mni: { female: ['bn-IN-TanishaaNeural'], male: ['bn-IN-BashkarNeural'] },
  te: { female: ['te-IN-ShrutiNeural'], male: ['te-IN-MohanNeural'] },
  mr: { female: ['mr-IN-AarohiNeural'], male: ['mr-IN-ManoharNeural'] },
  kok: { female: ['mr-IN-AarohiNeural'], male: ['mr-IN-ManoharNeural'] },
  ta: { female: ['ta-IN-PallaviNeural'], male: ['ta-IN-ValluvarNeural'] },
  ur: { female: ['ur-IN-GulNeural'], male: ['ur-IN-SalmanNeural'] },
  ks: { female: ['ur-IN-GulNeural'], male: ['ur-IN-SalmanNeural'] },
  gu: { female: ['gu-IN-DhwaniNeural'], male: ['gu-IN-NiranjanNeural'] },
  kn: { female: ['kn-IN-SapnaNeural'], male: ['kn-IN-GaganNeural'] },
  ml: { female: ['ml-IN-SobhanaNeural'], male: ['ml-IN-MidhunNeural'] },
  or: { female: ['or-IN-SubhasiniNeural'], male: ['or-IN-SukantNeural'] },
  pa: { female: ['pa-IN-VaaniNeural'], male: ['pa-IN-OjasNeural'] },
  as: { female: ['as-IN-YashicaNeural'], male: ['as-IN-PriyomNeural'] },
  ne: { female: ['ne-NP-HemkalaNeural'], male: ['ne-NP-SagarNeural'] },
  'en-IN': { female: ['en-IN-NeerjaExpressiveNeural', 'en-IN-NeerjaNeural'], male: ['en-IN-PrabhatNeural'] },
  'en-US': { female: ['en-US-JennyNeural', 'en-US-AriaNeural'], male: ['en-US-GuyNeural', 'en-US-AndrewNeural'] },
  'en-GB': { female: ['en-GB-SoniaNeural', 'en-GB-LibbyNeural'], male: ['en-GB-RyanNeural', 'en-GB-ThomasNeural'] },
  'en-AU': { female: ['en-AU-NatashaNeural'], male: ['en-AU-WilliamMultilingualNeural'] },
  'en-CA': { female: ['en-CA-ClaraNeural'], male: ['en-CA-LiamNeural'] },
  es: { female: ['es-ES-ElviraNeural'], male: ['es-ES-AlvaroNeural'] },
  zh: { female: ['zh-CN-XiaoxiaoNeural'], male: ['zh-CN-YunxiNeural'] },
  it: { female: ['it-IT-ElsaNeural'], male: ['it-IT-DiegoNeural'] },
  ru: { female: ['ru-RU-SvetlanaNeural'], male: ['ru-RU-DmitryNeural'] },
  fr: { female: ['fr-FR-YvetteNeural'], male: ['fr-FR-YvesNeural'] },
  de: { female: ['de-DE-TanjaNeural'], male: ['de-DE-ChristophNeural'] },
  ja: { female: ['ja-JP-NanamiNeural'], male: ['ja-JP-KeitaNeural'] },
  ko: { female: ['ko-KR-SunHiNeural'], male: ['ko-KR-InJoonNeural'] },
  ar: { female: ['ar-SA-ZariyahNeural'], male: ['ar-SA-HamedNeural'] },
  pt: { female: ['pt-BR-FranciscaNeural'], male: ['pt-BR-AntonioNeural'] },
  th: { female: ['th-TH-PremwadeeNeural'], male: ['th-TH-NiwatNeural'] },
  vi: { female: ['vi-VN-HoaiMyNeural'], male: ['vi-VN-NamMinhNeural'] },
  id: { female: ['id-ID-GadisNeural'], male: ['id-ID-ArdiNeural'] },
  tr: { female: ['tr-TR-EmelNeural'], male: ['tr-TR-AhmetNeural'] },
};

function resolveGenderForAvatar(avatarUrl, avatarGender) {
  const low = String(avatarUrl || '').toLowerCase();
  if (low.includes('rohit') || low.includes('kabir')) return 'male';
  if (low.includes('ananya')) return 'female';
  return String(avatarGender || '').toLowerCase() === 'male' ? 'male' : 'female';
}

function sanitizeTextForTts(text) {
  return String(text || '')
    .replace(/[\uD800-\uDFFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'ShopOn';
}

async function synthesizeNodeEdgeTts({ text, langCode, ttsLocale, avatarUrl, avatarGender, outMp3 }) {
  const gender = resolveGenderForAvatar(avatarUrl, avatarGender);
  const candidates = NODE_VOICE_CANDIDATES[langCode]?.[gender] || [];
  if (candidates.length === 0) {
    throw new Error(`No ${gender} voice available for lang=${langCode} (${ttsLocale})`);
  }
  const cleanText = sanitizeTextForTts(text);
  const errors = [];
  for (const voice of candidates) {
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const tts = new MsEdgeTTS();
      try {
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = tts.toStream(cleanText);
        const chunks = [];
        for await (const chunk of audioStream) {
          chunks.push(chunk);
        }
        const buf = Buffer.concat(chunks);
        if (buf.length > 0) {
          fs.writeFileSync(outMp3, buf);
          return { voice, gender };
        }
        errors.push(`${voice}#${attempt}: empty audio`);
      } catch (err) {
        errors.push(`${voice}#${attempt}: ${err.message}`);
      } finally {
        try {
          tts.close();
        } catch {}
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 350 * attempt));
      }
    }
  }
  throw new Error(errors.join(' | '));
}

function generateLipSyncedAvatarVideo({
  text,
  langCode,
  ttsLocale,
  avatarUrl,
  avatarGender,
  baseUrl,
  simulateFailure = false,
  skipPython = false,
}) {
  return new Promise((resolve) => {
    const hash = crypto
      .createHash('md5')
      .update(`${langCode}|${avatarGender || ''}|${avatarUrl}|${text}`)
      .digest('hex')
      .slice(0, 14);

    const fileName = `avatar_${hash}.mp4`;
    const mp3Name = `avatar_${hash}.mp3`;
    const outMp4 = path.join(GENERATED_DIR, fileName);
    const outMp3 = path.join(GENERATED_DIR, mp3Name);

    if (!simulateFailure && fs.existsSync(outMp4)) {
      return resolve({
        videoUrl: `${baseUrl}/generated/${fileName}`,
        audioUrl: `${baseUrl}/generated/${mp3Name}`,
        cached: true,
        ttsLocale: ttsLocale || langCode,
        avatarGender: avatarGender || null,
        actualVoice: null,
        error: null,
      });
    }

    if (!simulateFailure && skipPython && fs.existsSync(outMp3)) {
      return resolve({
        videoUrl: null,
        audioUrl: `${baseUrl}/generated/${mp3Name}`,
        cached: true,
        ttsLocale: ttsLocale || langCode,
        avatarGender: avatarGender || null,
        actualVoice: null,
        error: null,
      });
    }

    const fallbackToNodeTts = async (pyErrMsg) => {
      if (simulateFailure) {
        return resolve({
          videoUrl: null,
          audioUrl: null,
          actualVoice: null,
          ttsLocale: ttsLocale || langCode,
          avatarGender: avatarGender || null,
          error: pyErrMsg,
        });
      }
      try {
        const { voice, gender } = await synthesizeNodeEdgeTts({
          text,
          langCode,
          ttsLocale,
          avatarUrl,
          avatarGender,
          outMp3,
        });
        console.log(
          `[nodeEdgeTTS] OK voice=${voice} locale=${ttsLocale || langCode} gender=${gender}`
        );
        resolve({
          videoUrl: null,
          audioUrl: `${baseUrl}/generated/${mp3Name}`,
          cached: false,
          actualVoice: voice,
          ttsLocale: ttsLocale || langCode,
          avatarGender: gender,
          error: null,
        });
      } catch (nodeErr) {
        console.error('[nodeEdgeTTS] FAILED:', nodeErr.message);
        resolve({
          videoUrl: null,
          audioUrl: null,
          actualVoice: null,
          ttsLocale: ttsLocale || langCode,
          avatarGender: avatarGender || null,
          error: nodeErr.message || pyErrMsg,
        });
      }
    };

    if (skipPython) {
      return fallbackToNodeTts('skipPython=true');
    }

    const pyCmd = process.platform === 'win32' ? 'python' : 'python3';
    const py = spawn(pyCmd, [path.join(__dirname, 'lipSyncEngine.py')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';
    py.stdout.on('data', (d) => (stdout += d.toString()));
    py.stderr.on('data', (d) => (stderr += d.toString()));

    py.on('error', (err) => {
      clearTimeout(timer);
      fallbackToNodeTts(err.message);
    });

    const timer = setTimeout(() => {
      try {
        py.kill();
      } catch {}
      fallbackToNodeTts('Lip-sync timeout');
    }, 18000);

    py.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(outMp4)) {
        let meta = {};
        try {
          meta = JSON.parse(stdout.trim());
        } catch {}
        console.log(
          `[lipSyncEngine] OK voice=${meta.voice || 'unknown'} locale=${meta.ttsLocale || ttsLocale || langCode} gender=${meta.gender || avatarGender || 'unknown'}`
        );
        resolve({
          videoUrl: `${baseUrl}/generated/${fileName}`,
          audioUrl: `${baseUrl}/generated/${mp3Name}`,
          cached: false,
          actualVoice: meta.voice || null,
          ttsLocale: meta.ttsLocale || ttsLocale || langCode,
          avatarGender: meta.gender || avatarGender || null,
          error: null,
        });
      } else {
        let errMeta = {};
        try {
          errMeta = JSON.parse(stderr.trim());
        } catch {}
        const errMsg = errMeta.error || stderr.trim() || stdout.trim() || `Exit code ${code}`;
        // If Python/edge_tts is missing on Render, synthesize neural MP3 cleanly in Node.js
        if (!simulateFailure && /No module named|not found|ENOENT/i.test(errMsg)) {
          return fallbackToNodeTts(errMsg);
        }
        console.error(
          `[lipSyncEngine] FAILED voice=${errMeta.voice || 'none'} locale=${errMeta.ttsLocale || ttsLocale || langCode} gender=${errMeta.gender || avatarGender || 'unknown'} error=${errMsg}`
        );
        resolve({
          videoUrl: null,
          audioUrl: null,
          actualVoice: errMeta.voice || null,
          ttsLocale: metaOrErr(errMeta, ttsLocale, langCode),
          avatarGender: errMeta.gender || avatarGender || null,
          error: errMsg,
        });
      }
    });

    const jsonStr = JSON.stringify({
      text,
      langCode,
      ttsLocale: ttsLocale || langCode,
      avatarUrl,
      avatarGender: avatarGender || '',
      simulateFailure,
      outMp4,
    });
    const b64 = Buffer.from(jsonStr, 'utf8').toString('base64');
    py.stdin.write(b64, 'ascii');
    py.stdin.end();
  });
}

function metaOrErr(errMeta, ttsLocale, langCode) {
  return errMeta.ttsLocale || ttsLocale || langCode;
}

module.exports = { generateLipSyncedAvatarVideo, GENERATED_DIR };
