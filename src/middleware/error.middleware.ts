
import type {
  Request,
  Response,
  NextFunction,
  ErrorRequestHandler,
} from "express";

import { Prisma } from "@prisma/client";

interface AppError extends Error {
  statusCode?: number;
}

// Handles routes that do not exist
export const notFoundHandler = (
  req: Request,
  res: Response
): void => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
  });
};

// Global error handler
export const errorHandler: ErrorRequestHandler = (
  error: AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (res.headersSent) {
    next(error);
    return;
  }

  // Prisma database errors
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        res.status(409).json({
          success: false,
          message: "A record with this information already exists.",
        });
        return;

      case "P2025":
        res.status(404).json({
          success: false,
          message: "The requested record was not found.",
        });
        return;

      case "P2003":
        res.status(409).json({
          success: false,
          message:
            "This record is referenced by another record and cannot be changed.",
        });
        return;

      case "P2034":
        res.status(409).json({
          success: false,
          message:
            "The operation conflicted with another request. Please try again.",
        });
        return;
    }
  }

  // Application errors
  const statusCode =
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 600
      ? error.statusCode
      : 500;

  // Log server errors without exposing internal details
  if (statusCode >= 500) {
    console.error("API error:", {
      message: error.message,
      path: req.path,
      method: req.method,
      timestamp: new Date().toISOString(),
    });
  } else {
    console.warn("Request error:", {
      message: error.message,
      path: req.path,
      method: req.method,
      statusCode,
    });
  }

  res.status(statusCode).json({
    success: false,
    message:
      statusCode >= 500
        ? "An unexpected server error occurred. Please try again later."
        : error.message || "Request failed.",
  });
};

// Keep the old export name working if another file imports it.
export const errorMiddleware = errorHandler;
