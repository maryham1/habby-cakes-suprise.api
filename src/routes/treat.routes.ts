import { Router } from "express";

import {
  adjustTreatStock,
  createTreat,
  deleteTreat,
  getAdminTreats,
  getPublicTreatById,
  getPublicTreats,
  getTreatStockHistory,
  updateTreat,
  updateTreatAvailability,
} from "../controllers/treat.controller";

import { requireAdmin } from "../middleware/auth.middleware";

const router = Router();

// Public shop routes
router.get("/", getPublicTreats);
router.get("/:id", getPublicTreatById);

// Protected admin routes
router.get("/admin/all", requireAdmin, getAdminTreats);

router.get("/admin/:id/stock-history", requireAdmin, getTreatStockHistory);

router.post("/admin/:id/stock-adjustments", requireAdmin, adjustTreatStock);

router.post("/admin", requireAdmin, createTreat);

router.patch("/admin/:id", requireAdmin, updateTreat);

router.patch("/admin/:id/availability", requireAdmin, updateTreatAvailability);

router.delete("/admin/:id", requireAdmin, deleteTreat);

export default router;
