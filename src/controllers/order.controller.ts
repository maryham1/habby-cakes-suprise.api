import type { Request, Response, NextFunction } from "express";

import {
  createOrderSchema,
  trackOrderSchema,
} from "../validators/order.validator";

import { createGuestOrder, trackGuestOrder } from "../services/order.service";

import { createPaystackCheckout } from "../services/payment.service";

export async function createOrder(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = createOrderSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Please check your checkout information.",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const result = await createGuestOrder(parsed.data);

    try {
      const checkout = await createPaystackCheckout(result.order.id);

      res.status(201).json({
        success: true,
        message: "Order created. Continue to secure payment.",
        data: {
          orderId: result.order.id,
          trackingCode: result.order.trackingCode,
          checkoutUrl: checkout.checkoutUrl,
          paymentReference: checkout.reference,
          subtotal: result.order.subtotal,
          deliveryFee: result.order.deliveryFee,
          totalAmount: result.order.totalAmount,
          reservationExpiresAt: result.reservationExpiresAt,
        },
      });
    } catch (paymentError) {
      // Keep the stock reservation until the existing expiry process
      // releases it. Do not release stock immediately because the
      // Paystack initialization request may have succeeded remotely.
      next(paymentError);
    }
  } catch (error) {
    next(error);
  }
}

export async function trackOrder(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parsed = trackOrderSchema.safeParse({
      trackingCode: req.params.trackingCode,
    });

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Please provide a valid tracking code.",
      });
      return;
    }

    const order = await trackGuestOrder(parsed.data.trackingCode);

    res.status(200).json({
      success: true,
      data: order,
    });
  } catch (error) {
    next(error);
  }
}
