# Andaaz Se

**Preserve Dadi's Recipes, Forever.**

A multimodal AI-powered family recipe preservation platform built for **WeMakeDevs × AWS Winter Hacks**. Upload a short family cooking video and **Andaaz Se** extracts structured ingredients, clickable video timestamps, sensory cooking cues (*"jab gajar ka colour dark ho jaaye"*), and uncertainty-aware *"andaaz"* measurements — without inventing fake spoons or cooking timers.

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite (Amplify / Local)"] -->|Regional S3 PUT| S3["Amazon S3 (Video, Audio, Frames, Transcripts)"]
  UI -->|HTTP API| APIGW["API Gateway (8 routes)"]
  APIGW --> API["ApiFunction Lambda"]
  API --> DDB[("DynamoDB + shareSlug GSI")]
  API -->|StartExecution| SFN["AWS Step Functions"]

  subgraph Pipeline["Async Multimodal Pipeline"]
    SFN --> EX["ExtractMedia Lambda (FFmpeg + faster-whisper base, 488 MB ECR)"]
    EX -->|Audio + Keyframes + Whisper Transcript| S3
    EX --> TR["TranscribeFunction (Reuses Whisper / Falls back to Transcribe)"]
    TR --> AN["AnalyzeRecipe Lambda (Strands Agents + Bedrock Nova Lite)"]
    AN -->|Structured JSON + Provenance| DDB
    AN --> S3
  end
```

### Engineering Highlights
- **Real speech + visual grounding under SCP constraints:** When Amazon Transcribe was explicitly denied by the sandbox AWS Organization SCP, `ExtractMediaFunction` runs open-source **`faster-whisper` (`base` multilingual, `int8` CPU)** directly alongside FFmpeg inside a single **488.1 MB compressed ECR image** (under the 500 MB Free Tier limit). On unrestricted accounts, Amazon Transcribe (`hi-IN`, `en-IN`, `bn-IN`) runs automatically.
- **Anti-hallucination design:**
  - Informal quantities (`"thoda sa"`, `"ek mutthi"`) stay `precision: "approximate"`, `amount: null`, `needsReview: true`.
  - Every `secretTechnique` carries evidence provenance: `EXPLICIT_SPEECH`, `VISUAL_OBSERVATION`, or `AI_INFERENCE`.
  - `sourceClipDurationSec` tracks clip length separately from cooking time; Cook-Along timers auto-start **only** when `timerSec !== null`.
- **Clean AWS limits:** Step Functions passes only IDs and S3 keys (`< 256 KiB`), full transcripts live in S3 (keeping DynamoDB `< 400 KB`), and S3 uses regional `ap-south-1` presigned `s3v4` URLs so browser uploads and `<video>` seeking work with zero CORS redirects.

---

## Deployed Backend (`ap-south-1`)

- **API Gateway (`HttpApi`):** `https://n57eecm750.execute-api.ap-south-1.amazonaws.com`
- **Routes:** `POST /recipes/upload-url`, `POST /recipes/{id}/process`, `GET /recipes`, `GET /recipes/{id}`, `PUT /recipes/{id}`, `DELETE /recipes/{id}`, `POST /recipes/{id}/ask`, `GET /r/{shareSlug}`
- **Model:** `apac.amazon.nova-lite-v1:0` (Bedrock + Strands Agents, `max_tokens: 4096`)

---

## Run Locally

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Create `frontend/.env` to connect the live AWS backend:

```env
VITE_API_BASE_URL=https://n57eecm750.execute-api.ap-south-1.amazonaws.com
```

Without `VITE_API_BASE_URL`, the app cleanly loads sample recipes so every screen can be previewed offline.

---

## Deploy Backend (AWS SAM)

```powershell
cd backend
sam build --use-container
sam deploy --no-confirm-changeset
```

Set a **\$5 AWS Billing Budget alert** before running Bedrock workloads.
