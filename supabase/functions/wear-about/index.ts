// WearAbout server function (one function for everything the app needs from AI).
// Deploy it in Supabase under the name: wear-about
//
// Request: POST JSON from a signed-in user, with an "action":
//   { action: "guess",    image }                                -> { category, confidence }          (Claude)
//   { action: "analyze",  image, category, detail, goal, closet, buy } -> { score, dims, low, review, ... } (Claude)
//      buy = false turns off the purchase recommendation
//      closet = [{ id, label, type }] of the user's existing pieces; each returned item gets "match": an id or null
//   { action: "backdrop", image, mode: "studio"|"themed", category, detail } -> finished image bytes (Photoroom)
//   image = base64 JPEG of the outfit photo.
//
// Secrets (Edge Functions > Secrets):
//   ANTHROPIC_API_KEY   required, for the occasion guess, score, recs and items
//   PHOTOROOM_API_KEY   required, for cut-out and backdrops
//   Optional: CLAUDE_MODEL (default claude-sonnet-5-5), CLAUDE_FAST_MODEL (default claude-haiku-5-5),
//             PHOTOROOM_BG_MODEL (e.g. background-studio-beta-2025-03-17),
//             STYLE_DAILY_LIMIT (default 60 Claude calls per person per day),
//             BACKDROP_DAILY_LIMIT (default 40 Photoroom images per person per day).
//
// Claude calls: the stylist's instructions are a cached system prompt, and replies use structured outputs
// (a JSON schema), so they always come back as valid JSON. Each call is logged with its time, tokens and
// cache use, and saved to the ai_calls table (migration 015_ai_calls.sql).

import { createClient } from "npm:@supabase/supabase-js@2.117.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/* ------------------------------------------------------------------ shared lists */

const CATS = ["Casual/Hangout", "Errands", "Office", "WFH", "Around the House", "Active/Workout", "Night Out", "Work Event",
  "Get Fancy", "Travel Day", "Festival", "Beach/Resort"];
const DIMS: [string, number][] = [["occasion_fit", .30], ["cohesion", .20], ["proportion", .20], ["color", .20], ["details", .10]];
// With a personal style goal, the goal takes 10%: 5 points from occasion fit and 5 from color.
const DIMS_GOAL: [string, number][] = [["occasion_fit", .25], ["cohesion", .20], ["proportion", .20], ["color", .15], ["details", .10], ["goal", .10]];
// The stylist checklist. The AI answers each check yes (1) or no (0); the app turns the checks into scores.
// Yes/no checks are steadier than asking an AI for a number on a scale, and every "no" points at a concrete fix.
const RUBRIC = (cat: string, goal: string): Record<string, string[]> => ({
  // cat is "the occasion" in the cached system prompt; the occasion itself is named in the user message.
  occasion_fit: [
    `The level of dressiness suits ${cat}`,
    `The shoes suit the setting (walkable, weather and venue appropriate)`,
    `The outfit is practical for ${cat} (movement, weather, carrying things)`,
    `Nothing looks out of place for ${cat}`,
    `At least one piece suits ${cat} especially well`,
  ],
  cohesion: [
    "The pieces share a mood (all relaxed, all polished, etc.), or the mix clearly looks on purpose",
    "There is a clear focal point: one standout piece or idea",
    "The fabrics and textures work together",
    "No piece looks like an afterthought",
    "At a glance it reads as one intentional outfit",
  ],
  proportion: [
    "The silhouette has a clear shape: a defined waist, tuck or belt, or a deliberately relaxed line",
    "Lengths relate well (top or jacket against the bottom)",
    "Volumes balance (loose with fitted), or an all-over volume looks deliberate",
    "The garments fit well: shoulders, sleeves and waist sit right",
    "Trouser or skirt hems land well with the shoes",
  ],
  color: [
    "There is a clear main color or palette",
    "The colors relate (repeated, tonal or complementary) instead of competing",
    "The shoes and/or bag tie into the palette",
    "Any print or bold color looks deliberate",
    `The colors suit ${cat} and the season`,
  ],
  details: [
    "There is at least one accessory (bag, belt, hat, scarf, sunglasses or jewelry)",
    "The shoes look chosen for this outfit",
    "The accessories match the outfit's level of dressiness",
    "The garments look cared for (no obvious wrinkles, pilling or stains)",
    "A styling touch adds interest (a cuff, roll, half-tuck, layer or texture)",
  ],
  ...(goal ? { goal: [
    `The outfit moves toward the style goal "${goal}"`,
    `At least one piece clearly signals "${goal}"`,
    `Nothing in the outfit works against "${goal}"`,
  ] } : {}),
});
// A dimension's score from its checks: none passed = 3, all passed = 10 (kind floor, honest top).
const fromChecks = (c: number[]) => 3 + 7 * c.reduce((a, b) => a + b, 0) / c.length;
const BADGES = ["Nailed the occasion", "Color play", "Great proportions", "Texture mix", "Statement piece", "Polished details", "Tonal dressing", "Pattern mixing", "On goal"];
const badgeNames = (goal: string) => BADGES.filter((n) => goal || n !== "On goal");
const ITEM_TYPES = ["top", "bottom", "dress", "jacket", "outerwear", "shoes", "bag", "accessory", "belt", "hat", "scarf", "eyewear", "other"];

/* ------------------------------------------------------------------ Claude: occasion, score, recs, items */

const guessPrompt = () => `This photo shows a person's outfit. Guess what occasion they are dressed for, based only on the clothing, shoes and accessories you can see.
Ignore the person entirely: their face (which may be covered on purpose), body, skin, hair and anything else about who they are.
Choose exactly one category from this list: ${CATS.join(", ")}.
"Around the House" means relaxing at home: loungewear, sweats, cozy knits, slippers. Not working (WFH), not working out, not out running errands.
If the photo doesn't clearly suggest one, still pick the closest and mark confidence "low".
Reply with only JSON: {"category":"<one category from the list, spelled exactly>","confidence":"high"|"medium"|"low"}`;

const closetBlock = (refs: { ref: string; label: string; type: string }[]) => refs.length ? `

The user's closet so far (ref: label [type]):
${refs.map((r) => `${r.ref}: ${r.label} [${r.type}]`).join("\n")}` : "";

