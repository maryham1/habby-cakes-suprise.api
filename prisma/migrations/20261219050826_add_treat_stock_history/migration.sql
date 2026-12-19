-- CreateEnum
CREATE TYPE "StockAdjustmentType" AS ENUM ('ADD', 'REMOVE');

-- CreateTable
CREATE TABLE "TreatStockHistory" (
    "id" TEXT NOT NULL,
    "treatId" TEXT,
    "treatName" TEXT NOT NULL,
    "adjustment" "StockAdjustmentType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "previousStock" INTEGER NOT NULL,
    "newStock" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreatStockHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TreatStockHistory_treatId_idx" ON "TreatStockHistory"("treatId");

-- CreateIndex
CREATE INDEX "TreatStockHistory_createdAt_idx" ON "TreatStockHistory"("createdAt");

-- CreateIndex
CREATE INDEX "TreatStockHistory_adjustment_idx" ON "TreatStockHistory"("adjustment");
