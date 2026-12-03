import { Router, type IRouter } from "express";
import healthRouter from "./health";
import inventoryRouter from "./inventory";
import productCopyRouter from "./product-copy";

const router: IRouter = Router();

router.use(healthRouter);
router.use(inventoryRouter);
router.use(productCopyRouter);

export default router;
