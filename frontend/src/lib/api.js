const isLocalHost =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL ||
  (isLocalHost
    ? "http://localhost:8080"
    : "https://truthlens-ai-backend-vs64.onrender.com")
).replace(/\/$/, "");

const parseJsonSafe = async (response) => {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(response.ok ? "Unexpected response format." : `Request failed (${response.status})`);
  }
};

export const checkHealth = async (signal) => {
  const res = await fetch(`${API_BASE_URL}/health`, { signal });
  if (!res.ok) throw new Error("Backend offline");
  return parseJsonSafe(res);
};

export const fetchHistory = async ({ verdict = "", search = "", signal } = {}) => {
  const params = new URLSearchParams();
  if (verdict && verdict !== "All") params.set("verdict", verdict);
  if (search.trim()) params.set("search", search.trim());
  const query = params.toString() ? `?${params.toString()}` : "";

  const res = await fetch(`${API_BASE_URL}/api/news${query}`, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Failed to load verification history.");
  }
  return data.data;
};

export const fetchAnalytics = async (signal) => {
  const res = await fetch(`${API_BASE_URL}/api/news/analytics`, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Failed to load analytics.");
  }
  return data.data;
};

export const fetchTrustedSources = async (signal) => {
  const res = await fetch(`${API_BASE_URL}/api/news/sources`, { signal });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Failed to load trusted source registry.");
  }
  return data.data;
};

export const analyzeClaimStandard = async (claim, bypassCache = false) => {
  const res = await fetch(`${API_BASE_URL}/api/news/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ claim, bypassCache }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Verification failed.");
  }
  return data.data;
};

export const analyzeClaimStream = async (claim, { bypassCache = false, onProgress } = {}) => {
  try {
    const res = await fetch(`${API_BASE_URL}/api/news/analyze-stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify({ claim, bypassCache }),
    });

    if (!res.ok || !res.body) {
      return analyzeClaimStandard(claim, bypassCache);
    }

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/event-stream")) {
      const data = await parseJsonSafe(res);
      if (!data.success) throw new Error(data.message || "Verification failed.");
      return data.data;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalData = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";

      for (const chunk of chunks) {
        const lines = chunk.split("\n");
        let eventName = "message";
        let dataStr = "";

        for (const line of lines) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          if (line.startsWith("data:")) dataStr += line.slice(5).trim();
        }

        if (!dataStr) continue;
        const parsed = JSON.parse(dataStr);

        if (eventName === "progress") {
          onProgress?.(parsed);
        } else if (eventName === "result") {
          finalData = parsed.data;
        } else if (eventName === "error") {
          throw new Error(parsed.message || "Streaming verification failed.");
        }
      }
    }

    if (!finalData) {
      throw new Error("Verification stream ended without a verdict.");
    }
    return finalData;
  } catch (err) {
    // Graceful fallback if deployed backend hasn't rolled out SSE yet
    if (/404|not found|stream ended/i.test(err.message || "")) {
      onProgress?.({
        stage: "verifying",
        message: "Running evidence verification pipeline...",
      });
      return analyzeClaimStandard(claim, bypassCache);
    }
    throw err;
  }
};

export const analyzeUrl = async (url) => {
  const res = await fetch(`${API_BASE_URL}/api/url/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "URL verification failed.");
  }
  return data;
};

export const analyzeImage = async (file) => {
  const formData = new FormData();
  formData.append("image", file);
  const res = await fetch(`${API_BASE_URL}/api/image/analyze`, {
    method: "POST",
    body: formData,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Image OCR verification failed.");
  }
  return data;
};

export const analyzeDocument = async (file) => {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/file/analyze`, {
    method: "POST",
    body: formData,
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Document verification failed.");
  }
  return data;
};

export const submitFeedback = async (id, rating, comment = "") => {
  const res = await fetch(`${API_BASE_URL}/api/news/${id}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating, comment }),
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Could not submit feedback.");
  }
  return data.data;
};

export const deleteClaim = async (id) => {
  const res = await fetch(`${API_BASE_URL}/api/news/${id}`, {
    method: "DELETE",
  });
  const data = await parseJsonSafe(res);
  if (!res.ok || !data.success) {
    throw new Error(data.message || "Delete failed.");
  }
  return data;
};
