import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { formatTime } from "../utils";

export default function VideoCard({ recipe, seekTo, seekVersion = 0, label, compact }) {
  const videoRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  const jumpAndPlay = (sec) => {
    const el = videoRef.current;
    if (!el || typeof sec !== "number" || Number.isNaN(sec)) return;
    const apply = () => {
      el.currentTime = Math.min(sec, Number.isFinite(el.duration) ? el.duration : sec);
      el.play().then(() => setPlaying(true)).catch(() => {});
    };
    if (el.readyState >= 1) apply();
    else el.addEventListener("loadedmetadata", apply, { once: true });
  };

  useEffect(() => {
    if (seekVersion > 0 && typeof seekTo === "number") jumpAndPlay(seekTo);
  }, [seekTo, seekVersion]);

  const handlePlay = () => {
    if (!videoRef.current) return;
    jumpAndPlay(typeof seekTo === "number" ? seekTo : videoRef.current.currentTime);
  };

  if (recipe?.videoUrl) {
    return (
      <div className="video-wrap" style={compact ? { aspectRatio: "16/9" } : undefined}>
        <video
          ref={videoRef}
          src={recipe.videoUrl}
          controls
          onPause={() => setPlaying(false)}
          onPlay={() => setPlaying(true)}
          playsInline
        />
        {!playing && (
          <button type="button" className="play-overlay" onClick={handlePlay} aria-label="Play video">
            <span className="play-circle"><Play size={22} fill="currentColor" /></span>
          </button>
        )}
        <span className="video-stamp">
          {formatTime(seekTo || 0)} / {formatTime(recipe.sourceClipDurationSec || 0)}
        </span>
      </div>
    );
  }

  return (
    <div
      className="video-wrap"
      style={{
        background: recipe?.accentBg || "linear-gradient(135deg, #ffd7b5 0%, #f48c42 100%)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: "#43210d",
        aspectRatio: compact ? "16/9" : "16/10",
      }}
    >
      <div style={{ fontSize: compact ? 38 : 54, filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.16))" }}>
        {recipe?.emoji || "🍲"}
      </div>
      {label && (
        <div className="small" style={{ fontWeight: 700, marginTop: 6, background: "rgba(255,255,255,0.75)", padding: "3px 10px", borderRadius: 999 }}>
          {label}
        </div>
      )}
      <span className="video-stamp">
        {formatTime(seekTo || 0)} / {formatTime(recipe?.sourceClipDurationSec || 135)}
      </span>
    </div>
  );
}
