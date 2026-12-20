import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, MessageCircle, Play, Sparkles } from "lucide-react";
import { listRecipes } from "../api";

export default function Home() {
  const [featured, setFeatured] = useState(null);

  useEffect(() => {
    listRecipes()
      .then((list) => {
        const pick = list.find((r) => r.status === "READY") || list.find((r) => r.status === "REVIEW");
        setFeatured(pick || null);
      })
      .catch(() => {});
  }, []);

  const targetUrl = featured
    ? featured.status === "REVIEW"
      ? `/recipes/${featured.recipeId}/review`
      : `/recipes/${featured.recipeId}`
    : "/upload";

  return (
    <div className="page stack" style={{ gap: 20 }}>
      <section className="hero">
        <div className="hero-grid">
          <div>
            <h1 className="hero-title">
              Turn Your Dadi&apos;s Cooking Magic into Timeless Recipes{" "}
              <span style={{ color: "var(--heart)" }}>♥</span>
            </h1>
            <p className="hero-sub">Record. Relive. Cook.</p>
            <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
              <Link to="/upload" className="btn btn-primary" style={{ padding: "13px 24px" }}>
                Upload Cooking Video <ArrowRight size={16} />
              </Link>
              {featured && (
                <Link to={targetUrl} className="btn btn-outline" style={{ padding: "12px 18px" }}>
                  Open {featured.title}
                </Link>
              )}
            </div>
          </div>
          <div>
            <img
              src="/dadi-hero.jpg"
              alt="Dadi happily stirring gajar ka halwa in a warm sunlit kitchen"
              className="hero-photo"
            />
          </div>
        </div>
      </section>

      <section className="features-grid-4">
        <Link to="/upload" className="feature-tile" style={{ padding: "20px 12px" }}>
          <div className="feature-icon" style={{ background: "var(--surface-lavender)" }}>
            <Play size={18} />
          </div>
          AI Recipe Generation
        </Link>
        <Link to={featured ? `/recipes/${featured.recipeId}` : "/vault"} className="feature-tile" style={{ padding: "20px 12px" }}>
          <div className="feature-icon" style={{ background: "#fff4d9" }}>
            <Sparkles size={18} color="#c5840d" />
          </div>
          Secret Techniques
        </Link>
        <Link to="/ask" className="feature-tile" style={{ padding: "20px 12px" }}>
          <div className="feature-icon" style={{ background: "#efe7fb" }}>
            <MessageCircle size={18} />
          </div>
          Ask Dadi
        </Link>
        <Link to="/vault" className="feature-tile" style={{ padding: "20px 12px" }}>
          <div className="feature-icon" style={{ background: "var(--surface-peach)" }}>
            <BookOpen size={18} />
          </div>
          Family Vault
        </Link>
      </section>

      {featured && (
        <section className="card card-peach between" style={{ padding: "18px 22px", flexWrap: "wrap", gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div className="small muted" style={{ fontWeight: 700 }}>From your Family Vault</div>
            <div className="serif" style={{ fontSize: 22, fontWeight: 700 }}>{featured.title}</div>
            <div className="small muted">
              By {featured.authorLabel || "Dadi"} · real timestamps, tips &amp; Cook-Along
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <Link to={targetUrl} className="btn btn-primary">Open Recipe</Link>
            <Link to="/vault" className="btn btn-outline">View Vault</Link>
          </div>
        </section>
      )}
    </div>
  );
}
