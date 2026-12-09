// stats dashboard, Groq AI listing helper, chat bot
const router = require("express").Router();
const Listing = require("../models/Listing");
const User = require("../models/User");
const { wrap, liveFilter } = require("../utils");

const CATS = ["Books", "Electronics", "Cycles", "Furniture", "Stationery", "Clothing", "Sports", "Other"];

// ---------- IMPACT DASHBOARD ----------
router.get("/stats", wrap(async (req, res) => {
  const [students, all] = await Promise.all([User.countDocuments(), Listing.find({ flagged: false }).lean()]);
  const byCat = {};
  all.forEach(l => (byCat[l.cat] = (byCat[l.cat] || 0) + 1));
  const sold = all.filter(l => l.status === "sold"), given = all.filter(l => l.status === "donated");
  res.json({
    students, byCat,
    available: all.filter(l => l.status === "available").length,
    sold: sold.length, given: given.length,
    itemsReused: sold.length + given.length,
    moneyMoved: sold.reduce((s, l) => s + l.price, 0)
  });
}));


// ---------- Groq API ----------
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

let lastError = "";
let lastModel = "";

async function groq(prompt, { json = false, system } = {}) {
  const key = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-120b";

  if (!key) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(GROQ_URL, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`
      },
      body: JSON.stringify({
        model,
        messages: [
          ...(system ? [{ role: "system", content: system }] : []),
          { role: "user", content: prompt }
        ],
        max_completion_tokens: 1024,
        ...(json ? { response_format: { type: "json_object" } } : {})
      })
    });

    const data = await response.json();

    if (!response.ok) {
      lastError = data.error?.message || `HTTP ${response.status}`;
      console.error("Groq error:", lastError);
      return null;
    }

    const answer = data.choices?.[0]?.message?.content?.trim();

    if (!answer) {
      lastError = "Empty response from Groq";
      return null;
    }

    lastModel = model;
    lastError = "";
    return answer;

  } catch (error) {
    lastError = error.name === "AbortError"
      ? "Request timed out"
      : error.message;

    console.error("Groq error:", lastError);
    return null;

  } finally {
    clearTimeout(timer);
  }
}

// End Groq API helper

// simple per-IP limit so nobody can burn your free quota: 15 AI calls per minute
const hits = new Map();
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();
function limit(req, res, next) {
  const now = Date.now(), list = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (list.length >= 15) return res.status(429).json({ error: "Too many AI requests. Please wait a minute." });
  list.push(now); hits.set(req.ip, list); next();
}

// check that Groq works  ->  GET /api/ai/status   (open http://localhost:5000/api/ai/status in the browser)
router.get("/ai/status", limit, wrap(async (req, res) => {
  if (!process.env.GROQ_API_KEY) return res.json({ enabled: false, message: "No GROQ_API_KEY in .env, so built-in replies are used." });
  const text = await groq("Reply with the single word OK.");
  res.json(text ? { enabled: true, working: true, model: lastModel, reply: text.slice(0, 40) }
                : { enabled: true, working: false, error: lastError || "No answer received" });
}));

// AI listing helper  ->  POST /api/ai/listing  { hint }
router.post("/ai/listing", limit, wrap(async (req, res) => {
  const hint = String(req.body.hint || "").trim().slice(0, 100);
  if (!hint) return res.status(400).json({ error: "Type the item title first" });
const text = await groq(
    `A college student in India wants to sell or donate this used item: "${hint}". Reply ONLY as JSON with keys: title (string, clean and short), description (string, 2 friendly sentences, no made-up specs), category (one of ${JSON.stringify(CATS)}), price (number in Indian rupees, realistic for a used item).`, { json: true });
  if (text) {
    try {
      const d = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim());
      return res.json({ title: d.title || hint, description: d.description || "", category: CATS.includes(d.category) ? d.category : "Other",
                        price: Math.max(0, Math.round(+d.price || 0)), source: "groq" });
    } catch { /* unreadable answer: use the simple draft below */ }
  }
  const h = hint.toLowerCase();
  const guess = [["Books", /book|notes|novel|guide/], ["Electronics", /laptop|phone|calculator|charger|mouse|earphone|headphone/],
    ["Cycles", /cycle|bike|bicycle/], ["Furniture", /chair|table|lamp|shelf|desk|bed/], ["Stationery", /pen|pencil|file|notebook/],
    ["Clothing", /shirt|jacket|hoodie|coat|shoe/], ["Sports", /bat|ball|racket|football|cricket/]].find(([, re]) => re.test(h));
  res.json({ title: hint, description: `${hint} in good, usable condition. Meet on campus to see it before you pay.`,
             category: guess ? guess[0] : "Other", price: 0, source: "basic" });
}));

// ---- retrieval: find the listings that match the question, then give them to the AI as facts ----
// (this is the idea behind LangChain / LlamaIndex "RAG": retrieve relevant data, then let the LLM answer from it)
const STOP = new Set("any the are there have has for you can find want need buy sell looking anyone with how what where does this that please show items item available campus have got some".split(" "));
async function findListings(question) {
  const words = (question.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(w => !STOP.has(w));
  if (!words.length) return [];
  const all = await Listing.find({ ...liveFilter(), status: "available" }).select("title desc cat price type ownerName").limit(300).lean();
  return all.map(l => ({ l, score: words.filter(w => `${l.title} ${l.desc} ${l.cat}`.toLowerCase().includes(w)).length }))
            .filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5).map(x => x.l);
}
const priceText = l => l.type === "donate" ? "free" : "Rs. " + l.price;
const listingContext = hits => hits.length
  ? "Listings available right now that match the question (mention only these, never invent items):\n" + hits.map(l => `- ${l.title} (${l.cat}, ${priceText(l)}, by ${l.ownerName})`).join("\n") + "\n\n"
  : "No listing matches this question right now, so do not name any specific item.\n\n";

// chat bot  ->  POST /api/chat  { message }
router.post("/chat", limit, wrap(async (req, res) => {
  const m = String(req.body.message || "").trim().slice(0, 300);
  if (!m) return res.status(400).json({ error: "Type a message" });
  const hits = await findListings(m);
  const ai = await groq(m, { system: listingContext(hits) + "You are the friendly help bot of CampusXchange, a student-only campus marketplace where students buy, sell and donate second-hand items. Facts: payment is cash only, on campus; items can be donated for free; users can request items, rate sellers and report fake listings (three reports hide a listing); contact details are visible only after login. Answer in at most 3 short sentences. If asked something unrelated to the app, politely say you can only help with CampusXchange." });
  if (ai) return res.json({ reply: ai, source: "groq" });
  if (hits.length) return res.json({ reply: `I found ${hits.length} matching item${hits.length > 1 ? "s" : ""}: ` + hits.map(l => `${l.title} (${priceText(l)})`).join(", ") + ". Open Browse to see and request them.", source: "basic" });
  const q = m.toLowerCase();
  const faq = [[/pay|cash|money/, "Payments are cash only. Meet the seller on campus and pay when you receive the item."],
    [/sell|post|list/, "Login, open 'Post item', fill the form and publish. The AI helper can draft the description for you."],
    [/donat|free/, "Choose type 'donate' while posting. Donated items are free and appear in the Donation Box."],
    [/report|fake|scam/, "Use the 'Report fake listing' button on the item. Listings with several reports are hidden for review."],
    [/safe|meet/, "Always meet in a public place on campus and check the item before paying."]].find(([re]) => re.test(q));
  res.json({ reply: faq ? faq[1] : "I can help with buying, selling, donating, payments and safety on CampusXchange. Ask me anything about those!", source: "basic" });
}));

module.exports = router;
