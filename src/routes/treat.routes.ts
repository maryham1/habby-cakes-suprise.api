
import { Router } from "express";
import {
  createTreat,
  deleteTreat,
  getAdminTreats,
  getPublicTreatById,
  getPublicTreats,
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
router.post("/admin", requireAdmin, createTreat);
router.patch("/admin/:id", requireAdmin, updateTreat);
router.patch(
  "/admin/:id/availability",
  requireAdmin,
  updateTreatAvailability
);
router.delete("/admin/:id", requireAdmin, deleteTreat);

export default router;
