# ALTAMO: manual SMTP smoke test

This is a standalone developer tool, not an application mail service. There are
no checkout/status hooks, HTTP endpoints, scheduled tasks or database writes.
The sender, recipient and host are restricted to the settings approved for the
test: `info@altamo.store` → `info@altamo.store`, `mail.hosting.reg.ru:465`.

## Commands

Run from the workspace root with Node 24, Python 3 and ImageMagick available:

```sh
# Build HTML and multipart/alternative + multipart/related MIME, without sending.
node scripts/src/email-smoke-test.mjs --prepare

# Verify TLS and SMTP authentication without sending.
node scripts/src/email-smoke-test.mjs --verify

# Explicitly send the three test emails.
node scripts/src/email-smoke-test.mjs --send
```

Authentication uses only the `ALTAMO_TEST_SMTP_PASSWORD` workspace secret, loaded
by the Python process. Never put a password in a command, code file or report.
TLS certificate verification is mandatory; SMTP debugging is disabled.

The fixture is synthetic: it is not a real order, captured payment or approved
delivery tariff. Subject lines and plain-text parts explicitly identify it as a
test. HTML comes from the same production template renderer used in admin.
Logo and photos use CID image attachments, not development URLs. ImageMagick
creates email-only image derivatives; the original catalog assets are not changed.
The two email-specific transparent logo assets are attached together. Supported
clients select the light/dark version through the template's theme styles; the
light version includes a paper-colored edge for readability when an email client
forces a dark background but ignores logo switching. Original store logos are
not replaced.

## Results and retries

Generated output, MIME files and the send ledger live in the already-ignored
`.local/email-smoke-tests/` directory. Nothing there is published or committed.

- `prepared`: not sent.
- `submitting` / `uncertain`: outcome cannot be assumed; do not resend blindly.
- `accepted`: SMTP accepted the message; repeat runs skip it.

This is a serial, manually operated test tool, not a concurrent delivery queue.
Do not run send commands concurrently. Preserve the ledger between retries.
To start a new test batch, explicitly archive the previous output directory only
after checking the prior batch's outcome and obtaining approval for another send.

SMTP acceptance does **not** prove inbox placement, absence of spam filtering,
or correct rendering in Apple Mail, Gmail or Outlook. Browser rendering of the
decoded MIME HTML is a separate check, not a substitute for opening received
messages in actual desktop/mobile email clients. Mailbox-reading access is not
part of this SMTP tool.

Production mail sending and verified payment integration remain disconnected.
