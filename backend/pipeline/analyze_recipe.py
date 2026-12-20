import json
import os
import re
from datetime import datetime, timezone
from decimal import Decimal
import boto3
from strands import Agent
from strands.models import BedrockModel

s3 = boto3.client("s3")
dynamodb = boto3.resource("dynamodb")
sns = boto3.client("sns")
bedrock = boto3.client("bedrock-runtime")

BUCKET = os.environ["BUCKET_NAME"]
TABLE = dynamodb.Table(os.environ["TABLE_NAME"])
MODEL_ID = os.environ.get("BEDROCK_MODEL_ID", "amazon.nova-lite-v1:0")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")

SYSTEM_PROMPT = """You are Andaaz Se, a careful culinary archivist turning a family cooking video into a structured recipe JSON.

Hard rules:
1. Return ONLY valid JSON matching the requested schema. No markdown fences, no prose.
2. NEVER invent exact ingredient amounts or cooking times. If the speaker says informal quantities ("thoda sa", "ek mutthi", "swaad anusaar"), set amount=null, unit="andaaz", precision="approximate", needsReview=true, and add a qualitative scalingNote.
3. sourceClipDurationSec is the video segment length (endSec - startSec). timerSec MUST be null unless a cooking duration is explicitly stated in speech.
4. Every secretTechnique MUST include sourceType:
   - "EXPLICIT_SPEECH" when the speaker directly says it (include exact evidenceQuote).
   - "VISUAL_OBSERVATION" when a sampled frame visibly shows it (include matching frameKey).
   - "AI_INFERENCE" when interpreted beyond direct evidence (always set needsReview=true).
5. Keep timestamps within [0, sourceClipDurationSec]."""


def to_decimal(obj):
    if isinstance(obj, float):
        return Decimal(str(obj))
    if isinstance(obj, list):
        return [to_decimal(v) for v in obj]
    if isinstance(obj, dict):
        return {k: to_decimal(v) for k, v in obj.items()}
    return obj


def extract_json(text):
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1:
        raise ValueError("Model response did not contain JSON object")
    return json.loads(cleaned[start : end + 1])


def slugify(title, recipe_id):
    base = re.sub(r"[^a-z0-9]+", "-", (title or "family-recipe").lower()).strip("-")[:36]
    return f"{base or 'recipe'}-{recipe_id[:6]}"


def load_frames(manifest_key):
    manifest = json.loads(s3.get_object(Bucket=BUCKET, Key=manifest_key)["Body"].read())
    loaded = []
    for entry in manifest.get("frames", [])[:10]:
        img_bytes = s3.get_object(Bucket=BUCKET, Key=entry["frameKey"])["Body"].read()
        loaded.append({
            "frameKey": entry["frameKey"],
            "timestampSec": entry["timestampSec"],
            "bytes": img_bytes,
        })
    return loaded


def validate_recipe(recipe, max_sec):
    recipe.setdefault("ingredients", [])
    recipe.setdefault("steps", [])
    recipe.setdefault("secretTechniques", [])
    recipe.setdefault("servingsBase", 4)

    for ing in recipe["ingredients"]:
        if ing.get("amount") in ("", "null", "None"):
            ing["amount"] = None
        if ing.get("amount") is None and ing.get("precision") == "exact":
            ing["precision"] = "approximate"
        if ing.get("precision") == "approximate":
            ing["needsReview"] = True
        ing.setdefault("confidence", "medium")
        ing.setdefault("needsReview", ing["confidence"] == "low" or ing["amount"] is None)

    for i, step in enumerate(recipe["steps"], start=1):
        step["order"] = i
        s = max(0.0, min(float(step.get("startSec", 0)), max_sec))
        e = max(s, min(float(step.get("endSec", max_sec)), max_sec))
        step["startSec"] = round(s, 1)
        step["endSec"] = round(e, 1)
        step["sourceClipDurationSec"] = round(e - s, 1)
        if step.get("timerSec") is not None and float(step["timerSec"]) <= 0:
            step["timerSec"] = None
        step.setdefault("confidence", "medium")

    valid_sources = {"EXPLICIT_SPEECH", "VISUAL_OBSERVATION", "AI_INFERENCE"}
    for tech in recipe["secretTechniques"]:
        if tech.get("sourceType") not in valid_sources:
            tech["sourceType"] = "AI_INFERENCE"
        if tech["sourceType"] == "AI_INFERENCE":
            tech["needsReview"] = True
        tech["timestampSec"] = round(max(0.0, min(float(tech.get("timestampSec", 0)), max_sec)), 1)
        tech.setdefault("confidence", "medium")
        tech.setdefault("needsReview", tech["confidence"] == "low")

    return recipe


