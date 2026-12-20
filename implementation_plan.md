# Andaaz Se — Implementation Plan & AWS Build Guide

> **Scope target:** Reliable end-to-end MVP deployable today (Dec 20). Every piece earns its place — no auth bloat, no over-engineered microservices, one clean public demo URL.

---

## 1. Architecture Flow

```mermaid
flowchart LR
  UI["React + Vite (AWS Amplify)"] -->|Presigned PUT| S3["Amazon S3 (Video, Audio, Frames, JSON)"]
  UI -->|REST API| APIGW["API Gateway"]
  APIGW --> API["API Lambdas (Upload, Status, Review, Ask Dadi)"]
  API --> DDB[("DynamoDB (Recipes + Transcripts)")]
  API -->|StartExecution| SFN["AWS Step Functions"]

  subgraph Pipeline["Async Recipe Pipeline"]
    SFN --> FF["ExtractMedia Lambda (FFmpeg Container)"]
    FF -->|Audio + 12-20 Keyframes| S3
    FF --> TR["Amazon Transcribe (hi-IN / bn-IN / en-IN)"]
    TR -->|Wait + Poll Loop| STR["AnalyzeRecipe Lambda (Strands Agents + Bedrock Multimodal)"]
    STR -->|Structured JSON + Confidence| DDB
    STR --> S3
    STR --> SNS["Amazon SNS (Recipe Ready Email)"]
  end
```

---

## 2. Single Source of Truth: Recipe JSON Schema

Keep one shared schema across Bedrock output, DynamoDB, Human Review, Ask Dadi, Scaling, and Cook-Along:

```json
{
  "recipeId": "uuid",
  "status": "UPLOADING | PROCESSING | REVIEW | READY | FAILED",
  "stage": "EXTRACTING | TRANSCRIBING | ANALYZING | DONE",
  "title": "Gajar ka Halwa (Dadi's Style)",
  "detectedLanguage": "hi-IN",
  "servingsBase": 4,
  "videoKey": "uploads/{recipeId}/source.mp4",
  "ingredients": [
    {
      "name": "Gajar (Carrots)",
      "amount": 1,
      "unit": "kg",
      "precision": "exact",
      "rawPhrase": "ek kilo laal gajar",
      "timestampSec": 12,
      "confidence": "high",
      "needsReview": false
    },
    {
      "name": "Ghee",
      "amount": null,
      "unit": "andaaz",
      "precision": "approximate",
      "rawPhrase": "thoda sa ghee",
      "scalingNote": "Use slightly more so carrots coat evenly; confirm before scaling.",
      "timestampSec": 45,
      "confidence": "medium",
      "needsReview": true
    }
  ],
  "steps": [
    {
      "order": 1,
      "instruction": "Saute grated carrots on low heat until the bright orange shifts darker.",
      "startSec": 40,
      "endSec": 75,
      "durationSec": 35,
      "timerSec": null,
      "sensoryCue": {
        "type": "color",
        "cue": "Bright orange turns deep reddish-orange; raw smell fades.",
        "quote": "jab gajar ka colour change ho jaaye"
      },
      "frameKey": "frames/{recipeId}/frame_006.jpg",
      "confidence": "high"
    }
  ],
  "secretTechniques": [
    {
      "title": "Don't rush the first bhuna",
      "tip": "Add milk only after the carrot color deepens, otherwise it tastes watery.",
      "timestampSec": 68,
      "category": "color | texture | aroma | heat"
    }
  ],
  "transcriptSegments": [
    { "startSec": 12.1, "endSec": 15.8, "text": "..." }
  ]
}
```

> **Design rule baked into the schema:** `precision: "approximate"` keeps `amount: null` instead of letting the AI invent `"2 tbsp"`. The UI uses `needsReview: true` to highlight items in amber during Human Review.

---

## 3. AWS Infrastructure Setup (Use AWS SAM)

**AWS SAM** is the fastest IaC path for Lambda + Step Functions + API GW + DynamoDB + S3 + SNS in one `template.yaml` (and judges love reproducible IaC).

### Pre-flight (10–15 min)
1. **Pick one region** where both **Amazon Transcribe** and your **Bedrock multimodal model** (e.g., Amazon Nova Pro or Claude Sonnet) are enabled (`us-east-1` is the safest default for Bedrock availability).
2. Enable model access in **Amazon Bedrock → Model access**.
3. Create an **SNS topic** and subscribe **your email** (avoid SMS sandbox delays).
4. Verify local tools: `aws cli`, `sam cli`, `docker` (for the FFmpeg Lambda image), `node` (18+), `python` (3.12).

