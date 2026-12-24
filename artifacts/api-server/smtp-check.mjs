// Run on the Russian VM only:
//   sudo node --env-file=/opt/altamo/.env /opt/altamo/artifacts/api-server/smtp-check.mjs [--send]
// Without --send: TLS and login only. With --send: one synthetic letter to our own mailbox.
import nodemailer from "nodemailer";

const { ALTAMO_SMTP_HOST: host, ALTAMO_SMTP_USER: user, ALTAMO_SMTP_PASSWORD: pass } = process.env;
const port = Number(process.env.ALTAMO_SMTP_PORT || 465);
if (!host || !user || !pass) {
  console.error("SMTP settings are incomplete.");
  process.exit(1);
}

const transport = nodemailer.createTransport({
  host, port, secure: port === 465, requireTLS: true, auth: { user, pass },
  tls: { minVersion: "TLSv1.2" }, connectionTimeout: 20_000, socketTimeout: 30_000,
});

try {
  await transport.verify();
  console.log("OK: TLS connection and login verified.");
  if (process.argv.includes("--send")) {
    await transport.sendMail({
      from: user,
      to: user,
      subject: "ALTAMO: проверка почты сервера",
      text: "Синтетическое тестовое письмо. Реального заказа нет.",
    });
    console.log("OK: test letter accepted. Check the mailbox and its DKIM result.");
  }
} catch (error) {
  console.error("SMTP check failed:", error.code ?? "UNKNOWN");
  process.exit(1);
}
