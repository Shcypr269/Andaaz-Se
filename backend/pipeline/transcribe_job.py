import json
import os
import urllib.request
import boto3
from botocore.exceptions import ClientError

transcribe = boto3.client("transcribe")
s3 = boto3.client("s3")
BUCKET = os.environ["BUCKET_NAME"]


def write_direct_video_fallback(recipe_id, mode, error_msg):
    transcript_key = f"transcripts/{recipe_id}.json"
    detected = ["hi-IN", "en-IN"] if mode == "mixed_hi_en" else ["hi-IN" if mode == "hi" else "bn-IN"]
    s3.put_object(
        Bucket=BUCKET,
        Key=transcript_key,
        Body=json.dumps({
            "mode": "BEDROCK_VIDEO_DIRECT",
            "detectedLanguages": detected,
            "fullText": "",
            "segments": [],
            "note": f"Amazon Transcribe unavailable in this AWS account: {error_msg}",
        }, ensure_ascii=False),
        ContentType="application/json",
    )
    return {
        "jobName": "skipped-transcribe-scp",
        "status": "COMPLETED",
        "transcriptKey": transcript_key,
        "detectedLanguages": detected,
    }


def load_whisper_transcript(recipe_id):
    transcript_key = f"transcripts/{recipe_id}.json"
    try:
        payload = json.loads(s3.get_object(Bucket=BUCKET, Key=transcript_key)["Body"].read())
    except ClientError:
        return None
    if payload.get("mode") == "WHISPER" and payload.get("segments"):
        return {
            "jobName": "whisper-local",
            "status": "COMPLETED",
            "transcriptKey": transcript_key,
            "detectedLanguages": payload.get("detectedLanguages", ["hi-IN"]),
        }
    return None


def start_job(event):
    recipe_id = event["recipeId"]
    whisper_ready = load_whisper_transcript(recipe_id)
    if whisper_ready:
        return whisper_ready

    audio_key = event["audioKey"]
    mode = event.get("languageMode", "mixed_hi_en")
    job_name = f"andaaz-{recipe_id[:16]}"
    raw_output_key = f"transcripts/{recipe_id}_raw.json"

    kwargs = {
        "TranscriptionJobName": job_name,
        "Media": {"MediaFileUri": f"s3://{BUCKET}/{audio_key}"},
        "MediaFormat": "mp3",
        "OutputBucketName": BUCKET,
        "OutputKey": raw_output_key,
    }

    if mode == "hi":
        kwargs["LanguageCode"] = "hi-IN"
    elif mode == "bn":
        kwargs["LanguageCode"] = "bn-IN"
    else:
        kwargs["IdentifyMultipleLanguages"] = True
        kwargs["LanguageOptions"] = ["hi-IN", "en-IN"]

    try:
        transcribe.start_transcription_job(**kwargs)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "AccessDeniedException":
            return write_direct_video_fallback(recipe_id, mode, str(exc))
        raise
    return {"jobName": job_name, "status": "IN_PROGRESS"}


def build_segments(payload):
    items = payload.get("results", {}).get("items", [])
    segments = []
    bucket = []
    start_sec = None
    end_sec = 0.0

    for item in items:
        alts = item.get("alternatives") or []
        token = alts[0].get("content", "") if alts else ""
        if item.get("type") == "pronunciation":
            s = float(item["start_time"])
            e = float(item["end_time"])
            if start_sec is None:
                start_sec = s
            end_sec = e
            bucket.append(token)
            if len(bucket) >= 18:
                segments.append({"startSec": round(start_sec, 1), "endSec": round(end_sec, 1), "text": " ".join(bucket)})
                bucket, start_sec = [], None
        elif bucket and token:
            bucket[-1] += token
            if token in {".", "?", "!", "।"}:
                segments.append({"startSec": round(start_sec, 1), "endSec": round(end_sec, 1), "text": " ".join(bucket)})
                bucket, start_sec = [], None

    if bucket and start_sec is not None:
        segments.append({"startSec": round(start_sec, 1), "endSec": round(end_sec, 1), "text": " ".join(bucket)})

    detected = []
    for entry in payload.get("results", {}).get("language_identification", []) or []:
        code = entry.get("code")
        if code and code not in detected:
            detected.append(code)
    if not detected and payload.get("results", {}).get("language_code"):
        detected.append(payload["results"]["language_code"])

    return segments, detected


def check_job(event):
    recipe_id = event["recipeId"]
    job_name = event["jobName"]
    if job_name in ("skipped-transcribe-scp", "whisper-local"):
        transcript_key = f"transcripts/{recipe_id}.json"
        payload = json.loads(s3.get_object(Bucket=BUCKET, Key=transcript_key)["Body"].read())
        return {
            "jobName": job_name,
            "status": "COMPLETED",
            "transcriptKey": transcript_key,
            "detectedLanguages": payload.get("detectedLanguages", ["hi-IN"]),
        }
    resp = transcribe.get_transcription_job(TranscriptionJobName=job_name)
    job = resp["TranscriptionJob"]
    status = job["TranscriptionJobStatus"]

    if status != "COMPLETED":
        return {"jobName": job_name, "status": status}

    raw_key = f"transcripts/{recipe_id}_raw.json"
    try:
        raw_obj = s3.get_object(Bucket=BUCKET, Key=raw_key)
        payload = json.loads(raw_obj["Body"].read())
    except s3.exceptions.NoSuchKey:
        uri = job["Transcript"]["TranscriptFileUri"]
        with urllib.request.urlopen(uri) as r:
            payload = json.loads(r.read())

    segments, detected = build_segments(payload)
    if not detected and job.get("LanguageCode"):
        detected = [job["LanguageCode"]]

    transcript_key = f"transcripts/{recipe_id}.json"
    full_text = payload.get("results", {}).get("transcripts", [{}])[0].get("transcript", "")
    s3.put_object(
        Bucket=BUCKET,
        Key=transcript_key,
        Body=json.dumps({"detectedLanguages": detected, "fullText": full_text, "segments": segments}, ensure_ascii=False),
        ContentType="application/json",
    )

    return {
        "jobName": job_name,
        "status": "COMPLETED",
        "transcriptKey": transcript_key,
        "detectedLanguages": detected,
    }


def lambda_handler(event, context):
    action = event.get("action")
    if action == "start":
        return start_job(event)
    if action == "check":
        return check_job(event)
    raise ValueError(f"Unsupported action: {action}")