### Core Resources in `template.yaml`
- **S3 Bucket** (`andaaz-se-media-${AWS::AccountId}`)
  - Prefixes: `uploads/`, `audio/`, `frames/`, `recipes/`
  - **CORS rule** allowing `PUT`, `GET`, `HEAD`, exposed headers `["ETag", "Content-Range", "Accept-Ranges"]`, allowed headers `["*"]` (mandatory for direct browser upload + HTML5 `<video>` timestamp seeking).
  - Optional lifecycle rule: expire raw temp audio/frames after 30 days.
- **DynamoDB Table** (`andaaz-se-recipes`)
  - Partition key: `recipeId` (`S`)
  - Billing mode: `PAY_PER_REQUEST`
- **SNS Topic** (`andaaz-se-ready`) with email subscription.
- **Step Functions State Machine** (`AndaazSePipeline`) with states:
  1. `ExtractMedia` (Lambda container with FFmpeg, 2048 MB RAM, 300s timeout)
  2. `StartTranscribe` (Lambda or direct AWS SDK integration)
  3. `WaitForTranscribe` (`Wait` 10s → `GetTranscriptionJob` → `Choice` loop until `COMPLETED` or `FAILED`)
  4. `AnalyzeRecipe` (Lambda running **Strands Agents + Bedrock Multimodal**, 1024 MB RAM, 180s timeout)
  5. `SaveAndNotify` (writes final recipe JSON to DynamoDB + S3, sets `status: REVIEW`, publishes SNS email)
  6. `MarkFailed` (`Catch` fallback setting `status: FAILED` + error message so the UI never hangs forever)

---

## 4. Backend Lambdas & API Contract (5 Routes Only)

| Method & Path | Purpose |
| :--- | :--- |
| `POST /recipes/upload-url` | Creates stub row in DynamoDB (`UPLOADING`), returns `{ recipeId, uploadUrl, videoKey }` |
| `POST /recipes/{id}/process` | Sets `PROCESSING`, calls `sfn:StartExecution` with `{ recipeId, videoKey }` |
| `GET /recipes` | Lists all recipes for the Vault (summary fields only) |
| `GET /recipes/{id}` | Returns full recipe JSON + presigned `videoUrl` + presigned `frameUrls` |
| `PUT /recipes/{id}` | Saves Human Review edits (confirmed quantities, edited tips, flips `status` to `READY`) |
| `POST /recipes/{id}/ask` | **Ask Dadi AI** — grounds answer strictly in saved recipe + `transcriptSegments`, returns `{ answer, timestamps: [{ sec, label }], confidence }` |

### Crucial Pipeline Details
- **FFmpeg container Lambda (`ExtractMedia`):**
  - Package `ffmpeg` + `ffprobe` in a thin Python/Node Docker image pushed to ECR (`sam deploy --guided` handles ECR automatically).
  - Cap demo videos to **1–3 minutes** so everything fits easily inside `/tmp` and runs in < 20s.
  - Extract **16 kHz mono MP3** for Transcribe.
  - Sample **12–20 JPEG keyframes** evenly (scaled to `max 768px` width, quality 75) and record each frame's exact `timestampSec`. This keeps Bedrock multimodal token cost low and fast.
