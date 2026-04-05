// CCA Video - BYOK Veo 3.1 + Imagen 4 frontend-only lab.
// Runs entirely in the browser using the user's own Gemini API key.
// Post-processing (MOV remux, 4K upscale) uses ffmpeg.wasm loaded lazily.

import { GoogleGenAI } from "https://esm.run/@google/genai@latest";

// ── Config ───────────────────────────────────────────────────
const VIDEO_STAGES = [
    { at:   0, label: "Initializing Veo 3.1",  sub: "Stage 1 / 5" },
    { at:   5, label: "Uploading prompt",      sub: "Stage 2 / 5" },
    { at:  15, label: "Queued in render farm", sub: "Stage 3 / 5" },
    { at:  30, label: "Synthesizing frames",   sub: "Stage 4 / 5" },
    { at: 110, label: "Finalizing video",      sub: "Stage 5 / 5" },
];

const COST_PER_SECOND = { "720p": 0.40, "1080p": 0.75 };

// ── State ────────────────────────────────────────────────────
let videoReferenceImage = null;   // { base64, mimeType, dataUrl }
let videoStageTimer = null;
let ffmpegInstance = null;

// Cached assets for post-processing
let currentVideo = null;          // { blob, resolution, aspectRatio, format, duration, isEnhanced }
let currentVideoBlobUrl = null;
let lastEnhancedBlobUrl = null;

// ── API key (localStorage) ──────────────────────────────────
const KEY_STORAGE = "cca_gemini_key";
function loadKey() {
    const stored = localStorage.getItem(KEY_STORAGE);
    if (stored) document.getElementById('api-key').value = stored;
}
function saveKey() {
    const v = document.getElementById('api-key').value.trim();
    if (v) localStorage.setItem(KEY_STORAGE, v);
    else localStorage.removeItem(KEY_STORAGE);
}
function getKey() {
    return document.getElementById('api-key').value.trim();
}

document.getElementById('api-key').addEventListener('input', saveKey);
document.getElementById('toggle-key').addEventListener('click', () => {
    const input = document.getElementById('api-key');
    input.type = input.type === 'password' ? 'text' : 'password';
});
document.getElementById('clear-key').addEventListener('click', () => {
    document.getElementById('api-key').value = '';
    localStorage.removeItem(KEY_STORAGE);
    log("🗑 API key cleared.");
});

// ── Tab switcher ─────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-content').forEach(c => {
            c.style.display = c.dataset.tab === target ? '' : 'none';
        });
    });
});

// ── Video reference image upload ────────────────────────────
document.getElementById('video-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) loadVideoReference(file);
});
document.addEventListener('paste', (e) => {
    // Only handle paste if video tab is active
    const activeTab = document.querySelector('.tab-btn.active')?.dataset.tab;
    if (activeTab !== 'video') return;
    const cd = e.clipboardData;
    if (!cd || !cd.items) return;
    for (const item of cd.items) {
        if (item.type.indexOf('image') !== -1) {
            loadVideoReference(item.getAsFile());
            break;
        }
    }
});

function loadVideoReference(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
        const dataUrl = e.target.result;
        const [header, data] = dataUrl.split(',');
        const mimeMatch = header.match(/data:(.*?);/);
        videoReferenceImage = {
            base64: data,
            mimeType: mimeMatch ? mimeMatch[1] : 'image/png',
            dataUrl,
        };
        const slot = document.getElementById('video-slot');
        slot.innerHTML = `<img src="${dataUrl}"><button class="slot-clear" title="Remove">×</button>`;
        slot.classList.add('active');
        slot.querySelector('.slot-clear').addEventListener('click', (ev) => {
            ev.stopPropagation();
            clearVideoReference();
        });
        log(`📷 Reference image loaded (${videoReferenceImage.mimeType}).`);
    };
    reader.readAsDataURL(file);
}

function clearVideoReference() {
    videoReferenceImage = null;
    const slot = document.getElementById('video-slot');
    slot.classList.remove('active');
    slot.innerHTML = `<span class="slot-plus">+</span><span class="slot-label">Click or paste</span>`;
    log("📷 Reference cleared.");
}

