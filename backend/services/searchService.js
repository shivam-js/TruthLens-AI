import axios from "axios";

const TRUSTED_SOURCES = [
  { domain: "who.int", sourceType: "Official organization" },
  { domain: "cdc.gov", sourceType: "Official organization" },
  { domain: "nih.gov", sourceType: "Official organization" },
  { domain: "gov.in", sourceType: "Government source" },
  { domain: "pib.gov.in", sourceType: "Government source" },
  { domain: "isro.gov.in", sourceType: "Official organization" },
  { domain: "nasa.gov", sourceType: "Official organization" },
  { domain: "un.org", sourceType: "Official organization" },
  { domain: "icc-cricket.com", sourceType: "Official organization" },
  { domain: "factcheck.org", sourceType: "Fact-checking organization" },
  { domain: "politifact.com", sourceType: "Fact-checking organization" },
  { domain: "snopes.com", sourceType: "Fact-checking organization" },
  { domain: "fullfact.org", sourceType: "Fact-checking organization" },
  { domain: "reuters.com", sourceType: "Established news publisher" },
  { domain: "apnews.com", sourceType: "Established news publisher" },
  { domain: "bbc.com", sourceType: "Established news publisher" },
  {
    domain: "bbc.co.uk",
    publisherDomain: "bbc.com",
    sourceType: "Established news publisher",
  },
  { domain: "abc.net.au", sourceType: "Established news publisher" },
  { domain: "cbc.ca", sourceType: "Established news publisher" },
  { domain: "npr.org", sourceType: "Established news publisher" },
  { domain: "pbs.org", sourceType: "Established news publisher" },
  { domain: "theguardian.com", sourceType: "Established news publisher" },
  { domain: "dw.com", sourceType: "Established news publisher" },
  { domain: "france24.com", sourceType: "Established news publisher" },
  { domain: "aljazeera.com", sourceType: "Established news publisher" },
  { domain: "nytimes.com", sourceType: "Established news publisher" },
  { domain: "washingtonpost.com", sourceType: "Established news publisher" },
  { domain: "nature.com", sourceType: "Established science publisher" },
  { domain: "science.org", sourceType: "Established science publisher" },
  { domain: "britannica.com", sourceType: "Established reference publisher" },
  { domain: "espncricinfo.com", sourceType: "Established sports publisher" },
  { domain: "afp.com", sourceType: "Established news publisher" },
];

const MAX_SOURCES = 6;

export const classifyTrustedSource = (url) => {
  try {
    const parsedUrl = new URL(url);
    if (
      parsedUrl.protocol !== "https:" ||
      parsedUrl.username ||
      parsedUrl.password
    ) {
      return null;
    }

    const hostname = parsedUrl.hostname.toLowerCase().replace(/\.$/, "");
    const trustedSource = [...TRUSTED_SOURCES]
      .sort((sourceA, sourceB) => sourceB.domain.length - sourceA.domain.length)
      .find(
        ({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`)
      );

    if (!trustedSource) return null;

    return {
      domain: hostname,
      publisherDomain:
        trustedSource.domain === "gov.in"
          ? hostname.split(".").slice(-3).join(".")
          : trustedSource.publisherDomain || trustedSource.domain,
      sourceType: trustedSource.sourceType,
    };
  } catch {
    return null;
  }
};

export const normalizeTrustedResults = (results = []) => {
  const seenPublishers = new Set();
  const trustedResults = [];

  for (const item of results) {
    if (!item?.title || !item?.snippet || !item?.link) continue;

    const source = classifyTrustedSource(item.link);
    if (!source || seenPublishers.has(source.publisherDomain)) continue;

    seenPublishers.add(source.publisherDomain);
    trustedResults.push({
      id: `S${trustedResults.length + 1}`,
      title: item.title,
      snippet: item.snippet,
      link: item.link,
      ...source,
    });

    if (trustedResults.length === MAX_SOURCES) break;
  }

  return trustedResults;
};

export const searchWebForClaim = async (claim) => {
  const apiKey = process.env.SERP_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("SERP_API_KEY is not configured.");
  }

  const response = await axios.get("https://serpapi.com/search.json", {
    params: {
      q: `${claim} fact check`,
      api_key: apiKey,
      engine: "google",
      num: 20,
    },
  });

  return normalizeTrustedResults(response.data.organic_results);
};
