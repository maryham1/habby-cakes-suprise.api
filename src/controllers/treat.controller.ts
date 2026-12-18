
import type { Request, Response, NextFunction } from "express";
import {
  Prisma,
  TreatCategory,
  GiftSubcategory,
} from "@prisma/client";

import prisma from "../config/prisma";
import {
  createTreatSchema,
  updateTreatSchema,
} from "../validators/treat.validator";

const categoryMap: Record<TreatCategory, string> = {
  CAKES: "Cakes",
  PARFAIT: "Parfait",
  PASTRIES: "Pastries",
  DRINKS: "Drinks",
  GIFT_ITEMS: "Gift Items",
};

const subcategoryMap: Record<GiftSubcategory, string> = {
  TEDDY_BEARS: "Teddy Bears",
  FLOWERS: "Flowers",
  JEWELLERY: "Jewellery",
  BOTTLES: "Bottles",
  CHOCOLATES_COOKIES: "Chocolates & Cookies",
  CHAMPAGNES_WINES: "Champagnes & Wines",
  BALLOONS: "Balloons",
  PERFUMES: "Perfumes",
};

function getRouteParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim()) {
    return value[0].trim();
  }

  return null;
}

function getTreatCategory(value: unknown): TreatCategory | undefined {
  if (typeof value !== "string") return undefined;

  const normalized = value.trim().toUpperCase();

  return Object.values(TreatCategory).includes(normalized as TreatCategory)
    ? (normalized as TreatCategory)
    : undefined;
}

function toFrontendTreat(treat: {
  id: string;
  name: string;
  price: number;
  description: string;
  category: TreatCategory;
  subcategory: GiftSubcategory | null;
  image: string;
  stock: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    ...treat,
    category: categoryMap[treat.category],
    subcategory: treat.subcategory
      ? subcategoryMap[treat.subcategory]
      : undefined,
  };
}

export async function getPublicTreats(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const skip = (page - 1) * limit;

    const category = getTreatCategory(req.query.category);
    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";

    const where: Prisma.TreatWhereInput = {
      isActive: true,
      stock: { gt: 0 },
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [treats, total] = await prisma.$transaction([
      prisma.treat.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.treat.count({ where }),
    ]);

    res.status(200).json({
      success: true,
      data: treats.map(toFrontendTreat),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getPublicTreatById(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const treatId = getRouteParam(req.params.id);

    if (!treatId) {
      res.status(400).json({
        success: false,
        message: "A valid treat ID is required.",
      });
      return;
    }

    const treat = await prisma.treat.findFirst({
      where: {
        id: treatId,
        isActive: true,
      },
    });

    if (!treat) {
      res.status(404).json({
        success: false,
        message: "Treat not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: toFrontendTreat(treat),
    });
  } catch (error) {
    next(error);
  }
}

export async function getAdminTreats(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim()
        : "";

    const category = getTreatCategory(req.query.category);

    const where: Prisma.TreatWhereInput = {
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [treats, total] = await prisma.$transaction([
      prisma.treat.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.treat.count({ where }),
    ]);

    res.status(200).json({
      success: true,
      data: treats.map(toFrontendTreat),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createTreat(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = createTreatSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid treat information.",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const treat = await prisma.treat.create({
      data: {
        ...parsed.data,
        subcategory: parsed.data.subcategory ?? null,
        isActive: parsed.data.isActive ?? true,
      },
    });

    res.status(201).json({
      success: true,
      message: "Treat created successfully.",
      data: toFrontendTreat(treat),
    });
  } catch (error) {
    next(error);
  }
}

export async function updateTreat(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const treatId = getRouteParam(req.params.id);

    if (!treatId) {
      res.status(400).json({
        success: false,
        message: "A valid treat ID is required.",
      });
      return;
    }

    const parsed = updateTreatSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: "Invalid treat information.",
        errors: parsed.error.flatten(),
      });
      return;
    }

    const existing = await prisma.treat.findUnique({
      where: { id: treatId },
    });

    if (!existing) {
      res.status(404).json({
        success: false,
        message: "Treat not found.",
      });
      return;
    }

    const nextCategory = parsed.data.category ?? existing.category;

    const nextSubcategory =
      parsed.data.subcategory === undefined
        ? existing.subcategory
        : parsed.data.subcategory;

    if (nextCategory !== TreatCategory.GIFT_ITEMS && nextSubcategory !== null) {
      res.status(400).json({
        success: false,
        message: "Only gift items can have a gift subcategory.",
      });
      return;
    }

    if (nextCategory === TreatCategory.GIFT_ITEMS && !nextSubcategory) {
      res.status(400).json({
        success: false,
        message: "A subcategory is required for gift items.",
      });
      return;
    }

    const treat = await prisma.treat.update({
      where: { id: treatId },
      data: parsed.data,
    });

    res.status(200).json({
      success: true,
      message: "Treat updated successfully.",
      data: toFrontendTreat(treat),
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteTreat(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const treatId = getRouteParam(req.params.id);

    if (!treatId) {
      res.status(400).json({
        success: false,
        message: "A valid treat ID is required.",
      });
      return;
    }

    const treat = await prisma.treat.findUnique({
      where: { id: treatId },
      select: { id: true },
    });

    if (!treat) {
      res.status(404).json({
        success: false,
        message: "Treat not found.",
      });
      return;
    }

    // Historical order items retain their snapshots.
    // The Treat relation uses SetNull when a treat is deleted.
    await prisma.treat.delete({
      where: { id: treatId },
    });

    res.status(200).json({
      success: true,
      message: "Treat deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
}

export async function updateTreatAvailability(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const treatId = getRouteParam(req.params.id);

    if (!treatId) {
      res.status(400).json({
        success: false,
        message: "A valid treat ID is required.",
      });
      return;
    }

    const isActive = req.body?.isActive;

    if (typeof isActive !== "boolean") {
      res.status(400).json({
        success: false,
        message: "isActive must be true or false.",
      });
      return;
    }

    const treat = await prisma.treat.update({
      where: { id: treatId },
      data: { isActive },
    });

    res.status(200).json({
      success: true,
      message: isActive
        ? "Treat is now available."
        : "Treat has been deactivated.",
      data: toFrontendTreat(treat),
    });
  } catch (error) {
    next(error);
  }
}
