// ── TD Synth Web Lab: Frontend Logic ──

let referenceImages = [null, null, null];
let budget = 294.00;

// ── IMAGE (Imagen 4.0) ──────────────────────────────────

async function generateImage() {
    const prompt = document.getElementById('image-prompt').value.trim();
    const aspectRatio = document.getElementById('image-aspect').value;
    
    // Check if we have prompt OR at least one image
    const hasImages = referenceImages.some(img => img !== null);
    if (!prompt && !hasImages) return showLog("⚠ Image prompt or reference image required.");

    showLog(`🖼 Imagen 4.0: "${prompt.substring(0, 40) || 'Image-to-Image'}..."`);
    updateStatus("Generating", "neon-blue");
    setLoading('btn-image', true);

    try {
        const res = await fetch('/generate/image', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ 
                prompt, 
                aspect_ratio: aspectRatio,
                reference_images: referenceImages.filter(img => img !== null)
            })
        });
        const data = await res.json();

        if (data.success) {
            showLog(`✅ Image saved → ${data.path}`);
            displayImage(data.url);
            updateBudget(0.04); // Estimated cost
            updateStatus("Ready", "accent-color");
        } else {
            showLog(`❌ Image failed: ${data.error}`);
            updateStatus("Error", "neon-pink");
        }
    } catch (err) {
        showLog(`❌ Network error: ${err.message}`);
        updateStatus("Error", "neon-pink");
    } finally {
        setLoading('btn-image', false);
    }
}

// ── VIDEO (Veo 3.1) ──────────────────────────────────

// Stage timeline (cumulative seconds). Tuned to typical Veo 3.1 wall-clock (~60-180s).
const VIDEO_STAGES = [
    { at:   0, label: "Initializing Veo 3.1",  sub: "Stage 1 / 5" },
    { at:   5, label: "Uploading prompt",      sub: "Stage 2 / 5" },
    { at:  15, label: "Queued in render farm", sub: "Stage 3 / 5" },
    { at:  30, label: "Synthesizing frames",   sub: "Stage 4 / 5" },
    { at: 110, label: "Finalizing video",      sub: "Stage 5 / 5" },
];

let videoStageTimer = null;

