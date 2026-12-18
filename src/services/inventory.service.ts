
import {
  OrderStatus,
  PaymentStatus,
  Prisma,
} from "@prisma/client";
import prisma from "../config/prisma";

export interface ReservationItem {
  treatId: string;
  quantity: number;
}

export class InventoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = "InventoryError";
  }
}

/**
 * Reserve inventory inside an existing Prisma transaction.
 *
 * updateMany performs a conditional atomic decrement:
 * the stock is reduced only if enough stock is still available.
 *
 * This function must be called inside the transaction that creates
 * the order, so a failed order creation rolls back the stock changes.
 */
export async function reserveItems(
  tx: Prisma.TransactionClient,
  items: ReservationItem[]
) {
  const reservedItems: Array<{
    treatId: string;
    treatName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }> = [];

  for (const item of items) {
    const treat = await tx.treat.findUnique({
      where: { id: item.treatId },
      select: {
        id: true,
        name: true,
        price: true,
        stock: true,
        isActive: true,
      },
    });

    if (!treat || !treat.isActive) {
      throw new InventoryError(
        "One or more products in your cart are unavailable.",
        404
      );
    }

    if (treat.stock < item.quantity) {
      throw new InventoryError(
        `${treat.name} has only ${treat.stock} item(s) available.`,
        409
      );
    }

    const result = await tx.treat.updateMany({
      where: {
        id: item.treatId,
        isActive: true,
        stock: {
          gte: item.quantity,
        },
      },
      data: {
        stock: {
          decrement: item.quantity,
        },
      },
    });

    if (result.count !== 1) {
      throw new InventoryError(
        `${treat.name} is no longer available in the requested quantity.`,
        409
      );
    }

    reservedItems.push({
      treatId: treat.id,
      treatName: treat.name,
      unitPrice: treat.price,
      quantity: item.quantity,
      lineTotal: treat.price * item.quantity,
    });
  }

  return reservedItems;
}

/**
 * Release a single expired unpaid order reservation.
 *
 * The order is first claimed by setting stockReleasedAt.
 * If another request already released it, this operation does nothing.
 * The claim and stock increments happen in one transaction.
 */
export async function releaseExpiredReservation(
  orderId: string,
  now = new Date()
): Promise<boolean> {
  return prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          id: orderId,
          paymentStatus: PaymentStatus.PENDING,
          status: OrderStatus.PENDING,
          stockReleasedAt: null,
          reservationExpiresAt: {
            lte: now,
          },
        },
        select: {
          id: true,
        },
      });

      if (!order) {
        return false;
      }

      const claim = await tx.order.updateMany({
        where: {
          id: orderId,
          paymentStatus: PaymentStatus.PENDING,
          status: OrderStatus.PENDING,
          stockReleasedAt: null,
          reservationExpiresAt: {
            lte: now,
          },
        },
        data: {
          stockReleasedAt: now,
          paymentStatus: PaymentStatus.EXPIRED,
          status: OrderStatus.CANCELLED,
        },
      });

      if (claim.count !== 1) {
        return false;
      }

      const orderItems = await tx.orderItem.findMany({
        where: {
          orderId,
        },
        select: {
          treatId: true,
          quantity: true,
        },
      });

      for (const item of orderItems) {
        if (!item.treatId) {
          continue;
        }

        await tx.treat.updateMany({
          where: {
            id: item.treatId,
          },
          data: {
            stock: {
              increment: item.quantity,
            },
          },
        });
      }

      return true;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    }
  );
}

/**
 * Find expired reservations and release them.
 *
 * This can be called before a new checkout and from a scheduled
 * background job. Repeated calls are safe.
 */
export async function releaseExpiredReservations(
  limit = 100
): Promise<number> {
  const now = new Date();

  const expiredOrders = await prisma.order.findMany({
    where: {
      paymentStatus: PaymentStatus.PENDING,
      status: OrderStatus.PENDING,
      stockReleasedAt: null,
      reservationExpiresAt: {
        lte: now,
      },
    },
    select: {
      id: true,
    },
    orderBy: {
      reservationExpiresAt: "asc",
    },
    take: limit,
  });

  let releasedCount = 0;

  for (const order of expiredOrders) {
    try {
      const released = await releaseExpiredReservation(
        order.id,
        now
      );

      if (released) {
        releasedCount += 1;
      }
    } catch (error) {
      // A serialization conflict can occur if payment is confirmed
      // at the same time. Leave it for the next release attempt.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        continue;
      }

      throw error;
    }
  }

  return releasedCount;
}

