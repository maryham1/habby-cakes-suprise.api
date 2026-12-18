
import { Bachs, webhooks } from "@bachs/sdk";
import prisma from "../config/prisma";

const apiKey = process.env.BACHS_API_KEY;

if (!apiKey) {
  throw new Error("BACHS_API_KEY is missing.");
}

export const bachs = new Bachs({ apiKey });

export class PaymentServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

function formatNairaAmount(amount: number): string {
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new PaymentServiceError("Invalid payment amount.");
  }

  return amount.toFixed(2);
}

function getFrontendUrl(): string {
  const value = process.env.FRONTEND_URL;

  if (!value) {
    throw new Error("FRONTEND_URL is not configured.");
  }

  const url = new URL(value);

  if (
    process.env.NODE_ENV === "production" &&
    url.protocol !== "https:"
  ) {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }

  return url.origin;
}

export async function createBachsCheckout(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true },
  });

  if (!order) {
    throw new PaymentServiceError("Order not found.", 404);
  }

  if (
    order.paymentStatus !== "PENDING" ||
    order.status !== "PENDING" ||
    order.stockReleasedAt ||
    !order.reservationExpiresAt ||
    order.reservationExpiresAt <= new Date()
  ) {
    throw new PaymentServiceError(
      "This order's reservation is no longer valid.",
      409
    );
  }

  if (order.bachsCheckoutId && order.checkoutUrl) {
    return {
      checkoutId: order.bachsCheckoutId,
      checkoutUrl: order.checkoutUrl,
      trackingCode: order.trackingCode,
      totalAmount: order.totalAmount,
      reservationExpiresAt: order.reservationExpiresAt,
    };
  }

  const frontendUrl = getFrontendUrl();

  const checkout = await bachs.checkoutSessions.create(
    {
      pricing: {
        currency: "NGN",
        amount: formatNairaAmount(order.totalAmount),
      },
      customer: {
        email: order.email,
        name: order.fullName,
      },
      success_url: `${frontendUrl}/payment/success`,
      cancel_url: `${frontendUrl}/payment/cancel`,
      reference: order.id,
      metadata: {
        order_id: order.id,
        tracking_code: order.trackingCode,
      },
    },
    {
      idempotencyKey: `habby-order-${order.id}`,
    }
  );

  if (!checkout.checkout_id || !checkout.checkout_url) {
    throw new PaymentServiceError(
      "Bachs did not return a checkout URL.",
      502
    );
  }

  const attached = await prisma.order.updateMany({
    where: {
      id: order.id,
      paymentStatus: "PENDING",
      status: "PENDING",
      stockReleasedAt: null,
      reservationExpiresAt: { gt: new Date() },
      bachsCheckoutId: null,
    },
    data: {
      bachsCheckoutId: checkout.checkout_id,
      checkoutUrl: checkout.checkout_url,
    },
  });

  if (attached.count !== 1) {
    throw new PaymentServiceError(
      "The order reservation expired or changed before checkout could be attached.",
      409
    );
  }

  return {
    checkoutId: checkout.checkout_id,
    checkoutUrl: checkout.checkout_url,
    trackingCode: order.trackingCode,
    totalAmount: order.totalAmount,
    reservationExpiresAt: order.reservationExpiresAt,
  };
}

export function verifyBachsWebhook(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>
) {
  const secret = process.env.BACHS_WEBHOOK_SECRET;

  if (!secret) {
    throw new Error("BACHS_WEBHOOK_SECRET is missing.");
  }

  return webhooks.constructEvent(rawBody, headers, secret);
}
