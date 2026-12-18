import News from "../models/News.js";
import { fetchAndExtractArticle } from "../services/urlService.js";
import { extractClaimsWithScores } from "../services/claimService.js";
import { analyzeClaim } from "../services/aiService.js";
import { aggregateMultiClaimResults } from "./fileController.js";

export const analyzeArticleUrl = async (req, res) => {
  try {
    const rawUrl = String(req.body?.url || "").trim();
    if (!rawUrl) {
      return res.status(400).json({
        success: false,
        message: "Article URL is required.",
      });
    }

    const article = await fetchAndExtractArticle(rawUrl);

    const candidateText = [article.title, article.description, article.text]
      .filter(Boolean)
      .join(". ");

    const scoredClaims = extractClaimsWithScores(candidateText, 4);
    const claimsToVerify =
      scoredClaims.length > 0
        ? scoredClaims.map((c) => c.claim)
        : [article.title || article.text.slice(0, 350)];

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

    const saved = await News.create({
      claim: article.title ? `${article.title}\n\n${article.text.slice(0, 1200)}` : article.text.slice(0, 1400),
      inputType: "url",
      sourceUrl: article.url,
      articleTitle: article.title || article.hostname,
      ...aggregated,
    });

    res.status(200).json({
      success: true,
      article: {
        url: article.url,
        title: article.title,
        hostname: article.hostname,
        publishedDate: article.publishedDate,
        claimsExtracted: claimsToVerify.length,
      },
      data: saved,
    });
  } catch (error) {
    const isClientError = /invalid url|only http|blocked|did not return|sufficient article/i.test(
      error.message || ""
    );
    res.status(isClientError ? 400 : 500).json({
      success: false,
      message: error.message || "Failed to analyze article URL.",
    });
  }
};
