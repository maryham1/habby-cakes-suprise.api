const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  try {
    const result = await prisma.$executeRaw`
      DELETE FROM "_prisma_migrations"
      WHERE migration_name = '20261218183433_switch_bachs_to_paystack'
      AND finished_at IS NULL
      AND rolled_back_at IS NOT NULL;
    `;

    console.log("Migration history records removed:", result);
  } catch (error) {
    console.error("Migration history repair failed:", error);
  } finally {
    await prisma.$disconnect();
  }
}

main();
