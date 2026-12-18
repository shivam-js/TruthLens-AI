import express from "express";
import { analyzeArticleUrl } from "../controllers/urlController.js";

const router = express.Router();

router.post("/analyze", analyzeArticleUrl);

export default router;
