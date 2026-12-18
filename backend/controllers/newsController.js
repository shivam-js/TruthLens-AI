import News from "../models/News.js";
import { analyzeClaim } from "../services/aiService.js";
import { listTrustedRegistry } from "../services/sourceRegistry.js";

const buildNewsDocPayload = ({ claim, inputType = "text", sourceUrl = "", articleTitle = "", aiResult }) => ({
  claim,
  inputType,
  sourceUrl,
  articleTitle,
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

export const createNewsAnalysis = async (req, res) => {
  try {
    const claim = String(req.body?.claim || "").trim();

    if (!claim || claim.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Please enter a claim of at least 6 characters.",
      });
    }

    if (claim.length > 4000) {
      return res.status(400).json({
        success: false,
        message: "Claim is too long (maximum 4,000 characters).",
      });
    }

    const aiResult = await analyzeClaim(claim, {
      bypassCache: Boolean(req.body?.bypassCache),
    });

    const news = await News.create(buildNewsDocPayload({ claim, inputType: "text", aiResult }));

    res.status(201).json({
      success: true,
      data: news,
    });
  } catch (error) {
    console.error("createNewsAnalysis error:", error);
    res.status(500).json({
      success: false,
      message: "Server error during claim analysis.",
    });
  }
};

export const streamNewsAnalysis = async (req, res) => {
  const claim = String(req.body?.claim || "").trim();
  if (!claim || claim.length < 6) {
    return res.status(400).json({
      success: false,
      message: "Please enter a claim of at least 6 characters.",
    });
  }

  if (claim.length > 4000) {
    return res.status(400).json({
      success: false,
      message: "Claim is too long (maximum 4,000 characters).",
    });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  const sendEvent = (event, payload) => {
    if (clientClosed) return;
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const aiResult = await analyzeClaim(claim, {
      bypassCache: Boolean(req.body?.bypassCache),
      onProgress: (progress) => sendEvent("progress", progress),
    });

    const news = await News.create(buildNewsDocPayload({ claim, inputType: "text", aiResult }));

    sendEvent("result", { success: true, data: news });
    sendEvent("done", { ok: true });
    res.end();
  } catch (error) {
    console.error("streamNewsAnalysis error:", error);
    sendEvent("error", {
      success: false,
      message: error.message || "Streaming verification failed.",
    });
    res.end();
  }
};

export const getAllNewsAnalysis = async (req, res) => {
  try {
    const { verdict, search, limit = 100 } = req.query;
    const filter = {};

    if (verdict && ["Real", "Fake", "Misleading", "Unverified"].includes(verdict)) {
      filter.result = verdict;
    }

    if (search && String(search).trim()) {
      const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.$or = [
        { claim: { $regex: escaped, $options: "i" } },
        { explanation: { $regex: escaped, $options: "i" } },
        { articleTitle: { $regex: escaped, $options: "i" } },
      ];
    }

    const parsedLimit = Math.min(200, Math.max(1, Number(limit) || 100));
    const news = await News.find(filter)
      .sort({ createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    res.status(200).json({
      success: true,
      count: news.length,
      data: news,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error while fetching news claims",
      error: error.message,
    });
  }
};

export const getSingleNewsAnalysis = async (req, res) => {
  try {
    const news = await News.findById(req.params.id).lean();
    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News claim not found",
      });
    }
    res.status(200).json({ success: true, data: news });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: "Invalid claim identifier",
    });
  }
};

export const submitNewsFeedback = async (req, res) => {
  try {
    const rating = String(req.body?.rating || "").toLowerCase();
    const comment = String(req.body?.comment || "").trim().slice(0, 400);

    if (rating !== "helpful" && rating !== "disputed") {
      return res.status(400).json({
        success: false,
        message: "Rating must be 'helpful' or 'disputed'.",
      });
    }

    const update = {
      $inc: rating === "helpful" ? { "feedback.helpful": 1 } : { "feedback.disputed": 1 },
      $push: {
        "feedback.notes": {
          $each: [{ rating, comment, createdAt: new Date() }],
          $slice: -20,
        },
      },
    };

    const news = await News.findByIdAndUpdate(req.params.id, update, { new: true });
    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News claim not found",
      });
    }

    res.status(200).json({
      success: true,
      data: news.feedback,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to record feedback.",
      error: error.message,
    });
  }
};

