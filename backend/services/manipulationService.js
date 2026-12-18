const SIGNAL_RULES = [
  {
    type: "false_urgency",
    label: "False Urgency / Viral Forward",
    severity: "high",
    patterns: [
      /\b(share before (it'?s |it is )?(deleted|removed|banned)|forward (this )?to (everyone|all|\d+)|viral alert|breaking now|urgent warning|must read now|spread the word|act fast|before media deletes)\b/i,
      /(ज्यादा से ज्यादा शेयर|तुरंत फॉरवर्ड|डिलीट होने से पहले|ब्रेकिंग न्यूज़|सावधान)/i,
    ],
    reason: "Uses urgency or viral-forwarding cues common in unverified social chain messages.",
  },
  {
    type: "sensational_language",
    label: "Sensational / Emotional Framing",
    severity: "medium",
    patterns: [
      /\b(shocking|bombshell|explosive|unbelievable|miracle cure|secret exposed|destroyed|slams|mind[- ]blowing|horrifying truth|jaw[- ]dropping|100% (proven|guaranteed|cure))\b/i,
      /(चौंकाने वाला|चमत्कारी|बड़ा खुलासा|सनसनीखेज|100% गारंटी)/i,
    ],
    reason: "Employs emotionally charged or hyperbolic language rather than neutral factual reporting.",
  },
  {
    type: "conspiracy_framing",
    label: "Conspiracy / Cover-Up Framing",
    severity: "high",
    patterns: [
      /\b(they don'?t want you to know|mainstream media (won'?t|is hiding)|big pharma|deep state|cover[- ]?up|hidden agenda|wake up|sheep|suppressed truth|secret plot)\b/i,
      /(सरकार छुपा रही|मीडिया नहीं दिखा रहा|साजिश|सच्चाई छुपाई)/i,
    ],
    reason: "Frames the claim around hidden actors or suppression instead of verifiable evidence.",
  },
  {
    type: "unattributed_authority",
    label: "Vague / Unattributed Authority",
    severity: "medium",
    patterns: [
      /\b(scientists say|doctors (hate|warn|say)|experts claim|studies prove|research shows|officials confirm|sources say|according to insiders|everyone knows)\b/i,
      /(वैज्ञानिकों का दावा|डॉक्टरों ने कहा|विशेषज्ञों के अनुसार)/i,
    ],
    reason: "Appeals to unnamed authorities or studies without naming an institution, paper, or author.",
  },
  {
    type: "satire_risk",
    label: "Satire / Absurdist Indicator",
    severity: "low",
    patterns: [
      /\b(satire|parody|the onion|babylon bee|faking news|april fools?)\b/i,
    ],
    reason: "Contains explicit markers associated with satire or parody publications.",
  },
  {
    type: "absolutist_claim",
    label: "Absolutist / Universal Claim",
    severity: "low",
    patterns: [
      /\b(always causes|never fails|completely cures|eliminates all|every single|no one knows|zero risk|totally banned everywhere)\b/i,
    ],
    reason: "Makes absolute claims that rarely hold across real-world evidence without qualification.",
  },
];

export const detectManipulationSignals = (text = "") => {
  const input = String(text || "").trim();
  if (!input) {
    return { signals: [], riskScore: 0, riskLevel: "low" };
  }

  const signals = [];

  for (const rule of SIGNAL_RULES) {
    for (const pattern of rule.patterns) {
      const match = input.match(pattern);
      if (match) {
        signals.push({
          type: rule.type,
          label: rule.label,
          severity: rule.severity,
          excerpt: match[0],
          reason: rule.reason,
          source: "heuristic_nlp",
        });
        break;
      }
    }
  }

  // Excessive ALL-CAPS detection (English words >= 4 letters)
  const words = input.split(/\s+/).filter((w) => /[A-Za-z]{4,}/.test(w));
  const capsWords = words.filter((w) => {
    const letters = w.replace(/[^A-Za-z]/g, "");
    return letters.length >= 4 && letters === letters.toUpperCase();
  });
  if (words.length >= 5 && capsWords.length / words.length >= 0.35) {
    signals.push({
      type: "excessive_caps",
      label: "All-Caps Clickbait Formatting",
      severity: "low",
      excerpt: capsWords.slice(0, 4).join(" "),
      reason: `${Math.round((capsWords.length / words.length) * 100)}% of words use ALL CAPS, a stylistic marker of sensationalism.`,
      source: "heuristic_nlp",
    });
  }

  // Excessive punctuation detection
  const exclamations = (input.match(/!{2,}|\?!|!\?/g) || []).length;
  if (exclamations > 0) {
    signals.push({
      type: "hyperbolic_punctuation",
      label: "Urgent Punctuation",
      severity: "low",
      excerpt: input.match(/!{2,}|\?!|!\?/)?.[0] || "!!",
      reason: "Repeated exclamation or shock punctuation amplifies emotional arousal.",
      source: "heuristic_nlp",
    });
  }

  const severityPoints = { high: 28, medium: 18, low: 10 };
  const riskScore = Math.min(
    100,
    signals.reduce((sum, s) => sum + (severityPoints[s.severity] || 10), 0)
  );
  const riskLevel = riskScore >= 50 ? "high" : riskScore >= 20 ? "medium" : "low";

  return { signals, riskScore, riskLevel };
};

export const mergeManipulationSignals = (heuristicResult, llmSignals = []) => {
  const byType = new Map();

  for (const s of heuristicResult.signals || []) {
    byType.set(s.type, s);
  }

  if (Array.isArray(llmSignals)) {
    for (const s of llmSignals) {
      if (!s || typeof s !== "object" || !s.label) continue;
      const key = String(s.type || s.label).toLowerCase().replace(/\s+/g, "_");
      if (!byType.has(key)) {
        byType.set(key, {
          type: key,
          label: String(s.label).slice(0, 80),
          severity: ["low", "medium", "high"].includes(s.severity) ? s.severity : "medium",
          excerpt: s.excerpt ? String(s.excerpt).slice(0, 140) : "",
          reason: s.reason ? String(s.reason).slice(0, 260) : "",
          source: "llm_analysis",
        });
      }
    }
  }

  const merged = [...byType.values()];
  const severityPoints = { high: 28, medium: 18, low: 10 };
  const riskScore = Math.min(
    100,
    merged.reduce((sum, s) => sum + (severityPoints[s.severity] || 10), 0)
  );
  const riskLevel = riskScore >= 50 ? "high" : riskScore >= 20 ? "medium" : "low";

  return { signals: merged, riskScore, riskLevel };
};
