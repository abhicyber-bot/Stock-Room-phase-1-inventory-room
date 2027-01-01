
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

const BASE_URL = "http://localhost:3000";

const ITEM_ID = "35eab7d3-1a33-4393-9ca0-5d718bfcc164";
const SITE_ID = "48e8f751-4aca-47f7-81b1-3ebd6241b6ab";

const TEST_ENTRIES = 50;

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  try {
    const before = await prisma.movement.aggregate({
      where: {
        itemId: ITEM_ID,
        siteId: SITE_ID,
      },
      _sum: { quantity: true },
      _count: { _all: true },
    });

    const initialStock = before._sum.quantity ?? 0;
    const initialCount = before._count._all;

    console.log("Starting stock:", initialStock);
    console.log("Starting movement count:", initialCount);
    console.log(`Submitting ${TEST_ENTRIES} parallel movements...`);

    const start = Date.now();

    const responses = await Promise.all(
      Array.from({ length: TEST_ENTRIES }, (_, index) =>
        fetch(`${BASE_URL}/api/movements`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            itemId: ITEM_ID,
            siteId: SITE_ID,
            quantity: 1,
            actor: `parallel-test-${index + 1}`,
          }),
        })
      )
    );

    const failed = responses.filter((response) => !response.ok);

    if (failed.length > 0) {
      throw new Error(
        `${failed.length} of ${TEST_ENTRIES} requests failed.`
      );
    }

    const results = await Promise.all(
      responses.map((response) => response.json())
    );

    const after = await prisma.movement.aggregate({
      where: {
        itemId: ITEM_ID,
        siteId: SITE_ID,
      },
      _sum: { quantity: true },
      _count: { _all: true },
    });

    const finalStock = after._sum.quantity ?? 0;
    const finalCount = after._count._all;

    const expectedStock = initialStock + TEST_ENTRIES;
    const savedMovements = finalCount - initialCount;

    console.log("\n========== TEST RESULTS ==========");
    console.log("Successful HTTP requests:", results.length);
    console.log("New database movements:", savedMovements);
    console.log("Expected stock:", expectedStock);
    console.log("Actual stock:", finalStock);
    console.log("Execution time:", Date.now() - start, "ms");

    if (
      results.length !== TEST_ENTRIES ||
      savedMovements !== TEST_ENTRIES ||
      finalStock !== expectedStock
    ) {
      throw new Error("50-entry stock verification FAILED.");
    }

    console.log("\nPASS: All 50 movements were saved.");
    console.log("PASS: Stock equals the sum of all movements.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("\n50-entry test FAILED:", error.message);
  process.exitCode = 1;
});
