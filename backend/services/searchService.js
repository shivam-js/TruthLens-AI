import axios from "axios";
import { classifyTrustedSource, listTrustedRegistry } from "./sourceRegistry.js";
import { buildSearchQueries } from "./ragService.js";

const MAX_SOURCES = 10;
const MAX_CANDIDATES = 12;

export { classifyTrustedSource, listTrustedRegistry };

export const normalizeTrustedResults = (results = [], maxSources = 6) => {
  const seenPublishers = new Set();
  const trustedResults = [];

  for (const item of results) {
    if (!item?.title || !item?.snippet || !item?.link) continue;

    const source = classifyTrustedSource(item.link);
    if (!source || seenPublishers.has(source.publisherDomain)) continue;

    seenPublishers.add(source.publisherDomain);
    trustedResults.push({
      id: `S${trustedResults.length + 1}`,
      title: String(item.title).trim(),
      snippet: String(item.snippet).trim(),
      link: item.link,
      date: item.date || "",
      approved: true,
      ...source,
    });

    if (trustedResults.length === maxSources) break;
  }

  return trustedResults;
};

export const normalizeCandidateResults = (results = [], maxCandidates = MAX_CANDIDATES) => {
  const seenLinks = new Set();
  const candidates = [];

  for (const item of results) {
    if (!item?.title || !item?.snippet || !item?.link) continue;

    let parsedUrl;
    try {
      parsedUrl = new URL(item.link);
    } catch {
      continue;
    }

    if (parsedUrl.protocol !== "https:" || seenLinks.has(item.link)) continue;
    seenLinks.add(item.link);

    const source = classifyTrustedSource(item.link);
    candidates.push({
      id: `C${candidates.length + 1}`,
      title: String(item.title).trim(),
      snippet: String(item.snippet).trim(),
      link: item.link,
      date: item.date || "",
      domain: source?.domain || parsedUrl.hostname.toLowerCase(),
      publisherDomain: source?.publisherDomain || parsedUrl.hostname.toLowerCase(),
      sourceType: source?.sourceType || "Not in approved source list",
      tier: source?.tier || null,
      authorityWeight: source?.authorityWeight || 0.25,
      region: source?.region || "Unknown",
      approved: Boolean(source),
    });

    if (candidates.length === maxCandidates) break;
  }

  return candidates;
};

const runSerpQuery = async (query, apiKey, num = 15) => {
  const response = await axios.get("https://serpapi.com/search.json", {
    params: {
      q: query,
      api_key: apiKey,
      engine: "google",
      num,
    },
    timeout: 9000,
  });

  return Array.isArray(response.data?.organic_results)
    ? response.data.organic_results
    : [];
};

export const searchWebForClaim = async (claim, options = {}) => {
  const apiKey = process.env.SERP_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("SERP_API_KEY is not configured.");
  }

  const queries = Array.isArray(options.queries) && options.queries.length > 0
    ? options.queries
    : buildSearchQueries(claim);

  const settled = await Promise.allSettled(
    queries.map((q) => runSerpQuery(q, apiKey, options.multiQuery ? 12 : 16))
  );

  const mergedResults = [];
  const seenLinks = new Set();
  const succeededQueries = [];

  settled.forEach((outcome, index) => {
    if (outcome.status !== "fulfilled") return;
    succeededQueries.push(queries[index]);
    for (const item of outcome.value) {
      if (!item?.link || seenLinks.has(item.link)) continue;
      seenLinks.add(item.link);
      mergedResults.push(item);
    }
  });

  if (succeededQueries.length === 0) {
    const firstError = settled.find((o) => o.status === "rejected")?.reason;
    throw new Error(firstError?.message || "All search queries failed.");
  }

  return {
    trustedSources: normalizeTrustedResults(mergedResults, options.maxTrusted || MAX_SOURCES),
    candidates: normalizeCandidateResults(mergedResults, MAX_CANDIDATES),
    queriesRun: queries,
    succeededQueries,
    totalScanned: mergedResults.length,
  };
};
