// Server-side rendering (SSR): the SERVER builds the finished HTML for  /item/:id
// (good for sharing links: the page and its preview card already contain the data, no JavaScript needed).
const router = require("express").Router();
const Listing = require("../models/Listing");
const Review = require("../models/Review");
const { wrap, validId, ratingsFor, NO_RATING } = require("../utils");

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stars = n => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));

function shell(title, desc, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&family=Instrument+Serif&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0a0b0f;color:#e8e9ee;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center;padding:20px;
background-image:radial-gradient(40vmax 40vmax at 15% 10%,rgba(124,92,255,.25),transparent 60%),radial-gradient(35vmax 35vmax at 90% 90%,rgba(212,255,63,.1),transparent 60%)}
.box{width:100%;max-width:680px;background:#12141b;border:1px solid rgba(255,255,255,.09);border-radius:26px;padding:34px;box-shadow:0 40px 100px rgba(0,0,0,.6);animation:up .8s cubic-bezier(.2,.7,.2,1)}
@keyframes up{from{opacity:0;transform:translateY(30px)}}
.logo{font-weight:800;letter-spacing:.14em;font-size:.8rem;color:#8d93a8}.logo b{color:#d4ff3f}
h1{font-family:'Instrument Serif',serif;font-weight:400;font-size:2.7rem;margin:14px 0 6px;line-height:1.05}
.tag{display:inline-block;border:1px solid rgba(255,255,255,.12);border-radius:99px;padding:4px 14px;font-size:.78rem;color:#8d93a8;margin-right:6px}
.price{font-family:'Instrument Serif',serif;font-size:3rem;color:#d4ff3f;margin:18px 0 6px}
p{color:#aab0c5;line-height:1.6}.st{color:#d4ff3f;letter-spacing:2px}
.rev{border-top:1px solid rgba(255,255,255,.08);padding:12px 0;font-size:.92rem}
.btn{display:inline-block;margin-top:22px;background:#d4ff3f;color:#0a0b0f;font-weight:700;border-radius:12px;padding:14px 26px;text-decoration:none;transition:.3s}.btn:hover{transform:translateY(-3px);box-shadow:0 14px 34px rgba(212,255,63,.3)}
small{color:#6d7390}
</style></head><body><main class="box"><div class="logo">CAMPUS<b>X</b>CHANGE</div>${body}</main></body></html>`;
}

router.get("/item/:id", wrap(async (req, res) => {
  const notFound = () => res.status(404).send(shell("Item not found | CampusXchange", "This item is not available.",
    `<h1>Item not found</h1><p>It may have been removed.</p><a class="btn" href="/">Go to CampusXchange</a>`));
  if (!validId(req.params.id)) return notFound();
  const l = await Listing.findById(req.params.id).lean();
  if (!l || l.flagged) return notFound();
  const rating = (await ratingsFor([l.owner]))[String(l.owner)] || NO_RATING;
  const reviews = (await Review.find({ seller: l.owner }).sort({ createdAt: -1 }).limit(3).lean());
  const free = l.type === "donate", gone = l.status !== "available";
  const desc = `${free ? "Free" : "Rs. " + l.price} - ${l.cat} on CampusXchange. ${l.desc || ""}`.slice(0, 160);
  res.send(shell(`${l.title} | CampusXchange`, desc, `
    <h1>${esc(l.title)}</h1>
    <span class="tag">${esc(l.cat)}</span><span class="tag">${esc(l.cond)}</span><span class="tag">${gone ? esc(l.status) : "available"}</span>
    <div class="price">${free ? "FREE" : "&#8377;" + Number(l.price).toLocaleString("en-IN")}</div>
    <p>${esc(l.desc || "No description.")}</p>
    <p>Seller: <b>${esc(l.ownerName)}</b> &middot; <span class="st">${stars(rating.avg)}</span> <small>${rating.n ? rating.avg + " (" + rating.n + " reviews)" : "no reviews yet"}</small></p>
    ${reviews.map(r => `<div class="rev"><span class="st">${stars(r.rating)}</span> ${esc(r.comment || "")} <small>- ${esc(r.reviewerName)}</small></div>`).join("")}
    <a class="btn" href="/">${gone ? "Browse other items" : "Login to request this item"}</a>
    <p><small>Page rendered on the server. Contact details are shown only after login.</small></p>`));
}));

// Terms, safety tips and privacy  ->  /terms   (linked from sign-up and the footer)
router.get("/terms", (req, res) => res.send(shell("Terms & Privacy | CampusXchange", "Rules, safety tips and privacy for CampusXchange.", `
  <h1>Terms &amp; Privacy</h1>
  <h3 style="margin:22px 0 4px">Using CampusXchange</h3>
  <p>For students of this campus only. List only items you own and describe them honestly. No weapons, drugs, alcohol, stolen or illegal goods. Payment is cash, in person: CampusXchange does not handle money and is not part of any deal. Admins can hide listings and suspend accounts that break these rules. Listings expire after 60 days unless you renew them.</p>
  <h3 id="safety" style="margin:22px 0 4px">Meeting safely</h3>
  <p>Meet in a busy public spot on campus (library entrance, canteen, main gate or security desk) in daylight. Check the item before you pay, never pay in advance, never share OTPs or bank details, and bring a friend for big items. Report anything suspicious with the report button.</p>
  <h3 style="margin:22px 0 4px">Your data</h3>
  <p>We store your name, phone, email, a hashed password, your listings, requests, messages, reviews, wishlist and alert keywords. Your phone and email are shown only to logged-in students. Chats can be read only by the two people in them. Your email is used for password reset codes and for the keyword alerts you set. The AI helper sends the item title or your question to Groq, so do not type personal details into it. To delete your account, ask an admin.</p>
  <p><small>This is a template for a college project: adapt it to your institution's policies.</small></p>
  <a class="btn" href="/">Back to CampusXchange</a>`)));

module.exports = router;
