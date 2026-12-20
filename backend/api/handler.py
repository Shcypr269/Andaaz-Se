import json
import os
import re
from urllib.parse import urlparse
import uuid
from datetime import datetime, timezone
from decimal import Decimal
import boto3
from boto3.dynamodb.conditions import Key
from botocore.config import Config

REGION = os.environ.get("AWS_REGION", "ap-south-1")
s3 = boto3.client("s3", region_name=REGION, config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))
sfn = boto3.client("stepfunctions")
bedrock = boto3.client("bedrock-runtime")
dynamodb = boto3.resource("dynamodb")

BUCKET = os.environ["BUCKET_NAME"]
TABLE = dynamodb.Table(os.environ["TABLE_NAME"])
STATE_MACHINE_ARN = os.environ["STATE_MACHINE_ARN"]
MODEL_ID = os.environ.get("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")


def clean_decimals(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj % 1 == 0 else float(obj)
    if isinstance(obj, list):
        return [clean_decimals(v) for v in obj]
    if isinstance(obj, dict):
        return {k: clean_decimals(v) for k, v in obj.items()}
    return obj


def to_decimal(obj):
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, list):
        return [to_decimal(v) for v in obj]
    if isinstance(obj, dict):
        return {k: to_decimal(v) for k, v in obj.items()}
    return obj


def respond(status, body):
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
        },
        "body": json.dumps(clean_decimals(body), ensure_ascii=False),
    }


def presign_get(key, expires=3600):
    if not key:
        return None
    return s3.generate_presigned_url("get_object", Params={"Bucket": BUCKET, "Key": key}, ExpiresIn=expires)


def attach_media_urls(item):
    item = clean_decimals(item)
    item["videoUrl"] = presign_get(item.get("videoKey"))
    frame_urls = {}
    for s in item.get("steps", []):
        fk = s.get("frameKey")
        if fk and fk not in frame_urls:
            frame_urls[fk] = presign_get(fk)
    for t in item.get("secretTechniques", []):
        fk = t.get("frameKey")
        if fk and fk not in frame_urls:
            frame_urls[fk] = presign_get(fk)
    item["frameUrls"] = frame_urls
    return item


def create_upload_url(body):
    recipe_id = str(uuid.uuid4())
    ext = (body.get("extension") or "mp4").lstrip(".").lower()
    if ext not in {"mp4", "mov", "webm"}:
        return respond(400, {"error": "Unsupported video format"})

    language_mode = body.get("languageMode", "mixed_hi_en")
    if language_mode not in {"mixed_hi_en", "hi", "bn"}:
        language_mode = "mixed_hi_en"

    video_key = f"uploads/{recipe_id}/source.{ext}"
    content_type = body.get("contentType") or f"video/{'quicktime' if ext == 'mov' else ext}"
    now = datetime.now(timezone.utc).isoformat()

    TABLE.put_item(Item={
        "recipeId": recipe_id,
        "status": "UPLOADING",
        "stage": "UPLOADING",
        "videoKey": video_key,
        "languageMode": language_mode,
        "title": body.get("title") or "Untitled Family Recipe",
        "authorLabel": body.get("authorLabel") or "Dadi",
        "createdAt": now,
        "updatedAt": now,
        "errorMessage": None,
    })

    upload_url = s3.generate_presigned_url(
        "put_object",
        Params={"Bucket": BUCKET, "Key": video_key, "ContentType": content_type},
        ExpiresIn=900,
    )
    return respond(200, {"recipeId": recipe_id, "uploadUrl": upload_url, "videoKey": video_key})


