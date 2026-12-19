import type { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "crypto";

import prisma from "../config/prisma";
import { sendAdminPasswordResetEmail } from "../services/password-email.service";

const RESET_TOKEN_LIFETIME_MS = 15 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

const genericForgotPasswordMessage =
  "If an administrator account exists with that email address, a password reset link will be sent shortly.";

const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const isStrongPassword = (password: string): boolean => {
  return (
    password.length >= 8 &&
    password.length <= 128 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
};

const getFrontendUrl = (): string => {
  const frontendUrl = process.env.FRONTEND_URL?.trim();

  if (!frontendUrl) {
    throw new Error("FRONTEND_URL is missing.");
  }

  return frontendUrl.replace(/\/+$/, "");
};

/* =========================================================
   CHANGE PASSWORD - AUTHENTICATED
========================================================= */

export async function changeAdminPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.adminId) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const currentPassword =
      typeof req.body?.currentPassword === "string"
        ? req.body.currentPassword
        : "";

    const newPassword =
      typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!currentPassword || !newPassword) {
      res.status(400).json({
        success: false,
        message: "Current password and new password are required.",
      });
      return;
    }

    if (!isStrongPassword(newPassword)) {
      res.status(400).json({
        success: false,
        message:
          "Password must be 8–128 characters and include uppercase, lowercase, a number and a special character.",
      });
      return;
    }

    if (currentPassword === newPassword) {
      res.status(400).json({
        success: false,
        message:
          "Your new password must be different from your current password.",
      });
      return;
    }

    const admin = await prisma.admin.findUnique({
      where: { id: req.adminId },
      select: {
        id: true,
        passwordHash: true,
      },
    });

    if (!admin) {
      res.status(404).json({
        success: false,
        message: "Admin account not found.",
      });
      return;
    }

    const passwordMatches = await bcrypt.compare(
      currentPassword,
      admin.passwordHash,
    );

    if (!passwordMatches) {
      res.status(400).json({
        success: false,
        message: "Your current password is incorrect.",
      });
      return;
    }

    const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await prisma.$transaction([
      prisma.admin.update({
        where: { id: admin.id },
        data: { passwordHash: newPasswordHash },
      }),
      prisma.passwordResetToken.deleteMany({
        where: { adminId: admin.id },
      }),
    ]);

    res.status(200).json({
      success: true,
      message: "Your password has been changed successfully.",
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   FORGOT PASSWORD - PUBLIC
========================================================= */

export async function forgotAdminPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!email || email.length > 254) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
      return;
    }

    const admin = await prisma.admin.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
      },
    });

    // Always return the same response for existing and unknown emails.
    if (!admin) {
      res.status(200).json({
        success: true,
        message: genericForgotPasswordMessage,
      });
      return;
    }

    const rawToken = randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_LIFETIME_MS);

    // Remove older reset links before creating a new one.
    await prisma.passwordResetToken.deleteMany({
      where: { adminId: admin.id },
    });

    await prisma.passwordResetToken.create({
      data: {
        adminId: admin.id,
        tokenHash,
        expiresAt,
      },
    });

    const resetUrl = `${getFrontendUrl()}/admin/reset-password?token=${encodeURIComponent(rawToken)}`;

    try {
      await sendAdminPasswordResetEmail(admin.email, resetUrl);
    } catch (emailError) {
      // Do not leave a valid reset token behind if email delivery fails.
      await prisma.passwordResetToken.deleteMany({
        where: {
          adminId: admin.id,
          tokenHash,
        },
      });

      console.error("Admin password reset email failed:", emailError);
    }

    res.status(200).json({
      success: true,
      message: genericForgotPasswordMessage,
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   RESET PASSWORD - PUBLIC
========================================================= */

export async function resetAdminPassword(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const token =
      typeof req.body?.token === "string" ? req.body.token.trim() : "";

    const newPassword =
      typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!token || token.length !== 64) {
      res.status(400).json({
        success: false,
        message: "This password reset link is invalid or has expired.",
      });
      return;
    }

    if (!isStrongPassword(newPassword)) {
      res.status(400).json({
        success: false,
        message:
          "Password must be 8–128 characters and include uppercase, lowercase, a number and a special character.",
      });
      return;
    }

    const tokenHash = hashToken(token);
    const now = new Date();

    const resetRecord = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        adminId: true,
        expiresAt: true,
        usedAt: true,
      },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= now) {
      res.status(400).json({
        success: false,
        message: "This password reset link is invalid or has expired.",
      });
      return;
    }

    const newPasswordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    const result = await prisma.$transaction(async (tx) => {
      // Claim the token atomically. A second request cannot reuse it.
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetRecord.id,
          tokenHash,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          usedAt: now,
        },
      });

      if (claimed.count !== 1) {
        return false;
      }

      await tx.admin.update({
        where: { id: resetRecord.adminId },
        data: { passwordHash: newPasswordHash },
      });

      // Invalidate every other outstanding reset link for this admin.
      await tx.passwordResetToken.deleteMany({
        where: {
          adminId: resetRecord.adminId,
          id: { not: resetRecord.id },
        },
      });

      return true;
    });

    if (!result) {
      res.status(400).json({
        success: false,
        message: "This password reset link is invalid or has expired.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Your password has been reset successfully.",
    });
  } catch (error) {
    next(error);
  }
}
