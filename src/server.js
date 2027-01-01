
require("dotenv/config");

const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const { PrismaPg } = require("@prisma/adapter-pg");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static("public"));

let prisma;

io.on("connection", (socket) => {
  console.log("Browser connected:", socket.id);

  socket.emit("connection-status", {
    message: "Connected to Stock Room live updates",
  });

  socket.on("disconnect", () => {
    console.log("Browser disconnected:", socket.id);
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "OK" });
});

app.post("/api/movements", async (req, res) => {
  try {
    const { itemId, siteId, quantity, actor } = req.body;

    if (
      typeof itemId !== "string" ||
      typeof siteId !== "string" ||
      !Number.isInteger(quantity) ||
      quantity === 0 ||
      typeof actor !== "string" ||
      !actor.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid itemId, siteId, non-zero integer quantity and actor are required.",
      });
    }

    const [item, site] = await Promise.all([
      prisma.item.findUnique({ where: { id: itemId } }),
      prisma.site.findUnique({ where: { id: siteId } }),
    ]);

    if (!item || !site) {
      return res.status(404).json({
        success: false,
        message: "Item or site not found.",
      });
    }

    const movement = await prisma.movement.create({
      data: {
        itemId,
        siteId,
        quantity,
        actor: actor.trim(),
      },
    });

    const stock = await prisma.movement.aggregate({
      where: { itemId, siteId },
      _sum: { quantity: true },
    });

    const stockOnHand = stock._sum.quantity ?? 0;

    const update = {
      movement,
      itemId,
      siteId,
      stockOnHand,
    };

    io.emit("stock-updated", update);

    return res.status(201).json({
      success: true,
      message: "Stock movement recorded.",
      ...update,
    });
  } catch (error) {
    console.error("Movement creation failed:", error);

    return res.status(500).json({
      success: false,
      message: "Could not record stock movement.",
    });
  }
});

app.get("/api/stock-on-hand", async (req, res) => {
  try {
    const { item, site } = req.query;

    if (typeof item !== "string" || typeof site !== "string") {
      return res.status(400).json({
        success: false,
        message: "Provide item and site query parameters.",
      });
    }

    const result = await prisma.movement.aggregate({
      where: {
        itemId: item,
        siteId: site,
      },
      _sum: {
        quantity: true,
      },
    });

    res.json({
      success: true,
      itemId: item,
      siteId: site,
      stockOnHand: result._sum.quantity ?? 0,
    });
  } catch (error) {
    console.error("Stock calculation failed:", error);

    res.status(500).json({
      success: false,
      message: "Could not calculate stock.",
    });
  }
});

app.get("/api/movements", async (req, res) => {
  try {
    const { item, site } = req.query;

    const movements = await prisma.movement.findMany({
      where: {
        ...(typeof item === "string" ? { itemId: item } : {}),
        ...(typeof site === "string" ? { siteId: site } : {}),
      },
      orderBy: { createdAt: "desc" },
    });

    res.json({ success: true, movements });
  } catch (error) {
    console.error("Movement history failed:", error);

    res.status(500).json({
      success: false,
      message: "Could not retrieve movements.",
    });
  }
});

// Retain the original Socket.io demonstration endpoint.
app.post("/test-event", (req, res) => {
  const event = {
    message: "Stock Room test event received!",
    timestamp: new Date().toISOString(),
  };

  io.emit("stock-test-update", event);

  res.json({
    success: true,
    message: "Event broadcast to connected browsers",
    event,
  });
});

async function startServer() {
  const { PrismaClient } = await import("../generated/prisma/client.ts");

  const adapter = new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  });

  prisma = new PrismaClient({ adapter });

  await prisma.$connect();

  const PORT = process.env.PORT || 3000;

  server.listen(PORT, () => {
    console.log(`Stock Room server running at http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Server startup failed:", error);
  process.exit(1);
});

async function shutdown() {
  if (prisma) {
    await prisma.$disconnect();
  }

  server.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
