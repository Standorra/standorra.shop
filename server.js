/**
 * Standora – Express Server für Fly.io
 *
 * Umgebungsvariablen (in Fly.io setzen mit: fly secrets set KEY=value):
 *   GMAIL_USER         → eure Gmail-Adresse, z.B. standora@gmail.com
 *   GMAIL_APP_PASSWORD → Gmail App-Passwort (16 Zeichen, ohne Leerzeichen)
 *   OWNER_EMAIL        → wohin Bestellbenachrichtigungen gehen
 */

const express    = require('express');
const nodemailer = require('nodemailer');
const path       = require('path');

const app  = express();
const PORT = process.env.PORT || 8080;

const TWINT = '+41 78 313 42 43';

// ── Middleware ──
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// ── Health Check (Fly.io braucht das) ──
app.get('/health', (_, res) => res.json({ status: 'ok' }));

// ── E-Mail-Endpunkt ──
app.post('/api/send-order', async (req, res) => {
  const d = req.body;

  // Pflichtfelder prüfen
  const required = [
    'orderNumber', 'customerName', 'customerEmail',
    'address', 'zip', 'city', 'country',
    'orderSummary', 'subtotal', 'shipping', 'total', 'orderDate'
  ];
  for (const key of required) {
    if (!d[key]) {
      return res.status(400).json({ error: `Fehlendes Feld: ${key}` });
    }
  }

  const fromEmail = process.env.FROM_EMAIL || process.env.BREVO_USER;
  const owner     = process.env.OWNER_EMAIL || fromEmail;

  if (!process.env.BREVO_USER || !process.env.BREVO_KEY) {
    console.error('BREVO_USER oder BREVO_KEY fehlt');
    return res.status(500).json({ error: 'Serverkonfiguration unvollständig' });
  }

  // Brevo SMTP – funktioniert auf Render (Gmail SMTP ist dort geblockt)
  const transporter = nodemailer.createTransport({
    host:   'smtp-relay.brevo.com',
    port:   587,
    secure: false,
    auth: {
      user: process.env.BREVO_USER,  // dein Brevo-Login (E-Mail)
      pass: process.env.BREVO_KEY,   // Brevo SMTP-Key (nicht dein Passwort)
    },
  });

  try {
    // 1) Bestätigungs-E-Mail → Kunde
    await transporter.sendMail({
      from:    `"Standora" <${fromEmail}>`,
      to:      d.customerEmail,
      subject: `Deine Bestellung bei Standora – ${d.orderNumber}`,
      html:    customerHtml(d),
    });

    // 2) Benachrichtigung → euch
    await transporter.sendMail({
      from:    `"Standora Shop" <${fromEmail}>`,
      to:      owner,
      subject: `[Neue Bestellung] ${d.orderNumber} – ${d.customerName} – ${d.total} CHF`,
      html:    ownerHtml(d),
    });

    res.json({ success: true });

  } catch (err) {
    console.error('E-Mail-Fehler:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── SPA Fallback – alle anderen Routen → index.html ──
app.get('*', (_, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Standora läuft auf http://localhost:${PORT}`);
});

// ──────────────────────────────────────
//  E-MAIL-TEMPLATES
// ──────────────────────────────────────
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function customerHtml(d) {
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><style>
  body{font-family:Arial,sans-serif;background:#f0f0f0;margin:0;padding:24px}
  .card{background:#fff;border-radius:10px;max-width:560px;margin:0 auto;overflow:hidden}
  .hd{background:#0a0a0a;padding:24px 32px}
  .logo{font-size:22px;font-weight:800;color:#fff;letter-spacing:-.5px}
  .logo span{color:#ff5c1a}
  .body{padding:32px}
  p{font-size:14px;color:#555;line-height:1.65;margin:0 0 14px}
  .summary{background:#f8f8f8;border-radius:6px;padding:16px 20px;font-size:14px;color:#333;line-height:1.7;margin:20px 0}
  .trow{display:flex;justify-content:space-between;padding:6px 0;font-size:14px;border-bottom:1px solid #eee}
  .trow:last-child{border-bottom:none}
  .ttotal{font-weight:700;font-size:16px}
  .twint{background:#fff8f5;border:2px solid #ff5c1a;border-radius:8px;padding:20px;margin:24px 0}
  .twint-title{font-weight:700;color:#ff5c1a;margin-bottom:12px;font-size:15px}
  .big{font-size:18px;font-weight:700;color:#0a0a0a}
  .ord{font-size:18px;font-weight:700;color:#ff5c1a;letter-spacing:.5px}
  .ft{background:#f0f0f0;padding:18px 32px;font-size:12px;color:#999;text-align:center}
</style></head>
<body><div class="card">
  <div class="hd"><div class="logo">Stand<span>ora</span></div></div>
  <div class="body">
    <p style="font-size:18px;font-weight:700;color:#0a0a0a;margin-bottom:8px">Hallo ${esc(d.customerName)}! 👋</p>
    <p>Vielen Dank für deine Bestellung bei Standora. Hier ist deine Übersicht:</p>
    <div class="summary">${esc(d.orderSummary).replace(/\n/g,'<br>')}</div>
    <div class="trow"><span style="color:#888">Zwischensumme</span><span>${esc(d.subtotal)} CHF</span></div>
    <div class="trow"><span style="color:#888">Versand</span><span>${esc(d.shipping)} CHF</span></div>
    <div class="trow ttotal"><span>Total</span><span>${esc(d.total)} CHF</span></div>
    <div class="twint">
      <div class="twint-title">💳 So bezahlst du</div>
      <p>Bitte überweise den Betrag via TWINT:</p>
      <p style="margin-top:10px">📱 TWINT-Nummer: <span class="big">${TWINT}</span></p>
      <p>📝 Mitteilung: <span class="ord">${esc(d.orderNumber)}</span></p>
      <p style="margin-top:10px;font-size:13px;color:#999">
        Gib unbedingt die Bestellnummer als Mitteilung an!<br>
        Wir versenden, sobald die Zahlung eingegangen ist.
      </p>
    </div>
    <p style="font-size:13px;font-weight:700;color:#555;margin-bottom:6px">Lieferadresse</p>
    <p style="font-size:14px;line-height:1.7">
      ${esc(d.customerName)}<br>${esc(d.address)}<br>${esc(d.zip)} ${esc(d.city)}<br>${esc(d.country)}
    </p>
    <p style="margin-top:20px;font-size:13px;color:#aaa">
      Bei Fragen antworte einfach auf diese Mail.<br>Dein Standora-Team
    </p>
  </div>
  <div class="ft">Standora · Handgefertigte Handy-Ständer aus der Schweiz</div>
</div></body></html>`;
}

function ownerHtml(d) {
  return `<!DOCTYPE html>
<html lang="de"><head><meta charset="UTF-8"><style>
  body{font-family:Arial,sans-serif;background:#f0f0f0;margin:0;padding:24px}
  .card{background:#fff;border-radius:10px;max-width:560px;margin:0 auto;overflow:hidden}
  .hd{background:#ff5c1a;padding:20px 28px}
  .hd h1{margin:0;font-size:18px;color:#fff;font-weight:700}
  .body{padding:28px}
  .sec{font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#aaa;margin:20px 0 8px}
  .info{background:#f8f8f8;border-radius:6px;padding:14px 18px;font-size:14px;color:#333;line-height:1.75}
  .summary{background:#f8f8f8;border-radius:6px;padding:14px 18px;font-size:14px;color:#333;line-height:1.6}
  .trow{display:flex;justify-content:space-between;padding:5px 0;font-size:14px;border-bottom:1px solid #eee}
  .trow:last-child{border-bottom:none}
  .ttotal{font-weight:700;font-size:15px;color:#ff5c1a}
</style></head>
<body><div class="card">
  <div class="hd"><h1>🛒 Neue Bestellung eingegangen</h1></div>
  <div class="body">
    <div class="sec">Bestellung</div>
    <div class="info"><b>Nummer:</b> ${esc(d.orderNumber)}<br><b>Datum:</b> ${esc(d.orderDate)}</div>
    <div class="sec">Kunde</div>
    <div class="info">
      <b>Name:</b> ${esc(d.customerName)}<br>
      <b>E-Mail:</b> ${esc(d.customerEmail)}<br>
      <b>Adresse:</b> ${esc(d.address)}, ${esc(d.zip)} ${esc(d.city)}, ${esc(d.country)}
    </div>
    <div class="sec">Artikel</div>
    <div class="summary">${esc(d.orderSummary).replace(/\n/g,'<br>')}</div>
    <div class="sec">Betrag</div>
    <div class="trow"><span style="color:#888">Zwischensumme</span><span>${esc(d.subtotal)} CHF</span></div>
    <div class="trow"><span style="color:#888">Versand</span><span>${esc(d.shipping)} CHF</span></div>
    <div class="trow ttotal"><span>Total</span><span>${esc(d.total)} CHF</span></div>
    <p style="margin-top:18px;font-size:13px;color:#aaa">Zahlung via TWINT ausstehend.</p>
  </div>
</div></body></html>`;
}
