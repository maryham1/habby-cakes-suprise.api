import "dotenv/config";
import { PrismaClient, AdminRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const name = process.env.ADMIN_NAME?.trim();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!name || !email || !password) {
    throw new Error(
      "ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD must be configured in your .env file.",
    );
  }

  if (name.length < 2 || name.length > 100) {
    throw new Error("ADMIN_NAME must contain between 2 and 100 characters.");
  }

  if (password.length < 12) {
    throw new Error("ADMIN_PASSWORD must contain at least 12 characters.");
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.admin.upsert({
    where: {
      email,
    },
    update: {
      name,
      role: AdminRole.ADMIN,
    },
    create: {
      name,
      email,
      passwordHash,
      role: AdminRole.ADMIN,
    },
  });

  console.log("Admin account is ready.");
  console.log(`Admin name: ${admin.name}`);
  console.log(`Admin email: ${admin.email}`);
  console.log(`Admin role: ${admin.role}`);
  console.log("Password: securely hashed and stored.");
}

main()
  .catch((error) => {
    console.error("Admin seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
