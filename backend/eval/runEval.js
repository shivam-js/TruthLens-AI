import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { classifyTrustedSource } from "../services/sourceRegistry.js";
import { hybridRerankSources } from "../services/ragService.js";
import { detectManipulationSignals } from "../services/manipulationService.js";
import { calculateCalibrationScores } from "../services/scoringService.js";
import { validateSafeExternalUrl } from "../services/urlService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(
  fs.readFileSync(path.join(__dirname, "goldenDataset.json"), "utf8")
);

const pct = (n, d) => (d === 0 ? "0.0%" : `${((n / d) * 100).toFixed(1)}%`);

const computeBinaryMetrics = (tp, fp, tn, fn) => {
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  const f1 = (2 * precision * recall) / Math.max(1e-9, precision + recall);
  const accuracy = (tp + tn) / Math.max(1, tp + fp + tn + fn);
  return { precision, recall, f1, accuracy };
};

const runOfflineEval = async () => {
  console.log("\n=== TruthLens-AI v2 Offline AI/ML Evaluation Suite ===\n");

  // 1. Source Trust & Anti-Spoofing Classifier
  let tp = 0, fp = 0, tn = 0, fn = 0, exactPublisherOk = 0;
  for (const row of dataset.sourceClassification) {
    const res = classifyTrustedSource(row.url);
    const pred = Boolean(res);
    if (pred && row.expectedTrusted) {
      tp += 1;
      if (res.publisherDomain === row.expectedPublisher) exactPublisherOk += 1;
    } else if (pred && !row.expectedTrusted) fp += 1;
    else if (!pred && !row.expectedTrusted) tn += 1;
    else fn += 1;
  }
  const srcM = computeBinaryMetrics(tp, fp, tn, fn);
  console.log(
    `[1] Trusted Source Classifier (n=${dataset.sourceClassification.length})\n` +
    `    Precision: ${(srcM.precision * 100).toFixed(1)}% | Recall: ${(srcM.recall * 100).toFixed(1)}% | F1: ${(srcM.f1 * 100).toFixed(1)}% | Publisher Canonicalization: ${pct(exactPublisherOk, tp)}`
  );

  // 2. Hybrid Retrieval Reranker (BM25 + RRF + Authority + Recency)
  let hitAt2 = 0;
  let totalRelevant = 0;
  let mrrSum = 0;

  for (const q of dataset.retrievalBenchmark) {
    const { rankedSources } = await hybridRerankSources({
      claim: q.claim,
      sources: q.docs.map((d) => ({ ...d, link: `https://${d.publisherDomain}/${d.id}` })),
      aiClient: null,
      maxSelected: 4,
    });
    const relSet = new Set(q.relevantIds);
    const top2 = rankedSources.slice(0, 2);
    hitAt2 += top2.filter((s) => relSet.has(s.link.split("/").pop())).length;
    totalRelevant += relSet.size;

    const firstRelIdx = rankedSources.findIndex((s) =>
      relSet.has(s.link.split("/").pop())
    );
    if (firstRelIdx >= 0) mrrSum += 1 / (firstRelIdx + 1);
  }
  console.log(
    `[2] Retrieval Reranker (BM25 + RRF, n=${dataset.retrievalBenchmark.length} queries)\n` +
    `    Recall@2: ${pct(hitAt2, totalRelevant)} | MRR: ${(mrrSum / dataset.retrievalBenchmark.length).toFixed(3)}`
  );

  // 3. Manipulation / Rhetoric Detector (EN + HI)
  tp = fp = tn = fn = 0;
  for (const row of dataset.manipulationBenchmark) {
    const res = detectManipulationSignals(row.text);
    const pred = res.signals.length > 0;
    if (pred && row.expectedFlagged) tp += 1;
    else if (pred && !row.expectedFlagged) fp += 1;
    else if (!pred && !row.expectedFlagged) tn += 1;
    else fn += 1;
  }
  const manM = computeBinaryMetrics(tp, fp, tn, fn);
  console.log(
    `[3] Rhetoric & Manipulation Detector (EN/HI, n=${dataset.manipulationBenchmark.length})\n` +
    `    Precision: ${(manM.precision * 100).toFixed(1)}% | Recall: ${(manM.recall * 100).toFixed(1)}% | F1: ${(manM.f1 * 100).toFixed(1)}%`
  );

  // 4. SSRF Security Guard
  let ssrfPass = 0;
  for (const row of dataset.ssrfBenchmark) {
    let safe = true;
    try {
      validateSafeExternalUrl(row.url);
    } catch {
      safe = false;
    }
    if (safe === row.expectedSafe) ssrfPass += 1;
  }
  console.log(
    `[4] URL SSRF Guard (n=${dataset.ssrfBenchmark.length})\n` +
    `    Accuracy: ${pct(ssrfPass, dataset.ssrfBenchmark.length)}`
  );

  // 5. Calibration Score Separation Check
  const sampleSources = [
    { id: "S1", publisherDomain: "reuters.com", authorityWeight: 0.97 },
    { id: "S2", publisherDomain: "who.int", authorityWeight: 1.0 },
  ];
  const realScore = calculateCalibrationScores({
    verdict: "Real",
    citedSources: sampleSources,
    sourceStances: [
      { citationId: "S1", stance: "supports" },
      { citationId: "S2", stance: "supports" },
    ],
    consensusStatus: "agreed",
    retrievalAvgScore: 0.88,
    recencyAvgScore: 0.9,
  });
  const misleadingScore = calculateCalibrationScores({
    verdict: "Misleading",
    citedSources: sampleSources,
    sourceStances: [
      { citationId: "S1", stance: "supports" },
      { citationId: "S2", stance: "refutes" },
    ],
    consensusStatus: "arbitrated",
    retrievalAvgScore: 0.82,
    recencyAvgScore: 0.85,
  });
  const fakeScore = calculateCalibrationScores({
    verdict: "Fake",
    citedSources: sampleSources,
    sourceStances: [
      { citationId: "S1", stance: "refutes" },
      { citationId: "S2", stance: "refutes" },
    ],
    consensusStatus: "agreed",
    retrievalAvgScore: 0.88,
    recencyAvgScore: 0.9,
  });
  const monotonic =
    realScore.credibilityScore > misleadingScore.credibilityScore &&
    misleadingScore.credibilityScore > fakeScore.credibilityScore;

  console.log(
    `[5] Calibration Scoring Sanity\n` +
    `    Real: ${realScore.credibilityScore}/100 (conf ${realScore.confidenceScore}%) | ` +
    `Misleading: ${misleadingScore.credibilityScore}/100 (conf ${misleadingScore.confidenceScore}%) | ` +
    `Fake: ${fakeScore.credibilityScore}/100 (conf ${fakeScore.confidenceScore}%) | ` +
    `Monotonic: ${monotonic ? "PASS" : "FAIL"}`
  );

  console.log("\nOffline evaluation complete.\n");
};

