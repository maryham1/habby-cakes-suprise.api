import express from "express";
import cors from "cors";

import bookingRoutes from "./routes/booking.routes";
import treatRoutes from "./routes/treat.routes";
import orderRoutes from "./routes/order.routes";
import adminRoutes from "./routes/admin.routes";
import paymentRoutes from "./routes/payment.routes";
import settingsRoutes from "./routes/settings.routes";

import { errorHandler, notFoundHandler } from "./middleware/error.middleware";

const app = express();

// CORS
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  }),
);

// Bachs webhook must receive the raw request body
// for signature verification. Register before express.json().
app.use("/api/v1/payments", paymentRoutes);

// General request body parsers
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true }));

// Health check
app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Habby Cakes & Surprise API is running",
  });
});

// Booking routes
app.use("/api/v1/bookings", bookingRoutes);

// Shop routes
app.use("/api/v1/treats", treatRoutes);
app.use("/api/v1/orders", orderRoutes);

// Admin routes
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/settings", settingsRoutes);

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

export default app;
