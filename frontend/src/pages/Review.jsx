import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Play } from "lucide-react";
import { getRecipe, saveRecipe } from "../api";
import VideoCard from "../components/VideoCard";
import { formatTime, provenanceMeta } from "../utils";

export default function Review() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [recipe, setRecipe] = useState(null);
  const [seekTo, setSeekTo] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [saving, setSaving] = useState(false);

  const jumpTo = (sec) => {
    setSeekTo(Number(sec) || 0);
    setSeekVersion((v) => v + 1);
  };

  useEffect(() => {
    getRecipe(id).then(setRecipe).catch(() => {});
  }, [id]);

  if (!recipe) return <div className="page"><div className="card muted">Loading review...</div></div>;

  const updateIngredient = (idx, patch) => {
    const next = [...recipe.ingredients];
    next[idx] = { ...next[idx], ...patch };
    setRecipe({ ...recipe, ingredients: next });
  };

  const confirmTechnique = (idx) => {
    const next = [...recipe.secretTechniques];
    next[idx] = { ...next[idx], needsReview: false };
    setRecipe({ ...recipe, secretTechniques: next });
  };

  const confirmAll = () => {
    setRecipe({
      ...recipe,
      ingredients: (recipe.ingredients || []).map((ing) => ({ ...ing, needsReview: false })),
      secretTechniques: (recipe.secretTechniques || []).map((tech) => ({ ...tech, needsReview: false })),
    });
  };

  const pendingCount =
    (recipe.ingredients || []).filter((i) => i.needsReview).length +
    (recipe.secretTechniques || []).filter((t) => t.needsReview).length;

  const handlePublish = async () => {
    setSaving(true);
    try {
      await saveRecipe(id, { ...recipe, status: "READY" });
      navigate(`/recipes/${id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page split-desk">
      <div className="stack split-sticky" style={{ gap: 14 }}>
        <div>
          <h2 className="serif" style={{ margin: "0 0 4px", fontSize: 25 }}>Review Before Publishing</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Amber items need a quick human check so we never invent exact amounts or techniques.
          </p>
        </div>

        {recipe.isMockFallback && (
          <div className="card card-amber small">
            <strong>Not analyzed yet:</strong> AWS backend is not connected (<code>VITE_API_BASE_URL</code> is empty), so placeholder Gajar Ka Halwa data is shown below. Deploy <code>backend/</code> to analyze your actual video.
          </div>
        )}

        {recipe.analysisMode === "BEDROCK_VIDEO_DIRECT" && (
          <div className="card card-lavender small">
            <strong>Visual-only mode:</strong> Amazon Transcribe is restricted by this AWS account&apos;s Organization SCP, so spoken <em>&ldquo;Heard:&rdquo;</em> quotes aren&apos;t available here. Ingredients, timestamps, and visual cues come directly from Bedrock Nova video analysis.
          </div>
        )}

        <VideoCard recipe={recipe} seekTo={seekTo} seekVersion={seekVersion} label="Tap timestamps to verify" compact />

        <div className="card stack" style={{ gap: 10 }}>
          <label className="small" style={{ fontWeight: 700 }}>Recipe Title</label>
          <input
            className="field"
            value={recipe.title}
            onChange={(e) => setRecipe({ ...recipe, title: e.target.value })}
          />
        </div>

        {pendingCount > 0 && (
          <button type="button" className="btn btn-soft btn-full" onClick={confirmAll}>
            <Check size={15} /> Confirm All Suggestions ({pendingCount})
          </button>
        )}

        <button type="button" className="btn btn-primary btn-full" disabled={saving} onClick={handlePublish}>
          {saving ? "Publishing..." : "Publish to Family Vault"}
        </button>
      </div>

      <div className="stack" style={{ gap: 14 }}>

      <div className="stack" style={{ gap: 10 }}>
        <strong style={{ fontSize: 15 }}>Ingredients</strong>
        {(recipe.ingredients || []).map((ing, idx) => (
          <div key={idx} className={`card stack ${ing.needsReview ? "card-amber" : ""}`} style={{ gap: 8, padding: 12 }}>
            <div className="between">
              <strong style={{ fontSize: 14 }}>{ing.name}</strong>
              <button type="button" className="chip-ts" onClick={() => jumpTo(ing.timestampSec)}>
                <Play size={10} fill="currentColor" /> {formatTime(ing.timestampSec)}
              </button>
            </div>
            {ing.rawPhrase && <div className="small muted">Heard: &ldquo;{ing.rawPhrase}&rdquo;</div>}
            <div className="row">
              <input
                className="field"
                placeholder="Amount (optional)"
                value={ing.amount ?? ""}
                onChange={(e) =>
                  updateIngredient(idx, {
                    amount: e.target.value === "" ? null : Number(e.target.value),
                    precision: e.target.value === "" ? "approximate" : "exact",
                    needsReview: false,
                  })
                }
              />
              <input
                className="field"
                style={{ width: 110 }}
                value={ing.unit || ""}
                onChange={(e) => updateIngredient(idx, { unit: e.target.value, needsReview: false })}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="stack" style={{ gap: 10 }}>
        <strong style={{ fontSize: 15 }}>Dadi&apos;s Secret Techniques</strong>
        {(recipe.secretTechniques || []).map((tech, idx) => {
          const p = provenanceMeta(tech.sourceType);
          return (
            <div key={idx} className={`card stack ${tech.needsReview ? "card-amber" : ""}`} style={{ gap: 8, padding: 12 }}>
              <div className="between">
                <span className={`badge ${p.className}`}>{p.label}</span>
                <button type="button" className="chip-ts" onClick={() => jumpTo(tech.timestampSec)}>
                  <Play size={10} fill="currentColor" /> {formatTime(tech.timestampSec)}
                </button>
              </div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{tech.title}</div>
              <div className="small muted">{tech.tip}</div>
              {tech.needsReview && (
                <button type="button" className="btn btn-outline" style={{ padding: "7px 14px", alignSelf: "flex-start" }} onClick={() => confirmTechnique(idx)}>
                  <Check size={14} /> Looks right
                </button>
              )}
            </div>
          );
        })}
      </div>

      </div>
    </div>
  );
}
