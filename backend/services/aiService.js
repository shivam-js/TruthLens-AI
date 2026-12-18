import dotenv from "dotenv";
dotenv.config();

import { GoogleGenAI } from "@google/genai";
import { searchWebForClaim } from "./searchService.js";
import { analyzeWithGroq } from "./groqService.js";
import {
  buildSearchQueries,
  cosineSimilarity,
  embedTextsWithGemini,
  extractCompactEmbedding,
  hybridRerankSources,
} from "./ragService.js";
import {
  detectManipulationSignals,
  mergeManipulationSignals,
} from "./manipulationService.js";
import { calculateCalibrationScores } from "./scoringService.js";

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const GROQ_MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-20b";
const SEMANTIC_CACHE_THRESHOLD = 0.94;
const MAX_CACHE_ENTRIES = 120;

const ai = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() })
  : null;

const exactCache = new Map();
const semanticMemory = []; // { normalizedClaim, embedding, result, createdAt }

export const getAiRuntimeStatus = () => ({
  geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
  serpConfigured: Boolean(process.env.SERP_API_KEY?.trim()),
  geminiModel: GEMINI_MODEL,
  groqModel: GROQ_MODEL,
  exactCacheSize: exactCache.size,
  semanticCacheSize: semanticMemory.length,
});

const normalizeClaim = (claim) =>
  String(claim || "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ");

const saveToCache = (normalizedClaim, result, compactEmbedding = []) => {
  if (exactCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = exactCache.keys().next().value;
    exactCache.delete(oldestKey);
  }
  exactCache.set(normalizedClaim, result);

  if (compactEmbedding.length > 0) {
    semanticMemory.unshift({
      normalizedClaim,
      embedding: compactEmbedding,
      result,
      createdAt: Date.now(),
    });
    if (semanticMemory.length > MAX_CACHE_ENTRIES) {
      semanticMemory.pop();
    }
  }
};

const extractJsonPayload = (raw = "") => {
  const cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model output did not contain a valid JSON object.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
};

const buildVerificationPrompt = (claim, context, currentDate) => `
You are TruthLens-AI v2, a strict evidence-grounded fact-checking engine.
Today's date is: ${currentDate}

CRITICAL RULES:
1. Use ONLY the provided evidence sources below. Do NOT invent facts or citations.
2. Compare dates carefully against Today's date (${currentDate}). Old or undated articles cannot verify current status claims.
3. Return "Unverified" if evidence is weak, indirect, outdated, or insufficient.
4. For every verdict other than "Unverified", cite at least two independent publishers using exact citation IDs (e.g. "S1", "S2").
5. Keep explanation clear, neutral, and reference inline citation tags like [S1], [S2].

Evidence Sources (ranked by hybrid BM25 + semantic retrieval):
${context}

Claim to verify: "${claim}"

Return ONLY valid JSON:
{
  "result": "Real" | "Fake" | "Misleading" | "Unverified",
  "explanation": "2-4 sentence grounded explanation citing [S1], [S2].",
  "citations": ["S1", "S2"],
  "sourceStances": [
    { "citationId": "S1", "stance": "supports" | "refutes" | "neutral", "note": "concise reason" }
  ],
  "claimBreakdown": [
    { "statement": "atomic sub-claim tested", "status": "supported" | "refuted" | "mixed" | "unverified" }
  ],
  "manipulationSignals": [
    { "type": "missing_context", "label": "Missing Context", "severity": "medium", "excerpt": "", "reason": "brief note" }
  ],
  "counterNarrative": "1-2 sentences stating what verified sources actually report.",
  "limitations": "Any uncertainty, date gap, or scope limitation."
}
`;

