import json
import os
import subprocess
import tempfile
import boto3
import numpy as np
from faster_whisper import WhisperModel

s3 = boto3.client("s3")
BUCKET = os.environ["BUCKET_NAME"]
MAX_FRAMES = 10
WHISPER_DIR = os.environ.get("WHISPER_MODEL_DIR", "/opt/whisper-model")
_MODEL = None


def get_whisper():
    global _MODEL
    if _MODEL is None:
        _MODEL = WhisperModel("base", device="cpu", compute_type="int8", download_root=WHISPER_DIR)
    return _MODEL


def probe_duration(video_path):
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        video_path,
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return round(float(out), 2)


def transcribe_audio(audio_path, language_mode):
    model = get_whisper()
    lang = None
    if language_mode == "hi":
        lang = "hi"
    elif language_mode == "bn":
        lang = "bn"

    raw_pcm = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", audio_path,
        "-f", "f32le", "-acodec", "pcm_f32le", "-ac", "1", "-ar", "16000", "-",
    ])
    audio_np = np.frombuffer(raw_pcm, dtype=np.float32)

    segs, info = model.transcribe(
        audio_np,
        language=lang,
        beam_size=1,
        vad_filter=True,
    )
    segments = []
    texts = []
    for s in segs:
        text = s.text.strip()
        if not text:
            continue
        segments.append({"startSec": round(float(s.start), 1), "endSec": round(float(s.end), 1), "text": text})
        texts.append(text)

    lang_code = f"{info.language}-IN" if info.language in {"hi", "en", "bn"} else info.language
    return segments, " ".join(texts), [lang_code]


def download_from_url(source_url, dest_path):
    cmd = [
        "yt-dlp",
        "--no-playlist",
        "--max-filesize", "150M",
        "-f", "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/b[ext=mp4]/b",
        "--merge-output-format", "mp4",
        "-o", dest_path,
        source_url,
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0 or not os.path.exists(dest_path):
        err = (res.stderr or res.stdout or "Download failed").strip().splitlines()[-1]
        raise RuntimeError(f"Could not fetch video from URL (try uploading the MP4 directly): {err[:240]}")


def lambda_handler(event, context):
    recipe_id = event["recipeId"]
    video_key = event["videoKey"]
    source_url = event.get("sourceUrl")
    language_mode = event.get("languageMode", "mixed_hi_en")

    with tempfile.TemporaryDirectory() as tmp:
        video_path = os.path.join(tmp, "input.mp4")
        audio_path = os.path.join(tmp, "audio.mp3")
        frames_dir = os.path.join(tmp, "frames")
        os.makedirs(frames_dir, exist_ok=True)

        if source_url:
            download_from_url(source_url, video_path)
            s3.upload_file(video_path, BUCKET, video_key, ExtraArgs={"ContentType": "video/mp4"})
        else:
            s3.download_file(BUCKET, video_key, video_path)
        duration_sec = probe_duration(video_path)

        subprocess.check_call([
            "ffmpeg", "-y", "-i", video_path,
            "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k",
            audio_path,
        ])
        audio_key = f"audio/{recipe_id}.mp3"
        s3.upload_file(audio_path, BUCKET, audio_key, ExtraArgs={"ContentType": "audio/mpeg"})

        segments, full_text, detected_languages = transcribe_audio(audio_path, language_mode)
        transcript_key = f"transcripts/{recipe_id}.json"
        s3.put_object(
            Bucket=BUCKET,
            Key=transcript_key,
            Body=json.dumps({
                "mode": "WHISPER",
                "detectedLanguages": detected_languages,
                "fullText": full_text,
                "segments": segments,
            }, ensure_ascii=False),
            ContentType="application/json",
        )

        frame_count = max(1, min(MAX_FRAMES, int(duration_sec // 8) or 1))
        step = duration_sec / (frame_count + 1)
        manifest = []

        for idx in range(1, frame_count + 1):
            ts = round(step * idx, 1)
            out_file = os.path.join(frames_dir, f"frame_{idx:03d}.jpg")
            subprocess.check_call([
                "ffmpeg", "-y", "-ss", str(ts), "-i", video_path,
                "-frames:v", "1", "-vf", "scale='min(640,iw)':-2", "-q:v", "5",
                out_file,
            ])
            frame_key = f"frames/{recipe_id}/frame_{idx:03d}.jpg"
            s3.upload_file(out_file, BUCKET, frame_key, ExtraArgs={"ContentType": "image/jpeg"})
            manifest.append({"frameKey": frame_key, "timestampSec": ts})

        manifest_key = f"frames/{recipe_id}/manifest.json"
        s3.put_object(
            Bucket=BUCKET,
            Key=manifest_key,
            Body=json.dumps({"durationSec": duration_sec, "frames": manifest}),
            ContentType="application/json",
        )

    return {
        "audioKey": audio_key,
        "transcriptKey": transcript_key,
        "detectedLanguages": detected_languages,
        "frameManifestKey": manifest_key,
        "durationSec": duration_sec,
        "frameCount": len(manifest),
        "segmentCount": len(segments),
    }
