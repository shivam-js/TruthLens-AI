import axios from "axios";
import net from "node:net";

const MAX_BYTES = 1_500_000; // 1.5 MB HTML cap
const TIMEOUT_MS = 10_000;

export const isPrivateOrReservedIp = (address) => {
  if (!address) return true;
  const ipVersion = net.isIP(address);
  if (ipVersion === 4) {
    const parts = address.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    return false;
  }
  if (ipVersion === 6) {
    const lower = address.toLowerCase();
    if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrReservedIp(lower.replace("::ffff:", ""));
    }
    return false;
  }
  return false;
};

export const validateSafeExternalUrl = (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error("Invalid URL format. Please include https://");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only HTTP and HTTPS article URLs are allowed.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs containing credentials are not allowed.");
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Internal or local URLs are blocked for security.");
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error("Private or reserved IP addresses are blocked for security.");
  }

  return parsed.toString();
};

const decodeHtmlEntities = (text = "") =>
  text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));

const extractMeta = (html, nameOrProp) => {
  const regex = new RegExp(
    `<meta[^>]+(?:property|name)=["']${nameOrProp}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const reverseRegex = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${nameOrProp}["'][^>]*>`,
    "i"
  );
  const match = html.match(regex) || html.match(reverseRegex);
  return match ? decodeHtmlEntities(match[1].trim()) : "";
};

export const extractArticleFromHtml = (html = "", sourceUrl = "") => {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title =
    extractMeta(html, "og:title") ||
    extractMeta(html, "twitter:title") ||
    (titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "");

  const description =
    extractMeta(html, "og:description") ||
    extractMeta(html, "description") ||
    "";

  const publishedDate =
    extractMeta(html, "article:published_time") ||
    extractMeta(html, "publishdate") ||
    extractMeta(html, "date") ||
    "";

  const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const bodySource = articleMatch ? articleMatch[1] : html;

  const cleanedBody = bodySource
    .replace(/<(script|style|noscript|svg|header|footer|nav|aside|form)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const paragraphs = [...cleanedBody.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()))
    .filter((p) => p.length >= 40);

  const text = paragraphs.length > 0
    ? paragraphs.join("\n\n").slice(0, 6000)
    : decodeHtmlEntities(cleanedBody.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 4000);

  let hostname = "";
  try {
    hostname = new URL(sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    hostname = "";
  }

  return {
    title,
    description,
    publishedDate,
    hostname,
    text,
  };
};

export const fetchAndExtractArticle = async (rawUrl) => {
  const safeUrl = validateSafeExternalUrl(rawUrl);

  const response = await axios.get(safeUrl, {
    timeout: TIMEOUT_MS,
    maxContentLength: MAX_BYTES,
    maxRedirects: 3,
    responseType: "text",
    headers: {
      "User-Agent": "TruthLens-AI/2.0 (Fact-Check Verification Bot)",
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    },
    beforeRedirect: (options) => {
      const nextUrl = `${options.protocol}//${options.hostname}${options.path || ""}`;
      validateSafeExternalUrl(nextUrl);
    },
  });

  const contentType = String(response.headers?.["content-type"] || "");
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    throw new Error("The URL did not return a readable HTML article.");
  }

  const extracted = extractArticleFromHtml(String(response.data || ""), safeUrl);
  if (!extracted.text || extracted.text.length < 60) {
    throw new Error("Could not extract sufficient article text from that URL.");
  }

  return {
    url: safeUrl,
    ...extracted,
  };
};