// The stylist's instructions are the same for every photo, so they go in a cached system prompt:
// Claude re-reads them from the cache instead of paying full price for ~2,000 tokens on each scoring.
// Everything that changes per photo (occasion, details, goal, buy setting, closet) goes in the user message after it.
const STYLIST_SYSTEM = `You are the stylist inside WearAbout, an outfit-logging app. Each message has a photo of the user's outfit and the occasion they are dressed for.

Rules you must follow:
1. Never make things up. Name a brand or model only when a visible logo or an unmistakable design makes you confident; otherwise describe the item by color, material and garment type. If you can't tell something, leave it out. A wrong guess is worse than not knowing.
2. Look only at the clothes, shoes and accessories. The face may be covered on purpose: ignore it and never mention it. Never assess, describe or mention the person's body, shape, size, weight, height, skin, hair, face, age, gender, ethnicity or attractiveness, and don't infer anything about who they are. Never suggest changing the body or hiding part of it. Judge fit only as how the garments themselves are cut and sized (for example "the hem breaks nicely", "sleeves look a touch long").
   Be kind and helpful: frame everything as making a good look even better. Kind does not mean inflated: score honestly.
3. Help, don't sell. Unless the message says purchase ideas are off, give exactly one purchase idea: the single kind of item that would most improve this outfit for this occasion. Keep it practical and versatile, never a brand you made up.

Go through this stylist checklist ("the occasion" is the one named in the message). For every check answer 1 (yes, clearly true in the photo) or 0 (no, or you can't tell). Judge each check on its own; don't let one strong piece lift every answer. Be fair, not generous: a typical good everyday outfit passes about two thirds of the checks.
${Object.entries(RUBRIC("the occasion", "")).map(([k, list]) => `${k}:\n${list.map((c, i) => `  ${i + 1}. ${c}`).join("\n")}`).join("\n")}
If the message gives a style goal, also answer its "goal" checks; otherwise leave "goal" out.
Answer every check first. The notes come after and must never change a check: don't mark a check 1 just to have nothing to say.
A perfect dimension (every check 1) is rare and should be obvious from the photo.
Then for each dimension write a "note" of at most 12 words about the gap to a perfect 10: the one specific change that would turn one of its "0" checks into a "1" (for example "A belt would define the waist and finish it."). Only if every check in that dimension is 1, say in a few words what makes it a 10. Don't explain the score.

"tweak": one change using things they likely already own (styling, tucking, cuffing, swapping a piece, layering, hair). It must turn one of the "0" checks into a "1", preferably in the dimension with the fewest checks passed. "title" at most 8 words, "detail" at most 30 words, "dimension" is that dimension's key.
"buy": {"item": the kind of item, described specifically without inventing a brand, "why": at most 25 words, "search": a 3-7 word Google search for it}, or null when purchase ideas are off.
Your stylist's note, which is shown with the score and read aloud in a stylist's voice, so write it the way a warm, candid stylist talks (no emoji, no lists, no score numbers):
"praise": one specific sentence on what works best in this outfit, at most 20 words.
"nudge": one sentence with the single change that would lift the score most, at most 22 words. Take it from the dimension with the fewest checks passed: the same gap its note names, said conversationally (for example "Next time, add a belt to define the waist and pull the look together."). If every check passed, give a small finishing idea instead.
"badges": 0 to 3 badges from this exact list, only when clearly earned (many outfits earn none): ${BADGES.join(", ")}. "On goal" only when the message gives a style goal and the outfit clearly delivers on it.
"items": the wardrobe items you can see, excluding jewelry, at most 8, the most visible first. Each {"label": specific, like "tan suede Chelsea boots", "type": one of ${ITEM_TYPES.join(", ")} (use "jacket" for jackets, blazers, shackets and cardigans worn open; "outerwear" for coats, parkas and puffers; "accessory" for sports bras, swim cover-ups, running belts and waist packs, gloves, socks and hair accessories; "hat", "eyewear" (including sunglasses), "scarf" and "belt" for those), "brand": a string only if you are confident, else null, "clear": true only if the whole piece is plainly visible and you are certain of its type, color and material; false if it is partly hidden (for example shoes under long pants), cropped, blurry, in shadow, or you are unsure, "box": only when "clear" is true, the piece's position as [left, top, right, bottom] fractions of the photo's width and height (0 to 1), drawn tightly around that piece alone; otherwise null}.
If the message lists the user's closet, give each item "match": the ref of the closet piece it is clearly the same garment as (same kind of item, color, material and details), or null if it is new or you are not sure. Only match when you are confident; a wrong match is worse than a duplicate. Never match two items in this outfit to the same ref.
If no outfit is visible, set "error" to a short reason and keep everything else minimal.
Keep every text field within its word limit: short answers are better.`;

const analyzeMessage = (cat: string, detail: string, goal: string, closet = "", buy = true) => `They are dressed for: ${cat}${detail ? ` (${detail})` : ""}.
${buy ? "Purchase ideas are on." : `Purchase ideas are off: the user turned them off. Do not suggest buying anything; set "buy" to null.`}
${goal ? `Their style goal: "${goal}". Answer these goal checks too:
${RUBRIC(cat, goal).goal.map((c, i) => `  ${i + 1}. ${c}`).join("\n")}` : "No style goal: leave out \"goal\"."}${closet}`;

// The exact shape Claude must answer in. With structured outputs the API guarantees valid JSON in this shape,
// so a stray quote or a sentence after the JSON can no longer break a scoring.
const DIM_SCHEMA = { type: "object", properties: { checks: { type: "array", items: { type: "integer" } }, note: { type: "string" } }, required: ["checks", "note"], additionalProperties: false };
const ANALYZE_SCHEMA = {
  type: "object",
  properties: {
    dims: { type: "object", properties: { occasion_fit: DIM_SCHEMA, cohesion: DIM_SCHEMA, proportion: DIM_SCHEMA, color: DIM_SCHEMA, details: DIM_SCHEMA, goal: DIM_SCHEMA },
      required: ["occasion_fit", "cohesion", "proportion", "color", "details"], additionalProperties: false },
    praise: { type: "string" },
    nudge: { type: "string" },
    badges: { type: "array", items: { type: "string", enum: BADGES } },
    tweak: { type: "object", properties: { title: { type: "string" }, detail: { type: "string" }, dimension: { type: "string", enum: ["occasion_fit", "cohesion", "proportion", "color", "details", "goal"] } },
      required: ["title", "detail", "dimension"], additionalProperties: false },
    buy: { anyOf: [{ type: "object", properties: { item: { type: "string" }, why: { type: "string" }, search: { type: "string" } }, required: ["item", "why", "search"], additionalProperties: false }, { type: "null" }] },
    items: { type: "array", items: { type: "object", properties: {
      label: { type: "string" }, type: { type: "string", enum: ITEM_TYPES }, brand: { anyOf: [{ type: "string" }, { type: "null" }] },
      clear: { type: "boolean" }, box: { anyOf: [{ type: "array", items: { type: "number" } }, { type: "null" }] }, match: { anyOf: [{ type: "string" }, { type: "null" }] },
    }, required: ["label", "type", "brand", "clear", "box"], additionalProperties: false } },
    error: { type: "string" },
  },
  required: ["dims", "praise", "nudge", "badges", "tweak", "buy", "items"],
  additionalProperties: false,
};
const GUESS_SCHEMA = {
  type: "object",
  properties: { category: { type: "string", enum: CATS }, confidence: { type: "string", enum: ["high", "medium", "low"] } },
  required: ["category", "confidence"], additionalProperties: false,
};

// The Recs page summary: the themes across someone's recent style notes. Text only, no photos.
const DIM_NAMES: Record<string, string> = { occasion_fit: "Occasion fit", cohesion: "Cohesion", proportion: "Proportion & fit", color: "Color", details: "Finishing details", goal: "Style goal" };
// deno-lint-ignore no-explicit-any
const recapPrompt = (fits: any[], lever = "") => `You are the stylist inside WearAbout, an outfit-logging app. Below are the style notes from this person's recent outfits (newest first). Each line: occasion, score out of 10, then each part of the look with its score and note, then the tweak they were given.

${fits.map((f, i) => `${i + 1}. ${f.category}, ${f.score}/10. ${Object.entries(f.dims).map(([k, d]: [string, any]) => `${DIM_NAMES[k] ?? k} ${d.score}: ${d.note}`).join(" | ")}${f.tweak ? ` | Tweak: ${f.tweak}` : ""}`).join("\n")}

Write a short executive summary of the feedback this person keeps getting: the patterns that repeat across several outfits, not one-offs.${lever ? `
On average their lowest-scoring part is ${lever}. Make the first "focus" item about ${lever}, and the summary should agree that it is their biggest lever.` : ""}
Rules: use only what the notes say; never make anything up. Talk about clothes and styling only, never the person's body. Be warm, direct and specific. Write to them as "you".
Reply with only JSON:
{"headline": at most 10 words naming their biggest opportunity, "summary": at most 40 words on what is working and the one way they can most improve, "focus": [up to 3 items, most impactful first, each {"title": at most 6 words, "tip": at most 18 words, a concrete habit to try, "dimension": one of ${Object.keys(DIM_NAMES).join(", ")}, "count": how many of the outfits this came up in}]}`;

