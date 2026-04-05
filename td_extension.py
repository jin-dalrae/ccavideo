import os
import sys
import json

# Add the script directory to path so we can import our modules
project_dir = os.path.dirname(os.path.abspath(__file__))
if project_dir not in sys.path:
    sys.path.append(project_dir)

import google_ai_service
import ffmpeg_utils

class TDSynthExtension:
    """
    TD Synth Extension for interacting with Google Generative AI within TouchDesigner.
    Includes Safety Locks and Dry-Run modes to prevent accidental credit usage.
    """
    def __init__(self, ownerComp):
        self.ownerComp = ownerComp
        self.api_key = self.ownerComp.par.ApiKey.val
        self.google_service = google_ai_service.GoogleAIService(self.api_key)
        self.ffmpeg_utils = ffmpeg_utils.FFMpegUtils()

        # Folders for generated assets
        self.assets_dir = f"{project_dir}/assets"
        os.makedirs(self.assets_dir, exist_ok=True)
        
        # Credit Safety & Management
        self.usage_log_path = f"{project_dir}/usage_history.json"

    def GenerateAudio(self):
        """Generates TTS audio. Low-to-medium credit cost."""
        if self.ownerComp.par.DryRun.val:
            self.Log("DRY RUN: Simulating audio generation (No credits used).")
            return None

        script = self.ownerComp.par.TtsScript.val
        voice = self.ownerComp.par.VoiceProfile.val
        output_path = f"{self.assets_dir}/audio_draft_{self.ownerComp.id}.wav"
        
        self.Log(f"Attempting TTS generation: {script[:20]}...")
        result = self.google_service.generate_audio_tts(script, voice_profile=voice, output_path=output_path)
        
        if result:
            self.Log(f"TTS Audio saved: {result}")
            self._UpdateOp('audio_file_in1', result)
        return result

    def ChangeVoice(self):
        """Speech-to-Speech: Changes voice profile of an existing audio file."""
        if self.ownerComp.par.DryRun.val:
            self.Log("DRY RUN: Simulating voice conversion.")
            return None

        input_path = self.ownerComp.par.InputAudio.val 
        target_voice = self.ownerComp.par.VoiceProfile.val
        output_path = f"{self.assets_dir}/voice_changed_{self.ownerComp.id}.wav"
        
        self.Log(f"Converting voice to {target_voice}...")
        result = self.google_service.change_voice_s2s(input_path, target_voice, output_path)
        
        if result:
            self.Log(f"Voice conversion complete: {result}")
            self._UpdateOp('audio_file_in1', result)
        return result

    def GenerateDraft(self):
        """Generates 720p draft video. Medium credit cost."""
        if self.ownerComp.par.DryRun.val:
            self.Log("DRY RUN: Simulating draft video generation.")
            return None

        prompt = self.ownerComp.par.VisualPrompt.val
        output_path = f"{self.assets_dir}/video_draft_{self.ownerComp.id}.mp4"
        
        self.Log(f"Generating 720p draft: {prompt[:30]}...")
        result = self.google_service.generate_video_veo(prompt, draft=True, output_path=output_path)
        
        if result:
            self.Log(f"Draft video saved: {result}")
            self._UpdateOp('movie_file_in1', result)
        return result

    def RenderFinal(self):
        """Highly expensive generator! Requires Safety Lock toggle and Confirmation."""
        # 1. Check Safety Lock
        if self.ownerComp.par.SafetyLock.val:
            self.Log("ERROR: Safety Lock is ENABLED. Disable it in the 'Render' tab to proceed with 4K.")
            return None
            
        # 2. Check Confirmation toggle
        if not self.ownerComp.par.ConfirmFinal.val:
            self.Log("WARNING: Please toggle 'Confirm Final' to ensure you are ready for a multi-credit render.")
            return None

        if self.ownerComp.par.DryRun.val:
            self.Log("DRY RUN: Simulating HIGH-CREDIT 4K render pipeline.")
            return None

        prompt = self.ownerComp.par.VisualPrompt.val
        output_mp4 = f"{self.assets_dir}/video_final_{self.ownerComp.id}.mp4"
        output_prores = f"{self.assets_dir}/video_final_{self.ownerComp.id}_prores.mov"
        
        self.Log(f"CRITICAL: Initiating HIGH-CREDIT 4K render for: {prompt[:30]}...")
        result_mp4 = self.google_service.generate_video_veo(prompt, draft=False, output_path=output_mp4)
        
        if result_mp4:
            self.Log("Final 4K render successful. Starting ProRes conversion...")
            result_prores = self.ffmpeg_utils.convert_to_prores(result_mp4, output_prores)
            if result_prores:
                self.Log(f"ProRes render complete: {result_prores}")
                self._UpdateOp('final_movie_in', result_prores)
                return result_prores
        return None

    def _UpdateOp(self, op_name, file_path):
        """Internal helper to refresh TD operators."""
        target_op = self.ownerComp.op(op_name)
        if target_op:
            target_op.par.file = file_path
            target_op.par.reload.pulse()

    def Log(self, message):
        """Utility for logging messages to the TD console and status log."""
        print(f"TD Synth | {message}")
        status_dat = self.ownerComp.op('status_log')
        if status_dat:
            status_dat.appendRow([message])

    def UpdateApiKey(self, prev=None):
        new_key = self.ownerComp.par.ApiKey.val
        self.google_service.set_api_key(new_key)
        self.Log("API Key updated.")
