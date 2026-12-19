-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('ADMIN');

-- AlterTable
ALTER TABLE "Admin" ADD COLUMN     "name" TEXT NOT NULL DEFAULT 'Store Administrator',
ADD COLUMN     "role" "AdminRole" NOT NULL DEFAULT 'ADMIN';
