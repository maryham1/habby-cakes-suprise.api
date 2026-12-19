import type { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

import { OrderStatus, PaymentStatus } from "@prisma/client";

import prisma from "../config/prisma";
import { enqueueDeliveryEmail } from "../services/email.service";

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_SECRET must be configured with at least 32 characters.",
    );
  }

  return secret;
}

function getRouteParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) {
    return value[0].trim();
  }

  return null;
}

/* =========================================================
   ADMIN LOGIN
========================================================= */

export async function adminLogin(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    const password =
      typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      res.status(400).json({
        success: false,
        message: "Email and password are required.",
      });
      return;
    }

    const admin = await prisma.admin.findUnique({
      where: {
        email,
      },
    });

    if (!admin) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
      return;
    }

    const passwordMatches = await bcrypt.compare(password, admin.passwordHash);

    if (!passwordMatches) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
      return;
    }

    const token = jwt.sign(
      {
        adminId: admin.id,
        email: admin.email,
      },
      getJwtSecret(),
      {
        expiresIn: "12h",
        issuer: "habby-cakes-api",
        audience: "habby-cakes-admin",
      },
    );

    res.status(200).json({
      success: true,
      message: "Login successful.",
      data: {
        token,
        admin: {
          id: admin.id,
          email: admin.email,
        },
        expiresIn: "12h",
      },
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   ADMIN PROFILE
========================================================= */

export async function getAdminProfile(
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

    const admin = await prisma.admin.findUnique({
      where: {
        id: req.adminId,
      },
      select: {
        id: true,
        email: true,
        createdAt: true,
      },
    });

    if (!admin) {
      res.status(404).json({
        success: false,
        message: "Admin account not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: admin,
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   GET ADMIN ORDERS
========================================================= */

export async function getAdminOrders(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const status =
      typeof req.query.status === "string"
        ? req.query.status.toUpperCase()
        : undefined;

    const paymentStatus =
      typeof req.query.paymentStatus === "string"
        ? req.query.paymentStatus.toUpperCase()
        : undefined;

    const validStatuses = Object.values(OrderStatus);
    const validPaymentStatuses = Object.values(PaymentStatus);

    if (status && !validStatuses.includes(status as OrderStatus)) {
      res.status(400).json({
        success: false,
        message: "Invalid order status filter.",
      });
      return;
    }

    if (
      paymentStatus &&
      !validPaymentStatuses.includes(paymentStatus as PaymentStatus)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid payment status filter.",
      });
      return;
    }

    const where = {
      ...(status ? { status: status as OrderStatus } : {}),
      ...(paymentStatus
        ? { paymentStatus: paymentStatus as PaymentStatus }
        : {}),
    };

    const [orders, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        include: {
          items: true,
        },
        orderBy: {
          createdAt: "desc",
        },
        skip,
        take: limit,
      }),

      prisma.order.count({
        where,
      }),
    ]);

    res.status(200).json({
      success: true,
      data: orders,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   GET SINGLE ADMIN ORDER
========================================================= */

export async function getAdminOrderById(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const orderId = getRouteParam(req.params.id);

    if (!orderId) {
      res.status(400).json({
        success: false,
        message: "A valid order ID is required.",
      });
      return;
    }

    const order = await prisma.order.findUnique({
      where: {
        id: orderId,
      },
      include: {
        items: true,
      },
    });

    if (!order) {
      res.status(404).json({
        success: false,
        message: "Order not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: order,
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   UPDATE ORDER STATUS
========================================================= */

export async function updateAdminOrderStatus(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const orderId = getRouteParam(req.params.id);

    if (!orderId) {
      res.status(400).json({
        success: false,
        message: "A valid order ID is required.",
      });
      return;
    }

    const requestedStatus = req.body?.status;

    const allowedStatuses: OrderStatus[] = [
      OrderStatus.PROCESSING,
      OrderStatus.DISPATCHED,
      OrderStatus.DELIVERED,
      OrderStatus.CANCELLED,
    ];

    if (
      typeof requestedStatus !== "string" ||
      !allowedStatuses.includes(requestedStatus as OrderStatus)
    ) {
      res.status(400).json({
        success: false,
        message: "Invalid order status.",
      });
      return;
    }

    const existing = await prisma.order.findUnique({
      where: {
        id: orderId,
      },
    });

    if (!existing) {
      res.status(404).json({
        success: false,
        message: "Order not found.",
      });
      return;
    }

    if (existing.paymentStatus !== PaymentStatus.PAID) {
      res.status(409).json({
        success: false,
        message: "Only paid orders can be processed.",
      });
      return;
    }

    const nextStatus = requestedStatus as OrderStatus;

    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      PENDING: [OrderStatus.PROCESSING, OrderStatus.CANCELLED],
      PROCESSING: [OrderStatus.DISPATCHED, OrderStatus.CANCELLED],
      DISPATCHED: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
      DELIVERED: [],
      CANCELLED: [],
    };

    if (!allowedTransitions[existing.status].includes(nextStatus)) {
      res.status(409).json({
        success: false,
        message: `Cannot change order status from ${existing.status} to ${nextStatus}.`,
      });
      return;
    }

    /*
     * Update the order and queue its delivery email
     * in one database transaction.
     */
    const order = await prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          paymentStatus: PaymentStatus.PAID,
        },
        data: {
          status: nextStatus,
        },
      });

      if (updated.count !== 1) {
        return null;
      }

      const updatedOrder = await tx.order.findUnique({
        where: {
          id: existing.id,
        },
        include: {
          items: true,
        },
      });

      if (!updatedOrder) {
        throw new Error("Updated order could not be retrieved.");
      }

      // Only queue the delivery email when the order
      // successfully transitions to DELIVERED.
      if (nextStatus === OrderStatus.DELIVERED) {
        await enqueueDeliveryEmail(tx, updatedOrder);
      }

      return updatedOrder;
    });

    if (!order) {
      res.status(409).json({
        success: false,
        message:
          "The order changed while you were updating it. Refresh and try again.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Order status updated successfully.",
      data: order,
    });
  } catch (error) {
    next(error);
  }
}

/* =========================================================
   ADMIN DASHBOARD STATISTICS
========================================================= */

export async function getAdminDashboardStats(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const [
      totalOrders,
      paidOrders,
      pendingPayments,
      pendingFulfilment,
      totalTreats,
      lowStockTreats,
      revenue,
    ] = await Promise.all([
      prisma.order.count(),

      prisma.order.count({
        where: {
          paymentStatus: PaymentStatus.PAID,
        },
      }),

      prisma.order.count({
        where: {
          paymentStatus: PaymentStatus.PENDING,
        },
      }),

      prisma.order.count({
        where: {
          paymentStatus: PaymentStatus.PAID,
          status: {
            in: [
              OrderStatus.PENDING,
              OrderStatus.PROCESSING,
              OrderStatus.DISPATCHED,
            ],
          },
        },
      }),

      prisma.treat.count(),

      prisma.treat.count({
        where: {
          isActive: true,
          stock: {
            lte: 5,
          },
        },
      }),

      prisma.order.aggregate({
        where: {
          paymentStatus: PaymentStatus.PAID,
        },
        _sum: {
          totalAmount: true,
        },
      }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        totalOrders,
        paidOrders,
        pendingPayments,
        pendingFulfilment,
        totalTreats,
        lowStockTreats,
        totalRevenue: revenue._sum.totalAmount ?? 0,
      },
    });
  } catch (error) {
    next(error);
  }
}
