import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Check, Copy, Download, Printer, Share2 } from "lucide-react";
import { getRecipe } from "../api";
import { formatAmount, formatTime } from "../utils";

export default function Share() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState(null);
  const [lang, setLang] = useState("hinglish");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    getRecipe(id).then(setRecipe).catch(() => {});
  }, [id]);

  if (!recipe) return <div className="page"><div className="card muted">Loading share options...</div></div>;

  const shareUrl = `${window.location.origin}/#/r/${recipe.shareSlug || recipe.recipeId}`;

  const copyLink = async () => {
    await navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(recipe, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${recipe.shareSlug || recipe.recipeId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`Check out ${recipe.title} by ${recipe.authorLabel || "Dadi"} on Andaaz Se: ${shareUrl}`)}`;
  const previewLine = recipe.translations?.[lang] || recipe.steps?.[0]?.instruction;

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <h2 className="serif no-print" style={{ margin: 0, fontSize: 25 }}>Language &amp; Sharing</h2>

      <div className="card stack no-print" style={{ gap: 10 }}>
        <label className="small" style={{ fontWeight: 700 }}>Choose Language</label>
        <select className="select" value={lang} onChange={(e) => setLang(e.target.value)}>
          <option value="hinglish">Hinglish (Original feel)</option>
          <option value="hi">Hindi (हिन्दी)</option>
          <option value="en">English</option>
        </select>
        {previewLine && (
          <div className="card-lavender small" style={{ padding: "10px 12px", borderRadius: 12 }}>
            {previewLine}
          </div>
        )}
      </div>

      <div className="card stack no-print" style={{ gap: 10 }}>
        <div>
          <strong style={{ fontSize: 15 }}>Share Recipe</strong>
          <div className="small muted">Share this recipe with your family &amp; friends!</div>
        </div>
        <div className="row">
          <input className="field" readOnly value={shareUrl} style={{ fontSize: 12.5 }} />
          <button type="button" className="btn btn-primary" style={{ padding: "10px 16px" }} onClick={copyLink}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          <a className="btn btn-whatsapp" style={{ flex: 1, padding: "10px 12px", fontSize: 13 }} href={whatsappUrl} target="_blank" rel="noreferrer">
            WhatsApp
          </a>
          <button type="button" className="btn btn-outline" style={{ flex: 1, padding: "10px 12px", fontSize: 13 }} onClick={downloadJson}>
            <Download size={14} /> JSON
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ flex: 1, padding: "10px 12px", fontSize: 13 }}
            onClick={() => window.print()}
          >
            <Printer size={14} /> Print Card
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: "10px 12px", fontSize: 13 }}
            onClick={() => navigator.share?.({ title: recipe.title, url: shareUrl })}
            aria-label="Share link"
          >
            <Share2 size={14} />
          </button>
        </div>
      </div>

      {/* Printable heirloom recipe card */}
      <article className="card heirloom-card stack" style={{ gap: 12 }}>
        <div style={{ textAlign: "center", borderBottom: "1px solid var(--border)", paddingBottom: 10 }}>
          <div className="small muted" style={{ fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
            Andaaz Se · Family Cookbook
          </div>
          <h3 className="serif" style={{ margin: "4px 0 2px", fontSize: 24 }}>{recipe.title}</h3>
          <div className="small muted">By {recipe.authorLabel || "Dadi"}</div>
        </div>

        <div>
          <strong className="small" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>Ingredients</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.65 }}>
            {(recipe.ingredients || []).map((ing, i) => (
              <li key={i}>
                <strong>{ing.name}</strong> — {formatAmount(ing.amount, recipe.servingsBase || 4, recipe.servingsBase || 4, ing.unit, ing.precision)}
                {ing.rawPhrase ? ` ("${ing.rawPhrase}")` : ""}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <strong className="small" style={{ textTransform: "uppercase", letterSpacing: "0.06em" }}>Method</strong>
          <ol style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
            {(recipe.steps || []).map((s) => (
              <li key={s.order}>
                {s.instruction} <span className="muted">[{formatTime(s.startSec)}]</span>
              </li>
            ))}
          </ol>
        </div>

        {(recipe.secretTechniques || []).length > 0 && (
          <div className="card-peach" style={{ padding: "10px 12px", borderRadius: 12, fontSize: 12.5 }}>
            <strong>Dadi&apos;s Secret Notes:</strong>
            <ul style={{ margin: "4px 0 0", paddingLeft: 16 }}>
              {recipe.secretTechniques.map((t, i) => (
                <li key={i}><strong>{t.title}:</strong> {t.tip}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="small muted" style={{ textAlign: "center", paddingTop: 4, borderTop: "1px solid var(--border)" }}>
          Watch original recording &amp; timestamps: {shareUrl}
        </div>
      </article>
    </div>
  );
}
