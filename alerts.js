// Keyword alerts: when a listing is posted, email every student whose alert keywords match it.
const User = require("./models/User");
const { sendMail } = require("./mailer");

const hits = (keys, l) => {
  const hay = `${l.title} ${l.desc} ${l.cat}`.toLowerCase();
  return (keys || []).some(k => { const t = String(k).trim().toLowerCase(); return t && hay.includes(t); });
};

async function notifyAlerts(l) {
  const users = await User.find({ _id: { $ne: l.owner }, banned: { $ne: true }, "alerts.0": { $exists: true } })
    .select("name email alerts").limit(500).lean();
  const link = `${process.env.APP_URL || "http://localhost:" + (process.env.PORT || 5000)}/item/${l._id}`;
  for (const u of users.filter(u => hits(u.alerts, l))) {
    const sent = await sendMail({ to: u.email, subject: `New on CampusXchange: ${l.title}`,
      text: `Hi ${u.name},\n\n"${l.title}" (${l.type === "donate" ? "free" : "Rs. " + l.price}) was just posted and matches one of your alerts.\nOpen it: ${link}\n\nYou can change your alert keywords in Profile.\n` });
    if (!sent) console.log(`[DEMO MODE] Alert for ${u.email}: ${l.title}`);   // no SMTP set up: shown in this terminal only
  }
}
module.exports = { notifyAlerts, hits };
