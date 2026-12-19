import type { Request, Response } from "express";
import { Prisma } from "@prisma/client";

import prisma from "../config/prisma";
import { enqueuePaidOrderEmails } from "../services/email.service";
import {
  verifyPaystackTransaction,
  verifyPaystackSigningSecret,
  verifyLegacyPaystackSignature,
} from "../services/payment.service";

interface PaystackWebhookEvent {
  event: string;
  data: {
    id: number;
    status: string;
    reference: string;
    amount: number;
    currency: string;
    paid_at?: string;
    metadata?: Record<string, unknown>;
  };
}

async function markOrderAsPaid(
  reference: string,
  transactionId: number,
  amount: number,
  currency: string,
  paidAt?: string,
) {
  if (
    !reference ||
    !Number.isSafeInteger(transactionId) ||
    !Number.isSafeInteger(amount) ||
    currency !== "NGN"
  ) {
    throw new Error("Invalid Paystack transaction details.");
  }

  await prisma.$transaction(
    async (tx) => {
      const order = await tx.order.findFirst({
        where: {
          paymentReference: reference,
          paymentProvider: "PAYSTACK",
        },
        include: {
          items: true,
        },
      });

      if (!order) {
        throw new Error(`No order found for payment reference ${reference}.`);
      }

      if (order.totalAmount * 100 !== amount) {
        throw new Error(`Payment amount mismatch for order ${order.id}.`);
      }

      // Do not process an already paid order again.
      if (order.paymentStatus === "PAID") {
        return;
      }

      const now = new Date();

      if (
        order.paymentStatus !== "PENDING" ||
        order.status !== "PENDING" ||
        order.stockReleasedAt !== null ||
        !order.reservationExpiresAt ||
        order.reservationExpiresAt <= now
      ) {
        throw new Error(
          `Order ${order.id} is no longer eligible for automatic fulfilment. Reconciliation is required.`,
        );
      }

      const updated = await tx.order.updateMany({
        where: {
          id: order.id,
          paymentStatus: "PENDING",
          status: "PENDING",
          paymentReference: reference,
          stockReleasedAt: null,
          reservationExpiresAt: { gt: now },
        },
        data: {
          paymentStatus: "PAID",
          providerTransactionId: String(transactionId),
          paidAt: paidAt ? new Date(paidAt) : now,
        },
      });

      if (updated.count !== 1) {
        throw new Error(
          `Order ${order.id} changed before payment could be recorded.`,
        );
      }

      // Queue both confirmation emails in the same database transaction.
      await enqueuePaidOrderEmails(tx, {
        ...order,
        paymentStatus: "PAID",
        providerTransactionId: String(transactionId),
        paidAt: paidAt ? new Date(paidAt) : now,
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
}

export async function verifyPaymentCallback(req: Request, res: Response) {
  try {
    const reference =
      typeof req.query.reference === "string" ? req.query.reference.trim() : "";

    if (!reference) {
      return res.status(400).json({
        success: false,
        message: "Payment reference is required.",
      });
    }

    const result = await verifyPaystackTransaction(reference);
    const payment = result.data;

    if (
      !payment ||
      payment.status !== "success" ||
      payment.reference !== reference ||
      payment.currency !== "NGN"
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment has not been confirmed.",
      });
    }

    await markOrderAsPaid(
      payment.reference,
      payment.id,
      payment.amount,
      payment.currency,
      payment.paid_at,
    );

    return res.status(200).json({
      success: true,
      message: "Payment verified successfully.",
      data: {
        reference: payment.reference,
        status: "PAID",
      },
    });
  } catch (error) {
    console.error("Paystack payment verification failed:", error);

    return res.status(500).json({
      success: false,
      message: "We could not verify this payment yet. Please try again.",
    });
  }
}

export async function handlePaystackWebhook(req: Request, res: Response) {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;

  if (!rawBody) {
    return res.status(400).json({
      message: "Raw webhook body is required.",
    });
  }

  const signingSecret = process.env.PAYSTACK_WEBHOOK_SECRET;
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  const newSignature = req.headers["paystack-signature"];
  const oldSignature = req.headers["x-paystack-signature"];

  let validSignature = false;

  if (signingSecret && typeof newSignature === "string") {
    validSignature = verifyPaystackSigningSecret(
      rawBody,
      newSignature,
      signingSecret,
    );
  }

  // Legacy fallback while the signing-secret header is not active.
  if (
    !validSignature &&
    secretKey &&
    typeof oldSignature === "string" &&
    !newSignature
  ) {
    validSignature = verifyLegacyPaystackSignature(
      rawBody,
      oldSignature,
      secretKey,
    );
  }

  if (!validSignature) {
    return res.status(401).json({
      message: "Invalid Paystack webhook signature.",
    });
  }

  let event: PaystackWebhookEvent;

  try {
    event = JSON.parse(rawBody.toString("utf8")) as PaystackWebhookEvent;
  } catch {
    return res.status(400).json({
      message: "Invalid webhook JSON.",
    });
  }

  if (!event.event || !event.data) {
    return res.status(400).json({
      message: "Invalid Paystack webhook payload.",
    });
  }

  if (event.event !== "charge.success") {
    return res.status(200).json({
      received: true,
      ignored: true,
    });
  }

  const payment = event.data;

  if (
    payment.status !== "success" ||
    typeof payment.reference !== "string" ||
    !payment.reference ||
    !Number.isSafeInteger(payment.id) ||
    !Number.isSafeInteger(payment.amount) ||
    payment.currency !== "NGN"
  ) {
    return res.status(400).json({
      message: "Invalid successful payment payload.",
    });
  }

  const webhookId = `paystack-charge-success-${payment.id}`;

  try {
    // Record the webhook and payment update atomically.
    await prisma.$transaction(
      async (tx) => {
        const existing = await tx.processedWebhook.findUnique({
          where: { id: webhookId },
        });

        if (existing?.status === "PROCESSED") {
          return;
        }

        if (!existing) {
          await tx.processedWebhook.create({
            data: {
              id: webhookId,
              eventType: event.event,
              status: "RECEIVED",
              payload: JSON.parse(
                rawBody.toString("utf8"),
              ) as Prisma.InputJsonValue,
            },
          });
        }

        const order = await tx.order.findFirst({
          where: {
            paymentReference: payment.reference,
            paymentProvider: "PAYSTACK",
          },
          include: {
            items: true,
          },
        });

        if (!order) {
          throw new Error(`No order found for reference ${payment.reference}.`);
        }

        if (order.totalAmount * 100 !== payment.amount) {
          throw new Error(`Payment amount mismatch for order ${order.id}.`);
        }

        if (order.paymentStatus !== "PAID") {
          const now = new Date();

          if (
            order.paymentStatus !== "PENDING" ||
            order.status !== "PENDING" ||
            order.stockReleasedAt !== null ||
            !order.reservationExpiresAt ||
            order.reservationExpiresAt <= now
          ) {
            throw new Error(
              `Order ${order.id} requires payment reconciliation.`,
            );
          }

          const updated = await tx.order.updateMany({
            where: {
              id: order.id,
              paymentStatus: "PENDING",
              status: "PENDING",
              paymentReference: payment.reference,
              stockReleasedAt: null,
              reservationExpiresAt: { gt: now },
            },
            data: {
              paymentStatus: "PAID",
              providerTransactionId: String(payment.id),
              paidAt: payment.paid_at ? new Date(payment.paid_at) : now,
            },
          });

          if (updated.count !== 1) {
            throw new Error(
              `Order ${order.id} changed during webhook processing.`,
            );
          }

          await enqueuePaidOrderEmails(tx, {
            ...order,
            paymentStatus: "PAID",
            providerTransactionId: String(payment.id),
            paidAt: payment.paid_at ? new Date(payment.paid_at) : now,
          });
        }

        await tx.processedWebhook.upsert({
          where: { id: webhookId },
          create: {
            id: webhookId,
            eventType: event.event,
            status: "PROCESSED",
            processedAt: new Date(),
          },
          update: {
            status: "PROCESSED",
            processedAt: new Date(),
            lastError: null,
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    return res.status(200).json({
      received: true,
    });
  } catch (error) {
    console.error("Paystack webhook processing failed:", error);

    return res.status(500).json({
      message: "Webhook processing failed. Please retry.",
    });
  }
}
