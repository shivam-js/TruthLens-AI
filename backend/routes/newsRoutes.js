import express from "express";
import {
  createNewsAnalysis,
  streamNewsAnalysis,
  getAllNewsAnalysis,
  getSingleNewsAnalysis,
  submitNewsFeedback,
  deleteNewsAnalysis,
  getAnalyticsSummary,
  getTrustedSourcesRegistry,
} from "../controllers/newsController.js";

const router = express.Router();

router.get("/", getAllNewsAnalysis);
router.get("/analytics", getAnalyticsSummary);
router.get("/sources", getTrustedSourcesRegistry);
router.get("/:id", getSingleNewsAnalysis);
router.post("/analyze", createNewsAnalysis);
router.post("/analyze-stream", streamNewsAnalysis);
router.post("/:id/feedback", submitNewsFeedback);
router.delete("/:id", deleteNewsAnalysis);

export default router;
