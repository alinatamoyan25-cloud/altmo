"""SMTP smoke test, restricted to the explicitly approved mailbox and server.

No debug logging, no secret files, no database and no automatic retries.
"""
import json
import os
from pathlib import Path
import smtplib
import ssl
import sys
from datetime import datetime, timezone
from email import policy
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

HOST = "mail.hosting.reg.ru"
MAILBOX = "info@altamo.store"
PASSWORD_KEY = "ALTAMO_TEST_SMTP_PASSWORD"


def build_message(item, message_id):
    message = EmailMessage(policy=policy.SMTP)
    message["From"] = f"ALTAMO <{MAILBOX}>"
    message["To"] = MAILBOX
    message["Reply-To"] = MAILBOX
    message["Subject"] = item["subject"]
    message["Date"] = formatdate(localtime=False)
    message["Message-ID"] = message_id
    message["X-ALTAMO-Test"] = "true"
    message.set_content(item["text"])
    message.add_alternative(item["html"], subtype="html")
    html_part = message.get_payload()[-1]
    for asset in item["assets"]:
        html_part.add_related(
            Path(asset["path"]).read_bytes(), maintype="image",
            subtype=asset["subtype"], cid=f'<{asset["cid"]}>',
            filename=asset["filename"], disposition="inline",
        )
    if len(message.as_bytes()) > 2_000_000:
        raise ValueError("Test message exceeds the 2 MB size limit.")
    return message


def run(action, output):
    output = Path(output)
    state_path = output / "send-state.json"
    if action != "--verify":
        items = json.loads((output / "payload.json").read_text())
        state = json.loads(state_path.read_text()) if state_path.exists() else {}
        messages = []
        for item in items:
            entry = state.setdefault(item["kind"], {
                "messageId": make_msgid(domain="altamo.store"), "status": "prepared",
            })
            message = build_message(item, entry["messageId"])
            (output / f'{item["kind"]}.eml').write_bytes(message.as_bytes())
            messages.append((item["kind"], entry, message))
        state_path.write_text(json.dumps(state, indent=2))
        if action == "--prepare":
            print("Prepared three MIME test messages. No connection or email sending.")
            return

    password = os.environ.get(PASSWORD_KEY)
    if not password:
        raise ValueError(f"Missing secret {PASSWORD_KEY}.")
    # Default CA validation; do not fall back to an unencrypted connection.
    with smtplib.SMTP_SSL(HOST, 465, timeout=25, context=ssl.create_default_context()) as smtp:
        smtp.ehlo()
        smtp.login(MAILBOX, password)
        print("SMTP TLS and authentication verified.")
        if action == "--verify":
            return
        for kind, entry, message in messages:
            if entry["status"] == "accepted":
                print(f"{kind}: already accepted; not sent again.")
                continue
            if entry["status"] != "prepared":
                raise ValueError(f"{kind}: previous send outcome uncertain; inspect before retrying.")
            # Save before DATA so a disconnected session cannot cause a blind resend.
            entry["status"] = "submitting"
            state_path.write_text(json.dumps(state, indent=2))
            try:
                refused = smtp.send_message(message, from_addr=MAILBOX, to_addrs=[MAILBOX])
                if refused:
                    raise ValueError("Test recipient refused.")
            except Exception:
                entry["status"] = "uncertain"
                state_path.write_text(json.dumps(state, indent=2))
                raise
            entry["status"] = "accepted"
            entry["acceptedAt"] = datetime.now(timezone.utc).isoformat()
            state_path.write_text(json.dumps(state, indent=2))
            print(f"{kind}: accepted by SMTP. Inbox placement and rendering not yet verified.")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3 or sys.argv[1] not in ("--prepare", "--verify", "--send"):
            raise ValueError("Use the email-smoke-test.mjs launcher.")
        run(sys.argv[1], sys.argv[2])
    except smtplib.SMTPAuthenticationError:
        print("SMTP authentication rejected. Verify the mailbox password; no password is logged.", file=sys.stderr)
        sys.exit(1)
    except (OSError, smtplib.SMTPException, ValueError) as error:
        # SMTP server text may echo submitted commands: only emit the exception class.
        print(f"SMTP test stopped ({type(error).__name__}); no automatic retries.", file=sys.stderr)
        sys.exit(1)
