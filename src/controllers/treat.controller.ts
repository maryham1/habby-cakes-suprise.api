import type { Request, Response, NextFunction } from "express";
import {
  Prisma,
  TreatCategory,
  GiftSubcategory,
  StockAdjustmentType,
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

// PUBLIC: Get all active treats, including products with zero stock.
export async function getPublicTreats(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const skip = (page - 1) * limit;

    const category = getTreatCategory(req.query.category);

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const where: Prisma.TreatWhereInput = {
      isActive: true,
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                description: {
                  contains: search,
                  mode: "insensitive",
                },
              },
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

// PUBLIC: Get a single active treat.
export async function getPublicTreatById(
  req: Request,
  res: Response,
  next: NextFunction,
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

// ADMIN: Get all treats, including inactive and out-of-stock products.
export async function getAdminTreats(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const category = getTreatCategory(req.query.category);

    const where: Prisma.TreatWhereInput = {
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              {
                name: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                description: {
                  contains: search,
                  mode: "insensitive",
                },
              },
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

// ADMIN: Create a treat and record its initial stock.
export async function createTreat(
  req: Request,
  res: Response,
  next: NextFunction,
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

    const treat = await prisma.$transaction(async (tx) => {
      const created = await tx.treat.create({
        data: {
          ...parsed.data,
          subcategory: parsed.data.subcategory ?? null,
          isActive: parsed.data.isActive ?? true,
        },
      });

      if (created.stock > 0) {
        await tx.treatStockHistory.create({
          data: {
            treatId: created.id,
            treatName: created.name,
            adjustment: StockAdjustmentType.ADD,
            quantity: created.stock,
            previousStock: 0,
            newStock: created.stock,
            note: "Initial stock when product was created",
          },
        });
      }

      return created;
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

// ADMIN: Update a treat.
// If stock changes through this endpoint, the change is also recorded.
export async function updateTreat(
  req: Request,
  res: Response,
  next: NextFunction,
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

    const treat = await prisma.$transaction(async (tx) => {
      const updated = await tx.treat.update({
        where: { id: treatId },
        data: parsed.data,
      });

      if (updated.stock !== existing.stock) {
        const added = updated.stock > existing.stock;

        await tx.treatStockHistory.create({
          data: {
            treatId: updated.id,
            treatName: updated.name,
            adjustment: added
              ? StockAdjustmentType.ADD
              : StockAdjustmentType.REMOVE,
            quantity: Math.abs(updated.stock - existing.stock),
            previousStock: existing.stock,
            newStock: updated.stock,
            note: "Stock quantity changed while editing product",
          },
        });
      }

      return updated;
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

// ADMIN: Add or remove stock and save an adjustment record.
export async function adjustTreatStock(
  req: Request,
  res: Response,
  next: NextFunction,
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

    const adjustment = req.body?.adjustment;
    const quantity = Number(req.body?.quantity);

    const note =
      typeof req.body?.note === "string"
        ? req.body.note.trim().slice(0, 500)
        : null;

    if (adjustment !== "ADD" && adjustment !== "REMOVE") {
      res.status(400).json({
        success: false,
        message: "Adjustment must be ADD or REMOVE.",
      });
      return;
    }

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      res.status(400).json({
        success: false,
        message: "Quantity must be a positive whole number.",
      });
      return;
    }

    const result = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.treat.findUnique({
          where: { id: treatId },
        });

        if (!existing) {
          throw Object.assign(new Error("Treat not found."), {
            statusCode: 404,
          });
        }

        if (adjustment === "REMOVE" && existing.stock < quantity) {
          throw Object.assign(
            new Error(
              `Cannot remove ${quantity}. Only ${existing.stock} available.`,
            ),
            { statusCode: 400 },
          );
        }

        const newStock =
          adjustment === "ADD"
            ? existing.stock + quantity
            : existing.stock - quantity;

        if (!Number.isSafeInteger(newStock)) {
          throw Object.assign(
            new Error("The resulting stock quantity is too large."),
            { statusCode: 400 },
          );
        }

        const updated = await tx.treat.updateMany({
          where: {
            id: treatId,
            ...(adjustment === "REMOVE" ? { stock: { gte: quantity } } : {}),
          },
          data: { stock: newStock },
        });

        if (updated.count !== 1) {
          throw Object.assign(
            new Error(
              "Stock changed during this request. Refresh and try again.",
            ),
            { statusCode: 409 },
          );
        }

        const treat = await tx.treat.findUniqueOrThrow({
          where: { id: treatId },
        });

        const history = await tx.treatStockHistory.create({
          data: {
            treatId: existing.id,
            treatName: existing.name,
            adjustment: adjustment as StockAdjustmentType,
            quantity,
            previousStock: existing.stock,
            newStock,
            note,
          },
        });

        return { treat, history };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );

    res.status(200).json({
      success: true,
      message:
        adjustment === "ADD"
          ? "Stock added successfully."
          : "Stock removed successfully.",
      data: toFrontendTreat(result.treat),
      history: result.history,
    });
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;

    if (statusCode) {
      res.status(statusCode).json({
        success: false,
        message: (error as Error).message,
      });
      return;
    }

    next(error);
  }
}

// ADMIN: Get stock history for a product.
// The history remains in the database even after product deletion.
export async function getTreatStockHistory(
  req: Request,
  res: Response,
  next: NextFunction,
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

    const page = Math.max(1, Number(req.query.page) || 1);

    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const skip = (page - 1) * limit;
    const where = { treatId };

    const [history, total] = await prisma.$transaction([
      prisma.treatStockHistory.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),

      prisma.treatStockHistory.count({ where }),
    ]);

    res.status(200).json({
      success: true,
      data: history,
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

// ADMIN: Delete a treat.
export async function deleteTreat(
  req: Request,
  res: Response,
  next: NextFunction,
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

// ADMIN: Activate or deactivate a treat.
export async function updateTreatAvailability(
  req: Request,
  res: Response,
  next: NextFunction,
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
