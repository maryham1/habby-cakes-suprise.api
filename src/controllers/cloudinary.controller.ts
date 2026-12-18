import type { Request, Response, NextFunction } from "express";
import cloudinary from "../config/cloudinary";

export async function getCloudinarySignature(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      res.status(500).json({
        success: false,
        message: "Cloudinary is not properly configured.",
      });
      return;
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = "habby-cakes/products";

    const signature = cloudinary.utils.api_sign_request(
      {
        timestamp,
        folder,
      },
      apiSecret,
    );

    res.status(200).json({
      success: true,
      data: {
        cloudName,
        apiKey,
        timestamp,
        folder,
        signature,
      },
    });
  } catch (error) {
    next(error);
  }
}