import axios from "axios";

const extractJsonPayload = (raw = "") => {
  const cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Model output did not contain a valid JSON object.");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
};

export const analyzeWithGroq = async (claim, context, currentDate, promptOverride = null) => {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured.");
  }

  const prompt = promptOverride || `
You are TruthLens-AI, a strict evidence-grounded fact-checking verifier.
Today's date is: ${currentDate}

Use ONLY the provided evidence sources. Never invent facts or citations.
Return Unverified if evidence is weak, outdated for a current claim, or insufficient.
For every verdict other than Unverified, cite at least two independent publishers using exact IDs (e.g. "S1", "S2").

Evidence:
${context}

Claim: "${claim}"

Return ONLY valid JSON:
{
  "result": "Real" | "Fake" | "Misleading" | "Unverified",
  "explanation": "Concise 2-4 sentence verdict citing exact IDs like [S1], [S2].",
  "citations": ["S1", "S2"],
  "sourceStances": [
    { "citationId": "S1", "stance": "supports" | "refutes" | "neutral", "note": "short reason" }
  ],
  "claimBreakdown": [
    { "statement": "key sub-claim", "status": "supported" | "refuted" | "mixed" | "unverified" }
  ],
  "manipulationSignals": [
    { "type": "missing_context", "label": "Missing Context", "severity": "medium", "excerpt": "", "reason": "brief note" }
  ],
  "counterNarrative": "1-2 sentences stating what verified evidence actually shows.",
  "limitations": "Any coverage, date, or uncertainty caveats."
}
`;

  const response = await axios.post(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
      messages: [
        {
          role: "system",
          content: "You are a rigorous fact-checking engine. Always return strict JSON only.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.1,
      max_tokens: 900,
    },
    {
      timeout: 18000,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
    }
  );

  const raw = response.data.choices?.[0]?.message?.content?.trim();
  if (!raw) {
    throw new Error("Groq returned an empty response.");
  }

  try {
    return extractJsonPayload(raw);
  } catch (error) {
    throw new Error(`Groq returned invalid JSON: ${error.message}`);
  }
};