def build_prompt_blocks(transcript, frames, max_sec):
    schema_hint = {
        "title": "string",
        "authorLabel": "Dadi",
        "category": "Traditional",
        "servingsBase": 4,
        "estimatedTotalMinutes": None,
        "overallConfidence": "high | medium | low",
        "ingredients": [
            {
                "name": "string",
                "amount": "number or null",
                "unit": "string",
                "precision": "exact | approximate",
                "rawPhrase": "string",
                "scalingNote": "string or null",
                "timestampSec": 0,
                "confidence": "high | medium | low",
                "needsReview": False,
            }
        ],
        "steps": [
            {
                "order": 1,
                "instruction": "string",
                "startSec": 0,
                "endSec": 10,
                "sourceClipDurationSec": 10,
                "timerSec": None,
                "sensoryCue": {"type": "color | texture | aroma | heat", "cue": "string", "quote": "string"},
                "frameKey": "string or null",
                "confidence": "high | medium | low",
            }
        ],
        "secretTechniques": [
            {
                "title": "string",
                "tip": "string",
                "sourceType": "EXPLICIT_SPEECH | VISUAL_OBSERVATION | AI_INFERENCE",
                "evidenceQuote": "string or null",
                "timestampSec": 0,
                "frameKey": "string or null",
                "confidence": "high | medium | low",
                "needsReview": False,
            }
        ],
    }

    blocks = [
        {
            "text": (
                f"Video length: {max_sec}s.\n"
                f"Timestamped transcript segments:\n{json.dumps(transcript.get('segments', []), ensure_ascii=False)}\n\n"
                "Keep JSON compact (minified, concise phrasing; max 12 ingredients, 10 steps, 5 secretTechniques). "
                "IMPORTANT FOR QUANTITIES — DO NOT LEAVE SPOKEN OR ON-SCREEN AMOUNTS BLANK:\n"
                "1) Read ALL text overlays inside the sampled video frames (captions showing quantities like '1/2 cup milk' or '1 tbsp ghee'). Prefer exact on-screen text when present (precision='exact', needsReview=false).\n"
                "2) Convert spoken quantity idioms to numeric amounts: "
                "'a tablespoon'/'ek chammach' -> amount=1, unit='tbsp', precision='exact'; "
                "'about half a cup'/'aadha cup' -> amount=0.5, unit='cup', precision='approximate'; "
                "'a tiny teaspoon'/'quarter teaspoon' -> amount=0.25, unit='tsp', precision='approximate'; "
                "'3-4 cups' -> amount=3.5, unit='cups', precision='approximate'; "
                "'a pinch'/'ek chutki' -> amount=1, unit='pinch', precision='approximate'. "
                "KEEP amount=null and unit='andaaz' ONLY when no quantity/spoon/cup hint is given at all (e.g. 'chopped pistachio', 'thoda sa ghee').\n"
                f"Extract the recipe into this exact JSON schema:\n{json.dumps(schema_hint)}"
            )
        }
    ]
    for f in frames:
        blocks.append({"text": f"Frame {f['frameKey']} at {f['timestampSec']}s:"})
        blocks.append({"image": {"format": "jpeg", "source": {"bytes": f["bytes"]}}})
    return blocks


