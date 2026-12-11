import mongoose from "mongoose";

const newsSchema = new mongoose.Schema(
  {
    claim: {
      type: String,
      required: true,
    },
    result: {
      type: String,
      enum: ["Real", "Fake", "Misleading", "Unverified"],
    },
    credibilityScore: {
      type: Number,
      min: 0,
      max: 100,
    },
    explanation: {
      type: String,
    },
    sources: [
      {
        type: String,
      },
    ],
    evidence: [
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
        approved: Boolean,
        cited: Boolean,
        claim: String,
      },
    ],
  },
  {
    timestamps: true,
  }
);

const News = mongoose.model("News", newsSchema);

export default News;