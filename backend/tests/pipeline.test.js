import assert from "node:assert/strict";
import test from "node:test";

import {
  buildSearchQueries,
  computeBM25Scores,
  computeRecencyScore,
  cosineSimilarity,
  hybridRerankSources,
} from "../services/ragService.js";
import { calculateCalibrationScores } from "../services/scoringService.js";
import { detectManipulationSignals } from "../services/manipulationService.js";
import { extractClaimsWithScores } from "../services/claimService.js";
import {
  extractArticleFromHtml,
  validateSafeExternalUrl,
} from "../services/urlService.js";
import {
  classifyTrustedSource,
  listTrustedRegistry,
} from "../services/sourceRegistry.js";

test("BM25 and hybrid RRF reranking promote relevant official sources with numeric matches", async () => {
  const claim = "ISRO launched Chandrayaan-3 mission in July 2023.";
  const docs = [
    {
      title: "Unrelated sports recap",
      snippet: "Cricket match highlights from Mumbai stadium.",
      publisherDomain: "espncricinfo.com",
      date: "Dec 10, 2026",
      authorityWeight: 0.88,
      approved: true,
      link: "https://espncricinfo.com/story/1",
    },
    {
      title: "ISRO Chandrayaan-3 Launch Update",
      snippet: "ISRO launched the Chandrayaan-3 spacecraft aboard LVM3 in July 2023.",
      publisherDomain: "isro.gov.in",
      date: "Jul 14, 2023",
      authorityWeight: 1.0,
      approved: true,
      link: "https://isro.gov.in/chandrayaan3",
    },
    {
      title: "India launches lunar mission Chandrayaan-3",
      snippet: "Reuters confirms ISRO launched Chandrayaan-3 in July 2023.",
      publisherDomain: "reuters.com",
      date: "Jul 14, 2023",
      authorityWeight: 0.97,
      approved: true,
      link: "https://reuters.com/chandrayaan3",
    },
  ];

  const bm25 = computeBM25Scores(
    claim,
    docs.map((d) => `${d.title} ${d.snippet}`)
  );
  assert.ok(bm25[1] > bm25[0]);

  const { rankedSources, embeddingMode } = await hybridRerankSources({
    claim,
    sources: docs,
    aiClient: null,
    maxSelected: 3,
  });

  assert.equal(embeddingMode, "lexical_bm25");
  assert.equal(rankedSources[0].id, "S1");
  assert.ok(["isro.gov.in", "reuters.com"].includes(rankedSources[0].publisherDomain));
  assert.equal(rankedSources[2].publisherDomain, "espncricinfo.com");
});

test("buildSearchQueries generates distinct multi-angle queries", () => {
  const queries = buildSearchQueries("WHO banned paracetamol tablets in India in 2026");
  assert.ok(queries.length >= 2);
  assert.ok(queries[0].includes("fact check"));
  assert.equal(new Set(queries).size, queries.length);
});

test("cosineSimilarity and recency decay behave deterministically", () => {
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [1, 0, 0]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [0, 1])) < 1e-6);

  const recent = computeRecencyScore("2 days ago");
  const older = computeRecencyScore("2020-01-01");
  assert.ok(recent > older);
});

test("calibration scoring separates Real, Misleading, Fake, and Unverified verdicts", () => {
  const cited = [
    { id: "S1", publisherDomain: "reuters.com", authorityWeight: 0.97 },
    { id: "S2", publisherDomain: "apnews.com", authorityWeight: 0.97 },
  ];

  const real = calculateCalibrationScores({
    verdict: "Real",
    citedSources: cited,
    sourceStances: [
      { citationId: "S1", stance: "supports" },
      { citationId: "S2", stance: "supports" },
    ],
    consensusStatus: "agreed",
    retrievalAvgScore: 0.9,
    recencyAvgScore: 0.85,
  });

  const misleading = calculateCalibrationScores({
    verdict: "Misleading",
    citedSources: cited,
    sourceStances: [
      { citationId: "S1", stance: "supports" },
      { citationId: "S2", stance: "refutes" },
    ],
    consensusStatus: "arbitrated",
    retrievalAvgScore: 0.8,
    recencyAvgScore: 0.8,
  });

  const fake = calculateCalibrationScores({
    verdict: "Fake",
    citedSources: cited,
    sourceStances: [
      { citationId: "S1", stance: "refutes" },
      { citationId: "S2", stance: "refutes" },
    ],
    consensusStatus: "agreed",
    retrievalAvgScore: 0.9,
    recencyAvgScore: 0.85,
  });

  const unverified = calculateCalibrationScores({
    verdict: "Unverified",
    citedSources: [],
    sourceStances: [],
  });

  assert.ok(real.credibilityScore >= 80);
  assert.ok(misleading.credibilityScore > fake.credibilityScore);
  assert.ok(fake.credibilityScore <= 20);
  assert.equal(unverified.credibilityScore, 0);
  assert.ok(real.scoreBreakdown.ensembleAgreement > misleading.scoreBreakdown.ensembleAgreement);
});

