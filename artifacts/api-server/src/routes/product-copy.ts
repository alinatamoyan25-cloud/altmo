import { asc } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { db, productCopy } from "@workspace/db";
import { UpsertOwnerProductCopyBody } from "@workspace/api-zod";
import { requireOwner } from "./inventory";

const router: IRouter = Router();
const maxProductIdLength = 80;

router.get("/product-copy", async (_req, res, next) => {
  try {
    const items = await db.select().from(productCopy).orderBy(asc(productCopy.productId));
    res.set("Cache-Control", "no-store").json({ items });
  } catch (error) {
    next(error);
  }
});

router.put("/inventory/owner/product-copy/:productId", requireOwner, async (req, res, next) => {
  const productId = req.params.productId;
  const parsedBody = UpsertOwnerProductCopyBody.safeParse(req.body);

  if (typeof productId !== "string" || productId.length < 1 || productId.length > maxProductIdLength) {
    res.status(400).json({ error: "Укажите корректный артикул товара" });
    return;
  }

  if (!parsedBody.success) {
    res.status(400).json({ error: "Проверьте заполнение полей описания" });
    return;
  }

  try {
    const values = {
      productId,
      ...parsedBody.data,
      updatedAt: new Date(),
    };
    const [item] = await db
      .insert(productCopy)
      .values(values)
      .onConflictDoUpdate({
        target: productCopy.productId,
        set: {
          shortDescription: values.shortDescription,
          itemDescription: values.itemDescription,
          collectionDescription: values.collectionDescription,
          updatedAt: values.updatedAt,
        },
      })
      .returning();

    res.set("Cache-Control", "no-store").json({ item });
  } catch (error) {
    next(error);
  }
});

export default router;
