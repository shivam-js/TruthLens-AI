const clamp = (value, min = 0, max = 100) =>
  Math.min(max, Math.max(min, Math.round(value)));

export const computeStanceDistribution = (sourceStances = [], citedSources = []) => {
  const counts = { supports: 0, refutes: 0, neutral: 0 };
  const validIds = new Set(citedSources.map((s) => s.id || s.citationId));
  const seen = new Set();

  for (const entry of sourceStances) {
    const id = entry?.citationId || entry?.id;
    if (!id || seen.has(id) || (validIds.size > 0 && !validIds.has(id))) continue;
    seen.add(id);
    const stance = String(entry.stance || "neutral").toLowerCase();
    if (stance === "supports" || stance === "support") counts.supports += 1;
    else if (stance === "refutes" || stance === "refute" || stance === "contradicts") counts.refutes += 1;
    else counts.neutral += 1;
  }

  // Ensure every cited source has at least neutral tally if LLM omitted stance entry
  const uncovered = Math.max(0, citedSources.length - seen.size);
  counts.neutral += uncovered;

  return counts;
};

export const calculateCalibrationScores = ({
  verdict,
  citedSources = [],
  sourceStances = [],
  consensusStatus = "single_provider",
  retrievalAvgScore = 0.65,
  recencyAvgScore = 0.7,
}) => {
  const distinctPublishers = new Set(
    citedSources.map((s) => s.publisherDomain || s.domain).filter(Boolean)
  ).size;

  const stanceDistribution = computeStanceDistribution(sourceStances, citedSources);

  // 1. Source Authority (0-100): average authority weight + diversity bonus
  const avgAuthority =
    citedSources.length > 0
      ? citedSources.reduce((sum, s) => sum + (s.authorityWeight || 0.85), 0) /
        citedSources.length
      : 0;
  const diversityBonus = Math.min(15, Math.max(0, distinctPublishers - 1) * 7.5);
  const authorityScore =
    citedSources.length === 0 ? 0 : clamp(avgAuthority * 85 + diversityBonus);

  // 2. Stance Consensus (0-100): alignment of independent publishers
  const totalStanced =
    stanceDistribution.supports + stanceDistribution.refutes + stanceDistribution.neutral;
  let stanceConsensusScore = 50;
  if (verdict === "Unverified" || totalStanced === 0) {
    stanceConsensusScore = 0;
  } else if (verdict === "Real") {
    const ratio = stanceDistribution.supports / totalStanced;
    stanceConsensusScore = clamp(45 + ratio * 55 - stanceDistribution.refutes * 20);
  } else if (verdict === "Fake") {
    const ratio = stanceDistribution.refutes / totalStanced;
    stanceConsensusScore = clamp(45 + ratio * 55 - stanceDistribution.supports * 20);
  } else if (verdict === "Misleading") {
    const mixed = stanceDistribution.supports > 0 && stanceDistribution.refutes > 0;
    stanceConsensusScore = mixed ? 82 : clamp(55 + (stanceDistribution.refutes / totalStanced) * 30);
  }

  // 3. Retrieval Grounding (0-100): hybrid BM25 + semantic relevance of cited evidence
  const retrievalScore = citedSources.length === 0 ? 0 : clamp(retrievalAvgScore * 100);

  // 4. Ensemble Agreement (0-100): Dual-LLM consensus
  const agreementMap = {
    agreed: 96,
    arbitrated: 74,
    single_provider: 68,
    partial: 62,
    conflict: 32,
  };
  const ensembleScore = agreementMap[consensusStatus] ?? 65;

  // 5. Temporal Recency (0-100)
  const recencyScore = citedSources.length === 0 ? 0 : clamp(recencyAvgScore * 100);

  // Weighted confidence (how trustworthy the VERDICT itself is)
  let confidenceScore = clamp(
    authorityScore * 0.28 +
      stanceConsensusScore * 0.24 +
      retrievalScore * 0.20 +
      ensembleScore * 0.18 +
      recencyScore * 0.10
  );

  if (distinctPublishers < 2 && verdict !== "Unverified") {
    confidenceScore = Math.min(confidenceScore, 55);
  }

  // Credibility score (how credible the CLAIM itself is: 0 = false, 50 = mixed, 100 = true)
  let credibilityScore = 0;
  if (verdict === "Unverified") {
    credibilityScore = 0;
    confidenceScore = Math.min(confidenceScore, distinctPublishers >= 2 ? 48 : 25);
  } else if (verdict === "Real") {
    const evidenceBoost = (confidenceScore / 100) * 26;
    credibilityScore = clamp(72 + evidenceBoost);
  } else if (verdict === "Fake") {
    const refutationPenalty = (confidenceScore / 100) * 22;
    credibilityScore = clamp(28 - refutationPenalty);
  } else if (verdict === "Misleading") {
    const drift = ((stanceDistribution.supports - stanceDistribution.refutes) / Math.max(1, totalStanced)) * 12;
    credibilityScore = clamp(44 + drift);
  }

  return {
    credibilityScore,
    confidenceScore,
    stanceDistribution,
    scoreBreakdown: {
      authority: authorityScore,
      stanceConsensus: stanceConsensusScore,
      retrievalGrounding: retrievalScore,
      ensembleAgreement: ensembleScore,
      temporalRecency: recencyScore,
    },
  };
};
