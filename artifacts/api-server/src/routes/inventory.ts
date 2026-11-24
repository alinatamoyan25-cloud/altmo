import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { Router, type IRouter, type RequestHandler } from "express";
import { db, productInventory } from "@workspace/db";

const router: IRouter = Router();
const ownerCookieName = "altamo_owner_session";
const sessionDurationSeconds = 8 * 60 * 60;
const loginWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 10;
const failedLogins = new Map<string, { count: number; startedAt: number }>();

function sessionSignature(expiresAt: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  return createHmac("sha256", secret).update(expiresAt).digest("base64url");
}

function isOwnerSessionValid(token: unknown): boolean {
  if (typeof token !== "string") return false;
  const [expiresAt, signature, extra] = token.split(".");
  if (!expiresAt || !signature || extra !== undefined) return false;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(sessionSignature(expiresAt));
  const received = Buffer.from(signature);
  return expected.length === received.length && timingSafeEqual(expected, received);
}

const requireOwner: RequestHandler = (req, res, next) => {
  if (!isOwnerSessionValid(req.cookies?.[ownerCookieName])) {
    res.status(401).json({ error: "Требуется вход владельца" });
    return;
  }
  next();
};

function setOwnerCookie(res: Parameters<RequestHandler>[1], expiresAt: string) {
  const token = `${expiresAt}.${sessionSignature(expiresAt)}`;
  res.cookie(ownerCookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api",
    maxAge: sessionDurationSeconds * 1000,
  });
}

function clearOwnerCookie(res: Parameters<RequestHandler>[1]) {
  res.clearCookie(ownerCookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api",
  });
}

function validQuantity(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= 10000;
}

router.get("/inventory/status", async (_req, res, next) => {
  try {
    const rows = await db
      .select({ productId: productInventory.productId, quantity: productInventory.quantity })
      .from(productInventory);

    res.set("Cache-Control", "no-store").json({
      soldOutIds: rows.filter((row) => row.quantity === 0).map((row) => row.productId),
      singleCopyIds: rows.filter((row) => row.quantity === 1).map((row) => row.productId),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/check", async (req, res, next) => {
  const { productId, quantity } = req.body ?? {};
  if (typeof productId !== "string" || !productId || !Number.isSafeInteger(quantity) || quantity < 1) {
    res.status(400).json({ error: "Укажите товар и корректное количество" });
    return;
  }

  try {
    const [row] = await db
      .select({ quantity: productInventory.quantity })
      .from(productInventory)
      .where(eq(productInventory.productId, productId))
      .limit(1);

    res.set("Cache-Control", "no-store").json({ allowed: !row || quantity <= row.quantity });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/owner/login", (req, res) => {
  const adminPassword = process.env.ALTAMO_ADMIN_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;
  if (!adminPassword || !sessionSecret) {
    res.status(503).json({ error: "Доступ владельца ещё не настроен" });
    return;
  }

  const address = req.ip ?? "unknown";
  const now = Date.now();
  const attempts = failedLogins.get(address);
  if (attempts && now - attempts.startedAt < loginWindowMs && attempts.count >= maxLoginAttempts) {
    res.status(429).json({ error: "Слишком много попыток. Попробуйте позже." });
    return;
  }

  const supplied = req.body?.password;
  if (typeof supplied !== "string") {
    res.status(400).json({ error: "Введите пароль" });
    return;
  }

  const suppliedHash = createHash("sha256").update(supplied).digest();
  const expectedHash = createHash("sha256").update(adminPassword).digest();
  if (!timingSafeEqual(suppliedHash, expectedHash)) {
    if (!attempts || now - attempts.startedAt >= loginWindowMs) {
      failedLogins.set(address, { count: 1, startedAt: now });
    } else {
      failedLogins.set(address, { ...attempts, count: attempts.count + 1 });
    }
    res.status(401).json({ error: "Неверный пароль" });
    return;
  }

  failedLogins.delete(address);
  const expiresAt = String(Math.floor(now / 1000) + sessionDurationSeconds);
  setOwnerCookie(res, expiresAt);
  res.set("Cache-Control", "no-store").json({ authenticated: true });
});

router.post("/inventory/owner/logout", (_req, res) => {
  clearOwnerCookie(res);
  res.json({ authenticated: false });
});

router.get("/inventory/owner", requireOwner, async (_req, res, next) => {
  try {
    const rows = await db.select().from(productInventory);
    res.set("Cache-Control", "no-store").json({ items: rows });
  } catch (error) {
    next(error);
  }
});

router.put("/inventory/owner/:productId", requireOwner, async (req, res, next) => {
  const productId = Array.isArray(req.params.productId)
    ? req.params.productId[0]
    : req.params.productId;
  const { quantity } = req.body ?? {};
  if (!productId || !validQuantity(quantity)) {
    res.status(400).json({ error: "Количество должно быть целым числом от 0 до 10000" });
    return;
  }

  try {
    const [item] = await db
      .insert(productInventory)
      .values({ productId, quantity })
      .onConflictDoUpdate({
        target: productInventory.productId,
        set: { quantity, updatedAt: new Date() },
      })
      .returning();
    res.set("Cache-Control", "no-store").json({ item });
  } catch (error) {
    next(error);
  }
});

router.post("/inventory/checkout", async (req, res, next) => {
  const { items } = req.body ?? {};
  if (
    !Array.isArray(items)
    || items.length === 0
    || items.length > 100
    || items.some((item) =>
      !item
      || typeof item.productId !== "string"
      || !item.productId
      || !Number.isSafeInteger(item.quantity)
      || item.quantity < 1
      || item.quantity > 10000
    )
  ) {
    res.status(400).json({ error: "Состав заказа некорректен" });
    return;
  }

  const requestedIds = items.map((item: { productId: string }) => item.productId);
  if (new Set(requestedIds).size !== requestedIds.length) {
    res.status(400).json({ error: "В заказе обнаружены повторяющиеся товары" });
    return;
  }

  try {
    await db.transaction(async (tx) => {
      for (const item of items as { productId: string; quantity: number }[]) {
        const [stored] = await tx
          .select({ quantity: productInventory.quantity })
          .from(productInventory)
          .where(eq(productInventory.productId, item.productId))
          .limit(1);

        if (!stored) continue;
        if (stored.quantity < item.quantity) throw new Error("INVENTORY_STOCK_CHANGED");

        const updated = await tx
          .update(productInventory)
          .set({
            quantity: sql`${productInventory.quantity} - ${item.quantity}`,
            updatedAt: new Date(),
          })
          .where(and(
            eq(productInventory.productId, item.productId),
            gte(productInventory.quantity, item.quantity),
          ))
          .returning({ productId: productInventory.productId });

        if (updated.length === 0) throw new Error("INVENTORY_STOCK_CHANGED");
      }
    });
    res.set("Cache-Control", "no-store").json({ ordered: true });
  } catch (error) {
    if (error instanceof Error && error.message === "INVENTORY_STOCK_CHANGED") {
      res.status(409).json({ error: "Остаток изменился. Обновите количество в корзине." });
      return;
    }
    next(error);
  }
});

export default router;