// ── Cost estimate updater ────────────────────────────────────
function updateVideoCost() {
    const res = document.getElementById('video-resolution').value;
    const perSec = COST_PER_SECOND[res] || 0.75;
    const total = (perSec * 8).toFixed(2);
    document.getElementById('video-cost').innerText =
        `💰 ~$${total} (${res} × 8s). Paid via your Gemini key.`;
}
document.getElementById('video-resolution').addEventListener('change', updateVideoCost);

// ── Stage overlay (shared for generation + enhancement) ─────
function startStage(tierLabel, targetId, stages = VIDEO_STAGES) {
    const box = document.getElementById(targetId);
    box.innerHTML = `
        <div class="video-stage">
            <div class="stage-ring"></div>
            <div class="stage-label" id="stage-label">${stages[0].label}</div>
            <div class="stage-sub" id="stage-sub">${stages[0].sub} · ${tierLabel}</div>
            <div class="stage-bar"><div class="stage-bar-fill"></div></div>
            <div class="stage-timer" id="stage-timer">00:00</div>
            <div class="stage-dots" id="stage-dots">
                ${stages.map(() => '<span></span>').join('')}
            </div>
        </div>
    `;
    box.dataset.tier = tierLabel;

    const started = Date.now();
    const tick = () => {
        const elapsed = Math.floor((Date.now() - started) / 1000);
        const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const ss = String(elapsed % 60).padStart(2, '0');
        const timerEl = document.getElementById('stage-timer');
        if (timerEl) timerEl.textContent = `${mm}:${ss}`;

        let idx = 0;
        for (let i = 0; i < stages.length; i++) {
            if (elapsed >= stages[i].at) idx = i;
        }
        const labelEl = document.getElementById('stage-label');
        const subEl = document.getElementById('stage-sub');
        if (labelEl && labelEl.textContent !== stages[idx].label) {
            labelEl.style.opacity = '0';
            setTimeout(() => {
                labelEl.textContent = stages[idx].label;
                subEl.textContent = `${stages[idx].sub} · ${tierLabel}`;
                labelEl.style.opacity = '1';
            }, 180);
        }
        const dots = document.querySelectorAll('#stage-dots span');
        dots.forEach((d, i) => {
            d.classList.remove('active', 'done');
            if (i < idx) d.classList.add('done');
            else if (i === idx) d.classList.add('active');
        });
    };
    tick();
    videoStageTimer = setInterval(tick, 1000);
}

function updateStageLabel(label, sub) {
    const labelEl = document.getElementById('stage-label');
    const subEl = document.getElementById('stage-sub');
    if (labelEl) labelEl.textContent = label;
    if (subEl && sub) subEl.textContent = sub;
}

function finishStage(finalLabel) {
    if (videoStageTimer) { clearInterval(videoStageTimer); videoStageTimer = null; }
    const labelEl = document.getElementById('stage-label');
    if (labelEl && finalLabel) labelEl.textContent = finalLabel;
    document.querySelectorAll('#stage-dots span').forEach(d => {
        d.classList.remove('active');
        d.classList.add('done');
    });
}