const buildArbitrationPrompt = (claim, context, currentDate, providerA, providerB) => `
You are the Senior Arbiter for TruthLens-AI v2. Two independent verification models disagreed on a claim.
Today's date is: ${currentDate}

Model A (${providerA.name}) verdict: ${providerA.parsed.result}
Model A reasoning: ${providerA.parsed.explanation}

Model B (${providerB.name}) verdict: ${providerB.parsed.result}
Model B reasoning: ${providerB.parsed.explanation}

Evidence Sources:
${context}

Claim: "${claim}"

Weigh ONLY the provided evidence. Resolve the disagreement cautiously — prefer "Misleading" if evidence is partially true / missing context, or "Unverified" if sources truly conflict or are insufficient. Cite at least two independent publishers for non-Unverified verdicts.

Return ONLY valid JSON in the exact same schema:
{
  "result": "Real" | "Fake" | "Misleading" | "Unverified",
  "explanation": "2-4 sentence reconciled explanation citing [S1], [S2].",
  "citations": ["S1", "S2"],
  "sourceStances": [
    { "citationId": "S1", "stance": "supports" | "refutes" | "neutral", "note": "concise reason" }
  ],
  "claimBreakdown": [
    { "statement": "atomic sub-claim tested", "status": "supported" | "refuted" | "mixed" | "unverified" }
  ],
  "manipulationSignals": [],
  "counterNarrative": "1-2 sentences summarizing verified facts.",
  "limitations": "Explain briefly why initial verifiers disagreed."
}
`;

const analyzeWithGemini = async (claim, context, currentDate, promptOverride = null) => {
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const prompt = promptOverride || buildVerificationPrompt(claim, context, currentDate);

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      temperature: 0.1,
      maxOutputTokens: 900,
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  return extractJsonPayload(text);
};

