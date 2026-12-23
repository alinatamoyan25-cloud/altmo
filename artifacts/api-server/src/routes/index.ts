import { Router, type IRouter } from "express";
import healthRouter from "./health";
import inventoryRouter from "./inventory";
import productCopyRouter from "./product-copy";
import productFilterColorsRouter from "./product-filter-colors";
import productArticlesRouter from "./product-articles";
import russianStorefrontRouter from "./russian-storefront";
import robokassaRouter from "./robokassa";
import seoRouter from "./seo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(inventoryRouter);
router.use(productCopyRouter);
router.use(productFilterColorsRouter);
router.use(productArticlesRouter);
router.use(russianStorefrontRouter);
router.use(robokassaRouter);
router.use(seoRouter);

export default router;