ALLOWED_HOSTS = ("youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "instagram.com", "www.instagram.com", "instagr.am")


def create_from_url(body):
    source_url = (body.get("url") or "").strip()
    parsed = urlparse(source_url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or host not in ALLOWED_HOSTS:
        return respond(400, {"error": "Please paste a valid YouTube or Instagram video link."})

    language_mode = body.get("languageMode", "mixed_hi_en")
    if language_mode not in {"mixed_hi_en", "hi", "bn"}:
        language_mode = "mixed_hi_en"

    recipe_id = str(uuid.uuid4())
    video_key = f"uploads/{recipe_id}/source.mp4"
    now = datetime.now(timezone.utc).isoformat()

    TABLE.put_item(Item={
        "recipeId": recipe_id,
        "status": "PROCESSING",
        "stage": "EXTRACTING",
        "videoKey": video_key,
        "sourceUrl": source_url,
        "languageMode": language_mode,
        "title": body.get("title") or "Imported Recipe",
        "authorLabel": body.get("authorLabel") or "Dadi",
        "createdAt": now,
        "updatedAt": now,
        "errorMessage": None,
    })

    sfn.start_execution(
        stateMachineArn=STATE_MACHINE_ARN,
        name=f"run-{recipe_id[:16]}-{int(datetime.now().timestamp())}",
        input=json.dumps({
            "recipeId": recipe_id,
            "videoKey": video_key,
            "sourceUrl": source_url,
            "languageMode": language_mode,
        }),
    )
    return respond(202, {"recipeId": recipe_id, "status": "PROCESSING", "stage": "EXTRACTING"})


def start_process(recipe_id):
    item = TABLE.get_item(Key={"recipeId": recipe_id}).get("Item")
    if not item:
        return respond(404, {"error": "Recipe not found"})

    now = datetime.now(timezone.utc).isoformat()
    TABLE.update_item(
        Key={"recipeId": recipe_id},
        UpdateExpression="SET #s = :s, #st = :st, updatedAt = :u, errorMessage = :e",
        ExpressionAttributeNames={"#s": "status", "#st": "stage"},
        ExpressionAttributeValues={":s": "PROCESSING", ":st": "EXTRACTING", ":u": now, ":e": None},
    )
    sfn.start_execution(
        stateMachineArn=STATE_MACHINE_ARN,
        name=f"run-{recipe_id[:16]}-{int(datetime.now().timestamp())}",
        input=json.dumps({
            "recipeId": recipe_id,
            "videoKey": item["videoKey"],
            "languageMode": item.get("languageMode", "mixed_hi_en"),
        }),
    )
    return respond(202, {"recipeId": recipe_id, "status": "PROCESSING", "stage": "EXTRACTING"})


def list_recipes():
    res = TABLE.scan(
        ProjectionExpression="recipeId, title, authorLabel, category, #s, #st, shareSlug, overallConfidence, estimatedTotalMinutes, servingsBase, updatedAt, detectedLanguages",
        ExpressionAttributeNames={"#s": "status", "#st": "stage"},
    )
    items = sorted(res.get("Items", []), key=lambda x: x.get("updatedAt", ""), reverse=True)
    return respond(200, {"recipes": items})


def get_recipe(recipe_id):
    item = TABLE.get_item(Key={"recipeId": recipe_id}).get("Item")
    if not item:
        return respond(404, {"error": "Recipe not found"})
    return respond(200, attach_media_urls(item))


def get_shared_recipe(slug):
    res = TABLE.query(
        IndexName="shareSlug-index",
        KeyConditionExpression=Key("shareSlug").eq(slug),
        Limit=1,
    )
    items = res.get("Items", [])
    if not items:
        return respond(404, {"error": "Shared recipe not found"})
    item = items[0]
    if item.get("status") != "READY":
        return respond(403, {"error": "Recipe has not been published yet"})
    return respond(200, attach_media_urls(item))


def update_recipe(recipe_id, body):
    existing = TABLE.get_item(Key={"recipeId": recipe_id}).get("Item")
    if not existing:
        return respond(404, {"error": "Recipe not found"})

    allowed = {"title", "authorLabel", "category", "servingsBase", "ingredients", "steps", "secretTechniques", "status"}
    updated = {**existing}
    for k, v in body.items():
        if k in allowed:
            updated[k] = v
    updated["updatedAt"] = datetime.now(timezone.utc).isoformat()
    if updated.get("status") not in {"REVIEW", "READY"}:
        updated["status"] = "READY"

    TABLE.put_item(Item=to_decimal(updated))
    return respond(200, attach_media_urls(updated))


def delete_s3_prefix(prefix):
    paginator = s3.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=BUCKET, Prefix=prefix):
        objs = [{"Key": o["Key"]} for o in page.get("Contents", [])]
        if objs:
            s3.delete_objects(Bucket=BUCKET, Delete={"Objects": objs})


def delete_recipe(recipe_id):
    item = TABLE.get_item(Key={"recipeId": recipe_id}).get("Item")
    if not item:
        return respond(404, {"error": "Recipe not found"})

    for prefix in (f"uploads/{recipe_id}/", f"frames/{recipe_id}/"):
        delete_s3_prefix(prefix)
    for key in (
        f"audio/{recipe_id}.mp3",
        f"transcripts/{recipe_id}.json",
        f"transcripts/{recipe_id}_raw.json",
        f"recipes/{recipe_id}.json",
    ):
        s3.delete_object(Bucket=BUCKET, Key=key)

    TABLE.delete_item(Key={"recipeId": recipe_id})
    return respond(200, {"deleted": True, "recipeId": recipe_id})


LANG_LABELS = {
    "en": "English",
    "hinglish": "Hinglish (Hindi written in English script, warm conversational tone)",
    "hi": "Hindi (Devanagari script)",
    "bn": "Bengali (Bengali script)",
}


def ask_dadi(recipe_id, body):
    question = (body.get("question") or "").strip()
    if not question:
        return respond(400, {"error": "Question is required"})
    lang = body.get("language", "hinglish")
    lang_label = LANG_LABELS.get(lang, LANG_LABELS["hinglish"])

    item = TABLE.get_item(Key={"recipeId": recipe_id}).get("Item")
    if not item:
        return respond(404, {"error": "Recipe not found"})

    transcript_segments = []
    tkey = item.get("transcriptKey")
    if tkey:
        obj = s3.get_object(Bucket=BUCKET, Key=tkey)
        transcript_segments = json.loads(obj["Body"].read()).get("segments", [])

    context_doc = {
        "title": item.get("title"),
        "ingredients": clean_decimals(item.get("ingredients", [])),
        "steps": clean_decimals(item.get("steps", [])),
        "secretTechniques": clean_decimals(item.get("secretTechniques", [])),
        "transcriptSegments": transcript_segments,
    }
    prompt = (
        "Answer ONLY from this family cooking video record and transcript. "
        "Do NOT invent measurements, times, or techniques. If it was not mentioned, say so honestly.\n"
        f"Write the answer and timestamp labels in {lang_label}.\n"
        "Return strict JSON: {\"answer\": \"string\", \"timestamps\": [{\"sec\": number, \"label\": \"string\"}], \"confidence\": \"high|medium|low\"}.\n\n"
        f"Data:\n{json.dumps(context_doc, ensure_ascii=False)}\n\nQuestion: {question}"
    )

    resp = bedrock.converse(
        modelId=MODEL_ID,
        messages=[{"role": "user", "content": [{"text": prompt}]}],
        inferenceConfig={"maxTokens": 450, "temperature": 0.1},
    )
    raw = resp["output"]["message"]["content"][0]["text"]
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip())
    start, end = cleaned.find("{"), cleaned.rfind("}")
    parsed = json.loads(cleaned[start : end + 1]) if start != -1 and end != -1 else {
        "answer": raw.strip(),
        "timestamps": [],
        "confidence": "low",
    }
    return respond(200, parsed)


def lambda_handler(event, context):
    route = event.get("routeKey", "")
    params = event.get("pathParameters") or {}
    body = json.loads(event["body"]) if event.get("body") else {}

    if route == "POST /recipes/upload-url":
        return create_upload_url(body)
    if route == "POST /recipes/from-url":
        return create_from_url(body)
    if route == "POST /recipes/{id}/process":
        return start_process(params["id"])
    if route == "GET /recipes":
        return list_recipes()
    if route == "GET /recipes/{id}":
        return get_recipe(params["id"])
    if route == "PUT /recipes/{id}":
        return update_recipe(params["id"], body)
    if route == "DELETE /recipes/{id}":
        return delete_recipe(params["id"])
    if route == "POST /recipes/{id}/ask":
        return ask_dadi(params["id"], body)
    if route == "GET /r/{shareSlug}":
        return get_shared_recipe(params["shareSlug"])

    return respond(404, {"error": f"Unknown route: {route}"})
