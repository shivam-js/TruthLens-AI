import dotenv from "dotenv";
dotenv.config();

import { GoogleGenAI } from "@google/genai";
import { searchWebForClaim } from "./searchService.js";
import { analyzeWithGroq } from "./groqService.js";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY?.trim(),
});

const cache = new Map();

const normalizeClaim = (claim) =>
  claim
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ");

const calculateScore = (result, sourceCount) => {
  if (result === "Unverified") return 0;

  let credibilityScore = 50;

  if (result === "Real") credibilityScore = 80 + sourceCount * 5;
  if (result === "Fake") credibilityScore = 10 + sourceCount * 5;
  if (result === "Misleading") credibilityScore = 45 + sourceCount * 5;

  credibilityScore = Math.min(100, Math.max(0, credibilityScore));

  if (sourceCount <= 1) credibilityScore = Math.min(credibilityScore, 60);
  if (sourceCount === 0) credibilityScore = Math.min(credibilityScore, 50);

  return credibilityScore;
};

const analyzeWithGemini = async (claim, context, currentDate) => {
  const prompt = `
You are TruthLens-AI, a strict fact-checking assistant.

Today's date is: ${currentDate}

Use ONLY the provided context. If context is weak, insufficient, outdated, or conflicting, clearly say so.
For claims about current status, do not treat an undated or old article as proof of what is true now.

TIME RULE:
- Compare claim dates with Today's date.
- If an event date is after Today's date, it is future.
- If an event date is before Today's date, verify using context.
- Do not call a past event future.

GROUNDING RULES:
1. Do NOT invent facts.
2. Do NOT invent sources.
3. Use only the context.
4. Be accurate, cautious, and clear.
5. Return Unverified if the evidence does not directly support a careful verdict.
6. Cite at least two independent publishers for every verdict other than Unverified.
7. Citation IDs must exactly match the evidence IDs below. Never invent citations.

Context:
${context}

Claim: "${claim}"

Return ONLY valid JSON:
{
  "result": "Real" | "Fake" | "Misleading" | "Unverified",
  "explanation": "2-3 sentence explanation based only on the evidence.",
  "citations": ["S1", "S2"]
}
`;

  const response = await ai.models.generateContent({
    model: "gemini-3.5-flash-lite",
    contents: prompt,
    config: {
      temperature: 0.1,
      maxOutputTokens: 450,
    },
  });

  const text = response.text?.replace(/```json|```/g, "").trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return JSON.parse(text);
};

const createEvidence = (sources, citations = []) => {
  const citedIds = new Set(citations);

  return sources.map((source) => ({
    citationId: source.id,
    title: source.title,
    snippet: source.snippet,
    link: source.link,
    date: source.date,
    domain: source.domain,
    publisherDomain: source.publisherDomain,
    sourceType: source.sourceType,
    approved: source.approved,
    cited: citedIds.has(source.id),
  }));
};

const validateAiResult = (result, sources) => {
  const allowedResults = ["Real", "Fake", "Misleading", "Unverified"];
  if (
    !result ||
    !allowedResults.includes(result.result) ||
    typeof result.explanation !== "string" ||
    !result.explanation.trim()
  ) {
    throw new Error("AI provider returned an invalid verdict.");
  }

  const citations = Array.isArray(result.citations)
    ? [...new Set(result.citations)]
    : [];
  const sourceIds = new Set(sources.map((source) => source.id));

  if (citations.some((citation) => !sourceIds.has(citation))) {
    throw new Error("AI provider cited a source that was not provided.");
  }

  if (result.result !== "Unverified") {
    const citedPublishers = new Set(
      sources
        .filter((source) => citations.includes(source.id))
        .map((source) => source.publisherDomain)
    );

    if (citedPublishers.size < 2) {
      throw new Error(
        "AI provider did not cite two independent approved publishers."
      );
    }
  }

  return { ...result, citations };
};

const unverifiedResult = (
  explanation,
  evidenceSources = [],
  approvedSources = []
) => ({
  result: "Unverified",
  credibilityScore: 0,
  explanation,
  sources: approvedSources.map((source) => source.link),
  evidence: createEvidence(evidenceSources),
});

export const analyzeClaim = async (claim) => {
  const normalizedClaim = normalizeClaim(claim);

  if (cache.has(normalizedClaim)) {
    console.log("⚡ Cache hit");
    return cache.get(normalizedClaim);
  }

  let searchResults;
  try {
    searchResults = await searchWebForClaim(claim);
  } catch (error) {
    console.error("Evidence search failed:", error.message);
    return unverifiedResult(
      "Reliable-source search is unavailable, so no verdict was issued."
    );
  }

  const { trustedSources, candidates } = searchResults;
  const independentPublishers = new Set(
    trustedSources.map((source) => source.publisherDomain)
  );
  if (independentPublishers.size < 2) {
    return unverifiedResult(
      "Fewer than two independent approved sources were found. No verdict was issued.",
      candidates,
      trustedSources
    );
  }

  try {
    const context = trustedSources
      .map(
        (source) =>
          `[${source.id}] ${source.title}\n` +
          `Source type: ${source.sourceType}\n` +
          `Publisher: ${source.publisherDomain}\n` +
          `Publication date: ${source.date || "not provided"}\n` +
          `Search excerpt: ${source.snippet}\n` +
          `URL: ${source.link}`
      )
      .join("\n\n");

    const currentDate = new Date().toISOString().split("T")[0];
    const providerResults = await Promise.any([
      analyzeWithGemini(claim, context, currentDate).then((result) =>
        validateAiResult(result, trustedSources)
      ),
      analyzeWithGroq(claim, context, currentDate).then((result) =>
        validateAiResult(result, trustedSources)
      ),
    ]);

    const citedSources = trustedSources.filter((source) =>
      providerResults.citations.includes(source.id)
    );
    const evidence = createEvidence(
      trustedSources,
      providerResults.citations
    );
    const finalResult = {
      result: providerResults.result,
      credibilityScore: calculateScore(
        providerResults.result,
        citedSources.length
      ),
      explanation: providerResults.explanation,
      sources: citedSources.map((source) => source.link),
      evidence,
    };

    cache.set(normalizedClaim, finalResult);
    return finalResult;
  } catch (error) {
    const providerErrors = error.errors?.map(
      (providerError) => `${providerError.name}: ${providerError.message}`
    );
    console.error(
      "All AI providers failed:",
      providerErrors?.join("; ") || error.message
    );

    return unverifiedResult(
      "The AI could not produce a verdict supported by two independent approved sources. No verdict was issued.",
      trustedSources,
      trustedSources
    );
  }
};