export const TRUSTED_SOURCES = [
  // Tier 1: Official Intergovernmental, Government & Space/Health Agencies
  { domain: "who.int", sourceType: "Official organization", tier: 1, weight: 1.0, region: "Global" },
  { domain: "cdc.gov", sourceType: "Official organization", tier: 1, weight: 1.0, region: "US" },
  { domain: "nih.gov", sourceType: "Official organization", tier: 1, weight: 1.0, region: "US" },
  { domain: "un.org", sourceType: "Official organization", tier: 1, weight: 0.98, region: "Global" },
  { domain: "nasa.gov", sourceType: "Official organization", tier: 1, weight: 1.0, region: "US" },
  { domain: "noaa.gov", sourceType: "Official organization", tier: 1, weight: 0.98, region: "US" },
  { domain: "esa.int", sourceType: "Official organization", tier: 1, weight: 0.98, region: "EU" },
  { domain: "worldbank.org", sourceType: "Official organization", tier: 1, weight: 0.96, region: "Global" },
  { domain: "imf.org", sourceType: "Official organization", tier: 1, weight: 0.96, region: "Global" },
  { domain: "rbi.org.in", sourceType: "Government source", tier: 1, weight: 0.98, region: "India" },
  { domain: "pib.gov.in", sourceType: "Government source", tier: 1, weight: 0.97, region: "India" },
  { domain: "isro.gov.in", sourceType: "Official organization", tier: 1, weight: 1.0, region: "India" },
  { domain: "eci.gov.in", sourceType: "Government source", tier: 1, weight: 0.98, region: "India" },
  { domain: "gov.in", sourceType: "Government source", tier: 1, weight: 0.93, region: "India" },
  { domain: "gov.uk", sourceType: "Government source", tier: 1, weight: 0.94, region: "UK" },
  { domain: "europa.eu", sourceType: "Official organization", tier: 1, weight: 0.94, region: "EU" },
  { domain: "icc-cricket.com", sourceType: "Official organization", tier: 1, weight: 0.94, region: "Global" },

  // Tier 1: IFCN-aligned Fact-Checking Organizations
  { domain: "factcheck.org", sourceType: "Fact-checking organization", tier: 1, weight: 0.98, region: "US" },
  { domain: "politifact.com", sourceType: "Fact-checking organization", tier: 1, weight: 0.97, region: "US" },
  { domain: "snopes.com", sourceType: "Fact-checking organization", tier: 1, weight: 0.96, region: "Global" },
  { domain: "fullfact.org", sourceType: "Fact-checking organization", tier: 1, weight: 0.97, region: "UK" },
  { domain: "factcheck.afp.com", publisherDomain: "afp.com", sourceType: "Fact-checking organization", tier: 1, weight: 0.98, region: "Global" },
  { domain: "altnews.in", sourceType: "Fact-checking organization", tier: 1, weight: 0.94, region: "India" },
  { domain: "boomlive.in", sourceType: "Fact-checking organization", tier: 1, weight: 0.94, region: "India" },
  { domain: "factchecker.in", sourceType: "Fact-checking organization", tier: 1, weight: 0.93, region: "India" },
  { domain: "factly.in", sourceType: "Fact-checking organization", tier: 1, weight: 0.93, region: "India" },
  { domain: "vishvasnews.com", sourceType: "Fact-checking organization", tier: 1, weight: 0.91, region: "India" },
  { domain: "newschecker.in", sourceType: "Fact-checking organization", tier: 1, weight: 0.91, region: "India" },

  // Tier 1: Peer-Reviewed Science & Wire Agencies
  { domain: "nature.com", sourceType: "Established science publisher", tier: 1, weight: 0.99, region: "Global" },
  { domain: "science.org", sourceType: "Established science publisher", tier: 1, weight: 0.99, region: "Global" },
  { domain: "thelancet.com", sourceType: "Established science publisher", tier: 1, weight: 0.98, region: "Global" },
  { domain: "nejm.org", sourceType: "Established science publisher", tier: 1, weight: 0.98, region: "Global" },
  { domain: "reuters.com", sourceType: "Established news publisher", tier: 1, weight: 0.97, region: "Global" },
  { domain: "apnews.com", sourceType: "Established news publisher", tier: 1, weight: 0.97, region: "Global" },
  { domain: "afp.com", sourceType: "Established news publisher", tier: 1, weight: 0.96, region: "Global" },

  // Tier 2: Established Global & Regional Newsrooms + Reference Publishers
  { domain: "bbc.com", sourceType: "Established news publisher", tier: 2, weight: 0.90, region: "UK" },
  { domain: "bbc.co.uk", publisherDomain: "bbc.com", sourceType: "Established news publisher", tier: 2, weight: 0.90, region: "UK" },
  { domain: "abc.net.au", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "AU" },
  { domain: "cbc.ca", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "CA" },
  { domain: "npr.org", sourceType: "Established news publisher", tier: 2, weight: 0.89, region: "US" },
  { domain: "pbs.org", sourceType: "Established news publisher", tier: 2, weight: 0.89, region: "US" },
  { domain: "theguardian.com", sourceType: "Established news publisher", tier: 2, weight: 0.87, region: "UK" },
  { domain: "dw.com", sourceType: "Established news publisher", tier: 2, weight: 0.89, region: "EU" },
  { domain: "france24.com", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "EU" },
  { domain: "aljazeera.com", sourceType: "Established news publisher", tier: 2, weight: 0.83, region: "Global" },
  { domain: "nytimes.com", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "US" },
  { domain: "washingtonpost.com", sourceType: "Established news publisher", tier: 2, weight: 0.87, region: "US" },
  { domain: "economist.com", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "UK" },
  { domain: "thehindu.com", sourceType: "Established news publisher", tier: 2, weight: 0.89, region: "India" },
  { domain: "indianexpress.com", sourceType: "Established news publisher", tier: 2, weight: 0.88, region: "India" },
  { domain: "hindustantimes.com", sourceType: "Established news publisher", tier: 2, weight: 0.84, region: "India" },
  { domain: "livemint.com", sourceType: "Established news publisher", tier: 2, weight: 0.85, region: "India" },
  { domain: "timesofindia.indiatimes.com", publisherDomain: "indiatimes.com", sourceType: "Established news publisher", tier: 2, weight: 0.80, region: "India" },
  { domain: "ndtv.com", sourceType: "Established news publisher", tier: 2, weight: 0.82, region: "India" },
  { domain: "usnews.com", sourceType: "Established news publisher", tier: 2, weight: 0.82, region: "US" },
  { domain: "britannica.com", sourceType: "Established reference publisher", tier: 2, weight: 0.91, region: "Global" },
  { domain: "ck12.org", sourceType: "Established educational publisher", tier: 2, weight: 0.85, region: "Global" },
  { domain: "espncricinfo.com", sourceType: "Established sports publisher", tier: 2, weight: 0.88, region: "Global" },
];

