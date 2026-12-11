import axios from "axios";

export const analyzeWithGroq = async (claim, context, currentDate) => {
  const prompt = `
You are TruthLens-AI, a strict fact-checking assistant.

Today's date is: ${currentDate}

Use ONLY the provided context. Return Unverified if evidence is weak, conflicting, or does not directly support a verdict.
For claims about current status, do not treat an undated or old article as proof of what is true now.
For every verdict other than Unverified, cite at least two independent publishers.
Citation IDs must exactly match the evidence IDs. Never invent citations.

Context:
${context}

Claim: "${claim}"

Return ONLY valid JSON:
{
  "result": "Real" | "Fake" | "Misleading" | "Unverified",
  "explanation": "2-3 sentence explanation based only on the evidence.",
  "citations": ["S1", "S2"]
}
`;

  const response = await axios.post(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      model: "openai/gpt-oss-20b",
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.1,
      max_tokens: 350,
    },
    {
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
    }
  );

  const raw = response.data.choices?.[0]?.message?.content?.trim();
  if (!raw) {
    throw new Error("Groq returned an empty response.");
  }

  try {
    return JSON.parse(raw.replace(/```json|```/g, "").trim());
  } catch (error) {
    throw new Error(`Groq returned invalid JSON: ${error.message}`);
  }
};