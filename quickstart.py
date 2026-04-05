import os
from dotenv import load_dotenv
from google_ai_service import GoogleAIService

# Load the API key from .env file
load_dotenv()
api_key = os.getenv("gemini_api_key")

if not api_key:
    print("ERROR: gemini_api_key not found in .env file.")
    exit()

def run_sample_pipeline():
    print("🚀 Starting TD Synth Quickstart Generation...")
    
    # Initialize the service with the loaded API key
    service = GoogleAIService(api_key)
    
    # 1. Generate Voice (TTS) - Low-tier credit cost
    audio_text = "This is a cinematic audio script generated with Gemini and TD Synth. Ready for final rendering."
    print("\n--- Generating Audio ---")
    audio_path = service.generate_audio_tts(
        text=audio_text,
        voice_profile="Zephyr", 
        emotion="enthusiastic", 
        output_path="assets/hd_voice_sample.wav"
    )
    if audio_path:
        print(f"✅ Audio generated successfully at: {audio_path}")

    # 2. Generate Cinematic Image (Nano Banana 2) - Low-tier credit cost
    print("\n--- Generating Cinematic Image ---")
    image_prompt = "A futuristic cyberpunk DJ booth in a rainy neon city, anamorphic lens, realistic lighting"
    image_path = service.generate_image_nano(
        prompt=image_prompt, 
        output_path="assets/cinematic_reference.png"
    )
    if image_path:
        print(f"✅ Cinematic image generated at: {image_path}")

    # 3. Generate Draft Video (Veo) - Medium-tier credit cost
    print("\n--- Generating 720p Draft Video ---")
    video_prompt = "A high-altitude drone shot of a futuristic neon city during rain"
    video_path = service.generate_video_veo(
        prompt=video_prompt,
        style="cyberpunk",
        aspect_ratio="16:9",
        resolution="720p",
        output_path="assets/draft_video_sample.mp4"
    )
    if video_path:
        print(f"✅ Draft video generated successfully at: {video_path}")
    
    print("\n🎉 Quickstart Pipeline Complete!")
    print("Files are available in the 'assets/' directory.")
    print("Check 'usage_history.json' for historical tracking.")

if __name__ == "__main__":
    # WARNING: This script will consume credits if not in dry-run mode.
    # Currently, it calls the service logic directly to perform a sample generation.
    run_sample_pipeline()