// The model sometimes adds a line of text, or a second block, after the JSON. Take the first complete {...} object.
function firstObject(text: string): string | null {
  const start = text.indexOf("{"); if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function parseJson(text: string) {
  try { return JSON.parse(text); } catch { /* fall through */ }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) { try { return JSON.parse(fence[1]); } catch { /* fall through */ } }
  const obj = firstObject(text);
  if (obj) { try { return JSON.parse(obj); } catch { /* fall through */ } }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(text.slice(a, b + 1));
  throw new Error("no json");
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

// A usable crop box: four fractions, in order, covering a sensible part of the photo.
function cleanBox(b: unknown): number[] | null {
  if (!Array.isArray(b) || b.length !== 4) return null;
  const [l, t, r, btm] = b.map(Number);
  if (![l, t, r, btm].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) return null;
  // Thin pieces are fine (a belt is only 2-3% of a full-length photo's height), as long as the box isn't a sliver or the whole photo.
  const w = r - l, h = btm - t;
  if (Math.max(w, h) < 0.04 || Math.min(w, h) < 0.008 || w * h > 0.9) return null;
  return [l, t, r, btm].map((n) => Math.round(n * 1000) / 1000);
}

// deno-lint-ignore no-explicit-any
function normalize(a: any, goal: string, refMap: Record<string, string> = {}, buyOn = true) {
  if (!a || typeof a !== "object" || a.error || !a.dims) throw new Error(a?.error ? String(a.error) : "No outfit found");
  const dims: Record<string, { score: number; note: string; gap?: boolean; passed?: number; of?: number }> = {};
  let total = 0, low = "";
  for (const [k, w] of (goal ? DIMS_GOAL : DIMS)) {
    const d = a.dims[k] ?? {}, want = RUBRIC("", goal)[k].length;
    const checks = Array.isArray(d.checks) ? d.checks.slice(0, want).map((x: unknown) => (x === 1 || x === true || x === "1") ? 1 : 0) : null;
    // Checklist answers give the score; an old-style number is only a fallback.
    const sc = checks && checks.length === want ? fromChecks(checks) : clamp(Number(d.score) || 5, 1, 10);
    dims[k] = { score: round1(sc), note: String(d.note ?? "").slice(0, 160), gap: true, ...(checks && checks.length === want ? { passed: checks.reduce((x: number, y: number) => x + y, 0), of: want } : {}) };
    total += sc * w;
    if (!low || sc < dims[low].score) low = k;
  }
  const t = a.tweak ?? {};
  const tweak = t.title ? { title: String(t.title).slice(0, 90), detail: String(t.detail ?? "").slice(0, 260), dimension: dims[t.dimension] ? t.dimension : low } : null;
  const b = a.buy;
  const buy = buyOn && b && b.item ? { item: String(b.item).slice(0, 120), why: String(b.why ?? "").slice(0, 220), search: String(b.search ?? b.item).slice(0, 90) } : null;
  // deno-lint-ignore no-explicit-any
  const items = Array.isArray(a.items) ? a.items.filter((i: any) => i && i.label).slice(0, 20).map((i: any) => ({
    label: String(i.label).slice(0, 80), type: ITEM_TYPES.includes(String(i.type).toLowerCase()) ? String(i.type).toLowerCase() : "other", brand: i.brand ? String(i.brand).slice(0, 40) : null,
    clear: i.clear === true,
    box: i.clear === true ? cleanBox(i.box) : null,
    match: refMap[String(i.match ?? "")] ?? null,
  })) : [];
  // One closet piece can only be worn once per outfit: keep the first match, drop repeats.
  const used = new Set<string>();
  for (const it of items) { if (it.match) { if (used.has(it.match)) it.match = null; else used.add(it.match); } }
  const names = badgeNames(goal);
  const badges = Array.isArray(a.badges) ? [...new Set(a.badges.map((n: unknown) => names.find((x) => x.toLowerCase() === String(n).toLowerCase())).filter(Boolean))].slice(0, 3) : [];
  // The stylist's note: one thing that works, then the one change worth making. Older replies had a single "review".
  const praise = String(a.praise ?? "").trim().slice(0, 200), nudge = String(a.nudge ?? "").trim().slice(0, 220);
  const review = praise || nudge ? [praise, nudge].filter(Boolean).join(" ") : String(a.review ?? "").slice(0, 320);
  return { score: round1(total), dims, low, review, praise, nudge, tweak, buy, buyOff: !buyOn, items, badges, goal };
}

async function callAnthropic(key: string, payload: Record<string, unknown>) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    console.error("anthropic", res.status, detail);
    let reason = "";
    try { reason = String(JSON.parse(detail)?.error?.message ?? ""); } catch { /* not JSON */ }
    throw Object.assign(new Error("Claude request failed" + (reason ? `: ${reason.slice(0, 160)}` : "")), { status: res.status });
  }
  return await res.json();
}

// If the API ever refuses structured outputs, ask for plain JSON text for the rest of this instance's life.
let structuredOk = true;
// Sonnet 5.5 thinks before answering by default (adaptive thinking), and decides per request whether to:
// on most scorings that added ~2,000 hidden tokens and ~15 seconds. "between_tools" is its setting for no
// up-front thinking. If a model refuses it, stop asking for the rest of this instance's life.
let noThinkOk = true;

type Usage = { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
type ClaudeCall = { text: string; ms: number; usage: Usage; mode: "schema" | "text"; model: string };

// One Claude call. system (optional) is the unchanging instructions, cached for 5 minutes so back-to-back
// scorings re-read it at a fraction of the price. schema (optional) makes the API return JSON in that exact shape.
async function askClaude(key: string, model: string, image: string, prompt: string, maxTokens: number,
  opts: { system?: string; schema?: Record<string, unknown>; noThinking?: boolean } = {}): Promise<ClaudeCall> {
  const t0 = Date.now();
  const msgs = (text: string) => [{ role: "user", content: [
    ...(image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }] : []),
    { type: "text", text },
  ] }];
  const base: Record<string, unknown> = { model, max_tokens: maxTokens, messages: msgs(prompt),
    ...(opts.system ? { system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }] } : {}),
    ...(opts.noThinking && noThinkOk ? { thinking: { type: "between_tools" } } : {}) };
  let data, mode: "schema" | "text" = "text";
  // A refused thinking setting: drop it and carry on, rather than failing the scoring.
  const send = async (payload: Record<string, unknown>) => {
    try { return await callAnthropic(key, payload); } catch (e) {
      if (!payload.thinking || (e as { status?: number }).status !== 400 || !/thinking/i.test((e as Error).message)) throw e;
      console.error("thinking setting refused; using the model's default", (e as Error).message);
      noThinkOk = false;
      const { thinking: _t, ...rest } = payload;
      return await callAnthropic(key, rest);
    }
  };
  if (opts.schema && structuredOk) {
    try {
      data = await send({ ...base, output_config: { format: { type: "json_schema", schema: opts.schema } } });
      mode = "schema";
    } catch (e) {
      // Only a refusal of the format itself switches to plain text; any other 400 is a real error.
      if ((e as { status?: number }).status !== 400 || !/output_config|format|schema/i.test((e as Error).message)) throw e;
      console.error("structured output refused; asking for plain JSON", (e as Error).message);
      structuredOk = false;
    }
  }
  if (!data) data = await send(opts.schema
    ? { ...base, messages: msgs(prompt + "\n\nReply with only one JSON object, nothing before or after it.") } : base);
  const ms = Date.now() - t0, u: Usage = data.usage ?? {};
  // How long Claude took and what it read and wrote, so speed and cost can be compared before and after a change.
  console.log("claude", model, `${ms}ms`, `in ${u.input_tokens ?? "?"} out ${u.output_tokens ?? "?"}`,
    `cache read ${u.cache_read_input_tokens ?? 0} write ${u.cache_creation_input_tokens ?? 0}`, mode,
    // What the output tokens were spent on: each content block's type and length, to explain unusually long replies.
    "blocks", (data.content ?? []).map((c: { type: string; text?: string; thinking?: string }) => `${c.type}:${(c.text ?? c.thinking ?? "").length}ch`).join(","),
    "stop", data.stop_reason);
  if (data.stop_reason === "max_tokens") {
    console.error("anthropic reply cut short", model, maxTokens);
    throw Object.assign(new Error("the review ran long and was cut short"), { call: { ms, usage: u, mode, model } });
  }
  if (data.stop_reason === "refusal") throw Object.assign(new Error("Claude declined to review this photo"), { call: { ms, usage: u, mode, model } });
  const text = (data.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
  return { text, ms, usage: u, mode, model };
}

