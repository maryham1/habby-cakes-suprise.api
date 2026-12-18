import { Router } from "express";

import {
  getAdminSettings,
  getPublicDeliveryFee,
  updateAdminSettings,
} from "../controllers/settings.controller";

import { requireAdmin } from "../middleware/auth.middleware";

const router = Router();

// Public endpoint: customers need the current delivery fee.
router.get("/delivery-fee", getPublicDeliveryFee);

// Protected admin endpoints.
router.get("/admin", requireAdmin, getAdminSettings);
router.patch("/admin", requireAdmin, updateAdminSettings);

export default router;