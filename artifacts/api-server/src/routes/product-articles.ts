import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, productArticles } from "@workspace/db";

const router: IRouter = Router();
const maxProductIdLength = 80;

router.get("/product-articles/:productId", async (req, res, next) => {
  const productId = req.params.productId;

  if (typeof productId !== "string" || productId.length < 1 || productId.length > maxProductIdLength) {
    res.status(400).json({ error: "Укажите корректный идентификатор товара" });
    return;
  }

  try {
    const [item] = await db
      .select({ article: productArticles.article })
      .from(productArticles)
      .where(eq(productArticles.productId, productId))
      .limit(1);

    res.set("Cache-Control", "no-store").json({ item: item ?? null });
  } catch (error) {
    next(error);
  }
});

export default router;
