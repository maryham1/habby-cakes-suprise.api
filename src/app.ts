import express from "express";
import cors from "cors";

import bookingRoutes from "./routes/booking.routes";
import treatRoutes from "./routes/treat.routes";
import orderRoutes from "./routes/order.routes";
import adminRoutes from "./routes/admin.routes";
import paymentRoutes from "./routes/payment.routes";
import settingsRoutes from "./routes/settings.routes";

import { errorHandler, notFoundHandler } from "./middleware/error.middleware";

import { startEmailOutboxProcessor } from "./services/email.service";

const app = express();

/* =========================================================
   CORS
========================================================= */

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests without an Origin header, such as
      // server-to-server webhook requests and health checks.
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("Origin not allowed by CORS."));
    },
    credentials: true,
  }),
);

/* =========================================================
   BACHS WEBHOOK
========================================================= */

// IMPORTANT:
// Register payment routes before express.json().
// Bachs signature verification requires the raw request body.
app.use("/api/v1/payments", paymentRoutes);

/* =========================================================
   GENERAL BODY PARSERS
========================================================= */

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));

/* =========================================================
   HEALTH CHECK
========================================================= */

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Habby Cakes & Surprise API is running",
  });
});

/* =========================================================
   PUBLIC ROUTES
========================================================= */

app.use("/api/v1/bookings", bookingRoutes);

app.use("/api/v1/treats", treatRoutes);
app.use("/api/v1/orders", orderRoutes);

/* =========================================================
   ADMIN ROUTES
========================================================= */

app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/settings", settingsRoutes);

/* =========================================================
   ERROR HANDLING
========================================================= */

app.use(notFoundHandler);
app.use(errorHandler);

/* =========================================================
   EMAIL OUTBOX PROCESSOR
========================================================= */

// Starts the background email queue processor.
// It checks for pending emails and retries failed deliveries.
startEmailOutboxProcessor();

export default app;