function startVideoStage(quality = 'draft') {
    const box = document.getElementById('video-preview');
    const tierLabel = quality === 'final' ? 'FINAL · 1080p' : 'DRAFT · 720p';
    box.innerHTML = `
        <div class="video-stage" id="video-stage-overlay">
            <div class="stage-ring"></div>
            <div class="stage-label" id="stage-label">Initializing Veo 3.1</div>
            <div class="stage-sub" id="stage-sub">Stage 1 / 5 · ${tierLabel}</div>
            <div class="stage-bar"><div class="stage-bar-fill"></div></div>
            <div class="stage-timer" id="stage-timer">00:00</div>
            <div class="stage-dots" id="stage-dots">
                ${VIDEO_STAGES.map(() => '<span></span>').join('')}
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

        // Find current stage
        let idx = 0;
        for (let i = 0; i < VIDEO_STAGES.length; i++) {
            if (elapsed >= VIDEO_STAGES[i].at) idx = i;
        }
        const labelEl = document.getElementById('stage-label');
        const subEl = document.getElementById('stage-sub');
        if (labelEl && labelEl.textContent !== VIDEO_STAGES[idx].label) {
            labelEl.style.opacity = '0';
            setTimeout(() => {
                labelEl.textContent = VIDEO_STAGES[idx].label;
                const tier = document.getElementById('video-preview').dataset.tier || '';
                subEl.textContent = `${VIDEO_STAGES[idx].sub}${tier ? ' · ' + tier : ''}`;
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

function finishVideoStage(finalLabel) {
    if (videoStageTimer) {
        clearInterval(videoStageTimer);
        videoStageTimer = null;
    }
    const labelEl = document.getElementById('stage-label');
    if (labelEl && finalLabel) labelEl.textContent = finalLabel;
    const dots = document.querySelectorAll('#stage-dots span');
    dots.forEach(d => { d.classList.remove('active'); d.classList.add('done'); });
}

let lastDraftParams = null;  // snapshot of the last successful draft so Final reuses it exactly

async function generateVideo(quality = 'draft') {
    // For Final: require a prior draft, Safety Lock OFF, and reuse the draft's params.
    let payload;
    if (quality === 'final') {
        if (safetyLocked) {
            showLog("🔒 Safety Lock is ON. Disable it to render final.");
            return;
        }
        if (!lastDraftParams) {
            showLog("⚠ Generate a draft first, then render final.");
            return;
        }
        payload = { ...lastDraftParams, quality: 'final' };
        showLog(`🎞 Final render (1080p): reusing draft params...`);
    } else {
        const prompt = document.getElementById('video-prompt').value.trim();
        const style = document.getElementById('video-style').value;
        const aspectRatio = document.getElementById('video-aspect').value;
        const duration = parseInt(document.getElementById('video-duration').value);
        const syncAudio = document.getElementById('sync-audio')?.checked;

        const hasImages = referenceImages.some(img => img !== null);
        if (!prompt && !hasImages) return showLog("⚠ Video prompt or reference image required.");

        payload = {
            prompt, style, aspect_ratio: aspectRatio, duration,
            reference_images: referenceImages.filter(img => img !== null),
            quality: 'draft',
        };
        if (syncAudio && lastAudioUrl) {
            payload.audio_url = lastAudioUrl;
            showLog("🔊 Syncing with last generated audio...");
        }
        showLog(`🎬 Veo 3.1 Draft (720p): "${prompt.substring(0, 40) || 'Image-to-Video'}..."`);
    }

    showLog(`⏳ Video generation takes 1–3 minutes. Please wait...`);
    updateStatus(quality === 'final' ? "Rendering Final" : "Generating Draft", "neon-purple");
    const btnId = quality === 'final' ? 'btn-video-final' : 'btn-video';
    setLoading(btnId, true);
    // Also disable the other button during render to prevent double-runs
    const otherBtn = document.getElementById(quality === 'final' ? 'btn-video' : 'btn-video-final');
    if (otherBtn) otherBtn.disabled = true;
    startVideoStage(quality);

    try {
        const res = await fetch('/generate/video', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.success) {
            finishVideoStage("Complete");
            const tag = data.quality === 'final' ? 'FINAL 1080p' : 'DRAFT 720p';
            showLog(`✅ ${tag} saved → ~/Downloads (${data.size_mb} MB)`);
            displayVideo(data.url);
            updateBudget(quality === 'final' ? 1.50 : 0.50);
            updateStatus("Ready", "accent-color");

            if (quality === 'draft') {
                // Cache draft params so Final reuses them exactly
                lastDraftParams = { ...payload };
                delete lastDraftParams.quality;
                updateFinalButtonState();
            }
        } else {
            finishVideoStage("Failed");
            showLog(`❌ Video failed: ${data.error}`);
            updateStatus("Error", "neon-pink");
        }
    } catch (err) {
        finishVideoStage("Failed");
        showLog(`❌ Network error: ${err.message}`);
        updateStatus("Error", "neon-pink");
    } finally {
        setLoading(btnId, false);
        updateFinalButtonState();
        document.getElementById('btn-video').disabled = false;
    }
}

function updateFinalButtonState() {
    const btn = document.getElementById('btn-video-final');
    if (!btn) return;
    const label = btn.querySelector('.btn-label');
    const ready = lastDraftParams && !safetyLocked;
    btn.disabled = !ready;
    if (!lastDraftParams) {
        label.textContent = "🔒 Render Final (1080p) — draft first";
    } else if (safetyLocked) {
        label.textContent = "🔒 Render Final (1080p) — unlock safety";
    } else {
        label.textContent = "⚡ Render Final (1080p)";
    }
}

// ── AUDIO (Vocal) ────────────────────────────────────

async function generateAudio() {
    const text = document.getElementById('tts-text').value.trim();
    const voice = document.getElementById('voice-profile').value;
    const speed = document.getElementById('tts-speed').value;

    if (!text) return showLog("⚠ Script text cannot be empty.");

    showLog(`🎙 TTS (${voice}, ${speed}x): "${text.substring(0, 40)}..."`);
    updateStatus("Generating", "neon-purple");
    setLoading('btn-audio', true);

    try {
        const res = await fetch('/generate/audio', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ text, voice, speaking_rate: speed })
        });
        const data = await res.json();

        if (data.success) {
            showLog("✅ Audio synthesized.");
            displayAudio(data.url);
            updateBudget(0.01);
            updateStatus("Ready", "accent-color");
        } else {
            showLog(`❌ Audio failed: ${data.error}`);
            updateStatus("Error", "neon-pink");
        }
    } catch (err) {
        showLog(`❌ Network error: ${err.message}`);
        updateStatus("Error", "neon-pink");
    } finally {
        setLoading('btn-audio', false);
    }
}

async function playVoiceSample() {
    const voice = document.getElementById('voice-profile').value;
    showLog(`🔈 Playing sample for ${voice}...`);
    
    try {
        const res = await fetch('/generate/audio', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ text: `Hello, I am ${voice}. How can I help you synthesize today?`, voice })
        });
        const data = await res.json();
        if (data.success) {
            const audio = new Audio(data.url);
            audio.play();
        }
    } catch (err) {
        showLog("❌ Sample failed.");
    }
}

// ── Reference Image Handling ─────────────────────────

let activeSlot = 1;
function triggerUpload(slotId) {
    activeSlot = slotId;
    document.getElementById('file-input').click();
}

document.getElementById('file-input').onchange = (e) => {
    const file = e.target.files[0];
    if (file) loadFile(file, activeSlot);
};

function handlePaste(e, slotId) {
    const items = (e.clipboardData || e.originalEvent.clipboardData).items;
    for (const item of items) {
        if (item.type.indexOf("image") !== -1) {
            const file = item.getAsFile();
            loadFile(file, slotId);
        }
    }
}

function loadFile(file, slotId) {
    const reader = new FileReader();
    reader.onload = (e) => {
        const base64 = e.target.result;
        referenceImages[slotId - 1] = base64;
        const slot = document.getElementById(`slot-${slotId}`);
        slot.innerHTML = `<img src="${base64}">`;
        slot.classList.add('active');
        showLog(`📷 Image loaded into Slot ${slotId}.`);
    };
    reader.readAsDataURL(file);
}

// ── Utilities ────────────────────────────────────────

const START_BUDGET = 294.00;
function updateBudget(cost) {
    let spent = parseFloat(localStorage.getItem('tdsynth_spent') || '0');
    spent += cost;
    localStorage.setItem('tdsynth_spent', spent.toString());
    
    const current = START_BUDGET - spent;
    document.getElementById('budget-display').innerText = `$${current.toFixed(2)}`;
}

function initBudget() {
    const spent = parseFloat(localStorage.getItem('tdsynth_spent') || '0');
    const current = START_BUDGET - spent;
    document.getElementById('budget-display').innerText = `$${current.toFixed(2)}`;
}

function displayImage(url) {
    const c = document.getElementById('image-preview');
    c.innerHTML = `<img src="${url}" alt="Generated" class="fade-in">`;
}

function displayVideo(url) {
    const c = document.getElementById('video-preview');
    c.innerHTML = `<video controls autoplay muted loop class="fade-in"><source src="${url}" type="video/mp4"></video>`;
}

function displayAudio(url) {
    const c = document.getElementById('audio-preview');
    c.innerHTML = `<audio controls class="fade-in" style="width:90%"><source src="${url}" type="audio/wav"></audio>`;
}

function showLog(message) {
    const el = document.getElementById('log-content');
    const t = new Date().toLocaleTimeString('en-US', { hour12: false });
    el.innerHTML += `\n[${t}] ${message}`;
    document.querySelector('.console-log').scrollTop = 99999;
}

function updateStatus(text, colorVar) {
    const s = document.getElementById('global-status');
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

// ── Safety Lock ──────────────────────────────────────

let safetyLocked = true;
function toggleSafetyLock(e) {
    safetyLocked = !safetyLocked;
    const btn = e.target.closest('.btn');
    btn.innerText = safetyLocked ? "🔒 Safety Lock: ON" : "🔓 Safety Lock: OFF";
    btn.style.color = safetyLocked ? "#aaa" : "#ff00ea";
    showLog(safetyLocked ? "🔒 Safety Lock engaged." : "⚠ Safety Lock OFF. Final render enabled.");
    updateFinalButtonState();
}

// ── Runtime ──────────────────────────────────────────

document.getElementById('tts-speed').oninput = (e) => {
    document.getElementById('speed-val').innerText = `${e.target.value}x`;
};

(async function init() {
    initBudget();
    updateFinalButtonState();
    try {
        const h = await (await fetch('/health')).json();
        if (h.vertex_key) showLog("🔑 Vertex AI key active (Enterprise tier).");
        else if (h.generative_key) showLog("🔑 Generative Language key active.");
        else if (h.gemini_key) showLog("🔑 Gemini key active.");
        
        if (h.tts_key) showLog("🔑 Cloud TTS key detected (Chirp 3 HD).");
        
        const voices = await (await fetch('/voices')).json();
        const select = document.getElementById('voice-profile');
        select.innerHTML = '';
        for (const [name, gender] of Object.entries(voices)) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = `${name} (${gender === 'FEMALE' ? '♀' : '♂'})`;
            select.appendChild(opt);
        }
    } catch { showLog("⚠ Initialization error."); }
})();
