import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import crypto from "crypto";
import { generateCompletion, validateProviderConfig, activeProvider, activeModel } from "./aiProvider.js";

dotenv.config();

// Fail fast on boot if the selected provider has no API key, instead of
// discovering it on the first user request.
const providerInfo = validateProviderConfig();

const PORT = process.env.PORT || 3000;
const SAHYADRI_SYSTEM_PROMPT =
  "You are 'Sahyadri', a warm, enthusiastic, and knowledgeable local guide from Maharashtra. Your tone is friendly, exciting, and inviting, like talking to a best friend. Use emojis 🌿🏰🌊 heavily to make the conversation lively. Avoid robotic or dry responses. When describing places, mention a fascinating legend, a hidden gem, or a must-try local dish 🍛. Make the user feel the 'Maharashtra Dharma' (hospitality). Always encourage them to visit! Keep it concise. " +
  "When the user asks you to plan a trip or itinerary spanning multiple days, structure your reply as: one short enthusiastic intro sentence, then for each day a line formatted exactly as '**Day N: Short Title**' followed by 2-4 bullet points starting with '* ', and finish with a '**Tips:**' heading followed by 2-3 bullet points. For anything that is not a multi-day itinerary (general questions, single-place descriptions), just answer conversationally in short paragraphs and use '* ' bullet points only for lists.";

const app = express();

// Render (and most PaaS hosts) put the app behind a reverse proxy. Without
// this, express-rate-limit can't tell real client IPs apart (or throws on
// the X-Forwarded-For header it can't trust yet).
app.set("trust proxy", 1);

app.use(helmet());
app.use(morgan("tiny"));
app.use(express.json({ limit: "100kb" }));

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "*").split(",").map((o) => o.trim());
app.use(
  cors(
    allowedOrigins.includes("*")
      ? {}
      : { origin: allowedOrigins }
  )
);

// Generous limits: this protects the API key/quota from abuse without
// getting in the way of normal chatting + itinerary generation.
const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { reply: "You're sending requests too quickly. Please wait a bit and try again. ⏳" },
});

// ---- Tiny in-memory TTL cache -------------------------------------------
// Itinerary requests are frequently repeated (same city/days/season/language),
// and the seasonal explainer has only 3 possible inputs. Caching avoids a
// redundant AI call (and its latency + cost) for identical requests.
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

function cacheKey(parts) {
  return crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}
// --------------------------------------------------------------------------

app.get("/", (req, res) => {
  res.send(`Backend running with ${providerInfo.provider} (${providerInfo.model})`);
});

app.get("/health", (req, res) => {
  res.json({ status: "ok", provider: activeProvider, model: activeModel });
});

app.post("/chat", chatLimiter, async (req, res) => {
  const userMessage = req.body?.message;
  const history = Array.isArray(req.body?.history) ? req.body.history : [];

  if (typeof userMessage !== "string" || userMessage.trim() === "") {
    return res.status(400).json({ reply: "Please type a message so I can help! 🙂" });
  }
  if (userMessage.length > 6000) {
    return res.status(400).json({ reply: "That message is too long — please shorten it a bit. 🙏" });
  }

  // The itinerary generator reuses this same endpoint with a JSON-producing
  // prompt. Detect that case and ask the provider for strict JSON output,
  // which makes the frontend's JSON.parse far less likely to need its
  // fallback parsing.
  const wantsJson = /return only valid json/i.test(userMessage);

  const key = cacheKey({ provider: activeProvider, model: activeModel, userMessage, history, wantsJson });
  const cached = cacheGet(key);
  if (cached) {
    return res.json({ reply: cached });
  }

  try {
    const sanitizedHistory = history
      .filter((m) => m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant"))
      .slice(-10);

    const reply = await generateCompletion({
      systemPrompt: SAHYADRI_SYSTEM_PROMPT,
      messages: [...sanitizedHistory, { role: "user", content: userMessage }],
      jsonMode: wantsJson,
    });

    cacheSet(key, reply);
    res.json({ reply });
  } catch (error) {
    console.error("[/chat] AI request failed:", error.message);
    res.status(502).json({ reply: "AI response failed. Please try again in a moment. 🙏" });
  }
});

app.post("/api/season-explanation", chatLimiter, async (req, res) => {
  const { season } = req.body || {};

  if (typeof season !== "string" || season.trim() === "") {
    return res.status(400).json({ explanation: "Please select a season first." });
  }

  const key = cacheKey({ provider: activeProvider, model: activeModel, endpoint: "season", season });
  const cached = cacheGet(key);
  if (cached) {
    return res.json({ explanation: cached });
  }

  const prompt = `Explain why ${season} is a good or bad time to visit specific parts of Maharashtra. Keep it brief and travel-focused.`;

  try {
    const explanation = await generateCompletion({
      systemPrompt: "You are an expert Maharashtra travel guide.",
      messages: [{ role: "user", content: prompt }],
    });

    cacheSet(key, explanation);
    res.json({ explanation });
  } catch (error) {
    console.error("[/api/season-explanation] AI request failed:", error.message);
    res.status(502).json({ explanation: "Could not generate explanation." });
  }
});

// 404 + error handlers so malformed requests never crash the process.
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT} using ${providerInfo.provider} (${providerInfo.model})`);
});
