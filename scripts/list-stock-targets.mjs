
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

async function main() {
  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  });

  const prisma = new PrismaClient({ adapter });

  try {
    console.log("\n========== AVAILABLE ITEMS ==========");

    const items = await prisma.item.findMany({
      select: {
        id: true,
        code: true,
        name: true,
      },
      take: 20,
    });

    console.table(items);

    console.log("\n========== AVAILABLE SITES ==========");

    const sites = await prisma.site.findMany({
      select: {
        id: true,
        code: true,
        name: true,
      },
      take: 20,
    });

    console.table(sites);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Database inspection failed:", error);
  process.exitCode = 1;
});
