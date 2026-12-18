import fs from "node:fs";
import { extractTextFromImage } from "../services/ocrService.js";
import { analyzeClaim } from "../services/aiService.js";
import News from "../models/News.js";

const safeUnlink = (filePath) => {
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
};

export const analyzeImageClaim = async (req, res) => {
  const filePath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Image file is required",
      });
    }

    const extractedText = (await extractTextFromImage(filePath)).trim();

    if (!extractedText || extractedText.length < 6) {
      return res.status(400).json({
        success: false,
        message: "No readable text found in image. Try a clearer screenshot.",
      });
    }

    const aiResult = await analyzeClaim(extractedText);

    const saved = await News.create({
      claim: extractedText,
      inputType: "image",
      result: aiResult.result,
      credibilityScore: aiResult.credibilityScore,
      confidenceScore: aiResult.confidenceScore,
      explanation: aiResult.explanation,
      counterNarrative: aiResult.counterNarrative,
      limitations: aiResult.limitations,
      sources: aiResult.sources,
      evidence: aiResult.evidence,
      scoreBreakdown: aiResult.scoreBreakdown,
      stanceDistribution: aiResult.stanceDistribution,
      claimBreakdown: aiResult.claimBreakdown,
      manipulationSignals: aiResult.manipulationSignals,
      riskScore: aiResult.riskScore,
      riskLevel: aiResult.riskLevel,
      consensus: aiResult.consensus,
      pipeline: aiResult.pipeline,
      embeddingPreview: aiResult.embeddingPreview,
    });

    res.status(200).json({
      success: true,
      extractedText,
      data: saved,
    });
  } catch (error) {
    console.error("Image analysis failed:", error.message);
    res.status(500).json({
      success: false,
      message: "Image analysis failed",
      error: error.message,
    });
  } finally {
    safeUnlink(filePath);
  }
};
