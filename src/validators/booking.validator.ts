
import { z } from "zod";

export const bookingSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),

    phoneNumber: z
      .string()
      .trim()
      .min(7, "Enter a valid phone number")
      .max(20, "Phone number is too long"),

    bookingType: z.enum([
      "CAKES",
      "SURPRISE_DELIVERY",
      "EVENT_HOSTING",
      "OTHER",
    ]),

    otherRequest: z.string().trim().optional(),

    eventDate: z.string().optional(),

    eventLocation: z
      .string()
      .trim()
      .min(3, "Event or delivery location is required"),

    message: z.string().trim().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.bookingType === "OTHER" && !data.otherRequest) {
      ctx.addIssue({
        code: "custom",
        path: ["otherRequest"],
        message: "Please specify what you would like to book",
      });
    }

    if (data.eventDate) {
      const date = new Date(data.eventDate);

      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({
          code: "custom",
          path: ["eventDate"],
          message: "Enter a valid event date",
        });
      }
    }
  });

export type BookingInput = z.infer<typeof bookingSchema>;