def run_strands_pipeline(transcript, frames, max_sec):
    model = BedrockModel(model_id=MODEL_ID, max_tokens=4096, temperature=0.1)
    extractor = Agent(model=model, system_prompt=SYSTEM_PROMPT)
    blocks = build_prompt_blocks(transcript, frames, max_sec)
    try:
        raw = str(extractor(blocks))
    except Exception as exc:
        if "MaxTokensReachedException" not in type(exc).__name__:
            raise
        tight_model = BedrockModel(model_id=MODEL_ID, max_tokens=4096, temperature=0.0)
        tight = Agent(model=tight_model, system_prompt=SYSTEM_PROMPT)
        raw = str(tight(blocks + [{"text": "Be very concise so the full JSON finishes well under 2500 tokens. Max 10 ingredients, 8 steps, 4 tips."}]))

    try:
        parsed = extract_json(raw)
    except Exception:
        repair = Agent(model=model, system_prompt=SYSTEM_PROMPT)
        parsed = extract_json(str(repair(f"Fix this into valid JSON matching the schema only:\n{raw}")))

    return validate_recipe(parsed, max_sec)


def run_video_direct_pipeline(video_key, frames, max_sec):
    schema_hint = {
        "title": "Actual dish name only (e.g. Gajar Ka Halwa)",
        "authorLabel": "Dadi",
        "category": "Traditional",
        "servingsBase": 4,
        "estimatedTotalMinutes": None,
        "overallConfidence": "medium",
        "ingredients": [
            {
                "name": "string",
                "amount": "number if clearly visible as on-screen text, else null",
                "unit": "string if visible, else andaaz",
                "precision": "exact | approximate",
                "rawPhrase": "on-screen text label if visible, else null",
                "scalingNote": "short cue if approximate",
                "timestampSec": "exact second in video when first shown/added (do NOT leave all as 0)",
                "confidence": "high | medium | low",
                "needsReview": True,
            }
        ],
        "steps": [
            {
                "order": 1,
                "instruction": "string",
                "startSec": "number",
                "endSec": "number",
                "sourceClipDurationSec": "number",
                "timerSec": "number in seconds if explicitly shown on screen, else null",
                "sensoryCue": {"type": "color | texture | aroma | heat", "cue": "string", "quote": None},
                "frameKey": "matching frameKey or null",
                "confidence": "medium",
            }
        ],
        "secretTechniques": [
            {
                "title": "string",
                "tip": "string",
                "sourceType": "VISUAL_OBSERVATION | AI_INFERENCE",
                "evidenceQuote": None,
                "timestampSec": "number",
                "frameKey": "matching frameKey or null",
                "confidence": "medium",
                "needsReview": True,
            }
        ],
    }

    ext = (video_key.rsplit(".", 1)[-1] or "mp4").lower()
    if ext == "mov":
        fmt = "mov"
    elif ext == "webm":
        fmt = "webm"
    else:
        fmt = "mp4"

    frame_notes = ", ".join([f"{f['frameKey']}@{f['timestampSec']}s" for f in frames])
    prompt = (
        f"Analyze this cooking video ({max_sec}s total duration). "
        "Note: No audio speech transcript is available, so rely on the video visuals and ANY on-screen text overlays.\n"
        "Rules:\n"
        "- title MUST be the actual dish name (e.g. 'Gajar Ka Halwa'), NEVER a YouTube channel name, creator name, or intro.\n"
        "- For EACH ingredient, set timestampSec to the REAL second in the video where it first appears or is added (spread across the video; do NOT default everything to 0).\n"
        "- If an exact quantity is shown in on-screen text (e.g. '1 kg carrots', '500 ml milk'), extract amount, unit, precision='exact', rawPhrase=that visible text, needsReview=false. Otherwise keep amount=null, unit='andaaz', precision='approximate', needsReview=true.\n"
        f"- Spread step startSec/endSec realistically across 0 to {max_sec}s matching the actual video timeline.\n"
        "- Include 2-4 practical secretTechniques using sourceType='VISUAL_OBSERVATION' (for what is visibly shown) or 'AI_INFERENCE' (for interpreted tips). Keep evidenceQuote=null unless text is literally shown on screen.\n"
        "- Keep timerSec=null unless a duration is clearly shown on screen.\n"
        f"Available sampled frame keys for reference: {frame_notes}.\n"
        f"Keep concise (max 8 ingredients, 8 steps, 4 tips). Return ONLY valid JSON matching:\n{json.dumps(schema_hint)}"
    )

    resp = bedrock.converse(
        modelId=MODEL_ID,
        system=[{"text": SYSTEM_PROMPT}],
        messages=[{
            "role": "user",
            "content": [
                {"video": {"format": fmt, "source": {"s3Location": {"uri": f"s3://{BUCKET}/{video_key}"}}}},
                {"text": prompt},
            ],
        }],
        inferenceConfig={"maxTokens": 3500, "temperature": 0.1},
    )
    raw = resp["output"]["message"]["content"][0]["text"]
    try:
        parsed = extract_json(raw)
    except Exception:
        repair = bedrock.converse(
            modelId=MODEL_ID,
            system=[{"text": "Return ONLY valid, syntactically correct JSON. Fix any missing commas, unescaped quotes, or truncation."}],
            messages=[{"role": "user", "content": [{"text": f"Fix this into valid JSON:\n{raw}"}]}],
            inferenceConfig={"maxTokens": 3500, "temperature": 0.0},
        )
        parsed = extract_json(repair["output"]["message"]["content"][0]["text"])
    return validate_recipe(parsed, max_sec)


