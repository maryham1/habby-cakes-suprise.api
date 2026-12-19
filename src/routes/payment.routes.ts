import { Router } from "express";
import express from "express";

import {
  handlePaystackWebhook,
  verifyPaymentCallback,
} from "../controllers/payment.controller";

const router = Router();

// The raw body is essential for Paystack signature verification.
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  handlePaystackWebhook,
);

// The frontend calls this after Paystack redirects the customer back.
router.get("/verify", verifyPaymentCallback);

export default router;
