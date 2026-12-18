
import { z } from "zod";

export const createOrderSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Please enter your full name.")
      .max(100, "Name cannot exceed 100 characters."),

    email: z
      .string()
      .trim()
      .email("Please enter a valid email address.")
      .max(254, "Email address is too long.")
      .transform((value) => value.toLowerCase()),

    phoneNumber: z
      .string()
      .trim()
      .regex(
        /^\+?[\d\s()-]{7,20}$/,
        "Please enter a valid phone number."
      ),

    deliveryAddress: z
      .string()
      .trim()
      .min(5, "Please enter your complete delivery address.")
      .max(500, "Delivery address cannot exceed 500 characters."),

    items: z
      .array(
        z.object({
          treatId: z
            .string()
            .trim()
            .min(1, "Invalid product ID."),

          quantity: z
            .number()
            .int("Quantity must be a whole number.")
            .min(1, "Quantity must be at least 1.")
            .max(50, "You cannot order more than 50 of one treat."),
        })
      )
      .min(1, "Your cart is empty.")
      .max(30, "You cannot order more than 30 different treats."),
  })
  .superRefine((data, context) => {
    const treatIds = data.items.map((item) => item.treatId);
    const uniqueIds = new Set(treatIds);

    if (uniqueIds.size !== treatIds.length) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message:
          "Your cart contains duplicate products. Combine their quantities before checkout.",
      });
    }
  });

export const trackOrderSchema = z.object({
  trackingCode: z
    .string()
    .trim()
    .regex(
      /^HAB-[A-F0-9]{10}$/i,
      "Please enter a valid tracking code."
    ),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type TrackOrderInput = z.infer<typeof trackOrderSchema>;
