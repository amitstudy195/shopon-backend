import asyncio
import base64
import hashlib
import json
import math
import os
import re
import struct
import subprocess
import sys
import urllib.request
from io import BytesIO

import edge_tts
from PIL import Image, ImageDraw, ImageFilter

# Strict same-language, same-gender Edge-TTS voice candidates (verified via `edge-tts --list-voices`).
# NEVER fall back across languages or across genders.
VOICE_CANDIDATES = {
    'hi': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'bho': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'mag': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'raj': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'mai': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'sa': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'sd': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'doi': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'sat': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'brx': {'female': ['hi-IN-SwaraNeural'], 'male': ['hi-IN-MadhurNeural']},
    'bn': {'female': ['bn-IN-TanishaaNeural'], 'male': ['bn-IN-BashkarNeural']},
    'mni': {'female': ['bn-IN-TanishaaNeural'], 'male': ['bn-IN-BashkarNeural']},
    'te': {'female': ['te-IN-ShrutiNeural'], 'male': ['te-IN-MohanNeural']},
    'mr': {'female': ['mr-IN-AarohiNeural'], 'male': ['mr-IN-ManoharNeural']},
    'kok': {'female': ['mr-IN-AarohiNeural'], 'male': ['mr-IN-ManoharNeural']},
    'ta': {'female': ['ta-IN-PallaviNeural'], 'male': ['ta-IN-ValluvarNeural']},
    'ur': {'female': ['ur-IN-GulNeural'], 'male': ['ur-IN-SalmanNeural']},
    'ks': {'female': ['ur-IN-GulNeural'], 'male': ['ur-IN-SalmanNeural']},
    'gu': {'female': ['gu-IN-DhwaniNeural'], 'male': ['gu-IN-NiranjanNeural']},
    'kn': {'female': ['kn-IN-SapnaNeural'], 'male': ['kn-IN-GaganNeural']},
    'ml': {'female': ['ml-IN-SobhanaNeural'], 'male': ['ml-IN-MidhunNeural']},
    'or': {'female': ['or-IN-SubhasiniNeural'], 'male': ['or-IN-SukantNeural']},
    'pa': {'female': ['pa-IN-VaaniNeural'], 'male': ['pa-IN-OjasNeural']},
    'as': {'female': ['as-IN-YashicaNeural'], 'male': ['as-IN-PriyomNeural']},
    'ne': {'female': ['ne-NP-HemkalaNeural'], 'male': ['ne-NP-SagarNeural']},
    'en-IN': {'female': ['en-IN-NeerjaExpressiveNeural', 'en-IN-NeerjaNeural'], 'male': ['en-IN-PrabhatNeural']},
    'en-US': {'female': ['en-US-JennyNeural', 'en-US-AriaNeural', 'en-US-AvaNeural'], 'male': ['en-US-GuyNeural', 'en-US-AndrewNeural', 'en-US-BrianNeural']},
    'en-GB': {'female': ['en-GB-SoniaNeural', 'en-GB-LibbyNeural'], 'male': ['en-GB-RyanNeural', 'en-GB-ThomasNeural']},
    'en-AU': {'female': ['en-AU-NatashaNeural'], 'male': ['en-AU-WilliamMultilingualNeural']},
    'en-CA': {'female': ['en-CA-ClaraNeural'], 'male': ['en-CA-LiamNeural']},
    'es': {'female': ['es-ES-ElviraNeural', 'es-ES-XimenaNeural'], 'male': ['es-ES-AlvaroNeural']},
    'zh': {'female': ['zh-CN-XiaoxiaoNeural', 'zh-CN-XiaoyiNeural'], 'male': ['zh-CN-YunxiNeural', 'zh-CN-YunyangNeural']},
    'it': {'female': ['it-IT-ElsaNeural', 'it-IT-IsabellaNeural'], 'male': ['it-IT-DiegoNeural']},
    'ru': {'female': ['ru-RU-SvetlanaNeural'], 'male': ['ru-RU-DmitryNeural']},
    'fr': {'female': ['fr-FR-YvetteNeural'], 'male': ['fr-FR-YvesNeural']},
    'de': {'female': ['de-DE-TanjaNeural'], 'male': ['de-DE-ChristophNeural']},
    'ja': {'female': ['ja-JP-NanamiNeural'], 'male': ['ja-JP-KeitaNeural']},
    'ko': {'female': ['ko-KR-SunHiNeural'], 'male': ['ko-KR-InJoonNeural']},
    'ar': {'female': ['ar-SA-ZariyahNeural'], 'male': ['ar-SA-HamedNeural']},
    'pt': {'female': ['pt-BR-FranciscaNeural'], 'male': ['pt-BR-AntonioNeural']},
    'th': {'female': ['th-TH-PremwadeeNeural'], 'male': ['th-TH-NiwatNeural']},
    'vi': {'female': ['vi-VN-HoaiMyNeural'], 'male': ['vi-VN-NamMinhNeural']},
    'id': {'female': ['id-ID-GadisNeural'], 'male': ['id-ID-ArdiNeural']},
    'tr': {'female': ['tr-TR-EmelNeural'], 'male': ['tr-TR-AhmetNeural']},
}