- **Amazon Transcribe (`StartTranscribe`):**
  - Turn on `IdentifyLanguage: true` with `LanguageOptions: ["hi-IN", "en-IN", "bn-IN"]` (or pass the user's selected language hint from the upload screen for cleaner Hinglish/regional accuracy).
  - Parse `results.items` to build compact `transcriptSegments` with `{ startSec, endSec, text }`.
- **Strands Agents + Bedrock Multimodal (`AnalyzeRecipe`):**
  - Define a small Strands Agent workflow with clear responsibilities (keep it to 2–3 focused steps, not an agentic maze):
    1. **Extractor:** Correlates timestamped transcript chunks with keyframes (passing images labeled with their exact `timestampSec`).
    2. **Uncertainty & Technique Auditor:** Flags informal quantities (`"thoda sa"`, `"ek mutthi"`, `"swaad anusaar"`) as `approximate`, extracts sensory cues (`color`, `texture`, `aroma`, `heat`), and strips any hallucinated exact measurements.
    3. **Schema Validator:** Parses strict JSON and checks every step has a valid `startSec <= videoDurationSec` and `confidence` score; retries once if JSON is malformed.
- **Ask Dadi AI (`POST /recipes/{id}/ask`):**
  - System prompt: *"Answer ONLY from Dadi's transcript and recipe below. Never invent measurements or steps. If the video doesn't mention it, say so honestly. Always cite exact `timestampSec` values."*

---

## 5. Frontend Plan (React + Vite on AWS Amplify)

Keep it to **4 crisp views**:

1. **Family Recipe Vault (`/`)**
   - Clean recipe cards + status badge (`Processing` / `Needs Review` / `Ready`).
   - Upload button + **1 pre-seeded showcase recipe** so judges can test Ask Dadi & Cook-Along immediately on first click.
2. **Upload & Live Pipeline Tracker (`/upload`)**
   - Drag-and-drop video (shows clear hint: *1–3 min clip works best*), optional language selector (`Auto / Hindi / Hinglish / Bengali`), optional email for SNS alert.
   - Polls `GET /recipes/{id}` every 3s showing real Step Functions progress (`Uploading → Extracting Audio & Frames → Transcribing → Multimodal Analysis → Ready for Review`).
3. **Human Review Screen (`/recipes/:id/review`)**
   - Split screen: `<video>` player on left, editable ingredients/steps/techniques on right.
   - **Amber highlight** on every `needsReview: true` (`andaaz`) ingredient so the user can confirm/adjust before clicking **Publish to Vault**.
4. **Interactive Recipe, Cook-Along & Ask Dadi (`/recipes/:id`)**
   - **Clickable timestamp chips** on every step & technique → sets `videoRef.current.currentTime = sec; videoRef.current.play()`.
   - **Dadi's Secret Techniques** callout strip (color / texture / aroma / heat cues).
   - **Smart Quantity Scaling slider** (`1x`–`4x`): multiplies `exact` quantities only; leaves `approximate` quantities qualitative with their `scalingNote`.
   - **Ask Dadi AI panel:** chat input → shows grounded answer + clickable jump-to-video timestamp pills.
   - **Cook-Along Mode:** full-screen focused step view with large `Prev / Next / Play Dadi's Tip` buttons, countdown timer (when `timerSec` exists), and optional browser **Web Speech API** voice commands (`"next"`, `"repeat"`, `"tip"`).
   - **Language Switcher:** toggle `Original / Hinglish / English / Hindi` (keep original video narration intact).

### Deploy Frontend
Push repo to GitHub → connect **AWS Amplify Hosting** → set build command `npm run build`, output dir `dist`, and add env var `VITE_API_BASE_URL=<API Gateway Invoke URL>`.

---

## 6. Recommended Build Order (Today's Execution Plan)

| Phase | Est. Time | Deliverable |
| :--- | :--- | :--- |
| **1. Infra + Upload** | 40 min | SAM `template.yaml` deployed (S3 + CORS, DynamoDB, SNS, API GW, upload/get/list Lambdas) |
| **2. Pipeline Core** | 60 min | FFmpeg container Lambda + Step Functions (`Transcribe` poll loop + `Strands + Bedrock`) tested on **one 90s real cooking clip** |
| **3. Review + Ask Dadi** | 30 min | `PUT /recipes/{id}` + `POST /recipes/{id}/ask` grounded endpoint |
| **4. React + Vite UI** | 60 min | 4 views wired to live API (timestamp seeking, amber review, scaling, Cook-Along, Ask Dadi) |
| **5. Polish + Ship** | 25 min | Amplify deploy, 1 pre-seeded demo recipe, README with architecture diagram, **2–3 min demo video** |

---

## 7. Cut Line (If Time Gets Tight)

Keep these **100% real**: Upload → S3 → FFmpeg → Transcribe → Strands/Bedrock → DynamoDB → Review → Timestamped Recipe → Ask Dadi → Scaling.

Simplify gracefully (do **not** break the core demo for these):
- **Multilingual:** Support `hi-IN` + `en-IN` + `bn-IN` in Transcribe and translate *display text* via Bedrock rather than generating dubbed audio.
- **Voice commands:** Use browser `SpeechRecognition` with simple keyword matching (`next`, `repeat`, `tip`) + fallback big buttons.
- **Family Vault:** Single shared DynamoDB list (skip Cognito/auth unless you still have spare time at the end).

## 8. Common Gotchas to Avoid
- **S3 video won't seek:** Missing `Accept-Ranges` / `Content-Range` in S3 CORS `ExposeHeaders`.
- **Bedrock payload too large:** Never send 60 frames — cap at **12–20 resized JPEGs** (`<= 768px`).
- **Transcribe fails on Hinglish:** Try `IdentifyLanguage: true` with `hi-IN` + `en-IN`; if one clip drifts, pass explicit `LanguageCode: hi-IN`.
- **Silent Step Functions failures:** Always attach a `Catch -> MarkFailed` state so the frontend polling loop stops cleanly with an error.
- **Demo risk:** Pre-run and save **1 real family cooking video** end-to-end before recording, so judges can click it instantly without waiting 90s for Transcribe.
