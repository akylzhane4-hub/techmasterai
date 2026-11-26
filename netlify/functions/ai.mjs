// TechMaster AI — ИИ через Google Gemini. Ключ: переменная окружения GEMINI_API_KEY в настройках Netlify.
const KEY = () => (process.env.GEMINI_API_KEY || "").trim();
const API = "https://generativelanguage.googleapis.com/v1beta";
let MODEL = (process.env.GEMINI_MODEL || "").trim();

async function pickModel() {
  if (MODEL) return MODEL;
  const r = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": KEY() } });
  const j = await r.json();
  const names = (j.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => String(m.name).replace("models/", ""));
  const flash = names.filter(n => /flash/.test(n) && !/lite|image|tts|live|audio|exp|preview|thinking/.test(n));
  MODEL = flash.sort().reverse()[0] || names.find(n => /flash/.test(n)) || names[0] || "gemini-2.5-flash";
  console.log("Gemini model:", MODEL);
  return MODEL;
}

async function gemini(prompt, retry = true) {
  const model = await pickModel();
  const r = await fetch(`${API}/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY() },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: 0.4, maxOutputTokens: 2048 } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.log("Gemini error", r.status, JSON.stringify(j).slice(0, 300));
    if (retry && r.status === 404 && !process.env.GEMINI_MODEL) { MODEL = ""; return gemini(prompt, false); }
    throw new Error("gemini " + r.status);
  }
  const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("").trim();
  if (!text) throw new Error("empty");
  return text;
}

function buildPrompt(kind, payload) {
  if (kind === "mix") {
    const data = JSON.stringify(payload).slice(0, 4000);
    return `Ты — опытный инженер-технолог завода строительных материалов в Казахстане. Проверь рецептуру тяжёлого бетона и дай заключение для технолога. Пиши по-русски, кратко и конкретно, с цифрами из данных. Ответ строго в Markdown с четырьмя разделами:
## Проверка параметров (3–4 пункта: соответствие марке, В/Ц, расход цемента, доля песка)
## Риски дефектов (2–3 пункта: какие дефекты вероятны при этих условиях и почему)
## Как сократить расход (2–3 пункта с расчётом экономии в кг и тенге на всю партию)
## Вывод (1–2 предложения)
Без таблиц и без вступления. Данные: ${data}`;
  }
  const product = String(payload?.product || "").slice(0, 80);
  const text = String(payload?.text || "").slice(0, 1500);
  return `Ты — инженер-технолог по производству строительных материалов. Продукция: ${product}. Описание дефекта от пользователя: «${text}». Ответь по-русски в Markdown, разделы: ## Вероятные причины (2–3, самая вероятная первой, жирным) ## Как проверить ## Что сделать сейчас ## Как предотвратить. Кратко и конкретно, без таблиц и без вступления. Если описание не про дефект строительного материала, вежливо попроси описать дефект.`;
}


const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export default async (req) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/status") return json({ ai: !!KEY() });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!KEY()) return json({ error: "no_key" }, 503);
  try {
    const body = await req.json();
    const kind = body?.kind === "mix" ? "mix" : "def";
    return json({ text: await gemini(buildPrompt(kind, body?.payload)) });
  } catch (e) { return json({ error: String(e?.message || e) }, 502); }
};

export const config = { path: ["/api/status", "/api/ai"] };
