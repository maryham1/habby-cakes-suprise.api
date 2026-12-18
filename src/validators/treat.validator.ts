
import { z } from "zod";

const treatCategories = [
  "CAKES",
  "PARFAIT",
  "PASTRIES",
  "DRINKS",
  "GIFT_ITEMS",
] as const;

const giftSubcategories = [
  "TEDDY_BEARS",
  "FLOWERS",
  "JEWELLERY",
  "BOTTLES",
  "CHOCOLATES_COOKIES",
  "CHAMPAGNES_WINES",
  "BALLOONS",
  "PERFUMES",
] as const;

export const createTreatSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Product name must contain at least 2 characters.")
      .max(100, "Product name cannot exceed 100 characters."),

    description: z
      .string()
      .trim()
      .min(5, "Description must contain at least 5 characters.")
      .max(1000, "Description cannot exceed 1000 characters."),

    price: z
      .number()
      .int("Price must be a whole number.")
      .positive("Price must be greater than zero."),

    category: z.enum(treatCategories),

    subcategory: z
      .enum(giftSubcategories)
      .nullable()
      .optional(),

    image: z
      .string()
      .trim()
      .min(1, "Product image is required.")
      .max(2048, "Image path is too long."),

    stock: z
      .number()
      .int("Stock must be a whole number.")
      .min(0, "Stock cannot be negative."),

    isActive: z.boolean().optional(),
  })
  .superRefine((data, context) => {
    if (data.category !== "GIFT_ITEMS" && data.subcategory) {
      context.addIssue({
        code: "custom",
        path: ["subcategory"],
        message: "Only gift items can have a gift subcategory.",
      });
    }

    if (data.category === "GIFT_ITEMS" && !data.subcategory) {
      context.addIssue({
        code: "custom",
        path: ["subcategory"],
        message: "A subcategory is required for gift items.",
      });
    }
  });

export const updateTreatSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .optional(),

    description: z
      .string()
      .trim()
      .min(5)
      .max(1000)
      .optional(),

    price: z
      .number()
      .int()
      .positive()
      .optional(),

    category: z.enum(treatCategories).optional(),

    subcategory: z
      .enum(giftSubcategories)
      .nullable()
      .optional(),

    image: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .optional(),

    stock: z
      .number()
      .int()
      .min(0)
      .optional(),

    isActive: z.boolean().optional(),
  })
  .superRefine((data, context) => {
    if (
      data.category &&
      data.category !== "GIFT_ITEMS" &&
      data.subcategory
    ) {
      context.addIssue({
        code: "custom",
        path: ["subcategory"],
        message: "Only gift items can have a gift subcategory.",
      });
    }
  });

export type CreateTreatInput = z.infer<typeof createTreatSchema>;
export type UpdateTreatInput = z.infer<typeof updateTreatSchema>;
