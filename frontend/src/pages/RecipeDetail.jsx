import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BookOpen, Check, Clock, Copy, MessageCircle, PenLine, Play, Share2, Star, Users } from "lucide-react";
import { getRecipe, getSharedRecipe } from "../api";
import VideoCard from "../components/VideoCard";
import { formatAmount, formatTime, provenanceMeta } from "../utils";

export default function RecipeDetail({ shared }) {
  const { id, slug } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [tab, setTab] = useState("ingredients");
  const [servings, setServings] = useState(4);
  const [seekTo, setSeekTo] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [copiedList, setCopiedList] = useState(false);
  const [error, setError] = useState("");

  const jumpTo = (sec) => {
    setSeekTo(Number(sec) || 0);
    setSeekVersion((v) => v + 1);
  };

  useEffect(() => {
    const load = shared ? getSharedRecipe(slug) : getRecipe(id);
    load
      .then((data) => {
        setRecipe(data);
        setServings(data.servingsBase || 4);
      })
      .catch((err) => setError(err.message));
  }, [id, slug, shared]);

  if (error) return <div className="page"><div className="card card-amber">{error}</div></div>;
  if (!recipe) return <div className="page"><div className="card muted">Loading recipe...</div></div>;

  const baseServings = recipe.servingsBase || 4;
  const featuredTip = recipe.secretTechniques?.[0];

  const copyShoppingList = async () => {
    const lines = [
      `Shopping list — ${recipe.title} (${servings} servings)`,
      ...(recipe.ingredients || []).map((ing) => {
        const qty = formatAmount(ing.amount, baseServings, servings, ing.unit, ing.precision);
        return `- ${ing.name}: ${qty}`;
      }),
    ];
    await navigator.clipboard?.writeText(lines.join("\n"));
    setCopiedList(true);
    setTimeout(() => setCopiedList(false), 1800);
  };

  return (
    <div className="page stack" style={{ gap: 18 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="row" style={{ gap: 8 }}>
          <BookOpen size={22} color="var(--plum)" />
          <h2 className="serif" style={{ margin: 0, fontSize: 28 }}>Your Recipe</h2>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <Link to={`/recipes/${recipe.recipeId}/cook`} className="btn btn-primary" style={{ padding: "9px 18px" }}>
            <Play size={14} fill="currentColor" /> Start Cook-Along
          </Link>
          {!shared && (
            <>
              <Link to={`/recipes/${recipe.recipeId}/ask`} className="btn btn-outline" style={{ padding: "9px 14px" }}>
                <MessageCircle size={15} /> Ask Dadi
              </Link>
              <Link to={`/recipes/${recipe.recipeId}/review`} className="btn btn-outline" style={{ padding: "9px 12px" }} aria-label="Review recipe">
                <PenLine size={15} />
              </Link>
              <Link to={`/recipes/${recipe.recipeId}/share`} className="btn btn-outline" style={{ padding: "9px 12px" }} aria-label="Share recipe">
                <Share2 size={15} />
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="split-desk">
        <VideoCard recipe={recipe} seekTo={seekTo} seekVersion={seekVersion} label={`Clip: ${formatTime(recipe.sourceClipDurationSec)}`} />

        <div className="stack" style={{ gap: 12 }}>
          <div>
            <h3 className="serif" style={{ margin: "0 0 6px", fontSize: 30 }}>{recipe.title}</h3>
            <span className="badge badge-amber" style={{ background: "#fcecd0", color: "#8c5308" }}>
              From {recipe.authorLabel || "Dadi"}&apos;s Kitchen <span style={{ color: "var(--heart)" }}>♥</span>
            </span>
          </div>

          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <span className="badge badge-sage">{(recipe.detectedLanguages || ["hi-IN"]).join(" · ")}</span>
            <span className="badge badge-plum"><Users size={12} /> {servings} servings</span>
            {recipe.estimatedTotalMinutes && (
              <span className="badge badge-plum"><Clock size={12} /> ~{recipe.estimatedTotalMinutes} mins</span>
            )}
          </div>

          {featuredTip && (
            <div className="card card-amber stack" style={{ background: "#fff8e8", borderColor: "#f3d9a1", gap: 6, padding: 14 }}>
              <div className="between">
                <span className="row small" style={{ fontWeight: 700, gap: 6 }}>
                  <Star size={14} color="#d99416" fill="#d99416" /> Dadi&apos;s Secret Technique
                </span>
                <button type="button" className="chip-ts" onClick={() => jumpTo(featuredTip.timestampSec)}>
                  <Play size={10} fill="currentColor" /> {formatTime(featuredTip.timestampSec)}
                </button>
              </div>
              <div className="small" style={{ lineHeight: 1.5, fontStyle: featuredTip.evidenceQuote ? "italic" : "normal" }}>
                {featuredTip.evidenceQuote ? `“${featuredTip.evidenceQuote}”` : featuredTip.tip}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="underline-tabs">
        {[
          { key: "ingredients", label: "Ingredients" },
          { key: "steps", label: "Steps" },
          { key: "tips", label: "Tips" },
          { key: "visual", label: "Visual Guide" },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`u-tab ${tab === t.key ? "active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "ingredients" && (
        <div className="card stack" style={{ gap: 10 }}>
          <div className="between" style={{ flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 15 }}>Ingredients</strong>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="chip-ts" onClick={copyShoppingList}>
                {copiedList ? <Check size={12} /> : <Copy size={12} />}
                {copiedList ? "Copied" : "Copy List"}
              </button>
              <span className="small muted">Scale for</span>
              <select
                className="select"
                style={{ width: "auto", padding: "6px 10px", fontSize: 13 }}
                value={servings}
                onChange={(e) => setServings(Number(e.target.value))}
              >
                {[2, 4, 6, 8].map((n) => (
                  <option key={n} value={n}>{n} servings</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            {(recipe.ingredients || []).map((ing, idx) => {
              const badge = ing.needsReview
                ? { label: "Needs Review", cls: "badge-amber" }
                : ing.precision === "approximate"
                  ? { label: "Approximate", cls: "badge-plum" }
                  : { label: "Confirmed", cls: "badge-sage" };
              return (
                <div key={idx} className="ing-row">
                  <div className="row" style={{ alignItems: "flex-start", gap: 10 }}>
                    <span className="ing-dot" />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>
                        {ing.name} —{" "}
                        <span style={{ color: "var(--plum)" }}>
                          {formatAmount(ing.amount, baseServings, servings, ing.unit, ing.precision)}
                        </span>
                      </div>
                      {ing.rawPhrase && (
                        <div className="small muted">&ldquo;{ing.rawPhrase}&rdquo;</div>
                      )}
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    <button type="button" className="chip-ts" onClick={() => jumpTo(ing.timestampSec)}>
                      <Play size={10} fill="currentColor" /> {formatTime(ing.timestampSec)}
                    </button>
                    <span className={`badge ${badge.cls}`}>{badge.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === "steps" && (
        <div className="stack">
          {(recipe.steps || []).map((step) => (
            <div key={step.order} className="card stack" style={{ gap: 8 }}>
              <div className="between">
                <strong style={{ fontSize: 15 }}>Step {step.order}</strong>
                <button type="button" className="chip-ts" onClick={() => jumpTo(step.startSec)}>
                  <Play size={10} fill="currentColor" /> {formatTime(step.startSec)}
                </button>
              </div>
              <div style={{ fontSize: 14.5, lineHeight: 1.55 }}>{step.instruction}</div>
              {step.sensoryCue?.cue && (
                <div className="card-peach small" style={{ padding: "8px 10px", borderRadius: 10 }}>
                  <strong>{step.sensoryCue.type?.toUpperCase()} CUE:</strong> {step.sensoryCue.cue}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === "tips" && (
        <div className="vault-grid">
          {(recipe.secretTechniques || []).map((tech, idx) => {
            const p = provenanceMeta(tech.sourceType);
            return (
              <div key={idx} className="card stack" style={{ gap: 8 }}>
                <div className="between">
                  <span className={`badge ${p.className}`}>{p.label}</span>
                  <button type="button" className="chip-ts" onClick={() => jumpTo(tech.timestampSec)}>
                    <Play size={10} fill="currentColor" /> {formatTime(tech.timestampSec)}
                  </button>
                </div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{tech.title}</div>
                <div className="small muted" style={{ lineHeight: 1.5 }}>{tech.tip}</div>
                {tech.evidenceQuote && (
                  <div className="small card-lavender" style={{ padding: "8px 10px", borderRadius: 10, fontStyle: "italic" }}>
                    &ldquo;{tech.evidenceQuote}&rdquo;
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === "visual" && (
        <div className="vault-grid">
          {(recipe.steps || []).map((step) => (
            <div key={step.order} className="card stack" style={{ gap: 8 }}>
              <div className="between">
                <strong style={{ fontSize: 14 }}>Step {step.order}</strong>
                <button type="button" className="chip-ts" onClick={() => jumpTo(step.startSec)}>
                  <Play size={10} fill="currentColor" /> {formatTime(step.startSec)}
                </button>
              </div>
              <div className="small" style={{ lineHeight: 1.5 }}>{step.instruction}</div>
              {step.frameKey && recipe.frameUrls?.[step.frameKey] && (
                <img
                  src={recipe.frameUrls[step.frameKey]}
                  alt={`Step ${step.order} frame`}
                  style={{ width: "100%", borderRadius: 12, border: "1px solid var(--border)" }}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