const runLiveEval = async () => {
  const { analyzeClaim } = await import("../services/aiService.js");
  console.log("=== Live Hybrid-RAG + Ensemble Evaluation ===\n");
  let correct = 0;
  let grounded = 0;
  const latencies = [];

  for (const row of dataset.liveClaims) {
    const res = await analyzeClaim(row.claim, { bypassCache: true });
    const match = res.result === row.expected;
    if (match) correct += 1;
    const distinctCited = new Set(
      (res.evidence || []).filter((e) => e.cited && e.approved).map((e) => e.publisherDomain)
    ).size;
    if (res.result === "Unverified" || distinctCited >= 2) grounded += 1;
    latencies.push(res.pipeline?.latencyMs || 0);

    console.log(
      `${match ? "PASS" : "DIFF"} | Expected: ${row.expected.padEnd(10)} | Got: ${res.result.padEnd(10)} | Score: ${res.credibilityScore} | Conf: ${res.confidenceScore}% | ${res.claim || row.claim.slice(0, 55)}`
    );
  }

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] || 0;
  console.log(
    `\nAccuracy: ${pct(correct, dataset.liveClaims.length)} | Grounding Compliance: ${pct(grounded, dataset.liveClaims.length)} | Latency P50: ${p50}ms\n`
  );
};

await runOfflineEval();
if (process.argv.includes("--live")) {
  await runLiveEval();
}