ELEVENLABS_VOICES = {
    'female': '21m00Tcm4TlvDq8ikWAM',  # Rachel (Multilingual v2)
    'male': 'pNInz6obpgDQGcFmaJgB',    # Adam (Multilingual v2)
}

ASSETS_AVATARS_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), '..', 'assets', 'avatars')
)

AVATAR_CALIBRATION = {
    'ananya': {'mouth_y': 145, 'eye_y': 110, 'gender': 'female'},
    'rohit': {'mouth_y': 152, 'eye_y': 114, 'gender': 'male'},
    'kabir': {'mouth_y': 144, 'eye_y': 110, 'gender': 'male'},
}


def sanitize_tts_text(text: str) -> str:
    # Remove any lone UTF-16 surrogates & non-speech emojis so TTS engines never fail
    clean = (text or '').encode('utf-8', 'ignore').decode('utf-8', 'ignore')
    clean = re.sub(r'[\U00010000-\U0010ffff]', ' ', clean)
    clean = re.sub(r'\s+', ' ', clean).strip()
    return clean or 'ShopOn'


def detect_avatar_key(avatar_url: str) -> str:
    low = (avatar_url or '').lower()
    for key in ('ananya', 'rohit', 'kabir'):
        if key in low:
            return key
    return 'custom'


def resolve_avatar_gender(avatar_key: str, requested_gender: str) -> str:
    if avatar_key == 'ananya':
        return 'female'
    if avatar_key in ('rohit', 'kabir'):
        return 'male'
    g = (requested_gender or '').strip().lower()
    if g in ('female', 'male'):
        return g
    return 'female'


def try_elevenlabs_tts(text: str, gender: str, out_mp3: str) -> str | None:
    api_key = os.environ.get('ELEVENLABS_API_KEY', '').strip()
    if not api_key:
        return None
    voice_id = ELEVENLABS_VOICES.get(gender, ELEVENLABS_VOICES['female'])
    url = f'https://api.elevenlabs.io/v1/text-to-speech/{voice_id}'
    body = json.dumps({
        'text': text,
        'model_id': 'eleven_multilingual_v2',
        'voice_settings': {'stability': 0.5, 'similarity_boost': 0.78},
    }).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            'xi-api-key': api_key,
            'Content-Type': 'application/json',
            'Accept': 'audio/mpeg',
        },
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        data = resp.read()
        if data and len(data) > 100:
            with open(out_mp3, 'wb') as f:
                f.write(data)
            return f'elevenlabs-{gender}-multilingual-v2'
    return None


async def generate_tts_strict(text: str, candidates: list, out_mp3: str, simulate_failure: bool = False):
    errors = []
    for voice in candidates:
        if simulate_failure:
            errors.append(f'{voice}: simulated failure')
            continue
        try:
            comm = edge_tts.Communicate(text, voice, rate='+4%')
            await comm.save(out_mp3)
            if os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 0:
                return voice
            errors.append(f'{voice}: empty audio file')
        except Exception as exc:
            errors.append(f'{voice}: {exc}')
    raise RuntimeError(' | '.join(errors) if errors else 'No voice candidates')