export const deleteNewsAnalysis = async (req, res) => {
  try {
    const news = await News.findByIdAndDelete(req.params.id);

    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News claim not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "News claim deleted successfully",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error while deleting news claim",
      error: error.message,
    });
  }
};

export const getAnalyticsSummary = async (req, res) => {
  try {
    const all = await News.find()
      .sort({ createdAt: -1 })
      .limit(500)
      .lean();

    const total = all.length;
    const verdicts = { Real: 0, Fake: 0, Misleading: 0, Unverified: 0 };
    const inputTypes = { text: 0, url: 0, image: 0, file: 0 };
    const publisherCounts = new Map();
    const signalCounts = new Map();
    const dailyMap = new Map();

    // Seed last 14 days
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - i);
      const key = d.toISOString().slice(0, 10);
      dailyMap.set(key, { date: key, count: 0, real: 0, fake: 0, misleading: 0, unverified: 0 });
    }

    let credibilitySum = 0;
    let confidenceSum = 0;
    let confidenceCount = 0;
    let cacheHits = 0;
    let consensusAgreed = 0;
    let consensusChecked = 0;
    let approvedEvidence = 0;
    let totalEvidence = 0;

    for (const item of all) {
      if (item.result && verdicts[item.result] !== undefined) {
        verdicts[item.result] += 1;
      }

      const typeKey = item.inputType || "text";
      if (inputTypes[typeKey] !== undefined) inputTypes[typeKey] += 1;

      credibilitySum += Number(item.credibilityScore || 0);

      if (typeof item.confidenceScore === "number" && item.confidenceScore > 0) {
        confidenceSum += item.confidenceScore;
        confidenceCount += 1;
      }

      if (item.pipeline?.cacheHit === "exact" || item.pipeline?.cacheHit === "semantic") {
        cacheHits += 1;
      }

      if (item.consensus?.status === "agreed" || item.consensus?.status === "arbitrated" || item.consensus?.status === "conflict") {
        consensusChecked += 1;
        if (item.consensus.status === "agreed") consensusAgreed += 1;
      }

      if (Array.isArray(item.evidence)) {
        for (const ev of item.evidence) {
          totalEvidence += 1;
          if (ev.approved) approvedEvidence += 1;
          if (ev.cited && ev.publisherDomain) {
            publisherCounts.set(
              ev.publisherDomain,
              (publisherCounts.get(ev.publisherDomain) || 0) + 1
            );
          }
        }
      }

      if (Array.isArray(item.manipulationSignals)) {
        for (const sig of item.manipulationSignals) {
          if (sig?.label) {
            signalCounts.set(sig.label, (signalCounts.get(sig.label) || 0) + 1);
          }
        }
      }

      if (item.createdAt) {
        const dayKey = new Date(item.createdAt).toISOString().slice(0, 10);
        const bucket = dailyMap.get(dayKey);
        if (bucket) {
          bucket.count += 1;
          const lower = String(item.result || "").toLowerCase();
          if (bucket[lower] !== undefined) bucket[lower] += 1;
        }
      }
    }

    const topPublishers = [...publisherCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([domain, count]) => ({ domain, count }));

    const topSignals = [...signalCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count]) => ({ label, count }));

    res.status(200).json({
      success: true,
      data: {
        total,
        verdicts,
        inputTypes,
        avgCredibility: total > 0 ? Math.round(credibilitySum / total) : 0,
        avgConfidence: confidenceCount > 0 ? Math.round(confidenceSum / confidenceCount) : 0,
        cacheHitRate: total > 0 ? Math.round((cacheHits / total) * 100) : 0,
        consensusRate:
          consensusChecked > 0 ? Math.round((consensusAgreed / consensusChecked) * 100) : 0,
        approvedEvidenceRatio:
          totalEvidence > 0 ? Math.round((approvedEvidence / totalEvidence) * 100) : 0,
        topPublishers,
        topSignals,
        dailyTrend: [...dailyMap.values()],
        registrySize: listTrustedRegistry().length,
      },
    });
  } catch (error) {
    console.error("getAnalyticsSummary error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to compute analytics summary.",
      error: error.message,
    });
  }
};

export const getTrustedSourcesRegistry = (req, res) => {
  const sources = listTrustedRegistry();
  res.status(200).json({
    success: true,
    count: sources.length,
    data: sources,
  });
};
