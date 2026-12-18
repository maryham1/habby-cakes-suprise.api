
import { Router } from "express";
import express from "express";
import { handleBachsWebhook } from "../controllers/payment.controller";

const router = Router();

// Bachs signature verification requires the original, unparsed body.
router.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  handleBachsWebhook
);

export default router;
