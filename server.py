import os
import time
import traceback
from flask import Flask, request, jsonify, send_from_directory, send_file
from flask_cors import CORS
from google_ai_service import GoogleAIService

app = Flask(__name__, static_folder='static', static_url_path='/static')
CORS(app)

os.makedirs('assets', exist_ok=True)
service = GoogleAIService()

DOWNLOADS_DIR = os.path.expanduser("~/Downloads")

# ── Pages ──────────────────────────────────────────────
@app.route('/')
def index():
    return send_from_directory('static', 'index.html')

@app.route('/assets/<path:path>')
def send_asset(path):
    return send_from_directory('assets', path)

@app.route('/downloads/<path:path>')
def send_download(path):
    return send_file(os.path.join(DOWNLOADS_DIR, path))

# ── API: Voices List ──────────────────────────────────
@app.route('/voices', methods=['GET'])
def list_voices():
    return jsonify(service.VOICES)

# ── API: Audio ─────────────────────────────────────────
@app.route('/generate/audio', methods=['POST'])
def generate_audio():
    data = request.json
    text = data.get('text', '').strip()
    voice = data.get('voice', 'Zephyr')
    speaking_rate = float(data.get('speaking_rate', 1.0))

    if not text:
        return jsonify({"success": False, "error": "Text cannot be empty"}), 400

    ts = int(time.time())
    output_path = f"assets/audio_{ts}.wav"

    try:
        result = service.generate_audio_tts(text, voice_profile=voice, 
                                            output_path=output_path, 
                                            speaking_rate=speaking_rate)
        if result and os.path.exists(result):
            return jsonify({"success": True, "url": f"/assets/{os.path.basename(result)}"})
        return jsonify({"success": False, "error": "Audio generation failed"}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500

# ── API: Image (Imagen 4) ─────────────────────────────
@app.route('/generate/image', methods=['POST'])
def generate_image():
    data = request.json
    prompt = data.get('prompt', '').strip()
    aspect_ratio = data.get('aspect_ratio', '16:9')
    reference_images = data.get('reference_images', [])

    ts = int(time.time())
    output_path = os.path.join(DOWNLOADS_DIR, f"tdsynth_image_{ts}.png")

    try:
        result = service.generate_image(prompt, aspect_ratio=aspect_ratio, 
                                        output_path=output_path,
                                        reference_images=reference_images)
        if result and os.path.exists(result):
            return jsonify({"success": True, "url": f"/downloads/{os.path.basename(result)}", "path": result})
        return jsonify({"success": False, "error": "Image synthesis failed"}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500

@app.route('/generate/video', methods=['POST'])
def generate_video():
    data = request.json
    prompt = data.get('prompt', '').strip()
    style = data.get('style', 'cinematic realism')
    aspect_ratio = data.get('aspect_ratio', '16:9')
    duration = int(data.get('duration', 8))
    reference_images = data.get('reference_images', [])
    audio_url = data.get('audio_url', None)
    quality = data.get('quality', 'draft')
    if quality not in ('draft', 'final'):
        quality = 'draft'

    # Resolve audio_url to local path if present
    merge_audio_path = None
    if audio_url:
        # e.g. /assets/audio_123.wav -> assets/audio_123.wav
        clean_url = audio_url.replace('/assets/', 'assets/')
        if os.path.exists(clean_url):
            merge_audio_path = clean_url

    ts = int(time.time())
    output_path = os.path.join(DOWNLOADS_DIR, f"tdsynth_video_{quality}_{ts}.mp4")

    try:
        result = service.generate_video(
            prompt, style=style, aspect_ratio=aspect_ratio,
            duration=duration, output_path=output_path,
            reference_images=reference_images,
            merge_audio=merge_audio_path,
            quality=quality,
        )
        if result and os.path.exists(result):
            filename = os.path.basename(result)
            size_mb = os.path.getsize(result) / 1024 / 1024
            return jsonify({
                "success": True,
                "url": f"/downloads/{filename}",
                "path": result,
                "size_mb": round(size_mb, 1),
                "quality": quality,
            })
        return jsonify({"success": False, "error": "Video synthesis failed"}), 500
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": str(e)}), 500

# ── Health ─────────────────────────────────────────────
@app.route('/health', methods=['GET'])
def health():
    return jsonify({
        "status": "ok",
        "vertex_key": os.getenv("vertex_ai_key") is not None,
        "generative_key": os.getenv("generative_language_api_key") is not None,
        "gemini_key": os.getenv("gemini_api_key") is not None,
        "tts_key": os.getenv("cloud_text_to_speech_api_key") is not None,
    })

if __name__ == '__main__':
    print("🚀 TD Synth Web Lab starting on http://localhost:5001")
    app.run(host='0.0.0.0', port=5001, debug=True)
