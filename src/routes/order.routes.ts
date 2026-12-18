
import { Router } from "express";
import {
  createOrder,
  trackOrder,
} from "../controllers/order.controller";

const router = Router();

// Guest checkout; no customer registration required.
router.post("/", createOrder);

// Public tracking code lookup.
router.get("/track/:trackingCode", trackOrder);

export default router;
