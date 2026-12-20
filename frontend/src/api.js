import { SAMPLE_RECIPES, answerSampleQuestion } from "./sampleRecipes";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const LOCAL_KEY = "andaaz_se_local_recipes_v1";

export const isLiveApi = Boolean(API_BASE);

function readLocal() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : SAMPLE_RECIPES;
  } catch {
    return SAMPLE_RECIPES;
  }
}

function writeLocal(list) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
}

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function listRecipes() {
  if (!isLiveApi) return readLocal();
  const data = await request("/recipes");
  return data.recipes || [];
}

export async function getRecipe(id) {
  if (!isLiveApi) {
    const found = readLocal().find((r) => r.recipeId === id);
    if (!found) throw new Error("Recipe not found");
    return found;
  }
  return request(`/recipes/${id}`);
}

export async function getSharedRecipe(slug) {
  if (!isLiveApi) {
    const found = readLocal().find((r) => r.shareSlug === slug);
    if (!found) throw new Error("Shared recipe not found");
    return found;
  }
  return request(`/r/${slug}`);
}

export async function saveRecipe(id, updates) {
  if (!isLiveApi) {
    const list = readLocal();
    const idx = list.findIndex((r) => r.recipeId === id);
    if (idx === -1) throw new Error("Recipe not found");
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    writeLocal(list);
    return list[idx];
  }
  return request(`/recipes/${id}`, { method: "PUT", body: JSON.stringify(updates) });
}

export async function deleteRecipe(id) {
  if (!isLiveApi) {
    writeLocal(readLocal().filter((r) => r.recipeId !== id));
    return { deleted: true, recipeId: id };
  }
  return request(`/recipes/${id}`, { method: "DELETE" });
}

export async function askDadi(recipe, question, language = "hinglish") {
  if (!isLiveApi) return answerSampleQuestion(recipe, question);
  return request(`/recipes/${recipe.recipeId}/ask`, {
    method: "POST",
    body: JSON.stringify({ question, language }),
  });
}

export async function importFromUrl(url, { title, authorLabel, languageMode }) {
  if (!isLiveApi) {
    const id = `local-${Date.now()}`;
    const base = SAMPLE_RECIPES[0];
    const clone = {
      ...base,
      recipeId: id,
      shareSlug: `${(title || "imported-recipe").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id.slice(-4)}`,
      title: title || "Imported Recipe",
      authorLabel: authorLabel || "Dadi",
      languageMode,
      status: "PROCESSING",
      stage: "EXTRACTING",
      isMockFallback: true,
      updatedAt: new Date().toISOString(),
    };
    writeLocal([clone, ...readLocal()]);
    return clone;
  }

  return request("/recipes/from-url", {
    method: "POST",
    body: JSON.stringify({ url, title, authorLabel, languageMode }),
  });
}

export async function uploadAndProcessVideo(file, { title, authorLabel, languageMode }) {
  if (!isLiveApi) {
    const id = `local-${Date.now()}`;
    const base = SAMPLE_RECIPES[0];
    const clone = {
      ...base,
      recipeId: id,
      shareSlug: `${(title || "family-recipe").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id.slice(-4)}`,
      title: title || file.name.replace(/\.[^.]+$/, ""),
      authorLabel: authorLabel || "Dadi",
      languageMode,
      status: "PROCESSING",
      stage: "EXTRACTING",
      isMockFallback: true,
      videoUrl: URL.createObjectURL(file),
      updatedAt: new Date().toISOString(),
    };
    writeLocal([clone, ...readLocal()]);
    return clone;
  }

  const ext = (file.name.split(".").pop() || "mp4").toLowerCase();
  const { recipeId, uploadUrl } = await request("/recipes/upload-url", {
    method: "POST",
    body: JSON.stringify({
      title,
      authorLabel,
      extension: ext,
      contentType: file.type || `video/${ext}`,
      languageMode,
    }),
  });

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || `video/${ext}` },
    body: file,
  });
  if (!putRes.ok) throw new Error("Video upload to S3 failed");

  await request(`/recipes/${recipeId}/process`, { method: "POST" });
  return { recipeId, status: "PROCESSING", stage: "EXTRACTING" };
}

export function advanceDemoStage(id, nextStage, nextStatus = "PROCESSING") {
  const list = readLocal();
  const idx = list.findIndex((r) => r.recipeId === id);
  if (idx !== -1) {
    list[idx] = { ...list[idx], stage: nextStage, status: nextStatus, updatedAt: new Date().toISOString() };
    writeLocal(list);
  }
}
