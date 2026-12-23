import { readFile } from "node:fs/promises";
import path from "node:path";
import { Router, type IRouter } from "express";
import { withAvailability } from "../lib/seo-availability";
import { readInventoryStatus } from "./inventory";

const router: IRouter = Router();
const webRoot = process.env.SEO_WEB_ROOT ?? "/var/www/altamo.store";

// Nginx on altamo.store forwards product page requests here so that the
// structured data in the initial HTML always reflects the current stock.
router.get("/seo/product/:id", async (req, res, next) => {
  const { id } = req.params;
  if (!/^[A-Za-z0-9-]{1,64}$/u.test(id)) {
    res.sendStatus(404);
    return;
  }
  try {
    let html: string;
    try {
      html = await readFile(path.join(webRoot, "product", id, "index.html"), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const fallback = await readFile(path.join(webRoot, "index.html"), "utf8");
      res.status(404).set("X-Robots-Tag", "noindex").type("html").send(fallback);
      return;
    }
    try {
      const { soldOutIds } = await readInventoryStatus();
      html = withAvailability(html, soldOutIds.includes(id));
    } catch (error) {
      // Without stock data the page is served as built, with no availability claim.
      req.log.warn({ error }, "SEO availability is unavailable");
    }
    res.set("Cache-Control", "no-cache, no-store, must-revalidate").type("html").send(html);
  } catch (error) {
    next(error);
  }
});

export default router;