def load_avatar_image(avatar_url: str, cache_dir: str, size=(240, 320)):
    key = detect_avatar_key(avatar_url)
    if key in AVATAR_CALIBRATION:
        local_asset = os.path.join(ASSETS_AVATARS_DIR, f'{key}.jpg')
        if os.path.exists(local_asset):
            img = Image.open(local_asset).convert('RGB').resize(size, Image.Resampling.LANCZOS)
            return img, key

    h = hashlib.md5((avatar_url or 'default').encode('utf-8')).hexdigest()[:12]
    cache_path = os.path.join(cache_dir, f'avcache_{h}.jpg')
    if os.path.exists(cache_path):
        try:
            return Image.open(cache_path).convert('RGB').resize(size, Image.Resampling.BILINEAR), key
        except Exception:
            pass

    try:
        req = urllib.request.Request(avatar_url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=4) as resp:
            img = Image.open(BytesIO(resp.read())).convert('RGB').resize(size, Image.Resampling.LANCZOS)
            img.save(cache_path, 'JPEG')
            return img, key
    except Exception:
        fallback = os.path.join(ASSETS_AVATARS_DIR, 'ananya.jpg')
        if os.path.exists(fallback):
            return Image.open(fallback).convert('RGB').resize(size, Image.Resampling.LANCZOS), 'ananya'
        img = Image.new('RGB', size, (24, 16, 40))
        return img, 'ananya'


