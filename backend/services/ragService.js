const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for", "of",
  "with", "by", "from", "as", "is", "was", "are", "were", "be", "been", "being",
  "have", "has", "had", "do", "does", "did", "will", "would", "could", "should",
  "may", "might", "must", "shall", "can", "it", "its", "this", "that", "these",
  "those", "they", "them", "their", "he", "him", "his", "she", "her", "we", "our",
  "you", "your", "not", "no", "so", "if", "then", "than", "also", "very", "just",
  "about", "into", "over", "after", "before", "between", "under", "again", "more",
  "most", "some", "such", "only", "own", "same", "too", "all", "any", "both",
  "each", "few", "other", "up", "out", "off", "down", "now", "here", "there",
]);

export const tokenize = (text = "") =>
  String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ""))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

export const extractKeyEntities = (claim = "") => {
  const input = String(claim || "").trim();
  const numbers = input.match(/\b\d{1,4}(?:[.,]\d+)?%?\b/g) || [];
  const properPhrases =
    input.match(/\b[A-Z][a-zA-Z0-9]+(?:\s+[A-Z][a-zA-Z0-9]+){0,2}\b/g) || [];
  const filteredProper = [...new Set(properPhrases)]
    .filter((p) => !STOPWORDS.has(p.toLowerCase()) && p.length >= 3)
    .slice(0, 6);

  return {
    numbers: [...new Set(numbers)].slice(0, 5),
    entities: filteredProper,
  };
};

export const buildSearchQueries = (claim = "") => {
  const cleaned = String(claim || "").replace(/\s+/g, " ").trim().slice(0, 220);
  if (!cleaned) return [];

  const tokens = tokenize(cleaned);
  const { entities, numbers } = extractKeyEntities(cleaned);
  const coreTerms = [...new Set([...entities, ...numbers, ...tokens])].slice(0, 10).join(" ");

  const queries = [
    `${cleaned} fact check`,
    `${coreTerms} official report`,
    `${coreTerms} debunked OR false OR misleading OR verified`,
  ];

  // Deduplicate while preserving order
  return [...new Set(queries.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 3);
};

export const computeBM25Scores = (query, documents = [], k1 = 1.5, b = 0.75) => {
  const queryTerms = tokenize(query);
  if (queryTerms.length === 0 || documents.length === 0) {
    return documents.map(() => 0);
  }

  const tokenizedDocs = documents.map((doc) => tokenize(doc));
  const N = tokenizedDocs.length;
  const docLengths = tokenizedDocs.map((d) => d.length);
  const avgDocLen =
    docLengths.reduce((sum, len) => sum + len, 0) / Math.max(1, N);

  const uniqueQueryTerms = [...new Set(queryTerms)];
  const df = new Map();
  for (const term of uniqueQueryTerms) {
    let count = 0;
    for (const tokens of tokenizedDocs) {
      if (tokens.includes(term)) count += 1;
    }
    df.set(term, count);
  }

  const rawScores = tokenizedDocs.map((tokens, idx) => {
    const tfMap = new Map();
    for (const t of tokens) {
      tfMap.set(t, (tfMap.get(t) || 0) + 1);
    }

    const docLen = docLengths[idx] || 1;
    let score = 0;

    for (const term of uniqueQueryTerms) {
      const tf = tfMap.get(term) || 0;
      if (tf === 0) continue;

      const docFreq = df.get(term) || 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + b * (docLen / avgDocLen));
      score += idf * (numerator / denominator);
    }

    // Boost exact numeric/year matches (critical in fact-checking!)
    const queryNums = query.match(/\b\d{2,4}\b/g) || [];
    if (queryNums.length > 0) {
      const rawDoc = String(documents[idx] || "");
      const matchedNums = queryNums.filter((n) => rawDoc.includes(n)).length;
      score *= 1 + (matchedNums / queryNums.length) * 0.35;
    }

    return score;
  });

  const maxScore = Math.max(...rawScores, 0.0001);
  return rawScores.map((s) => Number((s / maxScore).toFixed(4)));
};

