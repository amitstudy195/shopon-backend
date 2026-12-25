# Optional adapter notes: swapping lipSyncEngine.py for SadTalker / MuseTalk

> **Do NOT install or run this on Amit's 16 GB RAM laptop with no
> dedicated GPU.** SadTalker/MuseTalk need a GPU to be usable; on CPU
> they are very slow. This file is notes only — no code, no new
> dependency. The current Edge-TTS + Pillow/ffmpeg engine stays the
> default. See `OPEN_SOURCE_AVATAR_OPTIONS.md` for the full comparison.

## When this would apply

Only if a GPU machine (or a GPU cloud VM) becomes available later, and
the team wants whole-head motion instead of the current jaw-only
lip-sync. The swap point is a single function:
`generateLipSyncedAvatarVideo()` in `backend/services/avatarMedia.js`,
which today spawns `lipSyncEngine.py` with
`{ text, langCode, avatarUrl, outMp4 }` on stdin and expects an MP4
(with AAC audio) at `outMp4` plus an MP3 at the same path with `.mp3`.

## SadTalker swap (sketch)

1. On the GPU machine, install SadTalker (Apache 2.0) per its README
   (conda env, checkpoints download).
2. Keep the Edge-TTS step exactly as today: `generate_tts()` already
   produces the correct per-language MP3 — SadTalker only replaces the
   *video* step, not the voice.
3. Replace the `render_lip_sync_mp4()` call with a subprocess call to
   SadTalker's `inference.py`:
   `python inference.py --driven_audio <mp3> --source_image <avatar.jpg>
   --result_dir <dir> --still` — then re-mux the result with the MP3
   (`ffmpeg -i result.mp4 -i <mp3> -c:a aac -shortest out.mp4`), because
   SadTalker's output video has no audio track by default.
4. Keep the same JSON contract on stdin/stdout so `avatarMedia.js`
   needs no change beyond the script name.

## MuseTalk swap (sketch)

MuseTalk (MIT) is the better choice if real-time/streaming lip-sync is
ever wanted: it takes the same inputs (portrait + audio) and produces
sharper mouth sync. Same contract as above — audio stays Edge-TTS,
video step is replaced. It also needs a GPU for real-time use.

## What neither swap gives you

- No voice cloning: the voice is still Edge-TTS (per-language neural
  voice), not the seller's own voice. A cloned voice needs HeyGen/D-ID
  paid cloud API or Duix-Avatar on a GPU machine (32 GB RAM, RTX 4070;
  and Duix-Avatar scripts support only 8 languages — no Hindi/Tamil).
- No product-in-hand video: both animate a still portrait; the product
  still has to be shown as a separate layer (as the app already does).