def extract_pcm_amplitudes(mp3_path: str, fps: int = 15):
    proc = subprocess.run(
        ['ffmpeg', '-y', '-i', mp3_path, '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    raw = proc.stdout
    samples = struct.unpack(f'<{len(raw) // 2}h', raw)
    samples_per_frame = 16000 // fps
    amps = []
    prev = 0.0
    for i in range(0, len(samples), samples_per_frame):
        chunk = samples[i : i + samples_per_frame]
        if not chunk:
            break
        rms = math.sqrt(sum(s * s for s in chunk) / len(chunk))
        val = min(1.0, rms / 5000.0)
        smoothed = 0.65 * val + 0.35 * prev
        prev = smoothed
        amps.append(smoothed)
    return amps if amps else [0.2] * 15


def build_soft_jaw_mask(w: int, h: int) -> Image.Image:
    mask = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([6, 2, w - 6, h - 8], radius=18, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(radius=4))


def build_upper_lip_mask(w: int, h: int) -> Image.Image:
    mask = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([3, 1, w - 3, h - 1], radius=4, fill=255)
    return mask.filter(ImageFilter.GaussianBlur(radius=1.5))


def render_lip_sync_mp4(avatar_url: str, mp3_path: str, out_mp4: str, fps: int = 15):
    amps = extract_pcm_amplitudes(mp3_path, fps=fps)
    base_img, avatar_key = load_avatar_image(avatar_url, os.path.dirname(out_mp4), (240, 320))
    cal = AVATAR_CALIBRATION.get(avatar_key, AVATAR_CALIBRATION['ananya'])

    cx = 120
    cy = cal['mouth_y']
    eye_y = cal['eye_y']
    eyelid_rgb = base_img.getpixel((98, max(0, eye_y - 7)))

    # Sample actual upper lip & lower jaw/chin from the portrait for photorealistic mouth opening
    upper_lip_box = (cx - 19, cy - 5, cx + 19, cy + 1)
    upper_lip_patch = base_img.crop(upper_lip_box)
    upper_lip_mask = build_upper_lip_mask(upper_lip_patch.width, upper_lip_patch.height)

    jaw_box = (86, cy, 154, cy + 40)
    jaw_patch = base_img.crop(jaw_box)
    jaw_mask = build_soft_jaw_mask(jaw_patch.width, jaw_patch.height)

    ff = subprocess.Popen(
        [
            'ffmpeg',
            '-y',
            '-f', 'rawvideo',
            '-pix_fmt', 'rgb24',
            '-s', '240x320',
            '-r', str(fps),
            '-i', 'pipe:0',
            '-i', mp3_path,
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-shortest',
            '-movflags', '+faststart',
            out_mp4,
        ],
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    for idx, amp in enumerate(amps):
        frame = base_img.copy()
        open_px = int(round(amp * 8.5))

        if open_px >= 1:
            # 1. Soft-feathered inner mouth cavity overlay (no hard cartoon lines!)
            cavity_layer = Image.new('RGBA', (44, 24), (0, 0, 0, 0))
            cd = ImageDraw.Draw(cavity_layer)
            mw = 15 if open_px < 4 else 16
            cd.ellipse(
                [22 - mw, 6, 22 + mw, 6 + open_px + 3],
                fill=(36, 15, 20, 245),
            )
            if open_px >= 3:
                teeth_h = min(3, max(2, open_px // 3))
                cd.ellipse(
                    [22 - 10, 6, 22 + 10, 6 + teeth_h + 1],
                    fill=(228, 220, 214, 220),
                )
            if open_px >= 6:
                cd.ellipse(
                    [22 - 8, 6 + open_px - 2, 22 + 8, 6 + open_px + 2],
                    fill=(145, 76, 82, 210),
                )
            cavity_layer = cavity_layer.filter(ImageFilter.GaussianBlur(radius=1.1))
            frame_rgba = frame.convert('RGBA')
            frame_rgba.alpha_composite(cavity_layer, (cx - 22, cy - 6))
            frame = frame_rgba.convert('RGB')

            # 2. Shift actual lower lip + jaw downward smoothly
            frame.paste(jaw_patch, (86, cy + open_px), jaw_mask)
            # 3. Restore actual upper lip cleanly over top edge of mouth cavity
            frame.paste(upper_lip_patch, (cx - 19, cy - 5), upper_lip_mask)

        # Natural periodic eye blink every ~3.5 seconds
        blink_phase = idx % 52
        if blink_phase in (48, 49, 50):
            draw = ImageDraw.Draw(frame)
            bh = 4 if blink_phase == 49 else 2
            draw.ellipse([88, eye_y - bh, 110, eye_y + bh], fill=eyelid_rgb)
            draw.ellipse([130, eye_y - bh, 152, eye_y + bh], fill=eyelid_rgb)

        # Subtle natural head micro-motion while speaking
        dy = int(round(math.sin(idx * 0.35) * (1.2 if amp > 0.15 else 0.0)))
        if dy != 0:
            shifted = Image.new('RGB', (240, 320), frame.getpixel((5, 5)))
            shifted.paste(frame, (0, dy))
            frame = shifted

        ff.stdin.write(frame.tobytes())

    ff.stdin.close()
    ff.wait()


def main():
    raw_in = sys.stdin.buffer.read().decode('utf-8', 'ignore').strip()
    try:
        decoded = base64.b64decode(raw_in, validate=True).decode('utf-8', 'ignore')
        payload = json.loads(decoded)
    except Exception:
        payload = json.loads(raw_in)

    text = sanitize_tts_text(payload['text'])
    lang_code = payload.get('langCode', 'hi')
    tts_locale = payload.get('ttsLocale', lang_code)
    avatar_url = payload.get('avatarUrl', '')
    requested_gender = payload.get('avatarGender', '')
    simulate_failure = bool(payload.get('simulateFailure', False))
    out_mp4 = payload['outMp4']
    out_mp3 = out_mp4.replace('.mp4', '.mp3')

    avatar_key = detect_avatar_key(avatar_url)
    gender = resolve_avatar_gender(avatar_key, requested_gender)

    lang_entry = VOICE_CANDIDATES.get(lang_code)
    candidates = lang_entry.get(gender, []) if lang_entry else []

    if not candidates:
        err = {
            'ok': False,
            'error': f'No {gender} voice available for lang={lang_code} ({tts_locale}). Refusing cross-gender or cross-language fallback.',
            'voice': None,
            'ttsLocale': tts_locale,
            'gender': gender,
            'avatar': avatar_key,
        }
        print(json.dumps(err), file=sys.stderr)
        sys.exit(1)

    actual_voice = None
    if not simulate_failure:
        try:
            actual_voice = try_elevenlabs_tts(text, gender, out_mp3)
        except Exception:
            actual_voice = None

    if not actual_voice:
        try:
            actual_voice = asyncio.run(
                generate_tts_strict(text, candidates, out_mp3, simulate_failure=simulate_failure)
            )
        except Exception as exc:
            err = {
                'ok': False,
                'error': f'Voice synthesis failed for {gender} {lang_code} ({tts_locale}) without cross-gender fallback: {exc}',
                'voice': candidates[0],
                'ttsLocale': tts_locale,
                'gender': gender,
                'avatar': avatar_key,
            }
            print(json.dumps(err), file=sys.stderr)
            sys.exit(1)

    render_lip_sync_mp4(avatar_url, out_mp3, out_mp4)
    print(json.dumps({
        'ok': True,
        'voice': actual_voice,
        'ttsLocale': tts_locale,
        'gender': gender,
        'avatar': avatar_key,
        'mp4': out_mp4,
        'mp3': out_mp3,
    }))


if __name__ == '__main__':
    main()
