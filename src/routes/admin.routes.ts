import { Router } from "express";
import rateLimit from "express-rate-limit";

import {
  adminLogin,
  deleteAdminOrder,
  getAdminDashboardStats,
  getAdminOrderById,
  getAdminOrders,
  getAdminProfile,
  updateAdminOrderStatus,
} from "../controllers/admin.controller";

import {
  changeAdminPassword,
  forgotAdminPassword,
  resetAdminPassword,
} from "../controllers/password.controller";

import { getCloudinarySignature } from "../controllers/cloudinary.controller";
import { requireAdmin } from "../middleware/auth.middleware";
import {
  createAdministrator,
  getAdministrators,
} from "../controllers/admin-management.controller";

const router = Router();

/* =========================================================
   PASSWORD RECOVERY RATE LIMITER
========================================================= */

const passwordRecoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

/* =========================================================
   PUBLIC ADMIN ROUTES
========================================================= */

// Admin login
router.post("/login", adminLogin);

// Password recovery
router.post("/forgot-password", passwordRecoveryLimiter, forgotAdminPassword);

router.post("/reset-password", passwordRecoveryLimiter, resetAdminPassword);

/* =========================================================
   PROTECTED ADMIN ROUTES
========================================================= */

// Admin profile and dashboard
router.get("/me", requireAdmin, getAdminProfile);
router.get("/dashboard", requireAdmin, getAdminDashboardStats);

// Order management
router.get("/orders", requireAdmin, getAdminOrders);
router.get("/orders/:id", requireAdmin, getAdminOrderById);
router.delete("/orders/:id", requireAdmin, deleteAdminOrder);
router.patch("/orders/:id/status", requireAdmin, updateAdminOrderStatus);

// Cloudinary
router.post("/cloudinary-signature", requireAdmin, getCloudinarySignature);

// Password management
router.patch("/change-password", requireAdmin, changeAdminPassword);

// Administrator management
router.get("/admins", requireAdmin, getAdministrators);
router.post("/admins", requireAdmin, createAdministrator);

export default router;
