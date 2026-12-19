import { randomUUID, createHmac, timingSafeEqual } from "crypto";
import prisma from "../config/prisma";

const PAYSTACK_API_URL = "https://api.paystack.co";

// Payment channels available to Habby Cakes customers.
const PAYSTACK_PAYMENT_CHANNELS = ["bank_transfer", "card", "ussd"] as const;

export class PaymentServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

function getPaystackSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;

  if (!key) {
    throw new Error("PAYSTACK_SECRET_KEY is missing.");
  }

  return key;
}

function getFrontendUrl(): string {
  const value = process.env.FRONTEND_URL;

  if (!value) {
    throw new Error("FRONTEND_URL is not configured.");
  }

  const url = new URL(value);

  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }

  return url.origin;
}

function toKobo(amountInNaira: number): number {
  if (!Number.isSafeInteger(amountInNaira) || amountInNaira <= 0) {
    throw new PaymentServiceError("Invalid payment amount.");
  }

  const amountInKobo = amountInNaira * 100;

  if (!Number.isSafeInteger(amountInKobo)) {
    throw new PaymentServiceError("Payment amount is too large.");
  }

  return amountInKobo;
}

interface PaystackInitializeResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    id: number;
    status: string;
    reference: string;
    amount: number;
    currency: string;
    gateway_response?: string;
    paid_at?: string;
    metadata?: Record<string, unknown>;
  };
}

async function paystackRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${PAYSTACK_API_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${getPaystackSecretKey()}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    const message =
      typeof result?.message === "string"
        ? result.message
        : "Paystack request failed.";

    throw new PaymentServiceError(message, 502);
  }

  return result as T;
}

export async function createPaystackCheckout(orderId: string) {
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
      409,
    );
  }

  // Reuse a previously initialized checkout where possible.
  if (order.paymentReference && order.checkoutUrl) {
    return {
      checkoutUrl: order.checkoutUrl,
      reference: order.paymentReference,
      trackingCode: order.trackingCode,
      totalAmount: order.totalAmount,
      reservationExpiresAt: order.reservationExpiresAt,
    };
  }

  const reference = `habby-${order.id}-${randomUUID()}`;
  const frontendUrl = getFrontendUrl();

  const result = await paystackRequest<PaystackInitializeResponse>(
    "/transaction/initialize",
    {
      method: "POST",
      body: JSON.stringify({
        email: order.email,
        amount: toKobo(order.totalAmount),
        currency: "NGN",
        reference,
        callback_url: `${frontendUrl}/payment/success`,

        // Allow Bank Transfer, Card, and USSD.
        channels: [...PAYSTACK_PAYMENT_CHANNELS],

        metadata: {
          order_id: order.id,
          tracking_code: order.trackingCode,
        },
      }),
    },
  );

  const checkout = result.data;

  if (!checkout?.authorization_url || !checkout.reference) {
    throw new PaymentServiceError(
      "Paystack did not return a valid checkout URL.",
      502,
    );
  }

  const attached = await prisma.order.updateMany({
    where: {
      id: order.id,
      paymentStatus: "PENDING",
      status: "PENDING",
      paymentReference: null,
      stockReleasedAt: null,
      reservationExpiresAt: { gt: new Date() },
    },
    data: {
      paymentReference: checkout.reference,
      checkoutUrl: checkout.authorization_url,
    },
  });

  if (attached.count !== 1) {
    throw new PaymentServiceError(
      "The order reservation expired or changed before checkout could be attached.",
      409,
    );
  }

  return {
    checkoutUrl: checkout.authorization_url,
    reference: checkout.reference,
    trackingCode: order.trackingCode,
    totalAmount: order.totalAmount,
    reservationExpiresAt: order.reservationExpiresAt,
  };
}

export async function verifyPaystackTransaction(reference: string) {
  if (!reference || reference.length > 200) {
    throw new PaymentServiceError("Invalid payment reference.");
  }

  const encodedReference = encodeURIComponent(reference);

  return paystackRequest<PaystackVerifyResponse>(
    `/transaction/verify/${encodedReference}`,
    { method: "GET" },
  );
}

/**
 * Verify Paystack's newer timestamped signing-secret signature.
 */
export function verifyPaystackSigningSecret(
  rawBody: Buffer,
  signatureHeader: string,
  signingSecret: string,
): boolean {
  const fields = signatureHeader.split(",");
  const timestampField = fields.find((field) => field.trim().startsWith("t="));

  if (!timestampField) return false;

  const timestamp = timestampField.trim().slice(2);

  if (!/^\d+$/.test(timestamp)) return false;

  const timestampSeconds = Number(timestamp);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(nowSeconds - timestampSeconds) > 300
  ) {
    return false;
  }

  const signatures = fields
    .map((field) => field.trim())
    .filter((field) => field.startsWith("v1="))
    .map((field) => field.slice(3).split(":").slice(1).join(":"))
    .filter((signature) => /^[a-f0-9]{128}$/i.test(signature));

  if (signatures.length === 0) return false;

  const expected = createHmac("sha512", signingSecret)
    .update(`${timestamp}.${rawBody.toString("utf8")}`)
    .digest();

  return signatures.some((signature) => {
    const received = Buffer.from(signature, "hex");

    return (
      received.length === expected.length && timingSafeEqual(expected, received)
    );
  });
}

/**
 * Legacy Paystack signature verification.
 * Keep this available while Paystack transitions your webhooks.
 */
export function verifyLegacyPaystackSignature(
  rawBody: Buffer,
  signature: string,
  secretKey: string,
): boolean {
  if (!/^[a-f0-9]{128}$/i.test(signature)) {
    return false;
  }

  const expected = createHmac("sha512", secretKey).update(rawBody).digest();

  const received = Buffer.from(signature, "hex");

  return (
    received.length === expected.length && timingSafeEqual(expected, received)
  );
}
