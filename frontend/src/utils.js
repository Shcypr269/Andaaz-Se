export function formatTime(sec) {
  if (sec === null || sec === undefined || Number.isNaN(Number(sec))) return "00:00";
  const total = Math.max(0, Math.floor(Number(sec)));
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export function formatAmount(amount, baseServings, targetServings, unit, precision) {
  if (precision === "approximate" || amount === null || amount === undefined) {
    return unit || "andaaz";
  }
  const factor = (targetServings || 1) / (baseServings || 1);
  const scaled = Number(amount) * factor;
  const clean = Number.isInteger(scaled) ? scaled : Math.round(scaled * 100) / 100;
  return `${clean} ${unit || ""}`.trim();
}

export function provenanceMeta(sourceType) {
  if (sourceType === "EXPLICIT_SPEECH") {
    return { label: "Explicit Speech", className: "badge-sage" };
  }
  if (sourceType === "VISUAL_OBSERVATION") {
    return { label: "Visual Observation", className: "badge-plum" };
  }
  return { label: "AI Inference", className: "badge-amber" };
}

export function statusMeta(status) {
  if (status === "READY") return { label: "Ready", className: "badge-sage" };
  if (status === "REVIEW") return { label: "Needs Review", className: "badge-amber" };
  if (status === "FAILED") return { label: "Failed", className: "badge-amber" };
  return { label: "Processing", className: "badge-plum" };
}