// Short refs (c1, c2...) keep the prompt small; refMap maps them back to real closet ids afterwards.
// deno-lint-ignore no-explicit-any
function closetRefs(closet: any) {
  const refMap: Record<string, string> = {};
  const refs = (Array.isArray(closet) ? closet : []).slice(0, 250)
    // deno-lint-ignore no-explicit-any
    .filter((c: any) => c && c.id && c.label)
    // deno-lint-ignore no-explicit-any
    .map((c: any, i: number) => {
      const ref = `c${i + 1}`; refMap[ref] = String(c.id);
      return { ref, label: String(c.label).replace(/[\n\r]/g, " ").slice(0, 80), type: ITEM_TYPES.includes(String(c.type)) ? String(c.type) : "other" };
    });
  return { refs, refMap };
}

// Consistency eval (team only): score the same photo with the same inputs n times and return every run's
// checklist answers, so we can see how much the score moves when nothing changes. Saved to eval_runs (migration 016).
// deno-lint-ignore no-explicit-any
async function evalRepeat(admin: any, uid: string, body: any, apiKey: string) {
  if (!(await isModerator(admin, uid))) return json(403, { error: "Not allowed." });
  if (!body.image || body.image.length > 8_000_000) return json(400, { error: "Missing or oversized photo." });
  const n = clamp(Math.round(Number(body.n) || 5), 2, 8);
  const category = CATS.includes(String(body.category)) ? String(body.category) : "Casual/Hangout";
  const detail = String(body.detail ?? "").slice(0, 60);
  const goal = String(body.goal ?? "").replace(/["\n]/g, " ").trim().slice(0, 40);
  const buyOn = body.buy !== false;
  const label = String(body.label ?? "baseline").replace(/[^\w .:-]/g, "").slice(0, 40) || "baseline";
  const { refs, refMap } = closetRefs(body.closet);
  const model = Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5";
  const msg = analyzeMessage(category, detail, goal, closetBlock(refs), buyOn);
  const group = crypto.randomUUID();
  const one = async (i: number) => {
    let call: ClaudeCall | undefined;
    try {
      call = await askClaude(apiKey, model, body.image, msg, 4000, { system: STYLIST_SYSTEM, schema: ANALYZE_SCHEMA, noThinking: true });
      const raw = parseJson(call.text), out = normalize(raw, goal, refMap, buyOn);
      const keys = Object.keys(RUBRIC(category, goal)).filter((k) => k !== "goal" || goal);
      const checks = Object.fromEntries(keys.map((k) => [k, (Array.isArray(raw?.dims?.[k]?.checks) ? raw.dims[k].checks : []).slice(0, RUBRIC(category, goal)[k].length).map((x: unknown) => (x === 1 || x === true || x === "1") ? 1 : 0)]));
      recordCall(admin, uid, "eval", call, true);
      admin.from("eval_runs").insert({ group_id: group, user_id: uid, fit_id: body.fit_id ?? null, label, run_index: i, score: out.score, checks, ms: call.ms,
        input_tokens: call.usage.input_tokens ?? null, output_tokens: call.usage.output_tokens ?? null, praise: out.praise ?? null, nudge: out.nudge ?? null })
        .then(({ error }: { error: { message: string } | null }) => { if (error) console.error("eval_runs", error.message); });
      return { ok: true, score: out.score, checks, ms: call.ms, praise: out.praise, nudge: out.nudge };
    } catch (e) {
      recordCall(admin, uid, "eval", call ?? (e as { call?: ClaudeCall }).call, false, String((e as Error).message ?? ""));
      return { ok: false, error: String((e as Error).message ?? "failed").slice(0, 120) };
    }
  };
  // The first run alone writes the cache; the rest run side by side and read it.
  const first = await one(0);
  const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => one(i + 1)));
  const rub = RUBRIC(category, goal);
  return json(200, { group, label, category, runs: [first, ...rest], rubric: Object.fromEntries(Object.keys(rub).filter((k) => k !== "goal" || goal).map((k) => [k, rub[k]])) });
}

// Keep one row per Claude call (time, tokens, cache use, success) so before/after numbers don't depend on how long
// the function logs are kept. Best effort: never awaited, never fails the request. Needs migration 015_ai_calls.sql.
// deno-lint-ignore no-explicit-any
function recordCall(admin: any, uid: string, action: string, c: Partial<ClaudeCall> | undefined, ok: boolean, error = "") {
  if (!c || c.ms == null) return;
  const u = c.usage ?? {};
  admin.from("ai_calls").insert({ user_id: uid, action, model: c.model ?? null, mode: c.mode ?? null, ms: c.ms, ok,
    input_tokens: u.input_tokens ?? null, output_tokens: u.output_tokens ?? null,
    cache_read_tokens: u.cache_read_input_tokens ?? 0, cache_write_tokens: u.cache_creation_input_tokens ?? 0,
    error: error ? error.slice(0, 200) : null })
    .then(({ error: e }: { error: { message: string } | null }) => { if (e && !/ai_calls/.test(e.message)) console.error("ai_calls", e.message); });
}

/* ------------------------------------------------------------------ Photoroom: cut-out and backdrops */

// One quiet scene per occasion. Kept soft and uncluttered so the outfit stays the focus.
const SCENES: Record<string, string> = {
  "Beach/Resort": "a quiet beach with pale sand and a soft hazy ocean horizon",
  "Travel Day": "a bright, airy airport terminal with soft daylight",
  "Active/Workout": "a calm park path in soft morning light",
  "Casual/Hangout": "a cozy neighborhood cafe with warm window light",
  "Errands": "a quiet tree-lined city sidewalk with small shopfronts",
  "WFH": "a bright minimal living room with plants and soft daylight",
  "Around the House": "a cozy living room with a soft throw on the sofa and warm lamp light",
  "Office": "a modern office lobby in soft neutral tones",
  "Work Event": "an elegant conference venue foyer with warm lighting",
  "Get Fancy": "an elegant venue with soft warm evening light",
  "Night Out": "a city street at dusk with soft warm bokeh lights",
  "Festival": "an outdoor festival field at golden hour",
};

function themedPrompt(category: string, detail: string) {
  const scene = SCENES[category] ?? "a softly lit, uncluttered everyday setting";
  const lead = detail ? `A setting that suggests ${detail}: ` : "";
  return `${lead}${scene}. Softly blurred background, muted natural colors, shallow depth of field, ` +
    `photorealistic, uncluttered, no other people, no text.`;
}

async function backdrop(key: string, image: string, mode: string, category: string, detail: string) {
  const bytes = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
  const form = new FormData();
  form.append("imageFile", new Blob([bytes], { type: "image/jpeg" }), "fit.jpg");
  // Keep the photo's own size and framing, so the app can put the real face back exactly where it was
  // (faces are covered on the phone before the photo is sent here).
  form.append("outputSize", "originalImage");
  form.append("referenceBox", "originalImage");
  form.append("padding", "0");
  // JPEG instead of the default PNG: the backdrop fills the frame, so no transparency is needed,
  // and the file is several times smaller, so it reaches the phone much faster.
  form.append("export.format", "jpeg");
  // Keep clothing colors true to life while evening out the light.
  form.append("lighting.mode", "ai.preserve-hue-and-saturation");

  const headers: Record<string, string> = { "x-api-key": key };
  if (mode === "studio") {
    form.append("background.color", "F2F1EE");
    form.append("shadow.mode", "ai.soft");
  } else {
    form.append("background.prompt", themedPrompt(category, detail));
    form.append("background.seed", "117879368");
    const model = Deno.env.get("PHOTOROOM_BG_MODEL");
    if (model) headers["pr-ai-background-model-version"] = model;
  }

  const res = await fetch("https://image-api.photoroom.com/v2/edit", { method: "POST", headers, body: form });
  if (!res.ok) {
    console.error("photoroom", res.status, (await res.text()).slice(0, 300));
    const msg = res.status === 402 ? "The Photoroom account is out of credits." :
      res.status === 429 ? "Photoroom is busy. Try again in a minute." :
      "Photoroom couldn't edit this photo. Try a clearer full-length shot.";
    return json(502, { error: msg });
  }
  return new Response(res.body, {
    headers: { ...CORS, "Content-Type": res.headers.get("Content-Type") ?? "image/jpeg", "Cache-Control": "no-store" },
  });
}

