import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Clock, Sparkles } from "lucide-react";
import { advanceDemoStage, getRecipe, isLiveApi } from "../api";
import { formatTime } from "../utils";

const STEPS = [
  { key: "EXTRACTING", label: "Extracting Audio & Frames" },
  { key: "TRANSCRIBING", label: "Transcribing Speech" },
  { key: "ANALYZING", label: "Analyzing Cooking Steps" },
  { key: "DONE", label: "Generating Recipe" },
];

export default function Processing() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [stage, setStage] = useState("EXTRACTING");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const tick = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    let active = true;

    if (!isLiveApi) {
      const timers = [
        setTimeout(() => { advanceDemoStage(id, "TRANSCRIBING"); if (active) setStage("TRANSCRIBING"); }, 1200),
        setTimeout(() => { advanceDemoStage(id, "ANALYZING"); if (active) setStage("ANALYZING"); }, 2600),
        setTimeout(() => {
          advanceDemoStage(id, "DONE", "REVIEW");
          if (active) navigate(`/recipes/${id}/review`, { replace: true });
        }, 4200),
      ];
      return () => { active = false; timers.forEach(clearTimeout); };
    }

    const poll = async () => {
      try {
        const data = await getRecipe(id);
        if (!active) return;
        setStage(data.stage || "EXTRACTING");
        if (data.status === "FAILED") {
          setError(data.errorMessage || "Processing failed. Please retry.");
          return;
        }
        if (data.status === "REVIEW" || data.status === "READY") {
          navigate(`/recipes/${id}/review`, { replace: true });
        }
      } catch (err) {
        if (active) setError(err.message);
      }
    };

    poll();
    const timer = setInterval(poll, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [id, navigate]);

  const currentIdx = Math.max(0, STEPS.findIndex((s) => s.key === stage));
  const fillPct = (currentIdx / (STEPS.length - 1)) * 100;

  return (
    <div className="page stack" style={{ gap: 20, paddingTop: 28 }}>
      <div className="between" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="row" style={{ gap: 8 }}>
            <Sparkles size={24} color="var(--plum)" />
            <h2 className="serif" style={{ margin: 0, fontSize: 30 }}>Processing Your Recipe...</h2>
          </div>
          <p className="muted" style={{ margin: "6px 0 0", fontSize: 15 }}>
            Our AI is working its magic! ✨
          </p>
        </div>
        <Link to="/vault" className="btn btn-outline" style={{ padding: "8px 16px", fontSize: 13 }}>
          Browse Vault while waiting
        </Link>
      </div>

      <div className="card stack" style={{ padding: "28px 24px", gap: 18 }}>
        <div className="stepper">
          <div className="stepper-line">
            <div className="stepper-fill" style={{ width: `${fillPct}%` }} />
          </div>
          {STEPS.map((item, idx) => {
            const done = idx < currentIdx;
            const active = idx === currentIdx;
            return (
              <div key={item.key} className="step-node">
                <div className={`step-dot ${done ? "done" : active ? "active" : ""}`}>
                  {done ? <Check size={16} strokeWidth={3} /> : active ? <span className="spinner-mini" /> : idx + 1}
                </div>
                <span className="small" style={{ fontWeight: active ? 700 : 500, color: done || active ? "var(--ink)" : "var(--muted)" }}>
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        <div className="pot-stage" aria-hidden="true">
          <div className="pot-glow" />
          <span className="steam s1" />
          <span className="steam s2" />
          <span className="steam s3" />
          <div className="pot-body">
            <div className="pot-rim" />
          </div>
        </div>

        <div style={{ textAlign: "center" }}>
          <div className="small muted">
            This may take a few moments. Feel free to grab a cup of chai! ☕
          </div>
        </div>

        {error ? (
          <div className="card card-amber small">
            <strong>Pipeline stopped:</strong> {error}
          </div>
        ) : (
          <div className="card card-lavender row" style={{ justifyContent: "center", padding: "12px 16px", gap: 10 }}>
            <Clock size={18} color="var(--plum)" />
            <strong style={{ color: "var(--ink)" }}>Elapsed: {formatTime(elapsed)}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