// ── ffmpeg.wasm lazy loader ──────────────────────────────────
async function getFFmpeg() {
    if (ffmpegInstance) return ffmpegInstance;

    updateStageLabel("Loading ffmpeg runtime", "One-time ~30 MB download");
    const { FFmpeg } = await import("https://esm.run/@ffmpeg/ffmpeg@0.12.15");
    const util = await import("https://esm.run/@ffmpeg/util@0.12.2");

    const ffmpeg = new FFmpeg();
    ffmpeg.on('log', ({ message }) => console.log('[ffmpeg]', message));

    // ffmpeg.wasm 0.12+ spawns a Worker from its own package URL. Browsers block
    // cross-origin Worker script URLs, so we fetch the worker script and wrap it
    // in a same-origin blob URL. Same trick for the core JS and wasm binary.
    const ffmpegPkg = 'https://unpkg.com/@ffmpeg/ffmpeg@0.12.15/dist/esm';
    const coreBase = 'https://unpkg.com/@ffmpeg/core@0.12.10/dist/umd';
    await ffmpeg.load({
        classWorkerURL: await util.toBlobURL(`${ffmpegPkg}/worker.js`, 'text/javascript'),
        coreURL: await util.toBlobURL(`${coreBase}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await util.toBlobURL(`${coreBase}/ffmpeg-core.wasm`, 'application/wasm'),
    });

    ffmpegInstance = { ffmpeg, util };
    return ffmpegInstance;
}

async function remuxToMov(mp4Blob) {
    const { ffmpeg, util } = await getFFmpeg();
    updateStageLabel("Remuxing to MOV", "Container swap");
    await ffmpeg.writeFile('in.mp4', await util.fetchFile(mp4Blob));
    await ffmpeg.exec(['-i', 'in.mp4', '-c', 'copy', '-f', 'mov', 'out.mov']);
    const data = await ffmpeg.readFile('out.mov');
    await ffmpeg.deleteFile('in.mp4').catch(() => {});
    await ffmpeg.deleteFile('out.mov').catch(() => {});
    return new Blob([data.buffer], { type: 'video/quicktime' });
}

async function upscaleTo4k(srcBlob, aspectRatio, outputFormat) {
    const { ffmpeg, util } = await getFFmpeg();
    updateStageLabel("Upscaling to 4K", "Lanczos filter (2-4 min)");
    const [w, h] = aspectRatio === '9:16' ? [2160, 3840] : [3840, 2160];
    const outName = outputFormat === 'mov' ? 'out.mov' : 'out.mp4';
    const outMime = outputFormat === 'mov' ? 'video/quicktime' : 'video/mp4';
    const fmtArgs = outputFormat === 'mov' ? ['-f', 'mov'] : [];

    await ffmpeg.writeFile('in.mp4', await util.fetchFile(srcBlob));
    await ffmpeg.exec([
        '-i', 'in.mp4',
        '-vf', `scale=${w}:${h}:flags=lanczos`,
        '-c:v', 'libx264',
        '-preset', 'fast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'copy',
        ...fmtArgs,
        outName,
    ]);
    const data = await ffmpeg.readFile(outName);
    await ffmpeg.deleteFile('in.mp4').catch(() => {});
    await ffmpeg.deleteFile(outName).catch(() => {});
    return new Blob([data.buffer], { type: outMime });
}

// ── Video generation ─────────────────────────────────────────
window.generateVideo = async function() {
    const apiKey = getKey();
    if (!apiKey) {
        log("⚠ Please enter your Gemini API key (top right).");
        document.getElementById('api-key').focus();
        return;
    }

    const prompt = document.getElementById('video-prompt').value.trim();
    const style = document.getElementById('video-style').value;
    const aspectRatio = document.getElementById('video-aspect').value;
    const resolution = document.getElementById('video-resolution').value;
    const format = document.getElementById('video-format').value;
    const duration = 8;

    if (!prompt && !videoReferenceImage) {
        log("⚠ Enter a prompt or add a reference image.");
        return;
    }

    const fullPrompt = prompt ? `${prompt}. Style: ${style}.` : `Style: ${style}.`;
    const tierLabel = `${resolution.toUpperCase()} · ${format.toUpperCase()}`;

    log(`🎬 Veo 3.1 (${resolution}, ${format}): "${prompt.substring(0, 50) || 'Image-to-Video'}..."`);
    log(`⏳ Generation takes 1-3 minutes. Please wait...`);
    setStatus('video-status', 'Generating', 'neon-purple');
    setLoading('btn-video', true);
    hideVideoActions();
    startStage(tierLabel, 'video-preview');

    try {
        const ai = new GoogleGenAI({ apiKey });

        const genRequest = {
            model: "veo-3.1-generate-preview",
            prompt: fullPrompt,
            config: {
                numberOfVideos: 1,
                durationSeconds: duration,
                aspectRatio,
                resolution,
            },
        };

        if (videoReferenceImage) {
            genRequest.image = {
                imageBytes: videoReferenceImage.base64,
                mimeType: videoReferenceImage.mimeType,
            };
        }

        let operation = await ai.models.generateVideos(genRequest);

        let pollCount = 0;
        while (!operation.done) {
            await new Promise(r => setTimeout(r, 15000));
            pollCount++;
            operation = await ai.operations.getVideosOperation({ operation });
            console.log(`[Veo] Poll #${pollCount}`, operation.done ? 'done' : 'running');
        }

        const genVideos = operation.response?.generatedVideos
            || operation.result?.generatedVideos
            || [];
        if (!genVideos.length) {
            throw new Error("No video returned from Veo (check quota or prompt safety filters).");
        }

        const vid = genVideos[0].video;
        let blob;

        if (vid.videoBytes) {
            const bytes = Uint8Array.from(atob(vid.videoBytes), c => c.charCodeAt(0));
            blob = new Blob([bytes], { type: 'video/mp4' });
        } else if (vid.uri) {
            updateStageLabel("Downloading video", "From Google");
            const sep = vid.uri.includes('?') ? '&' : '?';
            const res = await fetch(vid.uri + sep + 'key=' + encodeURIComponent(apiKey));
            if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
            blob = await res.blob();
        } else {
            throw new Error("Unexpected video format in Veo response.");
        }

        // Remux to MOV if requested (still raw Veo resolution)
        if (format === 'mov') {
            blob = await remuxToMov(blob);
        }

        // Cache for later enhancement
        currentVideo = {
            blob,
            resolution,
            aspectRatio,
            format,
            duration,
            isEnhanced: false,
        };

        if (currentVideoBlobUrl) URL.revokeObjectURL(currentVideoBlobUrl);
        currentVideoBlobUrl = URL.createObjectURL(blob);
        displayVideo(currentVideoBlobUrl);
        showVideoActions(currentVideo, false);

        const sizeMb = (blob.size / 1024 / 1024).toFixed(1);
        finishStage("Complete");
        log(`✅ Video ready (${sizeMb} MB). Review it, then Enhance to 4K if you like it.`);
        setStatus('video-status', 'Ready', 'accent-color');

    } catch (err) {
        finishStage("Failed");
        handleError(err);
        setStatus('video-status', 'Error', 'neon-pink');
    } finally {
        setLoading('btn-video', false);
    }
};

// ── Enhance existing video to 4K ─────────────────────────────
window.enhanceTo4K = async function() {
    if (!currentVideo) {
        log("⚠ Generate a video first.");
        return;
    }
    if (currentVideo.isEnhanced) {
        log("ℹ Video is already 4K.");
        return;
    }

    log(`✨ Enhancing to 4K (${currentVideo.aspectRatio}, ${currentVideo.format.toUpperCase()})...`);
    setStatus('video-status', 'Enhancing', 'neon-pink');
    setLoading('btn-video-enhance', true);
    // Use a short custom stage list for upscale
    const UPSCALE_STAGES = [
        { at:  0, label: "Loading runtime",    sub: "Prep" },
        { at:  5, label: "Decoding source",    sub: "Step 1 / 3" },
        { at: 15, label: "Upscaling frames",   sub: "Step 2 / 3" },
        { at: 90, label: "Encoding H.264",     sub: "Step 3 / 3" },
    ];
    startStage('4K · ' + currentVideo.format.toUpperCase(), 'video-preview', UPSCALE_STAGES);

    try {
        const enhancedBlob = await upscaleTo4k(currentVideo.blob, currentVideo.aspectRatio, currentVideo.format);

        const enhanced = {
            blob: enhancedBlob,
            resolution: '4k',
            aspectRatio: currentVideo.aspectRatio,
            format: currentVideo.format,
            duration: currentVideo.duration,
            isEnhanced: true,
        };

        if (lastEnhancedBlobUrl) URL.revokeObjectURL(lastEnhancedBlobUrl);
        lastEnhancedBlobUrl = URL.createObjectURL(enhancedBlob);
        displayVideo(lastEnhancedBlobUrl);

        // Keep the draft in currentVideo so user can still download it;
        // pass the enhanced blob to the action row as the "active" download.
        showVideoActions(enhanced, true);

        const sizeMb = (enhancedBlob.size / 1024 / 1024).toFixed(1);
        finishStage("4K Complete");
        log(`✨ 4K enhancement done (${sizeMb} MB).`);
        setStatus('video-status', 'Ready', 'accent-color');
    } catch (err) {
        finishStage("Upscale failed");
        handleError(err);
        setStatus('video-status', 'Error', 'neon-pink');
        // Restore the draft view
        if (currentVideoBlobUrl) displayVideo(currentVideoBlobUrl);
        showVideoActions(currentVideo, false);
    } finally {
        setLoading('btn-video-enhance', false);
    }
};

// ── Video action row (download + enhance button) ────────────
function showVideoActions(videoInfo, hideEnhance) {
    const row = document.getElementById('video-action-row');
    const title = document.getElementById('video-meta-title');
    const sub = document.getElementById('video-meta-sub');
    const dlBtn = document.getElementById('btn-video-download');
    const enhanceBtn = document.getElementById('btn-video-enhance');

    title.textContent = `Veo 3.1 · ${videoInfo.resolution.toUpperCase()} · ${videoInfo.duration}s`;
    sub.textContent = `${(videoInfo.blob.size / 1024 / 1024).toFixed(1)} MB · ${videoInfo.format.toUpperCase()}`;
    row.style.display = 'flex';

    dlBtn.onclick = () => {
        const url = videoInfo.isEnhanced ? lastEnhancedBlobUrl : currentVideoBlobUrl;
        const a = document.createElement('a');
        a.href = url;
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        a.download = `cca_video_${videoInfo.resolution}_${ts}.${videoInfo.format}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        log(`💾 Saved: ${a.download}`);
    };

    enhanceBtn.onclick = window.enhanceTo4K;
    enhanceBtn.style.display = hideEnhance ? 'none' : '';
    enhanceBtn.disabled = false;
}

function hideVideoActions() {
    document.getElementById('video-action-row').style.display = 'none';
}

function displayVideo(url) {
    const c = document.getElementById('video-preview');
    c.innerHTML = `<video controls autoplay muted loop class="fade-in"><source src="${url}"></video>`;
}

// ── Image generation (Imagen 4) ──────────────────────────────
let imageBlobUrls = [];

window.generateImage = async function() {
    const apiKey = getKey();
    if (!apiKey) {
        log("⚠ Please enter your Gemini API key (top right).");
        document.getElementById('api-key').focus();
        return;
    }

    const prompt = document.getElementById('image-prompt').value.trim();
    const aspectRatio = document.getElementById('image-aspect').value;
    const count = parseInt(document.getElementById('image-count').value);

    if (!prompt) {
        log("⚠ Enter a prompt.");
        return;
    }

    log(`🖼 Imagen 4 (${count}× ${aspectRatio}): "${prompt.substring(0, 50)}..."`);
    setStatus('image-status', 'Generating', 'neon-blue');
    setLoading('btn-image', true);

    // Show a lightweight loader in the preview box
    document.getElementById('image-preview').innerHTML = `
        <div class="video-stage">
            <div class="stage-ring"></div>
            <div class="stage-label">Generating images</div>
            <div class="stage-sub">Imagen 4 · ${count} × ${aspectRatio}</div>
            <div class="stage-bar"><div class="stage-bar-fill"></div></div>
        </div>
    `;

    try {
        const ai = new GoogleGenAI({ apiKey });
        const response = await ai.models.generateImages({
            model: "imagen-4.0-generate-001",
            prompt,
            config: {
                numberOfImages: count,
                aspectRatio,
            },
        });

        const imgs = response.generatedImages || [];
        if (!imgs.length) {
            throw new Error("No images returned (check safety filters or quota).");
        }

        // Revoke previous blob URLs
        imageBlobUrls.forEach(u => URL.revokeObjectURL(u));
        imageBlobUrls = [];

        const container = document.getElementById('image-preview');
        container.innerHTML = `<div class="image-grid count-${imgs.length}"></div>`;
        const grid = container.querySelector('.image-grid');

        for (let i = 0; i < imgs.length; i++) {
            const img = imgs[i].image;
            let blob;
            if (img.imageBytes) {
                const bytes = Uint8Array.from(atob(img.imageBytes), c => c.charCodeAt(0));
                blob = new Blob([bytes], { type: img.mimeType || 'image/png' });
            } else if (img.uri) {
                const sep = img.uri.includes('?') ? '&' : '?';
                const res = await fetch(img.uri + sep + 'key=' + encodeURIComponent(apiKey));
                if (!res.ok) throw new Error(`Image download failed: HTTP ${res.status}`);
                blob = await res.blob();
            } else {
                continue;
            }
            const blobUrl = URL.createObjectURL(blob);
            imageBlobUrls.push(blobUrl);

            const cell = document.createElement('div');
            cell.className = 'image-cell';
            cell.innerHTML = `
                <img src="${blobUrl}" alt="Generated ${i + 1}">
                <button class="image-dl-btn">⬇ Download</button>
            `;
            cell.querySelector('.image-dl-btn').addEventListener('click', () => {
                const a = document.createElement('a');
                a.href = blobUrl;
                const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
                const ext = (img.mimeType || 'image/png').split('/')[1];
                a.download = `cca_image_${aspectRatio.replace(':', 'x')}_${i + 1}_${ts}.${ext}`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                log(`💾 Saved: ${a.download}`);
            });
            grid.appendChild(cell);
        }

        log(`✅ Generated ${imgs.length} image${imgs.length > 1 ? 's' : ''}.`);
        setStatus('image-status', 'Ready', 'accent-color');
    } catch (err) {
        handleError(err);
        setStatus('image-status', 'Error', 'neon-pink');
        document.getElementById('image-preview').innerHTML = `
            <div class="placeholder-text">
                <div class="placeholder-title" style="color: var(--danger);">Failed</div>
                <div class="placeholder-sub">See console log below</div>
            </div>
        `;
    } finally {
        setLoading('btn-image', false);
    }
};

// ── Shared utilities ─────────────────────────────────────────
function handleError(err) {
    console.error(err);
    let msg = err.message || String(err);
    if (msg.includes('API_KEY_INVALID') || msg.includes('API key not valid')) {
        msg = "Invalid API key. Get one at aistudio.google.com/apikey.";
    } else if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        msg = "Quota exceeded. Wait or request a quota increase in AI Studio.";
    } else if (msg.includes('PERMISSION_DENIED')) {
        msg = "Permission denied. Your key may not have access to this model.";
    } else if (msg.includes('SharedArrayBuffer')) {
        msg = "Browser needs COOP/COEP headers for ffmpeg. Deploy via Firebase Hosting (firebase.json is pre-configured).";
    }
    log(`❌ ${msg}`);
}

function log(message) {
    const el = document.getElementById('log-content');
    const t = new Date().toLocaleTimeString('en-US', { hour12: false });
    el.innerHTML += `\n[${t}] ${message}`;
    document.querySelector('.console-log').scrollTop = 99999;
}

function setStatus(id, text, colorVar) {
    const s = document.getElementById(id);
    if (!s) return;
    s.innerText = text;
    s.style.borderColor = `var(--${colorVar})`;
    s.style.color = `var(--${colorVar})`;
}

function setLoading(id, on) {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.classList.toggle('loading', on);
    btn.disabled = on;
}

// ── Init ─────────────────────────────────────────────────────
loadKey();
updateVideoCost();
if (getKey()) {
    log("🔑 API key loaded from local storage.");
} else {
    log("⚠ No API key set. Paste one above to begin.");
}
