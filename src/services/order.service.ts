
import {
  OrderStatus,
  PaymentStatus,
  Prisma,
} from "@prisma/client";

import prisma from "../config/prisma";
import {
  InventoryError,
  releaseExpiredReservations,
  reserveItems,
} from "./inventory.service";
import { generateTrackingCode } from "../utils/tracking-code";
import type { CreateOrderInput } from "../validators/order.validator";

export class OrderServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = "OrderServiceError";
  }
}

function getPositiveIntegerEnvironmentValue(
  name: string,
  fallback: number
): number {
  const rawValue = process.env[name];

  if (!rawValue) {
    return fallback;
  }

  const parsedValue = Number(rawValue);

  if (!Number.isSafeInteger(parsedValue) || parsedValue < 0) {
    throw new Error(`${name} must be a valid non-negative integer.`);
  }

  return parsedValue;
}

const DEFAULT_DELIVERY_FEE = getPositiveIntegerEnvironmentValue(
  "DELIVERY_FEE",
  1500
);

const RESERVATION_MINUTES = getPositiveIntegerEnvironmentValue(
  "RESERVATION_MINUTES",
  15
);

if (RESERVATION_MINUTES < 1) {
  throw new Error("RESERVATION_MINUTES must be at least 1.");
}

const MAX_TRANSACTION_ATTEMPTS = 3;

export async function createGuestOrder(input: CreateOrderInput) {
  await releaseExpiredReservations();

  for (
    let attempt = 1;
    attempt <= MAX_TRANSACTION_ATTEMPTS;
    attempt += 1
  ) {
    const trackingCode = generateTrackingCode();

    try {
      return await prisma.$transaction(
        async (tx) => {
          const settings = await tx.storeSetting.upsert({
            where: { id: "store" },
            update: {},
            create: {
              id: "store",
              deliveryFee: DEFAULT_DELIVERY_FEE,
            },
          });

          const deliveryFee = settings.deliveryFee;

          const reservedItems = await reserveItems(
            tx,
            input.items
          );

          const subtotal = reservedItems.reduce(
            (total, item) => total + item.lineTotal,
            0
          );

          if (!Number.isSafeInteger(subtotal)) {
            throw new OrderServiceError(
              "The order amount is too large.",
              400
            );
          }

          const totalAmount = subtotal + deliveryFee;

          if (!Number.isSafeInteger(totalAmount)) {
            throw new OrderServiceError(
              "The order total is too large.",
              400
            );
          }

          const reservationExpiresAt = new Date(
            Date.now() + RESERVATION_MINUTES * 60 * 1000
          );

          const order = await tx.order.create({
            data: {
              trackingCode,
              fullName: input.fullName,
              email: input.email,
              phoneNumber: input.phoneNumber,
              deliveryAddress: input.deliveryAddress,
              subtotal,
              deliveryFee,
              totalAmount,
              status: OrderStatus.PENDING,
              paymentStatus: PaymentStatus.PENDING,
              reservationExpiresAt,
              items: {
                create: reservedItems.map((item) => ({
                  treatId: item.treatId,
                  treatName: item.treatName,
                  unitPrice: item.unitPrice,
                  quantity: item.quantity,
                  lineTotal: item.lineTotal,
                })),
              },
            },
            include: {
              items: true,
            },
          });

          return {
            order,
            reservationExpiresAt,
            deliveryFee,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 10000,
          timeout: 15000,
        }
      );
    } catch (error) {
      if (
        error instanceof InventoryError ||
        error instanceof OrderServiceError
      ) {
        throw error;
      }

      const knownPrismaError =
        error instanceof Prisma.PrismaClientKnownRequestError;

      const isRetryableConflict =
        knownPrismaError &&
        (error.code === "P2034" || error.code === "P2002");

      if (
        isRetryableConflict &&
        attempt < MAX_TRANSACTION_ATTEMPTS
      ) {
        continue;
      }

      if (knownPrismaError && error.code === "P2034") {
        throw new OrderServiceError(
          "There is high checkout activity right now. Please try again.",
          409
        );
      }

      if (knownPrismaError && error.code === "P2002") {
        throw new OrderServiceError(
          "Unable to generate a unique tracking code. Please try again.",
          500
        );
      }

      throw error;
    }
  }

  throw new OrderServiceError(
    "Unable to create your order. Please try again.",
    500
  );
}

export async function trackGuestOrder(trackingCode: string) {
  const order = await prisma.order.findUnique({
    where: {
      trackingCode: trackingCode.toUpperCase(),
    },
    select: {
      trackingCode: true,
      status: true,
      paymentStatus: true,
      subtotal: true,
      deliveryFee: true,
      totalAmount: true,
      createdAt: true,
      paidAt: true,
      items: {
        select: {
          treatName: true,
          unitPrice: true,
          quantity: true,
          lineTotal: true,
        },
      },
    },
  });

  if (!order) {
    throw new OrderServiceError(
      "No order was found with that tracking code.",
      404
    );
  }

  return order;
}