test("manipulation signal detector catches English and Hindi viral cues without flagging neutral prose", () => {
  const viralEn = detectManipulationSignals(
    "SHOCKING!! Share before it is deleted! Big pharma cover-up exposed!!"
  );
  assert.ok(viralEn.signals.length >= 2);
  assert.equal(viralEn.riskLevel, "high");

  const viralHi = detectManipulationSignals(
    "सावधान! तुरंत फॉरवर्ड करें और ज्यादा से ज्यादा शेयर करें!"
  );
  assert.ok(viralHi.signals.length >= 1);

  const neutral = detectManipulationSignals(
    "The Reserve Bank of India kept the repo rate unchanged at 6.5 percent on Friday."
  );
  assert.equal(neutral.signals.length, 0);
  assert.equal(neutral.riskLevel, "low");
});

test("claim extractor scores check-worthy factual claims above boilerplate", () => {
  const text =
    "Table of contents for chapter one. Submitted by the Department of Computer Science. " +
    "The Ministry of Finance announced a 12 percent increase in renewable energy subsidies in 2026. " +
    "ISRO confirmed that the Gaganyaan uncrewed test flight completed all orbital checks successfully.";

  const claims = extractClaimsWithScores(text, 4);
  assert.ok(claims.length >= 2);
  assert.ok(claims.every((c) => !/submitted by|table of contents/i.test(c.claim)));
});

test("URL SSRF guard blocks local/private targets and HTML extractor parses article metadata", () => {
  assert.throws(() => validateSafeExternalUrl("http://localhost:8080/health"));
  assert.throws(() => validateSafeExternalUrl("http://127.0.0.1/secret"));
  assert.throws(() => validateSafeExternalUrl("http://169.254.169.254/latest/meta-data/"));
  assert.throws(() => validateSafeExternalUrl("file:///etc/passwd"));
  assert.equal(
    validateSafeExternalUrl("https://www.reuters.com/world/story"),
    "https://www.reuters.com/world/story"
  );

  const html = `
    <html>
      <head>
        <meta property="og:title" content="Test Science Report" />
        <meta property="article:published_time" content="2026-11-10" />
      </head>
      <body>
        <script>alert('bad')</script>
        <article>
          <p>Scientists confirmed on November 10, 2026 that the new battery chemistry doubled energy density in lab trials.</p>
          <p>Independent engineers from two research universities verified the cycling stability metrics across 2,000 cycles.</p>
        </article>
      </body>
    </html>
  `;
  const parsed = extractArticleFromHtml(html, "https://www.nature.com/articles/test");
  assert.equal(parsed.title, "Test Science Report");
  assert.equal(parsed.publishedDate, "2026-11-10");
  assert.ok(parsed.text.includes("doubled energy density"));
  assert.ok(!parsed.text.includes("alert("));
});

test("trusted source registry includes IFCN fact-checkers and blocks spoofed domains", () => {
  const registry = listTrustedRegistry();
  assert.ok(registry.length >= 40);
  assert.equal(classifyTrustedSource("https://www.altnews.in/fact-check")?.tier, 1);
  assert.equal(classifyTrustedSource("https://factcheck.afp.com/doc")?.publisherDomain, "afp.com");
  assert.equal(classifyTrustedSource("https://reuters.com.fake.org/article"), null);
});
