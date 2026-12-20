import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CloudUpload, Link2, Play } from "lucide-react";
import { importFromUrl, isLiveApi, uploadAndProcessVideo } from "../api";

export default function Upload() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [title, setTitle] = useState("");
  const [authorLabel, setAuthorLabel] = useState("Dadi");
  const [languageMode, setLanguageMode] = useState("mixed_hi_en");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const pickFile = (f) => {
    if (!f) return;
    setError("");
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  };

  const handleSubmit = async () => {
    if (!file) {
      setError("Please choose a cooking video first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await uploadAndProcessVideo(file, { title, authorLabel, languageMode });
      navigate(`/processing/${created.recipeId}`);
    } catch (err) {
      setError(err.message || "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  const handleUrlImport = async (e) => {
    e.preventDefault();
    const trimmed = sourceUrl.trim();
    if (!trimmed) {
      setError("Please paste a YouTube or Instagram link.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await importFromUrl(trimmed, { title, authorLabel, languageMode });
      navigate(`/processing/${created.recipeId}`);
    } catch (err) {
      setError(err.message || "Could not import link");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page stack" style={{ gap: 16 }}>
      <div>
        <h2 className="serif" style={{ margin: "0 0 6px", fontSize: 28 }}>Upload Your Video</h2>
        <p className="muted small" style={{ margin: 0 }}>
          Upload a short clip of your Dadi cooking, or paste a public YouTube / Instagram link.
        </p>
      </div>

      {!isLiveApi && (
        <div className="card card-amber small">
          <strong>Local preview mode:</strong> Set <code>VITE_API_BASE_URL</code> to connect your deployed AWS SAM pipeline.
        </div>
      )}

      <div
        className={`dropzone ${drag ? "drag" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pickFile(e.dataTransfer.files?.[0]);
        }}
        onClick={() => inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/quicktime,video/webm"
          hidden
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
        <CloudUpload size={38} color="var(--plum)" />
        <div style={{ fontWeight: 700, marginTop: 8 }}>
          {file ? file.name : "Drag & drop your video here"}
        </div>
        <div className="small muted" style={{ margin: "4px 0 12px" }}>
          {file ? `${(file.size / (1024 * 1024)).toFixed(1)} MB selected` : "or"}
        </div>
        <button type="button" className="btn btn-primary" style={{ padding: "9px 22px" }}>
          Choose File
        </button>
        <div className="small muted" style={{ marginTop: 12 }}>
          Supported formats: MP4, MOV, WEBM · Max size: 100MB
        </div>
      </div>

      <div className="row small muted" style={{ justifyContent: "center", gap: 10 }}>
        <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
        <strong>OR</strong>
        <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
      </div>

      <form onSubmit={handleUrlImport} className="card stack" style={{ gap: 10, padding: 14 }}>
        <label className="small row" style={{ fontWeight: 700, gap: 6 }}>
          <Link2 size={15} color="var(--plum)" /> Paste YouTube or Instagram Link
        </label>
        <div className="row">
          <input
            className="field"
            type="url"
            placeholder="https://youtube.com/... or https://instagram.com/reel/..."
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: 46, height: 46, padding: 0, flexShrink: 0 }}
            disabled={busy || !sourceUrl.trim()}
            aria-label="Import from URL"
          >
            <ArrowRight size={18} />
          </button>
        </div>
        <div className="small muted">
          Works with public YouTube videos/Shorts and public Instagram Reels.
        </div>
      </form>

      <div className="card stack" style={{ gap: 10 }}>
        <div>
          <label className="small" style={{ fontWeight: 700, display: "block", marginBottom: 5 }}>Recipe Title (optional)</label>
          <input className="field" placeholder="e.g. Gajar Ka Halwa" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="row">
          <div style={{ flex: 1 }}>
            <label className="small" style={{ fontWeight: 700, display: "block", marginBottom: 5 }}>Cook / Family Member</label>
            <input className="field" value={authorLabel} onChange={(e) => setAuthorLabel(e.target.value)} />
          </div>
          <div style={{ flex: 1.3 }}>
            <label className="small" style={{ fontWeight: 700, display: "block", marginBottom: 5 }}>Speech Language</label>
            <select className="select" value={languageMode} onChange={(e) => setLanguageMode(e.target.value)}>
              <option value="mixed_hi_en">Hindi + English mixed</option>
              <option value="hi">Hindi</option>
              <option value="bn">Bengali</option>
            </select>
          </div>
        </div>
        {error && <div className="small" style={{ color: "#b42318", fontWeight: 600 }}>{error}</div>}
        <button type="button" className="btn btn-primary btn-full" disabled={busy || !file} onClick={handleSubmit}>
          {busy ? "Starting Pipeline..." : "Analyze Uploaded Video"}
        </button>
      </div>

      <div className="card card-peach small">
        💡 Tip: Keep videos 1–3 mins for best results!
      </div>

      {!isLiveApi && (
        <div>
          <div className="small" style={{ fontWeight: 700, marginBottom: 8 }}>Or try with a sample:</div>
          <div className="card between" style={{ padding: 12 }}>
            <div className="row" style={{ gap: 12 }}>
              <div className="thumb-box" style={{ background: "linear-gradient(135deg, #ffd7b5, #f48c42)" }}>🥕</div>
              <div>
                <div style={{ fontWeight: 700 }}>Gajar Ka Halwa</div>
                <div className="small muted">(sample video)</div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: 40, height: 40, padding: 0 }}
              onClick={() => navigate("/recipes/sample-gajar-halwa")}
              aria-label="Open sample recipe"
            >
              <Play size={16} fill="currentColor" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