/* ------------------------------------------------------------------ notifications (Web Push) */
// Standard Web Push (RFC 8291 encryption, RFC 8292 VAPID signing) with the built-in Web Crypto API.
// The app's signing key is created here on first use and kept in app_keys, so there's no key to set up by hand.

const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
async function hmac(key: BufferSource, data: BufferSource) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

type Vapid = { publicKey: string; privateJwk: JsonWebKey };
// deno-lint-ignore no-explicit-any
async function vapidKeys(admin: any): Promise<Vapid> {
  const { data } = await admin.from("app_keys").select("value").eq("name", "vapid").maybeSingle();
  if (data?.value?.publicKey) return data.value as Vapid;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const value: Vapid = { publicKey: b64u(await crypto.subtle.exportKey("raw", pair.publicKey)), privateJwk: await crypto.subtle.exportKey("jwk", pair.privateKey) };
  // If two requests race, the first saved key wins and both use it.
  await admin.from("app_keys").upsert({ name: "vapid", value }, { onConflict: "name", ignoreDuplicates: true });
  const again = await admin.from("app_keys").select("value").eq("name", "vapid").maybeSingle();
  return (again.data?.value as Vapid) ?? value;
}

async function vapidHeader(endpoint: string, v: Vapid) {
  const aud = new URL(endpoint).origin, exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const unsigned = `${b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })))}.${b64u(enc.encode(JSON.stringify({ aud, exp, sub: "mailto:WearAboutApp@gmail.com" })))}`;
  const key = await crypto.subtle.importKey("jwk", v.privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${v.publicKey}`;
}

// Encrypt a payload for one subscription (aes128gcm content coding).
export async function encryptPush(payload: Uint8Array, p256dh: string, authSecret: string) {
  const uaPublic = unb64u(p256dh), auth = unb64u(authSecret);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, concat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);   // record size 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, sealed);
}

// deno-lint-ignore no-explicit-any
/* Apple Push Notification service, for the iPhone app. Set these secrets in Supabase once you have an APNs key:
   APNS_KEY_ID, APNS_TEAM_ID, APNS_KEY (the whole .p8 file), APNS_BUNDLE_ID, and APNS_SANDBOX=true while testing from Xcode. */
let apnsJwt = { token: "", at: 0 };
async function apnsToken() {
  if (apnsJwt.token && Date.now() - apnsJwt.at < 40 * 60e3) return apnsJwt.token;   // Apple wants a fresh one every 20-60 minutes
  const kid = Deno.env.get("APNS_KEY_ID"), iss = Deno.env.get("APNS_TEAM_ID"), pem = Deno.env.get("APNS_KEY");
  if (!kid || !iss || !pem) return null;
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const unsigned = `${b64u(enc.encode(JSON.stringify({ alg: "ES256", kid })))}.${b64u(enc.encode(JSON.stringify({ iss, iat: Math.floor(Date.now() / 1000) })))}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned));
  apnsJwt = { token: `${unsigned}.${b64u(sig)}`, at: Date.now() };
  return apnsJwt.token;
}
async function sendApns(admin: any, endpoint: string, msg: { title: string; body: string; url: string }) {
  const jwt = await apnsToken(), topic = Deno.env.get("APNS_BUNDLE_ID") || "com.wearaboutapp.wearabout";
  if (!jwt) { console.error("apns: APNS_* secrets not set"); return; }
  const host = Deno.env.get("APNS_SANDBOX") === "true" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const token = endpoint.slice(5);
  const res = await fetch(`https://${host}/3/device/${token}`, { method: "POST", headers: {
    authorization: `bearer ${jwt}`, "apns-topic": topic, "apns-push-type": "alert", "apns-priority": "10", "content-type": "application/json" },
    body: JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: "default" }, url: msg.url }) });
  if (res.status === 410 || res.status === 400 && (await res.clone().text()).includes("BadDeviceToken")) await admin.from("push_subs").delete().eq("endpoint", endpoint);
  else if (!res.ok) console.error("apns", res.status, (await res.text()).slice(0, 200));
}

