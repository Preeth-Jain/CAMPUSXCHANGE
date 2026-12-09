// Sends emails with nodemailer when SMTP is configured in .env.
// If it is not configured (or nodemailer is not installed), sendMail returns false and the caller uses DEMO MODE.
let nodemailer = null;
try { nodemailer = require("nodemailer"); } catch { /* optional package */ }
let transport = null;

function getTransport() {
  if (transport) return transport;
  if (!nodemailer || !process.env.SMTP_HOST) return null;
  const port = Number(process.env.SMTP_PORT || 465);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
  return transport;
}

async function sendMail({ to, subject, text }) {
  const t = getTransport();
  if (!t) return false;
  try { await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text }); return true; }
  catch (e) { console.warn("Email failed:", e.message); return false; }
}

module.exports = { sendMail };
