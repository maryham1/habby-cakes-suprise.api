
import { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";
import { bookingSchema } from "../validators/booking.validator";
import { sendBookingNotification } from "../services/email.service";

export const createBooking = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const validation = bookingSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Please check the submitted booking details.",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const {
      fullName,
      phoneNumber,
      bookingType,
      otherRequest,
      eventDate,
      eventLocation,
      message,
    } = validation.data;

    const booking = await prisma.booking.create({
      data: {
        fullName,
        phoneNumber,
        bookingType,
        otherRequest:
          bookingType === "OTHER" ? otherRequest : null,
        eventDate: eventDate ? new Date(eventDate) : null,
        eventLocation,
        message: message || null,
      },
    });

    let emailSent = true;

    try {
      await sendBookingNotification(booking);
    } catch (emailError) {
      emailSent = false;
      console.error("Booking email notification failed:", emailError);
    }

    return res.status(201).json({
      success: true,
      message: "Your booking request has been received successfully.",
      data: {
        id: booking.id,
        status: booking.status,
        createdAt: booking.createdAt,
      },
      notificationSent: emailSent,
    });
  } catch (error) {
    next(error);
  }
};
