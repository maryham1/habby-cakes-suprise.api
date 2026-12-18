
import type { Request, Response, NextFunction } from "express";
import { webhooks } from "@bachs/sdk";
import { Prisma } from "@prisma/client";

import prisma from "../config/prisma";

interface BachsCollectionSucceededData {
  charge_id?: string | null;
  checkout_id?: string | null;
  reference?: string | null;
  status?: string;
  amount?: string;
  currency?: string;
  metadata?: Record<string, unknown> | null;
}

interface BachsWebhookEvent {
  id: string;
  type: string;
  created_at: string;
  organization_id: string;
  data: BachsCollectionSucceededData;
}

function parseNairaToKobo(amount: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) {
    return null;
  }

  const [whole, fraction = ""] = amount.split(".");
  const value =
    Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  return Number.isSafeInteger(value) ? value : null;
}

function getRawBody(req: Request): Buffer | null {
  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;

  if (Buffer.isBuffer(rawBody)) {
    return rawBody;
  }

  if (Buffer.isBuffer(req.body)) {
    return req.body;
  }

  return null;
}

export async function handleBachsWebhook(
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const secret = process.env.BACHS_WEBHOOK_SECRET;

  if (!secret) {
    console.error("BACHS_WEBHOOK_SECRET is not configured.");

    return res.status(500).json({
      message: "Webhook configuration error.",
    });
  }

  const rawBody = getRawBody(req);

  if (!rawBody) {
    return res.status(400).json({
      message: "Raw webhook body is required.",
    });
  }

  let event: BachsWebhookEvent;

  try {
    event = webhooks.constructEvent(
      rawBody,
      req.headers,
      secret
    ) as unknown as BachsWebhookEvent;
  } catch (error) {
    console.error("Bachs webhook signature verification failed:", error);

    return res.status(400).json({
      message: "Invalid webhook signature.",
    });
  }

  if (!event.id || !event.type || !event.data) {
    return res.status(400).json({
      message: "Invalid webhook event.",
    });
  }

  // Other event types do not change customer orders.
  if (event.type !== "collection.succeeded") {
    return res.status(200).json({
      received: true,
      ignored: true,
      eventType: event.type,
    });
  }

  const payment = event.data;

  const amountInKobo =
    typeof payment.amount === "string"
      ? parseNairaToKobo(payment.amount)
      : null;

  // Narrow the nullable fields before using them in Prisma queries.
  const orderReference = payment.reference;
  const checkoutId = payment.checkout_id;

  if (
    payment.status !== "SUCCEEDED" ||
    payment.currency !== "NGN" ||
    amountInKobo === null ||
    typeof orderReference !== "string" ||
    !orderReference.trim() ||
    typeof checkoutId !== "string" ||
    !checkoutId.trim()
  ) {
    console.error(
      "Invalid collection.succeeded payment payload:",
      event.id
    );

    return res.status(400).json({
      message: "Payment event is missing required verified fields.",
    });
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        // Store the event ID to prevent duplicate processing.
        await tx.processedWebhook.create({
          data: {
            id: event.id,
            eventType: event.type,
            status: "RECEIVED",
            payload: JSON.parse(
              rawBody.toString("utf8")
            ) as Prisma.InputJsonValue,
          },
        });

        const order = await tx.order.findFirst({
          where: {
            id: orderReference,
            bachsCheckoutId: checkoutId,
            paymentProvider: "BACHS",
          },
          include: {
            items: true,
          },
        });

        if (!order) {
          throw new Error(
            `No matching order found for Bachs event ${event.id}.`
          );
        }

        // The order amount is stored in naira.
        // Bachs reports the payment amount as a decimal NGN string.
        if (order.totalAmount * 100 !== amountInKobo) {
          throw new Error(
            `Payment amount mismatch for order ${order.id}.`
          );
        }

        // A previously paid order must not be processed again.
        if (order.paymentStatus === "PAID") {
          await tx.processedWebhook.update({
            where: { id: event.id },
            data: {
              status: "PROCESSED",
              processedAt: new Date(),
            },
          });

          return;
        }

        const now = new Date();
        const reservationExpiresAt = order.reservationExpiresAt;

        // A null or expired reservation cannot be automatically fulfilled.
        if (
          order.stockReleasedAt !== null ||
          reservationExpiresAt === null ||
          reservationExpiresAt <= now ||
          order.paymentStatus !== "PENDING"
        ) {
          throw new Error(
            `Order ${order.id} is no longer eligible for automatic fulfilment. Payment requires reconciliation.`
          );
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: "PAID",
            paidAt: now,
            paymentReference: payment.charge_id ?? checkoutId,
          },
        });

        await tx.processedWebhook.update({
          where: { id: event.id },
          data: {
            status: "PROCESSED",
            processedAt: now,
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      }
    );

    return res.status(200).json({
      received: true,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      // A unique event ID means this event was already received.
      const existingEvent = await prisma.processedWebhook.findUnique({
        where: { id: event.id },
        select: { id: true },
      });

      if (existingEvent) {
        return res.status(200).json({
          received: true,
          duplicate: true,
        });
      }
    }

    console.error("Bachs webhook processing failed:", error);

    // A 500 response allows Bachs to retry the webhook.
    return res.status(500).json({
      message: "Webhook processing failed. Please retry.",
    });
  }
}