def lambda_handler(event, context):
    recipe_id = event["recipeId"]
    transcript_key = event["transcriptKey"]
    frame_manifest_key = event["frameManifestKey"]
    max_sec = float(event.get("sourceClipDurationSec", 120))
    detected_languages = event.get("detectedLanguages") or ["hi-IN"]

    transcript = json.loads(s3.get_object(Bucket=BUCKET, Key=transcript_key)["Body"].read())
    frames = load_frames(frame_manifest_key)
    if transcript.get("mode") == "BEDROCK_VIDEO_DIRECT" or not transcript.get("segments"):
        recipe = run_video_direct_pipeline(event["videoKey"], frames, max_sec)
        analysis_mode = "BEDROCK_VIDEO_DIRECT"
    else:
        recipe = run_strands_pipeline(transcript, frames, max_sec)
        analysis_mode = "TRANSCRIBE_MULTIMODAL"

    now = datetime.now(timezone.utc).isoformat()
    share_slug = slugify(recipe.get("title"), recipe_id)
    recipe_key = f"recipes/{recipe_id}.json"

    final_doc = {
        "recipeId": recipe_id,
        "shareSlug": share_slug,
        "status": "REVIEW",
        "stage": "DONE",
        "videoKey": event["videoKey"],
        "transcriptKey": transcript_key,
        "frameManifestKey": frame_manifest_key,
        "detectedLanguages": detected_languages,
        "languageMode": event.get("languageMode", "mixed_hi_en"),
        "sourceClipDurationSec": max_sec,
        "analysisMode": analysis_mode,
        "updatedAt": now,
        "errorMessage": None,
        **recipe,
    }

    s3.put_object(
        Bucket=BUCKET,
        Key=recipe_key,
        Body=json.dumps(final_doc, ensure_ascii=False),
        ContentType="application/json",
    )
    TABLE.put_item(Item=to_decimal(final_doc))

    if SNS_TOPIC_ARN:
        sns.publish(
            TopicArn=SNS_TOPIC_ARN,
            Subject=f"Andaaz Se ready for review: {final_doc.get('title', 'New Recipe')}",
            Message=f"Recipe {recipe_id} finished processing and is ready for human review.",
        )

    return {"recipeId": recipe_id, "shareSlug": share_slug, "status": "REVIEW"}
