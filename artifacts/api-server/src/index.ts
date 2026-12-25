import app from "./app";
import { logger } from "./lib/logger";
import { startOrderEmailWorker } from "./lib/order-email-worker";
import { startFinalReceiptWorker } from "./lib/final-receipt-server";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, "0.0.0.0", (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  startOrderEmailWorker();
  startFinalReceiptWorker();
});
