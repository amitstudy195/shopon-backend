const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const GENERATED_DIR = path.join(__dirname, '..', 'generated');
if (!fs.existsSync(GENERATED_DIR)) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
}

function generateLipSyncedAvatarVideo({
  text,
  langCode,
  ttsLocale,
  avatarUrl,
  avatarGender,
  baseUrl,
  simulateFailure = false,
}) {
  return new Promise((resolve) => {
    const hash = crypto
      .createHash('md5')
      .update(`${langCode}|${avatarGender || ''}|${avatarUrl}|${text}`)
      .digest('hex')
      .slice(0, 14);

    const fileName = `avatar_${hash}.mp4`;
    const outMp4 = path.join(GENERATED_DIR, fileName);

    if (!simulateFailure && fs.existsSync(outMp4)) {
      console.log(
        `[lipSyncEngine] cache hit lang=${langCode} locale=${ttsLocale || langCode} gender=${avatarGender || 'auto'} file=${fileName}`
      );
      return resolve({
        videoUrl: `${baseUrl}/generated/${fileName}`,
        audioUrl: `${baseUrl}/generated/avatar_${hash}.mp3`,
        cached: true,
        ttsLocale: ttsLocale || langCode,
        avatarGender: avatarGender || null,
        actualVoice: null,
        error: null,
      });
    }

    const py = spawn('python', [path.join(__dirname, 'lipSyncEngine.py')], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';
    py.stdout.on('data', (d) => (stdout += d.toString()));
    py.stderr.on('data', (d) => (stderr += d.toString()));

    const timer = setTimeout(() => {
      try {
        py.kill();
      } catch {}
      const msg = `Lip-sync timeout for lang=${langCode} locale=${ttsLocale || langCode} gender=${avatarGender || 'auto'}`;
      console.error('[lipSyncEngine]', msg);
      resolve({
        videoUrl: null,
        audioUrl: null,
        actualVoice: null,
        ttsLocale: ttsLocale || langCode,
        avatarGender: avatarGender || null,
        error: msg,
      });
    }, 18000);

    py.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && fs.existsSync(outMp4)) {
        let meta = {};
        try {
          meta = JSON.parse(stdout.trim());
        } catch {}
        console.log(
          `[lipSyncEngine] OK voice=${meta.voice || 'unknown'} locale=${meta.ttsLocale || ttsLocale || langCode} gender=${meta.gender || avatarGender || 'unknown'} avatar=${meta.avatar || 'custom'}`
        );
        resolve({
          videoUrl: `${baseUrl}/generated/${fileName}`,
          audioUrl: `${baseUrl}/generated/avatar_${hash}.mp3`,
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
        console.error(
          `[lipSyncEngine] FAILED voice=${errMeta.voice || 'none'} locale=${errMeta.ttsLocale || ttsLocale || langCode} gender=${errMeta.gender || avatarGender || 'unknown'} error=${errMsg}`
        );
        resolve({
          videoUrl: null,
          audioUrl: null,
          actualVoice: errMeta.voice || null,
          ttsLocale: errMeta.ttsLocale || ttsLocale || langCode,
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

module.exports = { generateLipSyncedAvatarVideo, GENERATED_DIR };
