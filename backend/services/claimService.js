const BOILERPLATE_PATTERNS = [
  "acknowledgement",
  "submitted by",
  "guided by",
  "department of",
  "university",
  "table of contents",
  "all rights reserved",
  "cookie policy",
  "privacy policy",
  "subscribe to our newsletter",
  "click here to",
  "follow us on",
  "terms of service",
  "sign up for",
];

const CHECKWORTHY_VERBS =
  /\b(is|are|was|were|has|have|had|will|announced|confirmed|banned|approved|passed|launched|caused|causes|prevents|cures|increased|decreased|dropped|rose|killed|won|lost|signed|rejected|discovered|reported|claimed|found|exceeded|reached)\b/i;

const YEAR_OR_NUMBER_REGEX = /\b\d{1,3}(?:,\d{3})*(?:\.\d+)?%?|\b(?:19|20)\d{2}\b/;

const PROPER_ENTITY_REGEX = /\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})+\b/;

export const scoreCheckWorthiness = (sentence) => {
  const s = sentence.trim();
  const lower = s.toLowerCase();

  if (s.length < 28 || s.length > 420) return 0;
  if (BOILERPLATE_PATTERNS.some((p) => lower.includes(p))) return 0;
  if (s.endsWith("?")) return 0.1;

  let score = 0.25;

  if (YEAR_OR_NUMBER_REGEX.test(s)) score += 0.28;
  if (CHECKWORTHY_VERBS.test(s)) score += 0.22;
  if (PROPER_ENTITY_REGEX.test(s)) score += 0.18;
  if (/(करोड़|लाख|प्रतिशत|सरकार|घोषणा|प्रतिबंध|दवा|रिपोर्ट|वायरल)/.test(s)) score += 0.25;
  if (/\b(according to|percent|million|billion|crore|lakh|government|court|ministry|study|vaccine|president|minister|WHO|NASA|ISRO|RBI)\b/i.test(s)) {
    score += 0.18;
  }

  // Penalize opinion-heavy sentences
  if (/^(i think|in my opinion|personally|maybe|perhaps|let's|welcome to)/i.test(s)) {
    score -= 0.35;
  }

  return Math.max(0, Math.min(1, score));
};

export const extractClaimsWithScores = (text, maxClaims = 8) => {
  if (!text || typeof text !== "string") return [];

  const cleanedText = text.replace(/\s+/g, " ").trim();
  const sentences = cleanedText
    .split(/(?<=[.!?])\s+|(?<=।)\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 28);

  const seen = new Set();
  const scored = [];

  for (const sentence of sentences) {
    const key = sentence.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const checkWorthiness = scoreCheckWorthiness(sentence);
    if (checkWorthiness >= 0.35) {
      scored.push({
        claim: sentence,
        checkWorthiness: Number(checkWorthiness.toFixed(2)),
      });
    }
  }

  return scored
    .sort((a, b) => b.checkWorthiness - a.checkWorthiness)
    .slice(0, maxClaims);
};

export const extractClaimsFromText = (text, maxClaims = 8) => {
  const scored = extractClaimsWithScores(text, maxClaims);
  if (scored.length > 0) return scored.map((item) => item.claim);

  // Fallback for very short or unconventional single-sentence inputs
  const cleaned = String(text || "").replace(/\s+/g, " ").trim();
  if (cleaned.length > 12) return [cleaned.slice(0, 400)];
  return [];
};
