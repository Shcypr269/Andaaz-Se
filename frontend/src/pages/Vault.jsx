import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock, Play, Plus, Trash2 } from "lucide-react";
import { deleteRecipe, listRecipes } from "../api";
import { statusMeta } from "../utils";

export default function Vault() {
  const [recipes, setRecipes] = useState([]);
  const [tab, setTab] = useState("mine");
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    listRecipes().then(setRecipes).catch(() => {});
  }, []);

  const handleDelete = async (e, recipe) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm(`Delete "${recipe.title}"? This removes the video and recipe permanently.`)) return;
    setDeletingId(recipe.recipeId);
    try {
      await deleteRecipe(recipe.recipeId);
      setRecipes((prev) => prev.filter((r) => r.recipeId !== recipe.recipeId));
    } catch (err) {
      window.alert(err.message || "Could not delete recipe");
    } finally {
      setDeletingId(null);
    }
  };

  const visible = tab === "mine" ? recipes : recipes.filter((r) => r.status === "READY");

  return (
    <div className="page stack" style={{ gap: 14 }}>
      <div>
        <h2 className="serif" style={{ margin: "0 0 4px", fontSize: 25 }}>My Family Recipe Vault</h2>
        <p className="muted small" style={{ margin: 0 }}>Your family&apos;s culinary treasures, all in one place.</p>
      </div>

      <div className="row" style={{ gap: 8 }}>
        <div className="tabs two" style={{ flex: 1 }}>
          <button type="button" className={`tab-btn ${tab === "mine" ? "active" : ""}`} onClick={() => setTab("mine")}>
            My Recipes
          </button>
          <button type="button" className={`tab-btn ${tab === "shared" ? "active" : ""}`} onClick={() => setTab("shared")}>
            Shared With Me
          </button>
        </div>
        <Link to="/upload" className="btn btn-primary" style={{ padding: "10px 14px", fontSize: 13 }}>
          <Plus size={15} /> Add
        </Link>
      </div>

      <div className="vault-grid">
        {visible.length === 0 && (
          <div className="card muted small" style={{ textAlign: "center", padding: 24 }}>
            No recipes here yet. Tap <strong>+ Add</strong> to upload a cooking video.
          </div>
        )}
        {visible.map((r) => {
          const st = statusMeta(r.status);
          return (
            <div key={r.recipeId} className="card between" style={{ padding: 12 }}>
              <Link
                to={r.status === "REVIEW" ? `/recipes/${r.recipeId}/review` : `/recipes/${r.recipeId}`}
                className="row"
                style={{ gap: 12, flex: 1, minWidth: 0 }}
              >
                <div className="thumb-box" style={{ background: r.accentBg || "linear-gradient(135deg, #ffd7b5, #f48c42)" }}>
                  {r.emoji || "🍲"}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: 15,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      wordBreak: "break-word",
                    }}
                  >
                    {r.title}
                  </div>
                  <div className="small muted">By {r.authorLabel || "Dadi"}</div>
                  <div className="row" style={{ gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                    {r.estimatedTotalMinutes && (
                      <span className="row small muted" style={{ gap: 3 }}>
                        <Clock size={12} /> {r.estimatedTotalMinutes} mins
                      </span>
                    )}
                    <span className={`badge ${st.className}`}>{st.label}</span>
                  </div>
                </div>
              </Link>
              <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                <Link
                  to={r.status === "REVIEW" ? `/recipes/${r.recipeId}/review` : `/recipes/${r.recipeId}`}
                  className="btn btn-soft"
                  style={{ width: 36, height: 36, padding: 0 }}
                  aria-label={`Open ${r.title}`}
                >
                  <Play size={14} fill="currentColor" />
                </Link>
                <button
                  type="button"
                  className="btn"
                  style={{ width: 36, height: 36, padding: 0, background: "#fdecec", color: "#b42318", borderColor: "#f7c7c7" }}
                  disabled={deletingId === r.recipeId}
                  onClick={(e) => handleDelete(e, r)}
                  aria-label={`Delete ${r.title}`}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
