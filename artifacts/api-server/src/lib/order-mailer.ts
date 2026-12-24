import { orderProcessingEnabled } from "./processing-gates.ts";

export type SmtpConfig = { host: string; port: 465 | 587; user: string; password: string };

export function smtpConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SmtpConfig | null {
  const host = env.ALTAMO_SMTP_HOST?.trim();
  const user = env.ALTAMO_SMTP_USER?.trim();
  const password = env.ALTAMO_SMTP_PASSWORD;
  const port = Number(env.ALTAMO_SMTP_PORT?.trim() || 465);
  if (!host || !user || !password || (port !== 465 && port !== 587)) return null;
  return { host, port, user, password };
}

/** TLS is mandatory: implicit on 465, STARTTLS on 587. Certificates are always verified. */
export function smtpTransportOptions(config: SmtpConfig) {
  return {
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: true,
    auth: { user: config.user, pass: config.password },
    tls: { minVersion: "TLSv1.2" as const, rejectUnauthorized: true },
    connectionTimeout: 20_000,
    socketTimeout: 30_000,
  };
}

/** Only notifications created from this moment on may be sent. */
export function orderEmailsSince(env: NodeJS.ProcessEnv = process.env): Date | null {
  const since = new Date(env.ALTAMO_ORDER_EMAILS_SINCE?.trim() || Number.NaN);
  return Number.isNaN(since.getTime()) ? null : since;
}

/** Customer letters stay off until they are separately approved on the Russian server. */
export function orderEmailsEnabled(): boolean {
  return process.env.NODE_ENV === "production"
    && process.env.ALTAMO_ORDER_EMAILS_ENABLED === "true"
    && orderEmailsSince() !== null
    && orderProcessingEnabled();
}

export type NotificationStore<Job extends { id: string }> = {
  listReady(): Promise<Job[]>;
  /** Atomically moves a prepared row to failed; false means somebody else owns it. */
  claim(id: string): Promise<boolean>;
  markSent(id: string): Promise<void>;
};

/** Only a short code: SMTP messages may echo the recipient address. */
export function errorCode(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  if (typeof code === "string") return code;
  return typeof message === "string" && /^ORDER_EMAIL_[A-Z_]+$/.test(message) ? message : "UNKNOWN";
}

type QueueLog = {
  info(data: object, message: string): void;
  error(data: object, message: string): void;
};

/**
 * At-most-once delivery: a row is claimed as "failed" before SMTP is touched and
 * becomes "sent" only after the server accepts it. A crash or an uncertain
 * response therefore never causes an automatic second letter.
 */
export async function processOrderEmailQueue<Job extends { id: string }>(deps: {
  store: NotificationStore<Job>;
  verify(): Promise<unknown>;
  send(job: Job): Promise<unknown>;
  log: QueueLog;
}) {
  const jobs = await deps.store.listReady();
  if (jobs.length === 0) return;
  // An unreachable server or wrong password must not consume the queue.
  await deps.verify();
  for (const job of jobs) {
    if (!(await deps.store.claim(job.id))) continue;
    try {
      await deps.send(job);
      await deps.store.markSent(job.id);
      deps.log.info({ notificationId: job.id }, "Order email accepted by SMTP");
    } catch (error) {
      deps.log.error(
        { notificationId: job.id, code: errorCode(error) },
        "Order email not confirmed; left as failed for manual review",
      );
    }
  }
}
