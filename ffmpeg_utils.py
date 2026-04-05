import subprocess
import os

class FFMpegUtils:
    def __init__(self, ffmpeg_path="ffmpeg"):
        self.ffmpeg_path = ffmpeg_path

    def convert_to_prores(self, input_file, output_file=None):
        """Converts an input video file to ProRes 422 for smooth TouchDesigner playback."""
        if output_file is None:
            filename, _ = os.path.splitext(input_file)
            output_file = f"{filename}_prores.mov"
        
        print(f"Converting to ProRes: {input_file} -> {output_file}")
        
        # FFmpeg command for ProRes 422 conversion
        # -y : Overwrite output
        # -c:v prores_ks : ProRes encoder
        # -profile:v 2 : ProRes 422
        # -vendor apl0 : Apple Inc. vendor tag
        # -pix_fmt yuv422p10le : 10-bit 4:2:2
        command = [
            self.ffmpeg_path,
            "-y",
            "-i", input_file,
            "-c:v", "prores_ks",
            "-profile:v", "2",
            "-vendor", "apl0",
            "-pix_fmt", "yuv422p10le",
            output_file
        ]
        
        try:
            result = subprocess.run(command, capture_output=True, text=True, check=True)
            print(f"Conversion successful: {output_file}")
            return output_file
        except subprocess.CalledProcessError as e:
            print(f"Error during FFmpeg conversion: {e.stderr}")
            return None

    def multiplex_audio_video(self, video_file, audio_file, output_file):
        """Combines a video and an audio file into a single output file."""
        print(f"Multiplexing audio and video: {video_file} + {audio_file} -> {output_file}")
        
        command = [
            self.ffmpeg_path,
            "-y",
            "-i", video_file,
            "-i", audio_file,
            "-c:v", "copy",
            "-c:a", "aac",
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-shortest",
            output_file
        ]
        
        try:
            subprocess.run(command, capture_output=True, text=True, check=True)
            print(f"Multiplexing successful: {output_file}")
            return output_file
        except subprocess.CalledProcessError as e:
            print(f"Error during FFmpeg multiplexing: {e.stderr}")
            return None

if __name__ == "__main__":
    # Test (requires ffmpeg installed and a test file)
    # utils = FFMpegUtils()
    # utils.convert_to_prores("assets/video_draft.mp4")
    pass
