import os
import time
import requests
import base64
import io
from dotenv import load_dotenv

# PIL for image processing
try:
    from PIL import Image
except ImportError:
    Image = None

# New SDK for Imagen/Veo
from google import genai
from google.genai import types


class GoogleAIService:
    def __init__(self, api_key=None, tts_key=None):
        load_dotenv()
        # Vertex AI Configuration (from Console)
        PROJECT_ID = "project-5d478d6b-693c-4aa8-906"
        LOCATION = "us-west1"

        # Prioritize vertex_ai_key, then generative_language_api_key, then gemini_api_key
        self.api_key = api_key if api_key else os.getenv("vertex_ai_key")
        is_vertex = os.getenv("vertex_ai_key") is not None

        if not self.api_key:
            self.api_key = os.getenv("generative_language_api_key")
        if not self.api_key:
            self.api_key = os.getenv("gemini_api_key")
            
        self.tts_key = tts_key if tts_key else os.getenv("cloud_text_to_speech_api_key")

        # Initialize the fresh google-genai client
        if is_vertex:
            print(f"[Client] Initializing Vertex AI Backend via API Key...")
            self.client = genai.Client(
                vertexai=True,
                api_key=self.api_key
            )
        else:
            self.client = genai.Client(api_key=self.api_key) if self.api_key else None

        # Separate non-Vertex client for Veo (Vertex project often lacks Veo access).
        # Falls back to the main client if no standalone Gemini key is set.
        veo_key = os.getenv("gemini_api_key") or os.getenv("generative_language_api_key")
        if veo_key and is_vertex:
            print(f"[Client] Initializing Gemini Dev API client for Veo...")
            self.veo_client = genai.Client(api_key=veo_key)
            self.veo_api_key = veo_key
        else:
            self.veo_client = self.client
            self.veo_api_key = self.api_key

        # Default output directory
        self.downloads_dir = os.path.expanduser("~/Downloads")

    # ── Voices ──────────────────────────────────────────────
    VOICES = {
        "Achernar": "FEMALE", "Achird": "MALE", "Algenib": "MALE",
        "Algieba": "MALE", "Alnilam": "MALE", "Aoede": "FEMALE",
        "Autonoe": "FEMALE", "Callirrhoe": "FEMALE", "Charon": "MALE",
        "Despina": "FEMALE", "Enceladus": "MALE", "Erinome": "FEMALE",
        "Fenrir": "MALE", "Gacrux": "FEMALE", "Iapetus": "MALE",
        "Kore": "FEMALE", "Laomedeia": "FEMALE", "Leda": "FEMALE",
        "Orus": "MALE", "Puck": "MALE", "Pulcherrima": "FEMALE",
        "Rasalgethi": "MALE", "Sadachbia": "MALE", "Sadaltager": "MALE",
        "Schedar": "MALE", "Sulafat": "FEMALE", "Umbriel": "MALE",
        "Vindemiatrix": "FEMALE", "Zephyr": "FEMALE", "Zubenelgenubi": "MALE",
    }

    # ── Audio (Cloud TTS Chirp 3 HD) ───────────────────────
    def generate_audio_tts(self, text, voice_profile="Zephyr", output_path=None, speaking_rate=1.0):
        """Generate speech with speed control."""
        if output_path is None:
            output_path = f"assets/audio_{int(time.time())}.wav"

        print(f"[TTS] Generating ({voice_profile}, {speaking_rate}x): {text[:50]}...")
        os.makedirs(os.path.dirname(output_path), exist_ok=True)

        chirp_name = f"en-US-Chirp3-HD-{voice_profile}"
        payload = {
            "input": {"text": text},
            "voice": {"languageCode": "en-US", "name": chirp_name},
            "audioConfig": {
                "audioEncoding": "LINEAR16", 
                "sampleRateHertz": 24000,
                "speakingRate": speaking_rate # 0.25 to 4.0
            },
        }

        try:
            url = f"https://texttospeech.googleapis.com/v1/text:synthesize?key={self.tts_key}"
            res = requests.post(url, json=payload)
            if res.status_code == 200:
                audio_content = res.json().get("audioContent")
                if audio_content:
                    with open(output_path, "wb") as f:
                        f.write(base64.b64decode(audio_content))
                    return output_path
            return None
        except Exception as e:
            print(f"[TTS] Error: {e}")
            return None

    # ── Image (Imagen 4.0) ─────────────────────────────────
    def generate_image(self, prompt, aspect_ratio="16:9", reference_images=None, 
                       model="imagen-4.0-generate-001", output_path=None):
        """Generate a cinematic image with optional references (i2i)."""
        if output_path is None:
            output_path = os.path.join(self.downloads_dir, f"tdsynth_image_{int(time.time())}.png")

        print(f"[Imagen] Generating: {prompt[:60]}...")
        os.makedirs(os.path.dirname(output_path), exist_ok=True)

        # Convert base64 references to PIL images
        refs = []
        if reference_images and Image:
            for i, b64 in enumerate(reference_images):
                try:
                    img_data = base64.b64decode(b64.split(",")[1])
                    pil_img = Image.open(io.BytesIO(img_data))
                    refs.append(pil_img)
                except: continue

        try:
            # For i2i:
            cfg_kwargs = {
                "number_of_images": 1,
                "aspect_ratio": aspect_ratio
            }
            if refs:
                cfg_kwargs["reference_images"] = refs
                
            cfg = types.GenerateImagesConfig(**cfg_kwargs)
            
            # Simple i2i implementation: reinforce prompt if empty
            input_prompt = prompt if prompt else "Describe the reference image perfectly."

            response = self.client.models.generate_images(
                model=model,
                prompt=input_prompt,
                config=cfg
            )

            if response.generated_images:
                img = response.generated_images[0].image
                content = None
                
                if hasattr(img, "image_bytes") and img.image_bytes:
                    content = img.image_bytes
                elif hasattr(img, "uri") and img.uri:
                    print(f"[Imagen] Downloading from URI: {img.uri}")
                    res = requests.get(img.uri, headers={'x-goog-api-key': self.api_key})
                    if res.status_code == 200: content = res.content
                    else: print(f"[Imagen] Download failed: {res.status_code}")
                
                if content:
                    with open(output_path, "wb") as f: f.write(content)
                    size_kb = os.path.getsize(output_path) / 1024
                    print(f"[Imagen] Saved → {output_path} ({size_kb:.0f} KB)")
                    return output_path
                return None
            return None
        except Exception as e:
            print(f"[Imagen] Error: {e}")
            return None

    # ── Video (Veo 3.1) ────────────────────────────────────
    QUALITY_RESOLUTION = {"draft": "720p", "final": "1080p"}

    def generate_video(self, prompt, style="cinematic realism", aspect_ratio="16:9",
                       duration=8, reference_images=None, quality="draft",
                       model="veo-3.1-generate-preview", output_path=None, merge_audio=None):
        """Generate video with Veo 3.1. Supports Image-to-Video and optional audio merging.

        quality: 'draft' (720p, faster/cheaper) or 'final' (1080p, higher quality).
        """
        resolution = self.QUALITY_RESOLUTION.get(quality, "720p")
        if output_path is None:
            tag = "final" if quality == "final" else "draft"
            output_path = os.path.join(self.downloads_dir, f"tdsynth_video_{tag}_{int(time.time())}.mp4")

        # Clamp duration (4–8s). Veo 3.1 1080p requires exactly 8s.
        duration = max(4, min(8, duration))
        if resolution == "1080p":
            duration = 8
        if aspect_ratio not in ["16:9", "9:16"]: aspect_ratio = "16:9"

        # Veo i2v expects a single `image` parameter (types.Image), not multiple PIL refs.
        # We take the first reference image if provided.
        veo_image = None
        if reference_images:
            try:
                b64 = reference_images[0]
                header, data = b64.split(",", 1) if "," in b64 else ("", b64)
                mime = "image/png"
                if "image/jpeg" in header or "image/jpg" in header:
                    mime = "image/jpeg"
                elif "image/webp" in header:
                    mime = "image/webp"
                veo_image = types.Image(
                    image_bytes=base64.b64decode(data),
                    mime_type=mime,
                )
            except Exception as e:
                print(f"[Veo] Reference image decode failed: {e}")
                veo_image = None

        full_prompt = f"{prompt}. Style: {style}." if prompt else f"Style: {style}."
        print(f"[Veo] Initiating ({model}, quality={quality}/{resolution}, i2v={veo_image is not None}): {prompt[:40]}...")

        try:
            cfg_kwargs = {
                "number_of_videos": 1,
                "duration_seconds": duration,
                "aspect_ratio": aspect_ratio,
                "resolution": resolution,
            }

            gen_kwargs = {
                "model": model,
                "prompt": full_prompt,
                "config": types.GenerateVideosConfig(**cfg_kwargs),
            }
            if veo_image is not None:
                gen_kwargs["image"] = veo_image

            operation = self.veo_client.models.generate_videos(**gen_kwargs)

            poll = 0
            while not operation.done:
                poll += 1
                time.sleep(15)
                operation = self.veo_client.operations.get(operation)
                print(f"[Veo] Poll #{poll} (State: {getattr(operation, 'state', '...')})")

            if operation.result and operation.result.generated_videos:
                vid = operation.result.generated_videos[0].video
                content = None
                
                if hasattr(vid, "video_bytes") and vid.video_bytes:
                    content = vid.video_bytes
                elif hasattr(vid, "uri") and vid.uri:
                    print(f"[Veo] Downloading from URI: {vid.uri}")
                    res = requests.get(vid.uri, headers={'x-goog-api-key': self.veo_api_key})
                    if res.status_code == 200: content = res.content
                    else: print(f"[Veo] Download failed: {res.status_code}")

                if content:
                    # Write temp video
                    with open(output_path, "wb") as f: f.write(content)
                    
                    # Merge Audio if requested
                    if merge_audio and os.path.exists(merge_audio):
                        import subprocess
                        print(f"[Veo] Merging audio: {merge_audio}")
                        merged_path = output_path.replace(".mp4", "_merged.mp4")
                        try:
                            cmd = [
                                "ffmpeg", "-y", "-i", output_path, "-i", merge_audio,
                                "-c:v", "copy", "-c:a", "aac", "-shortest", merged_path
                            ]
                            subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                            os.remove(output_path) # cleanup
                            output_path = merged_path
                        except Exception as fe:
                            print(f"[Veo] FFmpeg merge error: {fe}")

                    size_mb = os.path.getsize(output_path) / 1024 / 1024
                    print(f"[Veo] Saved → {output_path} ({size_mb:.1f} MB)")
                    return output_path
            return None
        except Exception as e:
            if "RESOURCE_EXHAUSTED" in str(e) or "429" in str(e):
                print(f"[Veo] Quota Error: 429 RESOURCE_EXHAUSTED. Please wait for reset.")
            else:
                print(f"[Veo] Error: {e}")
            return None