async function sendPush(admin: any, v: Vapid, sub: { endpoint: string; p256dh: string; auth: string }, msg: { title: string; body: string; url: string }) {
  if (sub.endpoint.startsWith("apns:")) { try { await sendApns(admin, sub.endpoint, msg); } catch (e) { console.error("apns", String(e)); } return; }
  try {
    const body = await encryptPush(enc.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
    const res = await fetch(sub.endpoint, { method: "POST", body, headers: {
      "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal",
      Authorization: await vapidHeader(sub.endpoint, v) } });
    if (res.status === 404 || res.status === 410) await admin.from("push_subs").delete().eq("endpoint", sub.endpoint);   // phone turned it off
    else if (!res.ok) console.error("push", res.status, (await res.text()).slice(0, 200));
  } catch (e) { console.error("push", String(e)); }
}

const OCC_WORD: Record<string, string> = { "Casual/Hangout": "", "Active/Workout": "workout ", "Beach/Resort": "beach ", "Get Fancy": "dressed-up ", "Travel Day": "travel ", "Work Event": "work event ", "Night Out": "night out ", "Errands": "", "WFH": "WFH ", "Around the House": "lounge ", "Office": "office ", "Festival": "festival " };

// Called by the database (see 008_notifications.sql) when a post or friendship is added.
// It only trusts what it re-reads from the database, and each person gets at most one per friend, per kind, per day.
// deno-lint-ignore no-explicit-any
async function handleNotify(admin: any, body: any) {
  const rec = body?.record ?? {};
  const recent = (ts: string) => ts && Date.now() - new Date(ts).getTime() < 10 * 60e3;
  let sender = "", recipients: string[] = [], kind = "", msg = { title: "WearAbout", body: "", url: "./" };

  if (body.table === "posts" && rec.id) {
    const { data: post } = await admin.from("posts").select("id,user_id,category,created_at").eq("id", rec.id).maybeSingle();
    if (!post || !recent(post.created_at)) return json(200, { ok: true });
    sender = post.user_id; kind = "post";
    const [{ data: out }, { data: inc }] = await Promise.all([
      admin.from("friendships").select("friend_id").eq("user_id", sender),
      admin.from("friendships").select("user_id").eq("friend_id", sender),
    ]);
    const back = new Set((inc ?? []).map((r: { user_id: string }) => r.user_id));
    recipients = (out ?? []).map((r: { friend_id: string }) => r.friend_id).filter((id: string) => back.has(id));
    const { data: p } = await admin.from("profiles").select("handle").eq("id", sender).maybeSingle();
    msg = { title: `${p?.handle || "A friend"} just posted`, body: `New ${OCC_WORD[post.category] ?? ""}fit on WearAbout ${({ "Night Out": "🌙", "Festival": "🎪", "Travel Day": "✈️", "Beach/Resort": "🏖️" } as Record<string, string>)[post.category] ?? "💛"}`, url: "./?go=feed" };
  } else if (body.table === "friendships" && rec.user_id && rec.friend_id) {
    // Tell the other person once the friendship is mutual.
    const { data: rows } = await admin.from("friendships").select("user_id,friend_id,created_at")
      .or(`and(user_id.eq.${rec.user_id},friend_id.eq.${rec.friend_id}),and(user_id.eq.${rec.friend_id},friend_id.eq.${rec.user_id})`);
    if ((rows ?? []).length < 2 || !(rows ?? []).some((r: { created_at: string }) => recent(r.created_at))) return json(200, { ok: true });
    sender = rec.user_id; recipients = [rec.friend_id]; kind = "friend";
    const { data: p } = await admin.from("profiles").select("handle").eq("id", sender).maybeSingle();
    msg = { title: "New friend on WearAbout", body: `You and ${p?.handle || "a friend"} are now friends 💛`, url: "./?go=friends" };
  } else if (body.table === "piece_asks" && rec.id) {
    // "Love this piece?": a new ask tells the poster; an answer tells the person who asked.
    const { data: a } = await admin.from("piece_asks").select("id,post_id,piece,asker,created_at,answered_at,answer_brand,answer_public").eq("id", rec.id).maybeSingle();
    if (!a) return json(200, { ok: true });
    const { data: post } = await admin.from("posts").select("id,user_id,pieces").eq("id", a.post_id).maybeSingle();
    if (!post) return json(200, { ok: true });
    const label = String(((post.pieces ?? []) as any[])[a.piece]?.label || "piece").toLowerCase();
    if (a.answered_at) {
      if (!recent(a.answered_at)) return json(200, { ok: true });
      sender = post.user_id; recipients = [a.asker]; kind = "answer";
      const { data: p } = await admin.from("profiles").select("handle").eq("id", sender).maybeSingle();
      msg = { title: `${p?.handle || "Your friend"} answered 💛`, body: `Their ${label}: ${a.answer_brand || "tap to see"}`, url: `./?go=feed&post=${post.id}` };
    } else {
      if (!recent(a.created_at)) return json(200, { ok: true });
      sender = a.asker; recipients = [post.user_id]; kind = "ask";
      const { data: p } = await admin.from("profiles").select("handle").eq("id", sender).maybeSingle();
      msg = { title: `${p?.handle || "A friend"} loves your ${label} 👀`, body: "Tap to tell them where it's from.", url: `./?go=feed&post=${post.id}` };
    }
  } else if (body.table === "comments" && rec.id) {
    // A friend commented on your look: tell the poster (never for your own comments).
    const { data: c } = await admin.from("comments").select("id,post_id,user_id,body,created_at").eq("id", rec.id).maybeSingle();
    if (!c || !recent(c.created_at)) return json(200, { ok: true });
    const { data: post } = await admin.from("posts").select("id,user_id").eq("id", c.post_id).maybeSingle();
    if (!post || post.user_id === c.user_id) return json(200, { ok: true });
    sender = c.user_id; recipients = [post.user_id]; kind = "comment";
    const { data: p } = await admin.from("profiles").select("handle").eq("id", sender).maybeSingle();
    const text = String(c.body || "").trim();
    msg = { title: `${p?.handle || "A friend"} commented on your fit 💬`, body: text.length > 80 ? text.slice(0, 77) + "…" : text, url: `./?go=feed&post=${post.id}` };
  } else if (body.table === "reports" && rec.id) {
    // A new report: tell every moderator right away (no daily limit, no off switch).
    const { data: r } = await admin.from("reports").select("id,reason,created_at").eq("id", rec.id).maybeSingle();
    if (!r || !recent(r.created_at)) return json(200, { ok: true });
    const { data: mods } = await admin.from("moderators").select("user_id");
    const ids = (mods ?? []).map((m: { user_id: string }) => m.user_id);
    if (!ids.length) return json(200, { ok: true });
    const { data: subs } = await admin.from("push_subs").select("endpoint,p256dh,auth,user_id").in("user_id", ids);
    const v = await vapidKeys(admin);
    const m = { title: "New report to review", body: `${r.reason}. Review it within 24 hours.`, url: "./?go=reports" };
    await Promise.all((subs ?? []).map((s: { endpoint: string; p256dh: string; auth: string }) => sendPush(admin, v, s, m)));
    return json(200, { ok: true, sent: (subs ?? []).length });
  } else return json(200, { ok: true });

  if (!recipients.length) return json(200, { ok: true });
  // Respect each person's switches.
  // Asks, answers and comments follow the "Friend posts" switch.
  const prefCol = kind === "friend" ? "notify_friends" : "notify_posts";
  const { data: prefs } = await admin.from("user_settings").select(`user_id,${prefCol}`).in("user_id", recipients);
  const off = new Set((prefs ?? []).filter((r: Record<string, unknown>) => r[prefCol] === false).map((r: { user_id: string }) => r.user_id));
  recipients = recipients.filter((id) => !off.has(id));
  if (!recipients.length) return json(200, { ok: true });
  // One per friend, per kind, per day: only the rows that are new get a notification.
  const { data: fresh } = await admin.from("push_log").upsert(recipients.map((r) => ({ recipient: r, sender, kind })), { onConflict: "recipient,sender,kind,day", ignoreDuplicates: true }).select("recipient");
  const send = new Set((fresh ?? []).map((r: { recipient: string }) => r.recipient));
  if (!send.size) return json(200, { ok: true });
  const { data: subs } = await admin.from("push_subs").select("endpoint,p256dh,auth,user_id").in("user_id", [...send]);
  if (!(subs ?? []).length) return json(200, { ok: true });
  const v = await vapidKeys(admin);
  await Promise.all((subs ?? []).map((s: { endpoint: string; p256dh: string; auth: string }) => sendPush(admin, v, s, msg)));
  return json(200, { ok: true, sent: (subs ?? []).length });
}

/* ------------------------------------------------------------------ moderation (reports) */

async function isModerator(admin: any, uid: string) {
  const { data } = await admin.from("moderators").select("user_id").eq("user_id", uid).maybeSingle();
  return !!data;
}
// Open reports, newest first, with the reported photo and who's involved.
async function modList(admin: any) {
  const { data: reps, error } = await admin.from("reports").select("id,post_id,reported_user,reporter,reason,details,image_path,created_at")
    .is("reviewed_at", null).order("created_at", { ascending: false }).limit(50);
  if (error) return json(500, { error: error.message });
  const people = [...new Set((reps ?? []).flatMap((r: any) => [r.reported_user, r.reporter]).filter(Boolean))];
  const { data: profs } = people.length ? await admin.from("profiles").select("id,handle").in("id", people) : { data: [] };
  const name = (id: string) => (profs ?? []).find((p: any) => p.id === id)?.handle || "Someone";
  const paths = [...new Set((reps ?? []).map((r: any) => r.image_path).filter(Boolean))] as string[];
  const { data: signed } = paths.length ? await admin.storage.from("posts").createSignedUrls(paths, 3600) : { data: [] };
  const urlFor = (p: string) => (signed ?? []).find((x: any) => x.path === p)?.signedUrl || null;
  // How many reports each person has had in total, to spot repeat problems.
  const counts: Record<string, number> = {};
  if (people.length) {
    const { data: all } = await admin.from("reports").select("reported_user").in("reported_user", people);
    for (const r of all ?? []) counts[r.reported_user] = (counts[r.reported_user] ?? 0) + 1;
  }
  const { data: live } = await admin.from("posts").select("id").in("id", (reps ?? []).map((r: any) => r.post_id).filter(Boolean));
  const liveIds = new Set((live ?? []).map((p: any) => p.id));
  return json(200, { reports: (reps ?? []).map((r: any) => ({
    id: r.id, reason: r.reason, details: r.details, created_at: r.created_at,
    post_id: r.post_id, post_live: liveIds.has(r.post_id), image: r.image_path ? urlFor(r.image_path) : null,
    reported_user: r.reported_user, reported_name: name(r.reported_user), reported_count: counts[r.reported_user] ?? 0,
    reporter_name: name(r.reporter),
  })) });
}
// Decide a report: dismiss it, remove the post, or remove the post and ban the person.
async function modResolve(admin: any, uid: string, id: unknown, decision: unknown) {
  if (!["dismiss", "remove", "ban", "illegal"].includes(String(decision))) return json(400, { error: "Unknown decision." });
  const { data: r } = await admin.from("reports").select("id,post_id,reported_user,image_path,created_at").eq("id", id).maybeSingle();
  if (!r) return json(404, { error: "Report not found." });
  if (decision === "illegal") return modIllegal(admin, uid, r);
  const removePost = async (postId: string) => {
    const { data: p } = await admin.from("posts").select("id,image_path,plugs").eq("id", postId).maybeSingle();
    if (!p) return;
    const files = [p.image_path, ...((p.plugs ?? []) as any[]).map((x) => x.img)].filter(Boolean);
    if (files.length) await admin.storage.from("posts").remove(files);
    await admin.from("posts").delete().eq("id", postId);
  };
  // Close every open report about the same post (or, for a ban, about the same person) first,
  // because removing the post clears post_id on its reports.
  let q = admin.from("reports").update({ reviewed_at: new Date().toISOString(), decision: String(decision) }).is("reviewed_at", null);
  q = decision === "ban" && r.reported_user ? q.eq("reported_user", r.reported_user) : r.post_id ? q.eq("post_id", r.post_id) : q.eq("id", r.id);
  const { error: upErr } = await q;
  if (upErr) return json(500, { error: upErr.message });
  if (decision !== "dismiss" && r.post_id) await removePost(r.post_id);
  if (decision === "ban" && r.reported_user && r.reported_user !== uid) {
    const { data: theirs } = await admin.from("posts").select("id").eq("user_id", r.reported_user);
    for (const p of theirs ?? []) await removePost(p.id);
    const { error } = await admin.auth.admin.updateUserById(r.reported_user, { ban_duration: "876000h" });
    if (error) return json(500, { error: "Couldn't ban: " + error.message });
  }
  return json(200, { ok: true });
}

// Illegal content (e.g. child sexual abuse material): federal law (18 U.S.C. 2258A) requires reporting it to NCMEC
// and preserving it, so instead of deleting, lock a copy in the private evidence bucket, take the post down,
// ban the account, and hand back the details needed for the CyberTipline report.
async function modIllegal(admin: any, uid: string, r: any) {
  const { data: post } = r.post_id ? await admin.from("posts").select("id,user_id,image_path,plugs,caption,created_at").eq("id", r.post_id).maybeSingle() : { data: null };
  const files = [post?.image_path ?? r.image_path, ...(((post?.plugs ?? []) as any[]).map((x) => x.img))].filter(Boolean) as string[];
  const kept: string[] = [];
  for (const f of [...new Set(files)]) {
    const { data: blob } = await admin.storage.from("posts").download(f);
    if (!blob) continue;
    const dest = `report-${r.id}/${f.replaceAll("/", "_")}`;
    const { error } = await admin.storage.from("evidence").upload(dest, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
    if (error) return json(500, { error: "Couldn't preserve the evidence (run 011 in Supabase first): " + error.message });
    kept.push(dest);
  }
  await admin.from("reports").update({ reviewed_at: new Date().toISOString(), decision: "illegal", evidence_path: kept.join(",") })
    .is("reviewed_at", null).eq("reported_user", r.reported_user);
  if (post) {
    if (files.length) await admin.storage.from("posts").remove(files);
    await admin.from("posts").delete().eq("id", post.id);
  }
  let who: any = null;
  if (r.reported_user && r.reported_user !== uid) {
    await admin.auth.admin.updateUserById(r.reported_user, { ban_duration: "876000h" });
    const { data } = await admin.auth.admin.getUserById(r.reported_user);
    const { data: prof } = await admin.from("profiles").select("handle").eq("id", r.reported_user).maybeSingle();
    who = { id: r.reported_user, email: data?.user?.email ?? null, name: prof?.handle ?? null, joined: data?.user?.created_at ?? null, last_sign_in: data?.user?.last_sign_in_at ?? null };
  }
  return json(200, { ok: true, illegal: {
    report_id: r.id, reported_at: r.created_at, posted_at: post?.created_at ?? null, caption: post?.caption ?? null,
    user: who, evidence: kept.map((k) => `evidence/${k}`),
  } });
}

/* ------------------------------------------------------------------ voice (ElevenLabs) */

// Reads a short stylist note aloud in the WearAbout voice. Each clip is saved under the person's own folder,
// so playing the same note again costs nothing. No key set: the app falls back to the phone's own voice.
async function speak(admin: ReturnType<typeof createClient>, uid: string, rawText: unknown) {
  // Either naming works: ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID, or the stylist names used in this project's Secrets.
  const env = (...names: string[]) => names.map((n) => Deno.env.get(n)).find((v) => v && v.trim())?.trim();
  const key = env("ELEVENLABS_API_KEY", "elevenlabs_stylist_API_key", "ELEVENLABS_STYLIST_API_KEY");
  const voice = env("ELEVENLABS_VOICE_ID", "elevenlabs_stylist_voice", "ELEVENLABS_STYLIST_VOICE");
  if (!key || !voice) return json(501, { error: "voice off" });
  const text = String(rawText ?? "").replace(/\s+/g, " ").trim().slice(0, 450);
  if (!text) return json(400, { error: "Nothing to read." });
  const model = Deno.env.get("ELEVENLABS_MODEL") ?? "eleven_flash_v2_5";
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${voice}|${model}|${text}`)));
  const path = `${uid}/voice/${Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("")}.mp3`;
  const audio = (bytes: ArrayBuffer | Blob) => new Response(bytes, { headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400" } });

  const { data: cached } = await admin.storage.from("fits").download(path);
  if (cached) return audio(cached);

  // New clips count toward their own daily cap (saved replays are free).
  const limit = Number(Deno.env.get("VOICE_DAILY_LIMIT") ?? 40) * ((await isModerator(admin, uid)) ? 5 : 1);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await admin.from("ai_usage").select("id", { count: "exact", head: true }).eq("user_id", uid).eq("kind", "voice").gte("created_at", since);
  if ((count ?? 0) >= limit) return json(429, { error: "voice limit" });

  const t0 = Date.now();
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: model }),
  });
  if (!res.ok) {
    console.error("elevenlabs", res.status, (await res.text()).slice(0, 300));
    // Out of credits or any other refusal: the app reads it with the phone's voice instead.
    return json(res.status === 401 || res.status === 402 || res.status === 429 ? 503 : 502, { error: "voice unavailable" });
  }
  const bytes = await res.arrayBuffer();
  console.log("elevenlabs", `${Date.now() - t0}ms`, `${text.length} chars`);
  await admin.from("ai_usage").insert({ user_id: uid, kind: "voice" });
  const { error: upErr } = await admin.storage.from("fits").upload(path, bytes, { contentType: "audio/mpeg", upsert: true });
  if (upErr) console.error("voice cache", upErr.message);
  return audio(bytes);
}

/* ------------------------------------------------------------------ delete account */

// Remove every file under <uid>/ in each photo bucket (folders are listed and emptied recursively).
async function emptyFolder(admin: ReturnType<typeof createClient>, bucket: string, prefix: string): Promise<void> {
  for (let round = 0; round < 50; round++) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000 });
    if (error) throw new Error(`${bucket}: ${error.message}`);
    if (!data || !data.length) return;
    const files = data.filter((e) => e.id).map((e) => `${prefix}/${e.name}`);
    const folders = data.filter((e) => !e.id).map((e) => `${prefix}/${e.name}`);
    for (const f of folders) await emptyFolder(admin, bucket, f);
    if (!files.length) return;
    const { error: rmErr } = await admin.storage.from(bucket).remove(files);
    if (rmErr) throw new Error(`${bucket}: ${rmErr.message}`);
    if (data.length < 1000) return;
  }
}
async function deleteAccount(admin: ReturnType<typeof createClient>, uid: string) {
  try {
    for (const bucket of ["fits", "posts", "avatars"]) await emptyFolder(admin, bucket, uid);
    const { error } = await admin.auth.admin.deleteUser(uid);
    if (error) throw new Error(error.message);
    return json(200, { ok: true });
  } catch (e) {
    console.error("delete account", uid, (e as Error).message);
    return json(500, { error: "Couldn't delete your account. Try again, or email us and we'll do it for you." });
  }
}

/* ------------------------------------------------------------------ request handling */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "Use POST." });

  // Only signed-in WearAbout users can spend the AI credit.
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  type Body = { action?: string; table?: string; record?: Record<string, unknown>; image?: string; mode?: string; category?: string; detail?: string; goal?: string; buy?: boolean; closet?: { id?: string; label?: string; type?: string }[] };
  // Check the sign-in and read the photo at the same time.
  const [auth, body] = await Promise.all([
    token ? admin.auth.getUser(token) : Promise.resolve({ data: { user: null } }),
    req.json().catch(() => null) as Promise<Body | null>,
  ]);
  // Notifications: the database pings us; we re-check everything ourselves before sending.
  if (body?.action === "notify") return handleNotify(admin, body);
  // The public half of the notification key, for the app to subscribe with.
  if (body?.action === "pushkey") return json(200, { key: (await vapidKeys(admin)).publicKey });
  const user = auth.data.user;
  if (!user) return json(401, { error: "Sign in again." });
  if (!body) return json(400, { error: "Bad request." });
  // Delete my account: every photo I stored, then the account itself (which removes all my rows).
  if (body.action === "deleteAccount") return deleteAccount(admin, user.id);
  // Reviewing reports: moderators only.
  if (body.action === "modList" || body.action === "modResolve") {
    if (!(await isModerator(admin, user.id))) return json(403, { error: "Not allowed." });
    return body.action === "modList" ? modList(admin) : modResolve(admin, user.id, (body as any).id, (body as any).decision);
  }
  // Read a stylist note aloud (text only; no photo).
  if (body.action === "speak") return speak(admin, user.id, (body as any).text);
  // Photos only go to the AI services after the person has agreed in the app (App Store rule 5.1.2).
  {
    const { data: st, error: stErr } = await admin.from("user_settings").select("ai_consent_at").eq("user_id", user.id).maybeSingle();
    if (!stErr && !(st && st.ai_consent_at)) return json(403, { error: "Please agree to photo analysis first." });
  }
  if (body.action === "evalRepeat") {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json(500, { error: "Claude isn't set up yet (missing ANTHROPIC_API_KEY)." });
    return evalRepeat(admin, user.id, body, key);
  }
  const isRecap = body.action === "recap";
  if (!isRecap && (!body.image || body.image.length > 8_000_000)) return json(400, { error: "Missing or oversized photo." });

  const isBackdrop = body.action === "backdrop";
  const apiKey = Deno.env.get(isBackdrop ? "PHOTOROOM_API_KEY" : "ANTHROPIC_API_KEY");
  if (!apiKey) return json(500, { error: isBackdrop ? "Photoroom isn't set up yet (missing PHOTOROOM_API_KEY)." : "Claude isn't set up yet (missing ANTHROPIC_API_KEY)." });

  // Daily caps per person so a shared app can't run up the bills.
  const kind = isBackdrop ? "backdrop" : "style";
  // The team (anyone in the moderators table) tests a lot, so gets a much higher cap.
  const team = await isModerator(admin, user.id);
  const limit = Number(Deno.env.get(isBackdrop ? "BACKDROP_DAILY_LIMIT" : "STYLE_DAILY_LIMIT") ?? (isBackdrop ? 40 : 60)) * (team ? 10 : 1);
  const since = new Date(Date.now() - 864e5).toISOString();
  const { count } = await admin.from("ai_usage").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("kind", kind).gte("created_at", since);
  if ((count ?? 0) >= limit) return json(429, { error: `You've hit today's ${isBackdrop ? "backdrop" : "styling"} limit. Try again tomorrow.` });
  // Failed calls don't use up the limit, but they still cost money, so they get a cap of their own.
  const failCap = Number(Deno.env.get("FAILED_DAILY_LIMIT") ?? 30) * (team ? 5 : 1);
  const { count: failed } = await admin.from("ai_usage").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).eq("kind", kind + "_failed").gte("created_at", since);
  if ((failed ?? 0) >= failCap) return json(429, { error: "Something keeps going wrong with this. Please try again later." });
  const { data: use } = await admin.from("ai_usage").insert({ user_id: user.id, kind }).select("id").single();
  // A call that fails doesn't count against the daily limit: it's moved to the failed tally instead.
  const refund = async () => { if (use?.id != null) { const { error } = await admin.from("ai_usage").update({ kind: kind + "_failed" }).eq("id", use.id); if (error) console.error("usage refund", error.message); } };
  // Now and then, clear this person's usage rows older than two days so the table stays small. Not awaited.
  if (Math.random() < 0.05) {
    admin.from("ai_usage").delete().eq("user_id", user.id).lt("created_at", new Date(Date.now() - 2 * 864e5).toISOString())
      .then(({ error }) => { if (error) console.error("usage cleanup", error.message); });
  }

  const category = CATS.includes(String(body.category)) ? String(body.category) : "Casual/Hangout";
  const detail = String(body.detail ?? "").slice(0, 60);

  if (isBackdrop) {
    const res = await backdrop(apiKey, body.image, body.mode === "themed" ? "themed" : "studio", category, detail);
    if (!res.ok) await refund();
    return res;
  }
  if (isRecap) {
    // deno-lint-ignore no-explicit-any
    const fits = (Array.isArray(body.fits) ? body.fits : []).slice(0, 20).filter((f: any) => f && f.dims && typeof f.dims === "object").map((f: any) => ({
      category: CATS.includes(String(f.category)) ? String(f.category) : "Everyday",
      score: round1(clamp(Number(f.score) || 0, 0, 10)),
      dims: Object.fromEntries(Object.entries(f.dims).filter(([k]) => DIM_NAMES[k]).map(([k, d]: [string, any]) => [k, { score: round1(clamp(Number(d?.score) || 0, 0, 10)), note: String(d?.note ?? "").replace(/[\n\r]/g, " ").slice(0, 160) }])),
      tweak: f.tweak ? String(f.tweak).replace(/[\n\r]/g, " ").slice(0, 90) : "",
    }));
    if (fits.length < 3) { await refund(); return json(400, { error: "Score a few more fits first." }); }
    try {
      const out = parseJson((await askClaude(apiKey, Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5", "", recapPrompt(fits, DIM_NAMES[String(body.lever)] ?? ""), 700)).text);
      // deno-lint-ignore no-explicit-any
      const focus = (Array.isArray(out.focus) ? out.focus : []).slice(0, 3).filter((x: any) => x && x.title).map((x: any) => ({
        title: String(x.title).slice(0, 60), tip: String(x.tip ?? "").slice(0, 160), dimension: DIM_NAMES[x.dimension] ? x.dimension : null, count: clamp(Math.round(Number(x.count) || 0), 0, fits.length) }));
      return json(200, { headline: String(out.headline ?? "").slice(0, 90), summary: String(out.summary ?? "").slice(0, 300), focus, n: fits.length });
    } catch (e) {
      await refund();
      const status = (e as { status?: number }).status;
      return json(status === 429 || status === 529 ? 503 : 502, { error: "Couldn't put your summary together. Try again." });
    }
  }

  const model = Deno.env.get("CLAUDE_MODEL") ?? "claude-sonnet-5-5";
  const fast = Deno.env.get("CLAUDE_FAST_MODEL") ?? "claude-haiku-5-5";
  let call: ClaudeCall | undefined;
  const action = body.action === "guess" ? "guess" : "analyze";
  try {
    if (body.action === "guess") {
      call = await askClaude(apiKey, fast, body.image, guessPrompt(), 200, { schema: GUESS_SCHEMA });
      const out = parseJson(call.text);
      const guessed = CATS.find((c) => c.toLowerCase() === String(out?.category ?? "").toLowerCase()) ?? null;
      recordCall(admin, user.id, action, call, true);
      return json(200, { category: guessed, confidence: String(out?.confidence ?? "low").toLowerCase() });
    }
    const goal = String(body.goal ?? "").replace(/["\n]/g, " ").trim().slice(0, 40);
    const { refs, refMap } = closetRefs(body.closet);
    const buyOn = body.buy !== false;
    call = await askClaude(apiKey, model, body.image, analyzeMessage(category, detail, goal, closetBlock(refs), buyOn), 4000,
      { system: STYLIST_SYSTEM, schema: ANALYZE_SCHEMA, noThinking: true });
    const out = normalize(parseJson(call.text), goal, refMap, buyOn);
    recordCall(admin, user.id, action, call, true);
    return json(200, out);
  } catch (e) {
    await refund();
    // Say what went wrong in the Logs: before, a reply that couldn't be read failed without a trace.
    console.error(action, "failed", (e as Error).message);
    recordCall(admin, user.id, action, call ?? (e as { call?: ClaudeCall }).call, false, String((e as Error).message ?? ""));
    const status = (e as { status?: number }).status;
    if (status === 429 || status === 529) return json(503, { error: "Claude is busy. Try again in a minute." });
    const msg = String((e as Error).message ?? "");
    if (msg && !/request failed|no json/i.test(msg)) return json(422, { error: `Couldn't score this photo: ${msg}` });
    // Say why when Claude gave a reason, so it can be fixed.
    const why = msg.match(/request failed: (.+)$/i)?.[1];
    return json(502, { error: `The style review didn't come back${why ? ` (${why})` : ""}. Try again.` });
  }
});
