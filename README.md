# Top Autohuolto website

The page posts enquiries to `/api/inquiries` on the same site. The server sends each enquiry to `yhteys@topautohuolto.fi` through the configured SMTP server. The email address a visitor provides is used for replies.

Use Node.js 22 or later. Run `npm ci` and `npm start` in this directory. The default preview URL is `http://127.0.0.1:4177/`. Opening `index.html` directly shows the design. Running the server is required for form submission.

## Hosting and mail delivery

Deploy `index.html`, `server.mjs`, `package.json`, and `package-lock.json` to a Node.js host. Run `npm ci` to install the dependency. Use `npm start` as the start command. Set the mail settings in the hosting provider's secret settings, or in an untracked `.env` file for local use.

| Setting | Value |
| --- | --- |
| `SMTP_HOST` | Outgoing mail server for the mailbox or authorised sender |
| `SMTP_PORT` | Port from the mail provider. Defaults to `587` for STARTTLS. Use `465` for implicit TLS. |
| `SMTP_USER` | SMTP username |
| `SMTP_PASS` | SMTP password or app password |
| `SMTP_FROM` | Optional authorised sender address when it differs from the SMTP username |
| `HOST` | Bind address. Use `0.0.0.0` if the host requires it. |
| `PORT` | Port provided by the host. Defaults to `4177` for local preview. |

After deploying over HTTPS, submit one sample enquiry and verify it arrives at `yhteys@topautohuolto.fi`.
