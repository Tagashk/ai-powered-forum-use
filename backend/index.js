import "dotenv/config";
import net from "node:net";
import express from "express";
import { db } from "./db/config.js";
import { mainRouter } from "./src/api/routes.js";
import { errorHandler } from "./src/middleware/error-handler.js";
import { configureHttpMiddleware } from "./src/middleware/http-security.js";

const app = express();
const port = process.env.PORT || 3777;
let server;

const isPortAvailable = (portToCheck) =>
  new Promise((resolve) => {
    const tester = net
      .createServer()
      .once("error", (err) => {
        if (err.code === "EADDRINUSE") {
          resolve(false);
          return;
        }

        resolve(true);
      })
      .once("listening", () => {
        tester.close(() => resolve(true));
      })
      .listen(portToCheck);
  });

// Middleware
configureHttpMiddleware(app);

// Root route for quick API status checks.
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    service: "ai-powered-forum-backend",
    docsHint: "Use /api/* endpoints.",
  });
});

// Chrome DevTools may probe this endpoint automatically.
app.get("/.well-known/appspecific/com.chrome.devtools.json", (req, res) => {
  res.status(204).end();
});

// Public health check for uptime monitors and container orchestration.
app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date() });
});

// Main router
app.use("/api", mainRouter);

app.use(errorHandler);

// Local development only: a second `npm run dev` just reports the running
// server. Hosting platforms must see the app's first and only listen() call,
// and a busy port there is a real failure.
const isDevelopment =
  !process.env.NODE_ENV || process.env.NODE_ENV === "development";

// Start server
const startServer = async () => {
  try {
    if (isDevelopment && !(await isPortAvailable(port))) {
      console.log(`Server already running on http://localhost:${port}`);
      process.exit(0);
    }

    // Test database connection
    const connection = await db.getConnection();

    console.log("Database connection established successfully.");
    connection.release();

    // Express 5 also calls this on failure; errors are handled below.
    server = app.listen(port, (err) => {
      if (!err) console.log(`Server running on port http://localhost:${port}`);
    });

    server.on("error", (err) => {
      if (err.code === "EADDRINUSE" && isDevelopment) {
        console.log(`Server already running on http://localhost:${port}`);
        process.exit(0);
      }

      console.error("Failed to start the server:", err.message);
      process.exit(1);
    });
  } catch (error) {
    console.error(
      "Failed to connect to the database. Server not started.",
      error.message,
    );
    process.exit(1);
  }
};

const gracefulShutdown = (signal) => {
  if (!server) {
    process.exit(0);
  }

  server.close(() => {
    console.log(`Server stopped (${signal}).`);
    process.exit(0);
  });
};

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

startServer();