export const cosineSimilarity = (vecA, vecB) => {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

export const computeRecencyScore = (dateString = "", referenceDate = new Date()) => {
  if (!dateString || typeof dateString !== "string") return 0.58; // neutral when undated

  const parsed = Date.parse(dateString);
  let timestamp = parsed;

  if (Number.isNaN(timestamp)) {
    // Handle relative dates like "2 days ago", "3 weeks ago", "1 hour ago"
    const rel = dateString.toLowerCase().match(/(\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/);
    if (rel) {
      const value = Number(rel[1]);
      const unitMs = {
        minute: 60 * 1000,
        hour: 3600 * 1000,
        day: 86400 * 1000,
        week: 7 * 86400 * 1000,
        month: 30 * 86400 * 1000,
        year: 365 * 86400 * 1000,
      }[rel[2]];
      timestamp = referenceDate.getTime() - value * unitMs;
    } else {
      return 0.58;
    }
  }

  const ageDays = Math.max(0, (referenceDate.getTime() - timestamp) / 86400000);
  // Smooth exponential decay (half-life ~18 months for general news)
  const score = 0.35 + 0.65 * Math.exp(-ageDays / 540);
  return Number(Math.min(1, Math.max(0.25, score)).toFixed(4));
};

export const embedTextsWithGemini = async (aiClient, texts = []) => {
  if (!aiClient || !process.env.GEMINI_API_KEY?.trim() || texts.length === 0) {
    return null;
  }

  try {
    const response = await aiClient.models.embedContent({
      model: "gemini-embedding-001",
      contents: texts,
    });

    if (Array.isArray(response?.embeddings) && response.embeddings.length === texts.length) {
      return response.embeddings.map((e) => e.values || []);
    }

    if (texts.length === 1 && Array.isArray(response?.embedding?.values)) {
      return [response.embedding.values];
    }

    return null;
  } catch (error) {
    console.warn("Embedding fallback to BM25:", error.message);
    return null;
  }
};

const rankIndicesDesc = (scores = []) => {
  const order = scores.map((score, index) => ({ score, index }));
  order.sort((a, b) => b.score - a.score);
  const ranks = new Array(scores.length).fill(scores.length);
  order.forEach((item, rankPos) => {
    ranks[item.index] = rankPos + 1;
  });
  return ranks;
};

export const hybridRerankSources = async ({
  claim,
  sources = [],
  aiClient = null,
  maxSelected = 6,
  rrfK = 60,
}) => {
  if (sources.length === 0) {
    return {
      rankedSources: [],
      embeddingMode: "none",
      claimEmbedding: null,
    };
  }

  const docs = sources.map(
    (s) => `${s.title || ""}. ${s.snippet || ""}. Publisher: ${s.publisherDomain || s.domain || ""}`
  );

  // 1. Lexical BM25 scores
  const bm25Scores = computeBM25Scores(claim, docs);
  const bm25Ranks = rankIndicesDesc(bm25Scores);

  // 2. Dense vector similarity scores (Gemini Embeddings with graceful BM25 fallback)
  let semanticScores = null;
  let semanticRanks = null;
  let claimEmbedding = null;
  let embeddingMode = "lexical_bm25";

  const vectors = await embedTextsWithGemini(aiClient, [claim, ...docs]);
  if (vectors && vectors.length === docs.length + 1 && vectors[0].length > 0) {
    claimEmbedding = vectors[0];
    const docVectors = vectors.slice(1);
    semanticScores = docVectors.map((vec) =>
      Number(Math.max(0, cosineSimilarity(claimEmbedding, vec)).toFixed(4))
    );
    semanticRanks = rankIndicesDesc(semanticScores);
    embeddingMode = "hybrid_gemini_bm25";
  }

  // 3. Reciprocal Rank Fusion (RRF) + Authority Tier + Recency
  const scored = sources.map((source, idx) => {
    const bm25 = bm25Scores[idx];
    const recency = computeRecencyScore(source.date);
    const authority = source.authorityWeight || (source.approved ? 0.85 : 0.3);

    const rrfBm25 = 1 / (rrfK + bm25Ranks[idx]);
    const rrfSemantic = semanticRanks ? 1 / (rrfK + semanticRanks[idx]) : 0;

    // Normalize RRF contribution cleanly into [0, 1]
    const maxPossibleRrf = semanticRanks ? 2 / (rrfK + 1) : 1 / (rrfK + 1);
    const rrfNormalized = (rrfBm25 + rrfSemantic) / maxPossibleRrf;

    const semantic = semanticScores ? semanticScores[idx] : null;
    const relevanceSignal =
      semantic !== null ? semantic * 0.55 + bm25 * 0.45 : bm25;

    const retrievalScore = Number(
      Math.min(
        1,
        Math.max(
          0,
          rrfNormalized * 0.45 +
            relevanceSignal * 0.30 +
            authority * 0.15 +
            recency * 0.10
        )
      ).toFixed(4)
    );

    return {
      ...source,
      bm25Score: bm25,
      semanticScore: semantic,
      recencyScore: recency,
      retrievalScore,
      rrfRankScore: Number(rrfNormalized.toFixed(4)),
    };
  });

  scored.sort((a, b) => b.retrievalScore - a.retrievalScore);

  const selected = scored.slice(0, maxSelected).map((source, index) => ({
    ...source,
    id: `S${index + 1}`,
  }));

  return {
    rankedSources: selected,
    embeddingMode,
    claimEmbedding,
  };
};

export const extractCompactEmbedding = (embedding, dims = 128) => {
  if (!Array.isArray(embedding) || embedding.length === 0) return [];
  // Matryoshka-style prefix truncation + L2 normalization for compact MongoDB storage
  const slice = embedding.slice(0, dims);
  const norm = Math.sqrt(slice.reduce((sum, v) => sum + v * v, 0)) || 1;
  return slice.map((v) => Number((v / norm).toFixed(5)));
};
