import type { Request, Response, NextFunction } from "express";
import prisma from "../config/prisma";

const SETTINGS_ID = "store";
const DEFAULT_DELIVERY_FEE = 1500;

export async function getPublicDeliveryFee(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const settings = await prisma.storeSetting.upsert({
      where: { id: SETTINGS_ID },
      update: {},
      create: {
        id: SETTINGS_ID,
        deliveryFee: DEFAULT_DELIVERY_FEE,
      },
    });

    res.status(200).json({
      success: true,
      data: {
        deliveryFee: settings.deliveryFee,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminSettings(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const settings = await prisma.storeSetting.upsert({
      where: { id: SETTINGS_ID },
      update: {},
      create: {
        id: SETTINGS_ID,
        deliveryFee: DEFAULT_DELIVERY_FEE,
      },
    });

    res.status(200).json({
      success: true,
      data: {
        deliveryFee: settings.deliveryFee,
        updatedAt: settings.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function updateAdminSettings(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const { deliveryFee } = req.body ?? {};

    if (
      typeof deliveryFee !== "number" ||
      !Number.isSafeInteger(deliveryFee) ||
      deliveryFee < 0 ||
      deliveryFee > 1_000_000
    ) {
      res.status(400).json({
        success: false,
        message:
          "Delivery fee must be a whole number between ₦0 and ₦1,000,000.",
      });
      return;
    }

    const settings = await prisma.storeSetting.upsert({
      where: { id: SETTINGS_ID },
      update: { deliveryFee },
      create: {
        id: SETTINGS_ID,
        deliveryFee,
      },
    });

    res.status(200).json({
      success: true,
      message: "Store settings updated successfully.",
      data: {
        deliveryFee: settings.deliveryFee,
        updatedAt: settings.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
}