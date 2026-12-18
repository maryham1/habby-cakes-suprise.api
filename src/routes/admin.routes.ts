
import { Router } from "express";
import {
  adminLogin,
  getAdminDashboardStats,
  getAdminOrderById,
  getAdminOrders,
  getAdminProfile,
  updateAdminOrderStatus,
} from "../controllers/admin.controller";
import { requireAdmin } from "../middleware/auth.middleware";
import { getCloudinarySignature } from "../controllers/cloudinary.controller";

const router = Router();

// Public admin login.
router.post("/login", adminLogin);

// Protected admin routes.
router.get("/me", requireAdmin, getAdminProfile);
router.get("/dashboard", requireAdmin, getAdminDashboardStats);
router.get("/orders", requireAdmin, getAdminOrders);
router.get("/orders/:id", requireAdmin, getAdminOrderById);
router.post(
  "/cloudinary-signature",
  requireAdmin,
  getCloudinarySignature,
);
router.patch(
  "/orders/:id/status",
  requireAdmin,
  updateAdminOrderStatus
);

export default router;