const validateAiResult = (result, sources) => {
  const allowedResults = ["Real", "Fake", "Misleading", "Unverified"];
  if (
    !result ||
    !allowedResults.includes(result.result) ||
    typeof result.explanation !== "string" ||
    !result.explanation.trim()
  ) {
    throw new Error("AI provider returned an invalid verdict schema.");
  }

  const sourceIds = new Set(sources.map((source) => source.id));
  const citations = Array.isArray(result.citations)
    ? [...new Set(result.citations.filter((c) => typeof c === "string"))]
    : [];

  if (citations.some((citation) => !sourceIds.has(citation))) {
    throw new Error("AI provider cited a source ID not present in evidence.");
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

  const sourceStances = Array.isArray(result.sourceStances)
    ? result.sourceStances.filter((s) => s && sourceIds.has(s.citationId))
    : [];

  const claimBreakdown = Array.isArray(result.claimBreakdown)
    ? result.claimBreakdown
        .filter((item) => item && typeof item.statement === "string" && item.statement.trim())
        .slice(0, 6)
        .map((item) => ({
          statement: item.statement.trim().slice(0, 220),
          status: ["supported", "refuted", "mixed", "unverified"].includes(item.status)
            ? item.status
            : "unverified",
        }))
    : [];

  return {
    result: result.result,
    explanation: result.explanation.trim(),
    citations,
    sourceStances,
    claimBreakdown,
    manipulationSignals: Array.isArray(result.manipulationSignals)
      ? result.manipulationSignals
      : [],
    counterNarrative:
      typeof result.counterNarrative === "string"
        ? result.counterNarrative.trim().slice(0, 500)
        : "",
    limitations:
      typeof result.limitations === "string"
        ? result.limitations.trim().slice(0, 400)
        : "",
  };
};

const createEvidence = (sources, citations = [], sourceStances = []) => {
  const citedIds = new Set(citations);
  const stanceMap = new Map(
    sourceStances.map((s) => [s.citationId, s])
  );

  return sources.map((source) => {
    const stanceEntry = stanceMap.get(source.id);
    return {
      citationId: source.id,
      title: source.title,
      snippet: source.snippet,
      link: source.link,
      date: source.date || "",
      domain: source.domain,
      publisherDomain: source.publisherDomain,
      sourceType: source.sourceType,
      tier: source.tier || null,
      authorityWeight: source.authorityWeight ?? null,
      region: source.region || "Unknown",
      approved: Boolean(source.approved),
      cited: citedIds.has(source.id),
      stance: stanceEntry?.stance || (citedIds.has(source.id) ? "neutral" : ""),
      stanceNote: stanceEntry?.note || "",
      bm25Score: source.bm25Score ?? null,
      semanticScore: source.semanticScore ?? null,
      recencyScore: source.recencyScore ?? null,
      retrievalScore: source.retrievalScore ?? null,
      rrfRankScore: source.rrfRankScore ?? null,
    };
  });
};

const unverifiedResult = ({
  explanation,
  evidenceSources = [],
  approvedSources = [],
  heuristicRisk,
  pipeline,
  limitations = "",
}) => ({
  result: "Unverified",
  credibilityScore: 0,
  confidenceScore: approvedSources.length >= 2 ? 30 : 12,
  explanation,
  counterNarrative: "",
  limitations:
    limitations ||
    "Insufficient independent approved publisher corroboration to issue a verified verdict.",
  sources: approvedSources.map((source) => source.link),
  evidence: createEvidence(evidenceSources),
  scoreBreakdown: {
    authority: 0,
    stanceConsensus: 0,
    retrievalGrounding: 0,
    ensembleAgreement: 0,
    temporalRecency: 0,
  },
  stanceDistribution: { supports: 0, refutes: 0, neutral: 0 },
  claimBreakdown: [],
  manipulationSignals: heuristicRisk?.signals || [],
  riskScore: heuristicRisk?.riskScore || 0,
  riskLevel: heuristicRisk?.riskLevel || "low",
  consensus: {
    status: "insufficient_evidence",
    arbitrated: false,
    providers: [],
  },
  pipeline,
});

const runTimedProvider = async (name, model, fn) => {
  const started = Date.now();
  try {
    const parsed = await fn();
    return {
      ok: true,
      name,
      model,
      parsed,
      latencyMs: Date.now() - started,
    };
  } catch (error) {
    return {
      ok: false,
      name,
      model,
      error: error.message,
      latencyMs: Date.now() - started,
    };
  }
};

export const analyzeClaim = async (claim, options = {}) => {
  const startTime = Date.now();
  const emit = (stage, message, detail = {}) => {
    try {
      options.onProgress?.({ stage, message, detail, elapsedMs: Date.now() - startTime });
    } catch {
      // Never break pipeline on progress listener errors
    }
  };

  const cleanedClaim = String(claim || "").trim();
  const normalizedClaim = normalizeClaim(cleanedClaim);

  emit("normalizing", "Normalizing claim & scanning rhetoric patterns...");
  const heuristicRisk = detectManipulationSignals(cleanedClaim);

  // Stage 1: Exact Claim Cache Check
  if (!options.bypassCache && exactCache.has(normalizedClaim)) {
    emit("checking_memory", "Exact match found in verification memory.");
    const cached = exactCache.get(normalizedClaim);
    return {
      ...cached,
      pipeline: {
        ...cached.pipeline,
        cacheHit: "exact",
        cacheSimilarity: 1.0,
        latencyMs: Date.now() - startTime,
      },
    };
  }

  // Stage 2: Semantic Cache Check (if Gemini embeddings available & memory populated)
  emit("checking_memory", "Checking semantic verification memory...");
  if (!options.bypassCache && ai && semanticMemory.length > 0) {
    const queryVecs = await embedTextsWithGemini(ai, [cleanedClaim]);
    if (queryVecs && queryVecs[0]?.length > 0) {
      const compactQuery = extractCompactEmbedding(queryVecs[0]);
      let bestMatch = null;
      let bestSim = 0;

      for (const entry of semanticMemory) {
        const sim = cosineSimilarity(compactQuery, entry.embedding);
        if (sim > bestSim) {
          bestSim = sim;
          bestMatch = entry;
        }
      }

      if (bestMatch && bestSim >= SEMANTIC_CACHE_THRESHOLD) {
        emit("complete", "Semantic match retrieved from cache.", {
          similarity: Number(bestSim.toFixed(4)),
        });
        return {
          ...bestMatch.result,
          pipeline: {
            ...bestMatch.result.pipeline,
            cacheHit: "semantic",
            cacheSimilarity: Number(bestSim.toFixed(4)),
            latencyMs: Date.now() - startTime,
          },
        };
      }
    }
  }

  // Stage 3: Multi-Query Decomposition & Evidence Retrieval
  const queries = buildSearchQueries(cleanedClaim);
  emit("decomposing", `Generated ${queries.length} multi-angle verification queries.`, {
    queries,
  });

  emit("retrieving", "Retrieving evidence across fact-checkers & official registries...");
  let searchResults;
  try {
    searchResults = await searchWebForClaim(cleanedClaim, {
      queries,
      multiQuery: true,
      maxTrusted: 10,
    });
  } catch (error) {
    console.error("Evidence search failed:", error.message);
    return unverifiedResult({
      explanation:
        "Reliable-source search is currently unavailable, so no verdict was issued.",
      heuristicRisk,
      pipeline: {
        version: "2.0-hybrid-rag",
        latencyMs: Date.now() - startTime,
        embeddingMode: "none",
        cacheHit: "none",
        cacheSimilarity: 0,
        queriesRun: queries,
        totalCandidatesScanned: 0,
        approvedMatched: 0,
        distinctPublishers: 0,
      },
    });
  }

  const { trustedSources, candidates, totalScanned } = searchResults;
  const distinctPublishers = new Set(
    trustedSources.map((source) => source.publisherDomain)
  );

  if (distinctPublishers.size < 2) {
    emit("complete", "Insufficient independent approved sources — returning Unverified.");
    return unverifiedResult({
      explanation:
        "Fewer than two independent approved sources were found to corroborate this claim, so no definitive verdict was issued. Unapproved candidates remain visible below for reference only.",
      evidenceSources: candidates,
      approvedSources: trustedSources,
      heuristicRisk,
      pipeline: {
        version: "2.0-hybrid-rag",
        latencyMs: Date.now() - startTime,
        embeddingMode: "none",
        cacheHit: "none",
        cacheSimilarity: 0,
        queriesRun: queries,
        totalCandidatesScanned: totalScanned,
        approvedMatched: trustedSources.length,
        distinctPublishers: distinctPublishers.size,
      },
    });
  }

  // Stage 4: Hybrid BM25 + Gemini Vector Embeddings Reranking (RRF)
  emit("reranking", `Reranking ${trustedSources.length} approved sources with hybrid BM25 + vector RRF...`);
  const { rankedSources, embeddingMode, claimEmbedding } = await hybridRerankSources({
    claim: cleanedClaim,
    sources: trustedSources,
    aiClient: ai,
    maxSelected: 6,
  });

  const compactEmbedding = extractCompactEmbedding(claimEmbedding);

  const context = rankedSources
    .map(
      (source) =>
        `[${source.id}] ${source.title}\n` +
        `Source type: ${source.sourceType} (Tier ${source.tier || 2})\n` +
        `Publisher: ${source.publisherDomain}\n` +
        `Publication date: ${source.date || "not provided"}\n` +
        `Relevance score: ${source.retrievalScore}\n` +
        `Excerpt: ${source.snippet}\n` +
        `URL: ${source.link}`
    )
    .join("\n\n");

  const currentDate = new Date().toISOString().split("T")[0];

  // Stage 5: Dual-LLM Parallel Ensemble Verification (Gemini + Groq)
  emit("verifying", "Running dual-LLM ensemble verification (Gemini + Groq)...");
  const [geminiOutcome, groqOutcome] = await Promise.all([
    runTimedProvider("Gemini", GEMINI_MODEL, () =>
      analyzeWithGemini(cleanedClaim, context, currentDate).then((r) =>
        validateAiResult(r, rankedSources)
      )
    ),
    runTimedProvider("Groq", GROQ_MODEL, () =>
      analyzeWithGroq(cleanedClaim, context, currentDate).then((r) =>
        validateAiResult(r, rankedSources)
      )
    ),
  ]);

  const providerLog = [geminiOutcome, groqOutcome].map((p) => ({
    name: p.name,
    model: p.model,
    verdict: p.ok ? p.parsed.result : "Unavailable",
    latencyMs: p.latencyMs,
    citationsCount: p.ok ? p.parsed.citations.length : 0,
    status: p.ok ? "ok" : "error",
  }));

  const succeeded = [geminiOutcome, groqOutcome].filter((p) => p.ok);

  if (succeeded.length === 0) {
    console.error("All AI providers failed:", [geminiOutcome.error, groqOutcome.error]);
    return unverifiedResult({
      explanation:
        "The AI verifiers could not produce a verdict strictly supported by two independent approved publishers. No verdict was issued.",
      evidenceSources: rankedSources,
      approvedSources: rankedSources,
      heuristicRisk,
      pipeline: {
        version: "2.0-hybrid-rag",
        latencyMs: Date.now() - startTime,
        embeddingMode,
        cacheHit: "none",
        cacheSimilarity: 0,
        queriesRun: queries,
        totalCandidatesScanned: totalScanned,
        approvedMatched: trustedSources.length,
        distinctPublishers: distinctPublishers.size,
      },
    });
  }

  let chosen = succeeded[0].parsed;
  let consensusStatus = "single_provider";
  let arbitrated = false;

  if (succeeded.length === 2) {
    const [first, second] = succeeded;
    if (first.parsed.result === second.parsed.result) {
      consensusStatus = "agreed";
      // Prefer Gemini's richer narrative or merge unique citations
      const mergedCitations = [
        ...new Set([...first.parsed.citations, ...second.parsed.citations]),
      ];
      chosen = {
        ...first.parsed,
        citations: mergedCitations,
        sourceStances:
          first.parsed.sourceStances.length >= second.parsed.sourceStances.length
            ? first.parsed.sourceStances
            : second.parsed.sourceStances,
        claimBreakdown:
          first.parsed.claimBreakdown.length >= second.parsed.claimBreakdown.length
            ? first.parsed.claimBreakdown
            : second.parsed.claimBreakdown,
        manipulationSignals: [
          ...first.parsed.manipulationSignals,
          ...second.parsed.manipulationSignals,
        ],
      };
    } else {
      // Stage 5b: Disagreement Arbitration
      emit("arbitrating", "Models disagreed — running cautious arbitration pass...");
      const arbiterOutcome = await runTimedProvider("Arbiter (Gemini)", GEMINI_MODEL, () =>
        analyzeWithGemini(
          cleanedClaim,
          context,
          currentDate,
          buildArbitrationPrompt(cleanedClaim, context, currentDate, first, second)
        ).then((r) => validateAiResult(r, rankedSources))
      );

      if (arbiterOutcome.ok) {
        chosen = arbiterOutcome.parsed;
        consensusStatus = "arbitrated";
        arbitrated = true;
        providerLog.push({
          name: "Arbiter",
          model: GEMINI_MODEL,
          verdict: arbiterOutcome.parsed.result,
          latencyMs: arbiterOutcome.latencyMs,
          citationsCount: arbiterOutcome.parsed.citations.length,
          status: "ok",
        });
      } else {
        // Conservative conflict fallback
        consensusStatus = "conflict";
        chosen = {
          ...first.parsed,
          result:
            [first.parsed.result, second.parsed.result].includes("Misleading")
              ? "Misleading"
              : "Unverified",
          explanation: `Independent verifiers disagreed (${first.name}: ${first.parsed.result}, ${second.name}: ${second.parsed.result}). Returning a cautious verdict based on overlapping evidence: ${first.parsed.explanation}`,
          limitations: `Provider disagreement detected between ${first.name} and ${second.name}.`,
        };
      }
    }
  }

  // Stage 6: Transparent 5-Factor Calibration Scoring
  emit("scoring", "Computing 5-factor credibility & confidence calibration...");
  const citedSources = rankedSources.filter((source) =>
    chosen.citations.includes(source.id)
  );

  const retrievalAvgScore =
    citedSources.length > 0
      ? citedSources.reduce((sum, s) => sum + (s.retrievalScore ?? 0.65), 0) /
        citedSources.length
      : 0.5;
  const recencyAvgScore =
    citedSources.length > 0
      ? citedSources.reduce((sum, s) => sum + (s.recencyScore ?? 0.58), 0) /
        citedSources.length
      : 0.5;

  const calibration = calculateCalibrationScores({
    verdict: chosen.result,
    citedSources,
    sourceStances: chosen.sourceStances,
    consensusStatus,
    retrievalAvgScore,
    recencyAvgScore,
  });

  const mergedSignals = mergeManipulationSignals(
    heuristicRisk,
    chosen.manipulationSignals
  );

  const evidence = createEvidence(
    rankedSources,
    chosen.citations,
    chosen.sourceStances
  );

  // Append top unapproved candidates transparently (marked approved: false, cited: false)
  const approvedLinks = new Set(rankedSources.map((s) => s.link));
  const extraUnapproved = candidates
    .filter((c) => !c.approved && !approvedLinks.has(c.link))
    .slice(0, 4)
    .map((c) => ({
      citationId: c.id,
      title: c.title,
      snippet: c.snippet,
      link: c.link,
      date: c.date || "",
      domain: c.domain,
      publisherDomain: c.publisherDomain,
      sourceType: c.sourceType,
      tier: null,
      authorityWeight: null,
      region: c.region || "Unknown",
      approved: false,
      cited: false,
      stance: "",
      stanceNote: "Excluded from verdict — publisher not in approved source registry.",
      bm25Score: null,
      semanticScore: null,
      recencyScore: null,
      retrievalScore: null,
      rrfRankScore: null,
    }));

  const finalResult = {
    result: chosen.result,
    credibilityScore: calibration.credibilityScore,
    confidenceScore: calibration.confidenceScore,
    explanation: chosen.explanation,
    counterNarrative: chosen.counterNarrative,
    limitations: chosen.limitations,
    sources: citedSources.map((source) => source.link),
    evidence: [...evidence, ...extraUnapproved],
    scoreBreakdown: calibration.scoreBreakdown,
    stanceDistribution: calibration.stanceDistribution,
    claimBreakdown: chosen.claimBreakdown,
    manipulationSignals: mergedSignals.signals,
    riskScore: mergedSignals.riskScore,
    riskLevel: mergedSignals.riskLevel,
    consensus: {
      status: consensusStatus,
      arbitrated,
      providers: providerLog,
    },
    pipeline: {
      version: "2.0-hybrid-rag",
      latencyMs: Date.now() - startTime,
      embeddingMode,
      cacheHit: "none",
      cacheSimilarity: 0,
      queriesRun: queries,
      totalCandidatesScanned: totalScanned,
      approvedMatched: trustedSources.length,
      distinctPublishers: distinctPublishers.size,
    },
    embeddingPreview: compactEmbedding.length > 0 ? compactEmbedding : undefined,
  };

  saveToCache(normalizedClaim, finalResult, compactEmbedding);
  emit("complete", "Verification complete.", {
    verdict: finalResult.result,
    credibilityScore: finalResult.credibilityScore,
    confidenceScore: finalResult.confidenceScore,
  });

  return finalResult;
};
