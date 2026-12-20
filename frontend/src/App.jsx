import { BrowserRouter, Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  ChefHat,
  FolderHeart,
  Home as HomeIcon,
  MessageCircle,
  PlusCircle,
} from "lucide-react";
import Home from "./pages/Home";
import Upload from "./pages/Upload";
import Processing from "./pages/Processing";
import RecipeDetail from "./pages/RecipeDetail";
import Review from "./pages/Review";
import CookAlong from "./pages/CookAlong";
import AskDadi from "./pages/AskDadi";
import Vault from "./pages/Vault";
import Share from "./pages/Share";

function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isHome = pathname === "/";

  const isVault = pathname.startsWith("/vault") || (pathname.startsWith("/recipes/") && !pathname.includes("/cook") && !pathname.includes("/ask"));

  return (
    <div className="app-shell">
      <aside className="sidebar no-print">
        <Link to="/" className="sidebar-brand">
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              background: "linear-gradient(135deg, #fff, #f2e8fb)",
              display: "grid",
              placeItems: "center",
              boxShadow: "0 8px 20px rgba(91,53,158,0.14)",
              marginBottom: 8,
            }}
          >
            <ChefHat size={28} color="var(--plum)" />
          </div>
          <span className="serif" style={{ fontSize: 24, fontWeight: 700, color: "var(--plum)" }}>
            Andaaz Se
          </span>
          <span className="small muted" style={{ fontWeight: 600 }}>Preserve. Cook. Share.</span>
        </Link>

        <nav className="sidebar-nav" aria-label="Sidebar navigation">
          <Link to="/" className={`side-link ${isHome ? "active" : ""}`}>
            <HomeIcon size={18} /> Home
          </Link>
          <Link to="/vault" className={`side-link ${isVault ? "active" : ""}`}>
            <FolderHeart size={18} /> My Recipes
          </Link>
          <Link to="/cook" className={`side-link ${pathname.includes("/cook") ? "active" : ""}`}>
            <ChefHat size={18} /> Cook-Along
          </Link>
          <Link to="/ask" className={`side-link ${pathname.includes("/ask") ? "active" : ""}`}>
            <MessageCircle size={18} /> Ask Dadi AI
          </Link>
          <Link to="/upload" className={`side-link ${pathname.startsWith("/upload") ? "active" : ""}`}>
            <PlusCircle size={18} /> Add Recipe
          </Link>
        </nav>

        <div className="sidebar-quote">
          Dadi ke andaaz, ab hamesha ke liye <span style={{ color: "var(--heart)" }}>♥</span>
        </div>
      </aside>

      <div className="main-pane">
        <header className="topbar no-print">
          {isHome ? (
            <span style={{ width: 38 }} />
          ) : (
            <button type="button" className="icon-btn" onClick={() => navigate(-1)} aria-label="Go back">
              <ChevronLeft size={22} />
            </button>
          )}

          <Link to="/" className="brand">
            <ChefHat size={24} color="var(--plum)" />
            <span>Andaaz Se</span>
          </Link>

          <Link to="/vault" className="avatar-pill" aria-label="Open Vault">
            👵🏽
          </Link>
        </header>

        <main style={{ flex: 1 }}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/upload" element={<Upload />} />
            <Route path="/processing/:id" element={<Processing />} />
            <Route path="/vault" element={<Vault />} />
            <Route path="/recipes/:id" element={<RecipeDetail />} />
            <Route path="/recipes/:id/review" element={<Review />} />
            <Route path="/recipes/:id/cook" element={<CookAlong />} />
            <Route path="/cook" element={<CookAlong />} />
            <Route path="/recipes/:id/ask" element={<AskDadi />} />
            <Route path="/ask" element={<AskDadi />} />
            <Route path="/recipes/:id/share" element={<Share />} />
            <Route path="/r/:slug" element={<RecipeDetail shared />} />
          </Routes>
        </main>
      </div>

      <nav className="bottom-nav no-print">
        <Link to="/" className={`nav-item ${isHome ? "active" : ""}`}>
          <HomeIcon size={20} />
          Home
        </Link>
        <Link to="/vault" className={`nav-item ${isVault ? "active" : ""}`}>
          <FolderHeart size={20} />
          Vault
        </Link>
        <Link to="/cook" className={`nav-item ${pathname.includes("/cook") ? "active" : ""}`}>
          <ChefHat size={20} />
          Cook-Along
        </Link>
        <Link to="/upload" className={`nav-item ${pathname.startsWith("/upload") ? "active" : ""}`}>
          <PlusCircle size={20} />
          Add
        </Link>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
