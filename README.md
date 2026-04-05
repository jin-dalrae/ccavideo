# CCA Video — BYOK Veo 3.1 + Imagen 4 Lab

A browser-native AI media synthesis lab. Generate cinematic video with **Google Veo 3.1** and high-fidelity images with **Imagen 4** — entirely in the browser, using your own Gemini API key (BYOK). Ships with a Python/Flask developer kit and a standalone static build deployable to Firebase Hosting as `ccavideo.web.app`.

> No server-side keys. No backend (in the Firebase build). Users pay Google directly via their own API key.

---

## Table of Contents

1. [What's Inside](#whats-inside)
2. [Quick Start — Firebase Build](#quick-start--firebase-build-byok)
3. [Quick Start — Local Flask Build](#quick-start--local-flask-build)
4. [Feature Guide](#feature-guide)
   - [Video Synthesis](#1-video-synthesis-veo-31)
   - [4K Enhancement](#2-4k-enhancement-ffmpegwasm)
   - [Image Synthesis](#3-image-synthesis-imagen-4)
   - [MOV Container Output](#4-mov-container-output)
   - [BYOK API Key Management](#5-byok-api-key-management)
5. [Pricing Calculator](#pricing-calculator)
6. [Deploy to Firebase Hosting](#deploy-to-firebase-hosting)
7. [TouchDesigner Extension](#touchdesigner-extension)
8. [Environment Variables](#environment-variables-local-flask-build-only)
9. [Troubleshooting](#troubleshooting)
10. [Architecture Notes](#architecture-notes)
11. [License](#license)

---

## What's Inside

This repository contains **two parallel builds** of the same lab:

| Build | Location | Keys | Hosting | Use Case |
|---|---|---|---|---|
| **Firebase BYOK (frontend-only)** | `public/` | User brings own key (stored in browser `localStorage`) | Firebase Hosting | Public deployment at `ccavideo.web.app` |
| **Local Flask (developer kit)** | `server.py`, `static/`, `google_ai_service.py` | Server reads `.env` | `python3 server.py` on localhost | Local development, TouchDesigner bridge |

Both share the same core feature set. The Firebase build runs 100% in the browser — Veo 3.1, Imagen 4, MOV remuxing, and 4K upscaling all happen client-side.

---

## Quick Start — Firebase Build (BYOK)

```bash
# Serve locally to test
cd public && python3 -m http.server 5500
# Open http://localhost:5500

# Or deploy to Firebase (see "Deploy to Firebase Hosting" below)
firebase deploy --only hosting
```

1. Get a free Gemini API key at https://aistudio.google.com/apikey
2. Open the site, paste your key into the top-right field (it's stored only in your browser's `localStorage`)
3. Use the **Video** or **Image** tab to generate

No install. No backend. No server-side secrets.

---

## Quick Start — Local Flask Build

```bash
# Install dependencies
pip install -r requirements.txt

# Install ffmpeg (macOS)
brew install ffmpeg

# Create .env with your keys (see "Environment Variables" below)
# Launch
python3 server.py
```

Open http://localhost:5001.

---

## Feature Guide

### 1. Video Synthesis (Veo 3.1)

**Model:** `veo-3.1-generate-preview`

Generate 8-second cinematic clips from a text prompt, an image (i2v), or both.

**Controls:**
- **Reference Image** (optional): click the slot or paste an image for image-to-video
- **Motion Prompt**: describe the movement/scene
- **Style**: cinematic realism, drone footage, timelapse, anime, documentary — appended to the prompt
- **Aspect Ratio**: 16:9 Landscape or 9:16 Portrait
- **Resolution**: 720p (fastest) or 1080p (final, always 8s due to Veo constraint)
- **Format**: MOV or MP4

**Workflow:**
1. Fill in the controls
2. Click **Generate Video**
3. Watch the staged progress overlay (Initializing → Uploading → Queued → Synthesizing → Finalizing)
4. Review the generated clip in the player
5. Click **Download** to save to your device, or **Enhance to 4K** to upscale (see next section)

**Constraints (Veo API):**
- Duration is fixed at 8 seconds
- 1080p is hard-locked to 8s
- Aspect ratio must be 16:9 or 9:16
- Only one reference image accepted (not three)

---

### 2. 4K Enhancement (ffmpeg.wasm)

After reviewing a generated draft, click **✨ Enhance to 4K** to upscale it locally in your browser. No additional API calls.

**How it works:**
- Uses `ffmpeg.wasm` loaded lazily on first use (~30 MB one-time download, cached thereafter)
- Applies a Lanczos scaling filter: `scale=3840:2160:flags=lanczos` (16:9) or `2160:3840` (9:16)
- Re-encodes with H.264, `preset=fast`, `crf=18`, `pix_fmt=yuv420p`
- Output preserves your chosen container (MOV or MP4)

**Honest caveats:**
- This is **mathematical upscaling** (Lanczos), not AI super-resolution. Sharp and clean, but doesn't invent detail.
- Veo 3.1 **does not produce 4K natively** — its API caps at 1080p.
- Upscaling an 8-second clip takes **~2-4 minutes in the browser**.
- For true AI super-resolution, run the MP4 through Topaz Video AI, Real-ESRGAN, or similar post-download.

**Browser requirements:**
- COOP/COEP headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`) — **already set in `firebase.json`** so it works on the deployed build.
- If you run `public/` via plain `python -m http.server`, 4K enhancement will fail with a `SharedArrayBuffer` error. Use the Firebase deploy or a server that sets the headers.

---

### 3. Image Synthesis (Imagen 4)

**Model:** `imagen-4.0-generate-001`

Generate 1-4 images per request from a text prompt.

**Controls:**
- **Prompt**: the description
- **Aspect Ratio**: 16:9, 9:16, 1:1, 4:3, 3:4
- **Count**: 1 / 2 / 3 / 4 images

Images render in a responsive grid. Hover any image to reveal a **Download** button. Each image costs roughly $0.04.

---

### 4. MOV Container Output

MOV and MP4 both use the ISO base media file format under the hood, so we can swap containers without re-encoding:

```
ffmpeg -i input.mp4 -c copy -f mov output.mov
```

This takes ~2 seconds in the browser and produces a proper QuickTime-container H.264 file compatible with Final Cut, Premiere, DaVinci Resolve, and TouchDesigner.

Selected via the **Format** dropdown. Same-file-size as the MP4 equivalent.

---

### 5. BYOK API Key Management

The Firebase build asks the user to paste their own Gemini API key into the header.

- Stored **only** in browser `localStorage` (key: `cca_gemini_key`)
- Masked by default; click 👁 to reveal
- Click ✕ to clear it from storage
- Never sent to any server other than `generativelanguage.googleapis.com`
- Get a free key at https://aistudio.google.com/apikey

**Security note for operators:** the whole architecture is frontend-only because the user's key is the user's responsibility. If you ever switch to a shared/server key model, you'll need a proxy — never embed a shared Gemini key in client code.

---

## Pricing Calculator

*Prices are directional and may change — always verify at https://ai.google.dev/pricing before relying on them.*

| Operation | API Cost (USD) | Notes |
|---|---|---|
| Veo 3.1 — 720p × 8s | ~$3.20 | Fastest draft |
| Veo 3.1 — 1080p × 8s | ~$6.00 | Native max resolution |
| 4K upscale | $0.00 | Free — runs in your browser |
| Imagen 4 — 1 image | ~$0.04 | |
| Chirp 3 HD TTS | ~$0.001 per short clip | Local Flask build only |

**Worked examples:**
- Daily use (5 videos at 1080p): ~$30/day = ~$900/month
- Hobby use (10 images + 2 videos per week): ~$13/month
- One-time campaign (20 final videos + 100 key art): ~$124

---

## Deploy to Firebase Hosting

The `firebase.json` in this repo is already configured for `ccavideo.web.app`, with:
- `public: "public"` as the hosting root
- COOP/COEP headers required by `ffmpeg.wasm`
- Cache-Control for HTML/CSS/JS

**One-time setup:**

```bash
# Install the Firebase CLI if you don't have it
npm install -g firebase-tools

# Log in
firebase login
```

**Deploy:**

```bash
# From the repository root
firebase deploy --only hosting
```

That's it. The site goes live at:
- `https://ccavideo.web.app`
- `https://ccavideo.firebaseapp.com`

**Live-preview locally with Firebase's own emulator (includes COOP/COEP headers):**

```bash
firebase emulators:start --only hosting
# Opens http://localhost:5000
```

Use the emulator (not `python -m http.server`) for local testing when you want 4K upscale to work.

---

## TouchDesigner Extension

`td_extension.py` provides a `TDSynthExtension` class for attaching the generator backend to a TouchDesigner Base COMP.

**Setup:**
1. Create a Base COMP
2. Add custom parameters: `ApiKey`, `DryRun`, `SafetyLock`, `ConfirmFinal`, `TtsScript`, `VoiceProfile`, `VisualPrompt`, `InputAudio`
3. Point the Extensions tab at `td_extension.py` with class `TDSynthExtension`
4. Add child operators referenced in the code: `audio_file_in1`, `movie_file_in1`, `final_movie_in`, `status_log`

**Methods:**
- `GenerateAudio()` — Chirp 3 HD TTS
- `GenerateDraft()` — 720p video
- `RenderFinal()` — 1080p video + ProRes 422 conversion (requires SafetyLock=OFF, ConfirmFinal=ON)
- `UpdateApiKey()` — hot-swap the key at runtime

---

## Environment Variables (Local Flask Build Only)

The local `server.py` reads a `.env` file:

```env
vertex_ai_key=YOUR_VERTEX_API_KEY
gemini_api_key=YOUR_GEMINI_DEV_API_KEY
generative_language_api_key=YOUR_GENERATIVE_LANG_KEY
cloud_text_to_speech_api_key=YOUR_TTS_API_KEY
```

Key routing:

| Feature | Primary key |
|---|---|
| Video (Veo 3.1) | `gemini_api_key` (Vertex project often lacks Veo preview access) |
| Image (Imagen 4) | `vertex_ai_key` |
| Audio (Chirp 3 HD) | `cloud_text_to_speech_api_key` |

Visit `http://localhost:5001/health` to see which keys are detected.

**The Firebase build does not use `.env`.** Users bring their own key.

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `SecurityError: Failed to construct 'Worker'` | ffmpeg.wasm worker loaded cross-origin | Fixed in `public/app.js` via `classWorkerURL` blob wrap |
| `SharedArrayBuffer is not defined` | Missing COOP/COEP headers | Deploy via Firebase Hosting or use `firebase emulators:start` (headers are in `firebase.json`) |
| `500 RESOURCE_PROJECT_INVALID` (local Flask) | Vertex project lacks Veo access | Set `gemini_api_key` in `.env`; the service routes Veo through the non-Vertex client |
| `429 RESOURCE_EXHAUSTED` | Hit Veo per-minute or per-day quota | Wait for reset or request a quota increase in AI Studio |
| `API_KEY_INVALID` | Bad or expired Gemini key | Generate a new one at https://aistudio.google.com/apikey |
| `PERMISSION_DENIED` | Key doesn't have Veo 3.1 preview access | Enable the model in AI Studio / check project allowlist |
| `Resolution 1080p requires 8 seconds` | 1080p + non-8-second duration | 1080p is hard-locked to 8s — the UI enforces this automatically |
| Black preview box, no error | Module failed to import silently | Open DevTools Console — usually an ES module import error from esm.run |

---

## Architecture Notes

### Firebase build (`public/`)

```
public/
├── index.html   # Tabbed UI (Video / Image)
├── app.js       # Module: GoogleGenAI client + ffmpeg.wasm post-processing
└── style.css    # Single stylesheet for both tabs
```

- Loads `@google/genai` as an ES module from `esm.run` (jsDelivr-backed)
- Loads `@ffmpeg/ffmpeg` and `@ffmpeg/core` lazily on first use, all scripts wrapped in same-origin blob URLs
- API key lives in `localStorage` only
- All generated video/image blobs exist only as browser `Blob` objects — downloaded to the user's device via `<a download>`, never uploaded or stored server-side

### Local Flask build

```
server.py              # Flask app on :5001
google_ai_service.py   # Veo / Imagen / TTS wrapper with dual client (Vertex + Gemini Dev API)
ffmpeg_utils.py        # ProRes 422 conversion helper
td_extension.py        # TouchDesigner extension stub
static/                # Original web UI for the Flask build
```

The Flask build has **two `genai.Client` instances**: one for Vertex (used by Imagen) and one for the standalone Gemini Dev API (used by Veo, because Vertex projects often don't have Veo preview enabled).

### ffmpeg.wasm loading order

On first MOV/4K request, the app:
1. Dynamically imports `@ffmpeg/ffmpeg@0.12.15` and `@ffmpeg/util@0.12.2` from `esm.run`
2. Fetches `worker.js`, `ffmpeg-core.js`, and `ffmpeg-core.wasm` from `unpkg.com`
3. Wraps each in a same-origin `Blob` URL (avoids cross-origin Worker restriction)
4. Calls `ffmpeg.load({ classWorkerURL, coreURL, wasmURL })`
5. Caches the instance for the rest of the session

---

## License

MIT

---

**Built by Drona.** Contributions, issues, and feedback welcome.
