import fs from "node:fs";
import { extractTextFromFile } from "../services/fileService.js";
import { extractClaimsWithScores } from "../services/claimService.js";
import { analyzeClaim } from "../services/aiService.js";
import News from "../models/News.js";

const safeUnlink = (filePath) => {
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
};

export const aggregateMultiClaimResults = (analysisResults = []) => {
  const verdict = analysisResults.some((item) => item.result === "Fake")
    ? "Fake"
    : analysisResults.some((item) => item.result === "Misleading")
    ? "Misleading"
    : analysisResults.length > 0 && analysisResults.every((item) => item.result === "Real")
    ? "Real"
    : "Unverified";

  const count = analysisResults.length || 1;
  const credibilityScore = Math.round(
    analysisResults.reduce((sum, item) => sum + (item.credibilityScore || 0), 0) / count
  );
  const confidenceScore = Math.round(
    analysisResults.reduce((sum, item) => sum + (item.confidenceScore || 0), 0) / count
  );
  const riskScore = Math.min(
    100,
    Math.round(
      analysisResults.reduce((sum, item) => sum + (item.riskScore || 0), 0) / count
    )
  );
  const riskLevel = riskScore >= 50 ? "high" : riskScore >= 20 ? "medium" : "low";

  const sources = [...new Set(analysisResults.flatMap((item) => item.sources || []))];
  const evidence = analysisResults.flatMap((item) =>
    (item.evidence || []).map((ev) => ({
      ...ev,
      claim: item.claim,
    }))
  );

  const manipulationSignals = [];
  const seenSignals = new Set();
  for (const item of analysisResults) {
    for (const sig of item.manipulationSignals || []) {
      if (sig?.type && !seenSignals.has(sig.type)) {
        seenSignals.add(sig.type);
        manipulationSignals.push(sig);
      }
    }
  }

  return {
    result: verdict,
    credibilityScore,
    confidenceScore,
    explanation: JSON.stringify(analysisResults),
    sources,
    evidence,
    riskScore,
    riskLevel,
    manipulationSignals,
    claimBreakdown: analysisResults.map((item) => ({
      statement: item.claim.slice(0, 200),
      status:
        item.result === "Real"
          ? "supported"
          : item.result === "Fake"
          ? "refuted"
          : item.result === "Misleading"
          ? "mixed"
          : "unverified",
    })),
    stanceDistribution: {
      supports: analysisResults.reduce((sum, i) => sum + (i.stanceDistribution?.supports || 0), 0),
      refutes: analysisResults.reduce((sum, i) => sum + (i.stanceDistribution?.refutes || 0), 0),
      neutral: analysisResults.reduce((sum, i) => sum + (i.stanceDistribution?.neutral || 0), 0),
    },
    pipeline: {
      version: "2.0-hybrid-rag-batch",
      latencyMs: analysisResults.reduce((sum, i) => sum + (i.pipeline?.latencyMs || 0), 0),
      embeddingMode: analysisResults[0]?.pipeline?.embeddingMode || "hybrid_gemini_bm25",
      cacheHit: "none",
      cacheSimilarity: 0,
      queriesRun: analysisResults.flatMap((i) => i.pipeline?.queriesRun || []).slice(0, 9),
      totalCandidatesScanned: analysisResults.reduce(
        (sum, i) => sum + (i.pipeline?.totalCandidatesScanned || 0),
        0
      ),
      approvedMatched: analysisResults.reduce(
        (sum, i) => sum + (i.pipeline?.approvedMatched || 0),
        0
      ),
      distinctPublishers: new Set(
        evidence.filter((e) => e.approved).map((e) => e.publisherDomain)
      ).size,
    },
  };
};

export const analyzeUploadedFile = async (req, res) => {
  const filePath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "File is required",
      });
    }

    const extractedText = await extractTextFromFile(req.file);

    if (!extractedText) {
      return res.status(400).json({
        success: false,
        message: "No readable text found in file",
      });
    }

    const scoredClaims = extractClaimsWithScores(extractedText, 5);
    const claimsToVerify =
      scoredClaims.length > 0
        ? scoredClaims.map((c) => c.claim)
        : [extractedText.slice(0, 400)];

    // Verify extracted claims with bounded parallelism
    const analysisResults = await Promise.all(
      claimsToVerify.map(async (singleClaim) => {
        const result = await analyzeClaim(singleClaim);
        return {
          claim: singleClaim,
          ...result,
        };
      })
    );

    const aggregated = aggregateMultiClaimResults(analysisResults);

    const news = await News.create({
      claim: extractedText.slice(0, 4000),
      inputType: "file",
      articleTitle: req.file.originalname || "Uploaded Document",
      ...aggregated,
    });

    res.status(200).json({
      success: true,
      extractedText: extractedText.slice(0, 3000),
      claimsAnalyzed: claimsToVerify.length,
      data: news,
    });
  } catch (error) {
    console.error("File analysis failed:", error.message);
    res.status(500).json({
      success: false,
      message: "File analysis failed",
      error: error.message,
    });
  } finally {
    safeUnlink(filePath);
  }
};
