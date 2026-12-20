import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  MessageCircle,
  Mic,
  MicOff,
  Play,
  Timer,
  Volume2,
} from "lucide-react";
import { getRecipe, listRecipes } from "../api";
import VideoCard from "../components/VideoCard";
import { formatAmount, formatTime, provenanceMeta } from "../utils";

export default function CookAlong() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [seekTo, setSeekTo] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [remaining, setRemaining] = useState(null);
  const [running, setRunning] = useState(false);
  const [isManualTimer, setIsManualTimer] = useState(false);
  const [listening, setListening] = useState(false);
  const [showIngredients, setShowIngredients] = useState(false);
  const [checked, setChecked] = useState({});
  const [finished, setFinished] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    setLoadError("");
    setRecipe(null);
    setStepIdx(0);
    setFinished(false);

    if (id) {
      getRecipe(id)
        .then(setRecipe)
        .catch((err) => setLoadError(err.message || "Recipe not found."));
      return;
    }

    listRecipes()
      .then((list) => {
        const pick = list.find((r) => r.status === "READY") || list.find((r) => r.status === "REVIEW");
        if (!pick) {
          setLoadError("No ready recipes yet. Upload a cooking video first!");
          return null;
        }
        return getRecipe(pick.recipeId).then(setRecipe);
      })
      .catch((err) => setLoadError(err.message || "Could not load recipes."));
  }, [id]);

  const step = recipe?.steps?.[stepIdx];

  useEffect(() => {
    if (!step) return;
    setSeekTo(Number(step.startSec) || 0);
    setSeekVersion((v) => v + 1);
    setRunning(false);
    setIsManualTimer(false);
    setRemaining(step.timerSec ?? null);
  }, [stepIdx, step?.startSec, step?.timerSec]);

  useEffect(() => {
    if (!running || remaining === null || remaining <= 0) return;
    const t = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [running, remaining]);

  const replayStep = () => {
    if (!step) return;
    setSeekTo(Number(step.startSec) || 0);
    setSeekVersion((v) => v + 1);
  };

  const speakCurrent = () => {
    if (!("speechSynthesis" in window) || !step) return;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(step.instruction));
  };

  const toggleVoice = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;
    if (listening) {
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.onresult = (event) => {
      const phrase = event.results[0][0].transcript.toLowerCase();
      if (phrase.includes("next")) setStepIdx((i) => Math.min((recipe?.steps?.length || 1) - 1, i + 1));
      else if (phrase.includes("back") || phrase.includes("previous")) setStepIdx((i) => Math.max(0, i - 1));
      else if (phrase.includes("play")) replayStep();
      else if (phrase.includes("repeat") || phrase.includes("tip")) speakCurrent();
    };
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const startManualTimer = (mins) => {
    setIsManualTimer(true);
    setRemaining(mins * 60);
    setRunning(true);
  };

  if (loadError) {
    return (
      <div className="page">
        <div className="card card-amber stack" style={{ gap: 10 }}>
          <strong>{loadError}</strong>
          <div className="row">
            <Link to="/vault" className="btn btn-outline">Open Vault</Link>
            <Link to="/upload" className="btn btn-primary">Upload Video</Link>
          </div>
        </div>
      </div>
    );
  }
  if (!recipe || !step) return <div className="page"><div className="card muted">Loading cook-along...</div></div>;

  const totalSteps = recipe.steps.length;
  const pct = Math.round(((stepIdx + 1) / totalSteps) * 100);
  const checkedCount = Object.values(checked).filter(Boolean).length;
  const shareUrl = `${window.location.origin}/#/r/${recipe.shareSlug || recipe.recipeId}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`I just cooked ${recipe.title} by ${recipe.authorLabel || "Dadi"} using Andaaz Se! Try the recipe: ${shareUrl}`)}`;
  const matchingTip = (recipe.secretTechniques || []).find(
    (t) => t.timestampSec >= step.startSec - 10 && t.timestampSec <= (step.endSec || step.startSec + 45) + 10
  );

  if (finished) {
    return (
      <div className="page stack" style={{ gap: 16, paddingTop: 22 }}>
        <div className="card card-peach stack" style={{ textAlign: "center", padding: "28px 20px", gap: 10 }}>
          <div style={{ fontSize: 52, lineHeight: 1 }}>{recipe.emoji || "🍲"}</div>
          <h2 className="serif" style={{ margin: 0, fontSize: 28 }}>
            You cooked {recipe.title}! <span style={{ color: "var(--heart)" }}>♥</span>
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            By {recipe.authorLabel || "Dadi"} · preserved forever with Andaaz Se
          </p>
          <div className="row" style={{ justifyContent: "center", gap: 10, marginTop: 6 }}>
            <span className="badge badge-sage">{totalSteps}/{totalSteps} steps done</span>
            <span className="badge badge-plum">{checkedCount}/{(recipe.ingredients || []).length} ingredients checked</span>
          </div>
        </div>

        <a className="btn btn-whatsapp btn-full" href={whatsappUrl} target="_blank" rel="noreferrer">
          Share Result on WhatsApp
        </a>

        <div className="row">
          <Link to={`/recipes/${recipe.recipeId}/share`} className="btn btn-outline" style={{ flex: 1 }}>
            Language &amp; Share
          </Link>
          <Link to={`/recipes/${recipe.recipeId}/ask`} className="btn btn-outline" style={{ flex: 1 }}>
            <MessageCircle size={15} /> Ask Dadi
          </Link>
        </div>

        <div className="row">
          <button
            type="button"
            className="btn btn-soft"
            style={{ flex: 1 }}
            onClick={() => {
              setStepIdx(0);
              setChecked({});
              setRunning(false);
              setFinished(false);
            }}
          >
            Cook Again
          </button>
          <Link to="/vault" className="btn btn-primary" style={{ flex: 1 }}>
            Back to Vault
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page stack" style={{ gap: 14 }}>
      <div className="between">
        <div>
          <h2 className="serif" style={{ margin: 0, fontSize: 25 }}>Cook-Along Mode</h2>
          <p className="muted small" style={{ margin: "2px 0 0" }}>{recipe.title} · step by step</p>
        </div>
        <button type="button" className="icon-btn" onClick={speakCurrent} aria-label="Read step aloud">
          <Volume2 size={20} color="var(--plum)" />
        </button>
      </div>

      {/* Progress bar + clickable step dots */}
      <div className="stack" style={{ gap: 8 }}>
        <div style={{ height: 6, background: "var(--plum-soft)", borderRadius: 999, overflow: "hidden" }}>
          <div style={{ width: `${pct}%`, height: "100%", background: "var(--plum)", transition: "width 0.25s ease" }} />
        </div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {recipe.steps.map((s, idx) => (
            <button
              key={s.order}
              type="button"
              onClick={() => setStepIdx(idx)}
              style={{
                border: "1px solid",
                borderColor: idx === stepIdx ? "var(--plum)" : "var(--border-purple)",
                background: idx === stepIdx ? "var(--plum)" : idx < stepIdx ? "var(--sage-bg)" : "var(--surface)",
                color: idx === stepIdx ? "#fff" : idx < stepIdx ? "var(--sage-ink)" : "var(--muted)",
                width: 32,
                height: 32,
                borderRadius: 999,
                fontWeight: 700,
                fontSize: 12.5,
                cursor: "pointer",
              }}
            >
              {idx < stepIdx ? "✓" : idx + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="card stack" style={{ gap: 12 }}>
        <div className="between">
          <span className="small muted" style={{ fontWeight: 700 }}>
            Step {stepIdx + 1} of {totalSteps}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="chip-ts" onClick={replayStep}>
              <Play size={10} fill="currentColor" /> {formatTime(step.startSec)}
            </button>
            <button type="button" className="chip-ts" onClick={toggleVoice}>
              {listening ? <Mic size={12} /> : <MicOff size={12} />}
              {listening ? "Listening" : "Voice"}
            </button>
          </div>
        </div>

        <div style={{ fontSize: 16, fontWeight: 700, textAlign: "center", lineHeight: 1.45, padding: "2px 6px" }}>
          {step.instruction}
        </div>

        <VideoCard recipe={recipe} seekTo={seekTo} seekVersion={seekVersion} label={step.sensoryCue?.quote || undefined} compact />

        {step.sensoryCue?.cue && (
          <div className="card-peach small" style={{ padding: "8px 11px", borderRadius: 12 }}>
            <strong>Look for ({step.sensoryCue.type}):</strong> {step.sensoryCue.cue}
          </div>
        )}

        {matchingTip && (
          <div className="card-lavender stack" style={{ padding: "10px 12px", borderRadius: 12, gap: 4 }}>
            <div className="between">
              <span className="small" style={{ fontWeight: 700 }}>💡 Dadi&apos;s Tip: {matchingTip.title}</span>
              <span className={`badge ${provenanceMeta(matchingTip.sourceType).className}`}>
                {provenanceMeta(matchingTip.sourceType).label}
              </span>
            </div>
            <div className="small muted">{matchingTip.tip}</div>
            {matchingTip.evidenceQuote && (
              <div className="small" style={{ fontStyle: "italic" }}>&ldquo;{matchingTip.evidenceQuote}&rdquo;</div>
            )}
          </div>
        )}
      </div>

      {remaining !== null ? (
        <div className="card card-lavender between" style={{ padding: "14px 16px" }}>
          <div className="row" style={{ gap: 10 }}>
            <Timer size={18} color="var(--plum)" />
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, color: "var(--plum)", lineHeight: 1 }}>
                {formatTime(remaining)}
              </div>
              <div className="small muted">{isManualTimer ? "Manual timer" : "From video"}</div>
            </div>
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-primary" style={{ padding: "8px 16px" }} onClick={() => setRunning((r) => !r)}>
              {running ? "Pause" : remaining === 0 ? "Done" : "Start"}
            </button>
          </div>
        </div>
      ) : (
        <div className="card row between" style={{ padding: "10px 14px" }}>
          <span className="small muted">No duration stated in video · optional timer:</span>
          <div className="row" style={{ gap: 6 }}>
            {[1, 3, 5].map((m) => (
              <button key={m} type="button" className="chip-ts" onClick={() => startManualTimer(m)}>
                +{m}m
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Ingredients Checklist */}
      <div className="card stack" style={{ gap: 8, padding: 12 }}>
        <button
          type="button"
          className="between"
          style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, width: "100%", textAlign: "left" }}
          onClick={() => setShowIngredients((v) => !v)}
        >
          <strong style={{ fontSize: 14 }}>
            Ingredients checklist ({Object.values(checked).filter(Boolean).length}/{(recipe.ingredients || []).length})
          </strong>
          <span className="small muted">{showIngredients ? "Hide" : "Show"}</span>
        </button>
        {showIngredients && (
          <div className="stack" style={{ gap: 6 }}>
            {(recipe.ingredients || []).map((ing, idx) => (
              <button
                key={idx}
                type="button"
                className="between"
                style={{
                  border: "1px solid var(--border)",
                  background: checked[idx] ? "var(--sage-bg)" : "var(--surface)",
                  borderRadius: 10,
                  padding: "8px 10px",
                  cursor: "pointer",
                  textAlign: "left",
                }}
                onClick={() => setChecked((prev) => ({ ...prev, [idx]: !prev[idx] }))}
              >
                <span className="row small" style={{ gap: 8, textDecoration: checked[idx] ? "line-through" : "none" }}>
                  <Check size={14} color={checked[idx] ? "var(--sage-ink)" : "var(--border-purple)"} />
                  {ing.name}
                </span>
                <span className="small muted" style={{ fontWeight: 700 }}>
                  {formatAmount(ing.amount, recipe.servingsBase || 4, recipe.servingsBase || 4, ing.unit, ing.precision)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="row">
        <button
          type="button"
          className="btn btn-outline"
          style={{ flex: 1 }}
          disabled={stepIdx === 0}
          onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
        >
          <ArrowLeft size={15} /> Previous
        </button>
        {stepIdx === totalSteps - 1 ? (
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => setFinished(true)}>
            Finish Cooking ♥
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
          >
            Next Step <ArrowRight size={15} />
          </button>
        )}
      </div>

      <div className="between small muted" style={{ padding: "0 4px" }}>
        <span>Voice commands: &ldquo;next&rdquo;, &ldquo;back&rdquo;, &ldquo;play&rdquo;, &ldquo;repeat&rdquo;</span>
        <Link to={`/recipes/${recipe.recipeId}/ask`} className="chip-ts">
          <MessageCircle size={12} /> Ask Dadi
        </Link>
      </div>
    </div>
  );
}
