import express from "express";
import dotenv from "dotenv";
import mongoose from "mongoose";
import cors from "cors";

import connectDB from "./config/db.js";
import newsRoutes from "./routes/newsRoutes.js";
import imageRoutes from "./routes/imageRoutes.js";
import fileRoutes from "./routes/fileRoutes.js";
import urlRoutes from "./routes/urlRoutes.js";
import { getAiRuntimeStatus } from "./services/aiService.js";
import { listTrustedRegistry } from "./services/sourceRegistry.js";

dotenv.config();

const app = express();
const startedAt = Date.now();

const allowedOrigins = [
  "https://truthlenss-ai.netlify.app",
  "https://truthlens-ai.netlify.app",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
];

if (process.env.FRONTEND_URL) {
  allowedOrigins.push(process.env.FRONTEND_URL.trim().replace(/\/$/, ""));
}

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-XSS-Protection", "0");
  next();
});

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes(origin) ||
        /^https:\/\/[a-z0-9-]+--truthlenss-ai\.netlify\.app$/i.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error("CORS not allowed"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

// Lightweight sliding-window rate limiter on expensive analysis endpoints
const rateBuckets = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = Number(process.env.RATE_LIMIT_PER_MIN || 30);

const rateLimiter = (req, res, next) => {
  const ip = req.headers["x-forwarded-for"]?.split(",")[0]?.trim() || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const timestamps = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);

  if (timestamps.length >= RATE_MAX_REQUESTS) {
    return res.status(429).json({
      success: false,
      message: "Rate limit exceeded. Please wait a minute before verifying more claims.",
    });
  }

  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  next();
};

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    name: "TruthLens-AI v2",
    message: "Hybrid-RAG & Dual-LLM Ensemble Misinformation Verification API",
    endpoints: {
      health: "/health",
      analyze: "POST /api/news/analyze",
      analyzeStream: "POST /api/news/analyze-stream",
      urlAnalyze: "POST /api/url/analyze",
      imageAnalyze: "POST /api/image/analyze",
      fileAnalyze: "POST /api/file/analyze",
      analytics: "GET /api/news/analytics",
      sources: "GET /api/news/sources",
    },
  });
});

app.get("/health", (req, res) => {
  const dbStateMap = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  const aiStatus = getAiRuntimeStatus();

  res.status(200).json({
    success: true,
    status: "OK",
    version: "2.0.0",
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    database: dbStateMap[mongoose.connection.readyState] || "unknown",
    trustedRegistryCount: listTrustedRegistry().length,
    pipeline: {
      geminiConfigured: aiStatus.geminiConfigured,
      groqConfigured: aiStatus.groqConfigured,
      serpConfigured: aiStatus.serpConfigured,
      exactCacheSize: aiStatus.exactCacheSize,
      semanticCacheSize: aiStatus.semanticCacheSize,
    },
  });
});

app.use("/api/news/analyze", rateLimiter);
app.use("/api/news/analyze-stream", rateLimiter);
app.use("/api/image/analyze", rateLimiter);
app.use("/api/file/analyze", rateLimiter);
app.use("/api/url/analyze", rateLimiter);

app.use("/api/news", newsRoutes);
app.use("/api/image", imageRoutes);
app.use("/api/file", fileRoutes);
app.use("/api/url", urlRoutes);

app.use((err, req, res, next) => {
  if (err?.message === "CORS not allowed") {
    return res.status(403).json({ success: false, message: "Origin not permitted by CORS." });
  }
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ success: false, message: "Uploaded file exceeds size limit." });
  }
  if (err?.message?.startsWith("Unsupported ")) {
    return res.status(400).json({ success: false, message: err.message });
  }

  console.error("GLOBAL ERROR:", err);
  res.status(500).json({
    success: false,
    message: "Internal server error",
    error: process.env.NODE_ENV === "production" ? undefined : err.message,
  });
});

const PORT = process.env.PORT || 8080;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`TruthLens-AI v2 Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error);
    process.exit(1);
  }
};

startServer();
