import Groq from "groq-sdk";
import OpenAI from "openai";
import { GoogleGenerativeAI } from "@google/generative-ai";

const PROVIDER = (process.env.AI_PROVIDER || "groq").toLowerCase();

const MODELS = {
  groq: process.env.GROQ_MODEL || "llama-3.1-8b-instant",
  openai: process.env.OPENAI_MODEL || "gpt-4o-mini",
  gemini: process.env.GEMINI_MODEL || "gemini-1.5-flash",
};

let groqClient = null;
let openaiClient = null;
let geminiClient = null;

function getGroqClient() {
  if (!groqClient) groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return groqClient;
}

function getOpenAIClient() {
  if (!openaiClient) openaiClient = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return openaiClient;
}

function getGeminiClient() {
  if (!geminiClient) geminiClient = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return geminiClient;
}

/**
 * Fails fast on boot if the API key for the selected provider is missing,
 * instead of failing on the first request a user makes.
 */
export function validateProviderConfig() {
  const keyByProvider = {
    groq: "GROQ_API_KEY",
    openai: "OPENAI_API_KEY",
    gemini: "GEMINI_API_KEY",
  };
  const requiredKey = keyByProvider[PROVIDER];
  if (!requiredKey) {
    throw new Error(`Unknown AI_PROVIDER "${PROVIDER}". Use one of: groq, openai, gemini.`);
  }
  if (!process.env[requiredKey]) {
    throw new Error(`Missing ${requiredKey} in .env for AI_PROVIDER=${PROVIDER}.`);
  }
  return { provider: PROVIDER, model: MODELS[PROVIDER] };
}

async function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Lower temperature for structured/JSON output — cuts down on the model
// inventing extra stops or drifting off the requested day count between runs.
const JSON_MODE_TEMPERATURE = 0.3;

async function callGroq({ systemPrompt, messages, jsonMode }) {
  const client = getGroqClient();
  const chatMessages = [{ role: "system", content: systemPrompt }, ...messages];

  try {
    const completion = await client.chat.completions.create({
      model: MODELS.groq,
      messages: chatMessages,
      ...(jsonMode ? { response_format: { type: "json_object" }, temperature: JSON_MODE_TEMPERATURE } : {}),
    });
    return completion.choices[0].message.content;
  } catch (err) {
    // Not every Groq model supports response_format; retry once in plain mode.
    if (jsonMode) {
      const completion = await client.chat.completions.create({
        model: MODELS.groq,
        messages: chatMessages,
        temperature: JSON_MODE_TEMPERATURE,
      });
      return completion.choices[0].message.content;
    }
    throw err;
  }
}

async function callOpenAI({ systemPrompt, messages, jsonMode }) {
  const client = getOpenAIClient();
  const completion = await client.chat.completions.create({
    model: MODELS.openai,
    messages: [{ role: "system", content: systemPrompt }, ...messages],
    ...(jsonMode ? { response_format: { type: "json_object" }, temperature: JSON_MODE_TEMPERATURE } : {}),
  });
  return completion.choices[0].message.content;
}

async function callGemini({ systemPrompt, messages, jsonMode }) {
  const client = getGeminiClient();
  const model = client.getGenerativeModel({
    model: MODELS.gemini,
    systemInstruction: systemPrompt,
    ...(jsonMode
      ? { generationConfig: { responseMimeType: "application/json", temperature: JSON_MODE_TEMPERATURE } }
      : {}),
  });

  // Gemini expects strict user/model alternation with no leading "model" turn.
  const history = messages.slice(0, -1).map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));
  const lastMessage = messages[messages.length - 1];

  const chat = model.startChat({ history });
  const result = await chat.sendMessage(lastMessage.content);
  return result.response.text();
}

const IMPLEMENTATIONS = { groq: callGroq, openai: callOpenAI, gemini: callGemini };

/**
 * Provider-agnostic chat completion.
 * @param {object} opts
 * @param {string} opts.systemPrompt
 * @param {{role: "user"|"assistant", content: string}[]} opts.messages
 * @param {boolean} [opts.jsonMode] - ask the model to return a raw JSON object
 * @param {number} [opts.timeoutMs]
 * @returns {Promise<string>}
 */
export async function generateCompletion({ systemPrompt, messages, jsonMode = false, timeoutMs = 20000 }) {
  const impl = IMPLEMENTATIONS[PROVIDER];
  if (!impl) throw new Error(`Unknown AI_PROVIDER "${PROVIDER}"`);
  return withTimeout(impl({ systemPrompt, messages, jsonMode }), timeoutMs, `${PROVIDER} request`);
}

export const activeProvider = PROVIDER;
export const activeModel = MODELS[PROVIDER];
