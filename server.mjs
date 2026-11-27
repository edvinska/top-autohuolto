import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import nodemailer from 'nodemailer';

const recipient = 'yhteys@topautohuolto.fi';
const page = readFileSync(new URL('./index.html', import.meta.url));
const maxBodyBytes = 24 * 1024;
const received = 'Kiitos yhteydenotosta! Palaamme asiaan ja vahvistamme huoltoajan erikseen.';
const invalid = 'Tarkista lomakkeen tiedot ja yritä uudelleen.';
const failed = 'Lähetys ei onnistunut. Yritä uudelleen tai soita numeroon 044 247 9300.';

async function readForm(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) return null;
    chunks.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

function parseInquiry(fields) {
  const limits = { name: 100, phone: 50, email: 150, plate: 20, message: 1500 };
  const inquiry = {};
  for (const [name, limit] of Object.entries(limits)) {
    const values = fields.getAll(name);
    const value = values[0] || '';
    if (values.length > 1 || value.length > limit) return null;
    inquiry[name] = value.trim();
  }

  if (!inquiry.name || !inquiry.phone) return null;
  if (inquiry.email && !/^[a-z0-9.!#$%&'*+/=?^_`{|}~\-]+@[a-z0-9.-]+$/i.test(inquiry.email)) return null;

  return inquiry;
}

function respond(request, response, status, message) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.headers.accept?.includes('application/json')) {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ ok: status === 200, message }));
    return;
  }

  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  response.end(`<!doctype html><html lang="fi"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Huoltopyyntö | Top Autohuolto</title>
    <body style="margin:2rem;font:1rem/1.5 system-ui,sans-serif;background:#f2efe9;color:#20221f">
    <main><h1>Huoltopyyntö</h1><p>${message}</p>
    <p><a href="/#ajanvaraus">Takaisin yhteydenottoon</a></p></main></body></html>`);
}

export function createSiteServer(deliverInquiry) {
  return createServer(async (request, response) => {
    const path = request.url.split('?', 1)[0];
    if ((path === '/' || path === '/index.html') && ['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(page);
      return;
    }
    if (path !== '/api/inquiries') {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      respond(request, response, 405, invalid);
      return;
    }
    if (request.headers['sec-fetch-site'] === 'cross-site') {
      respond(request, response, 403, invalid);
      return;
    }
    const contentType = request.headers['content-type']?.split(';', 1)[0];
    if (contentType !== 'application/x-www-form-urlencoded') {
      respond(request, response, 415, invalid);
      return;
    }

    try {
      const fields = await readForm(request);
      if (!fields) {
        request.resume();
        respond(request, response, 413, invalid);
        return;
      }
      if (fields.get('website')?.trim()) {
        respond(request, response, 200, received);
        return;
      }
      const inquiry = parseInquiry(fields);
      if (!inquiry) {
        respond(request, response, 422, invalid);
        return;
      }

      await deliverInquiry(inquiry);
      respond(request, response, 200, received);
    } catch {
      if (!response.destroyed) respond(request, response, 503, failed);
    }
  });
}

export function createInquiryMailer(transport, sender) {
  return async inquiry => {
    const { name, phone, email, plate, message } = inquiry;
    const result = await transport.sendMail({
      from: { name: 'Top Autohuolto', address: sender },
      to: recipient,
      replyTo: email ? { address: email } : undefined,
      subject: 'Huoltopyyntö verkkosivulta',
      text: [
        `Nimi: ${name}`,
        `Puhelin: ${phone}`,
        `Sähköposti: ${email || 'Ei ilmoitettu'}`,
        `Rekisterinumero: ${plate.toUpperCase() || 'Ei ilmoitettu'}`,
        '', 'Viesti ja toivottu huoltoaika:', message || 'Ei ilmoitettu'
      ].join('\n')
    });
    if (result.accepted && !result.accepted.includes(recipient)) {
      throw new Error('The mail server did not accept the enquiry.');
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, HOST, PORT } = process.env;
  const sender = SMTP_FROM || SMTP_USER;
  let deliverInquiry = async () => { throw new Error('SMTP is not configured.'); };

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    const port = Number(SMTP_PORT || 587);
    const transport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 15000
    });
    deliverInquiry = createInquiryMailer(transport, sender);
  } else {
    console.warn('SMTP is not configured. The site can be previewed, but enquiries cannot be delivered.');
  }

  const host = HOST || '127.0.0.1';
  const port = Number(PORT || 4177);
  createSiteServer(deliverInquiry).listen(port, host, () => console.log(`Top Autohuolto listening on ${host}:${port}`));
}
