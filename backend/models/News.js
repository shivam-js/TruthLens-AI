import mongoose from "mongoose";

const evidenceSchema = new mongoose.Schema(
  {
    _id: false,
    citationId: String,
    title: String,
    snippet: String,
    date: String,
    link: String,
    domain: String,
    publisherDomain: String,
    sourceType: String,
    tier: Number,
    authorityWeight: Number,
    region: String,
    approved: Boolean,
    cited: Boolean,
    stance: String,
    stanceNote: String,
    bm25Score: Number,
    semanticScore: Number,
    recencyScore: Number,
    retrievalScore: Number,
    rrfRankScore: Number,
    claim: String,
  },
  { _id: false }
);

const signalSchema = new mongoose.Schema(
  {
    type: String,
    label: String,
    severity: String,
    excerpt: String,
    reason: String,
    source: String,
  },
  { _id: false }
);

const newsSchema = new mongoose.Schema(
  {
    claim: {
      type: String,
      required: true,
    },
    inputType: {
      type: String,
      enum: ["text", "url", "image", "file"],
      default: "text",
    },
    sourceUrl: {
      type: String,
      default: "",
    },
    articleTitle: {
      type: String,
      default: "",
    },
    result: {
      type: String,
      enum: ["Real", "Fake", "Misleading", "Unverified"],
      index: true,
    },
    credibilityScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    confidenceScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    explanation: {
      type: String,
    },
    counterNarrative: {
      type: String,
      default: "",
    },
    limitations: {
      type: String,
      default: "",
    },
    sources: [
      {
        type: String,
      },
    ],
    evidence: [evidenceSchema],
    scoreBreakdown: {
      authority: Number,
      stanceConsensus: Number,
      retrievalGrounding: Number,
      ensembleAgreement: Number,
      temporalRecency: Number,
    },
    stanceDistribution: {
      supports: { type: Number, default: 0 },
      refutes: { type: Number, default: 0 },
      neutral: { type: Number, default: 0 },
    },
    claimBreakdown: [
      {
        _id: false,
        statement: String,
        status: String,
      },
    ],
    manipulationSignals: [signalSchema],
    riskScore: {
      type: Number,
      default: 0,
    },
    riskLevel: {
      type: String,
      default: "low",
    },
    consensus: {
      status: String,
      arbitrated: Boolean,
      providers: [
        {
          _id: false,
          name: String,
          model: String,
          verdict: String,
          latencyMs: Number,
          citationsCount: Number,
          status: String,
        },
      ],
    },
    pipeline: {
      version: String,
      latencyMs: Number,
      embeddingMode: String,
      cacheHit: String,
      cacheSimilarity: Number,
      queriesRun: [String],
      totalCandidatesScanned: Number,
      approvedMatched: Number,
      distinctPublishers: Number,
    },
    embeddingPreview: {
      type: [Number],
      select: false,
      default: undefined,
    },
    feedback: {
      helpful: { type: Number, default: 0 },
      disputed: { type: Number, default: 0 },
      notes: [
        {
          _id: false,
          rating: String,
          comment: String,
          createdAt: { type: Date, default: Date.now },
        },
      ],
    },
  },
  {
    timestamps: true,
  }
);

newsSchema.index({ createdAt: -1 });
newsSchema.index({ result: 1, createdAt: -1 });

const News = mongoose.model("News", newsSchema);

export default News;
