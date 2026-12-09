import { evalPipe, exportMesh } from "forma-3d";

const MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";
const ALLOWED_ORIGIN = "https://forge.bindexgaming.ir";
const MAX_PROMPT_LENGTH = 4000;
const MAX_CODE_LENGTH = 30000;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? origin : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...corsHeaders(origin)
    }
  });
}
function extractText(result) {
  if (typeof result === "string") return result;
  return result?.response || result?.output_text || result?.result?.response || result?.text || "";
}
function parseModelJson(raw) {
  const fence = String.fromCharCode(96).repeat(3);
  const cleaned = String(raw).split(fence + "json").join("").split(fence).join("").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI returned an invalid response. Please try again.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
function stripCodeFences(code) {
  const fence = String.fromCharCode(96).repeat(3);
  return String(code || "").replace(new RegExp("^" + fence + "(?:forma|text)?\\s*", "i"), "").replace(new RegExp("\\s*" + fence + "$"), "").trim();
}
function systemPrompt(language) {
  const languageName = language === "fa" ? "Persian" : language === "ar" ? "Arabic" : "English";
  return [
    "You are the CAD design engine inside BINDEX Forge.",
    "The geometry engine is Forma 3D and its source language is Forma-Pipe.",
    "Return only one JSON object with exactly these fields: code, description, refusal.",
    "The code field must contain valid Forma-Pipe source code, never JavaScript, Python, OpenSCAD, or pseudocode.",
    "Use units(\"mm\") for dimensions intended to be millimetres.",
    "Use named solids and supported Forma primitives/operators such as box, cyl, sphere, cut, union, mat, at, and transforms.",
    "Create a watertight, useful, dimensionally coherent model. Prefer reliable supported geometry over invented syntax.",
    "Do not wrap the JSON in Markdown. Escape newlines and quotes correctly.",
    "Write the description in " + languageName + ".",
    "For follow-up messages, edit the existing design using the supplied previous Forma script. Keep the same project's purpose.",
    "If the user clearly asks for an unrelated new object or a different project, set refusal to true, provide a short description asking them to create a new project, and set code to an empty string.",
    "For a valid design request, set refusal to false and include the complete updated Forma script."
  ].join("\n");
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "BINDEX Forge Forma API" }, 200, origin);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);

    if (url.pathname === "/api/generate") {
      if (!env.AI) return json({ error: "Workers AI binding is missing. Bind it as AI and redeploy." }, 503, origin);
      let body;
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON request." }, 400, origin); }
      const prompt = String(body.prompt || "").trim();
      const language = ["fa", "ar"].includes(body.language) ? body.language : "en";
      if (!prompt || prompt.length > MAX_PROMPT_LENGTH) return json({ error: "Prompt must contain between 1 and " + MAX_PROMPT_LENGTH + " characters." }, 400, origin);
      const history = Array.isArray(body.history) ? body.history.slice(-10).map(item => ({
        role: item.role === "assistant" ? "assistant" : "user",
        content: String(item.content || "").slice(0, 2000)
      })) : [];
      const previousCode = String(body.previousCode || "").slice(0, MAX_CODE_LENGTH);
      const userContent = [
        "Current design request:\n" + prompt,
        previousCode ? "Previous Forma script to revise:\n" + previousCode : "",
        history.length ? "Recent conversation context:\n" + history.map(item => item.role + ": " + item.content).join("\n") : ""
      ].filter(Boolean).join("\n\n");
      try {
        const result = await env.AI.run(MODEL_ID, {
          messages: [
            { role: "system", content: systemPrompt(language) },
            { role: "user", content: userContent }
          ],
          temperature: 0.2,
          max_tokens: 3500,
          chat_template_kwargs: { enable_thinking: false }
        });
        const parsed = parseModelJson(extractText(result));
        const code = stripCodeFences(parsed.code);
        if (code.length > MAX_CODE_LENGTH) return json({ error: "Generated Forma script is too large." }, 502, origin);
        if (code) await evalPipe(code, { strict: true });
        const description = String(parsed.description || "").trim();
        if (parsed.refusal === true) return json({ refusal: true, description, code: "" }, 200, origin);
        if (!code || code.length > MAX_CODE_LENGTH) return json({ error: "The AI did not produce a usable Forma script. Please refine your request." }, 502, origin);
        return json({ refusal: false, code, description }, 200, origin);
      } catch (error) {
        return json({ error: error.message || "Workers AI could not generate a Forma script." }, 502, origin);
      }
    }

    if (url.pathname === "/api/model") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "Invalid JSON request." }, 400, origin); }
      const code = String(body.code || "").trim();
      if (!code || code.length > MAX_CODE_LENGTH) return json({ error: "Forma script is empty or too large." }, 400, origin);
      try {
        const glb = await exportMesh(code, "glb", { strict: true });
        return new Response(glb, {
          status: 200,
          headers: {
            "Content-Type": "model/gltf-binary",
            "Cache-Control": "no-store",
            ...corsHeaders(origin)
          }
        });
      } catch (error) {
        return json({ error: "Forma could not build this model: " + (error.message || "invalid Forma script") }, 422, origin);
      }
    }
    return json({ error: "Not found." }, 404, origin);
  }
};