const SORTED_TRUSTED_SOURCES = [...TRUSTED_SOURCES].sort(
  (a, b) => b.domain.length - a.domain.length
);

const MULTI_PART_GOV_SUFFIXES = [".gov.in", ".nic.in", ".gov.uk"];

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
    const trustedSource = SORTED_TRUSTED_SOURCES.find(
      ({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`)
    );

    if (!trustedSource) return null;

    let publisherDomain = trustedSource.publisherDomain || trustedSource.domain;
    if (trustedSource.domain === "gov.in" || MULTI_PART_GOV_SUFFIXES.some((s) => hostname.endsWith(s))) {
      const parts = hostname.split(".");
      if (parts.length >= 3) {
        publisherDomain = parts.slice(-3).join(".");
      }
    }

    return {
      domain: hostname,
      publisherDomain,
      sourceType: trustedSource.sourceType,
      tier: trustedSource.tier,
      authorityWeight: trustedSource.weight,
      region: trustedSource.region,
    };
  } catch {
    return null;
  }
};

export const listTrustedRegistry = () =>
  TRUSTED_SOURCES.filter((entry) => !entry.publisherDomain || entry.domain === "factcheck.afp.com").map(
    ({ domain, sourceType, tier, weight, region }) => ({
      domain,
      sourceType,
      tier,
      authorityWeight: weight,
      region,
    })
  );
