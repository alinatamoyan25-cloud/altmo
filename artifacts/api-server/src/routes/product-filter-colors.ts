import { asc, eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, productFilterColors } from "@workspace/db";
import {
  UpsertOwnerProductFilterColorsBody,
} from "@workspace/api-zod";
import { requireOwner } from "./inventory";

const router: IRouter = Router();
const maxProductIdLength = 80;

function isValidProductId(productId: unknown): productId is string {
  return typeof productId === "string"
    && productId.length > 0
    && productId.length <= maxProductIdLength;
}

router.get("/product-filter-colors", async (_req, res, next) => {
  try {
    const items = await db
      .select()
      .from(productFilterColors)
      .orderBy(asc(productFilterColors.productId));
    res.set("Cache-Control", "no-store").json({ items });
  } catch (error) {
    next(error);
  }
});

router.put("/inventory/owner/product-filter-colors/:productId", requireOwner, async (req, res, next) => {
  const productId = req.params.productId;
  const parsedBody = UpsertOwnerProductFilterColorsBody.safeParse(req.body);

  if (!isValidProductId(productId)) {
    res.status(400).json({ error: "Укажите корректный артикул товара" });
    return;
  }

  if (!parsedBody.success || new Set(parsedBody.data.colors).size !== parsedBody.data.colors.length) {
    res.status(400).json({ error: "Проверьте выбранные цвета фильтрации" });
    return;
  }

  try {
    const updatedAt = new Date();
    const [item] = await db
      .insert(productFilterColors)
      .values({ productId, colors: parsedBody.data.colors, updatedAt })
      .onConflictDoUpdate({
        target: productFilterColors.productId,
        set: {
          colors: parsedBody.data.colors,
          updatedAt,
        },
      })
      .returning();

    res.set("Cache-Control", "no-store").json({ item });
  } catch (error) {
    next(error);
  }
});

router.delete("/inventory/owner/product-filter-colors/:productId", requireOwner, async (req, res, next) => {
  const productId = req.params.productId;

  if (!isValidProductId(productId)) {
    res.status(400).json({ error: "Укажите корректный артикул товара" });
    return;
  }

  try {
    await db.delete(productFilterColors).where(eq(productFilterColors.productId, productId));
    res.set("Cache-Control", "no-store").json({ productId });
  } catch (error) {
    next(error);
  }
});

export default router;
