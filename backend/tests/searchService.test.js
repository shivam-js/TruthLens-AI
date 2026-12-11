import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyTrustedSource,
  normalizeTrustedResults,
} from "../services/searchService.js";

test("trusted sources require HTTPS and an exact trusted hostname", () => {
  assert.equal(
    classifyTrustedSource("https://www.reuters.com/world/story")
      .publisherDomain,
    "reuters.com"
  );
  assert.equal(classifyTrustedSource("https://notreuters.com/story"), null);
  assert.equal(
    classifyTrustedSource("https://reuters.com.example.org/story"),
    null
  );
  assert.equal(classifyTrustedSource("http://reuters.com/story"), null);
});

test("trusted search results are deduplicated by independent publisher", () => {
  const results = normalizeTrustedResults([
    {
      title: "Reuters article",
      snippet: "Evidence from Reuters.",
      link: "https://www.reuters.com/world/story",
    },
    {
      title: "Reuters subdomain article",
      snippet: "Another Reuters result.",
      link: "https://news.reuters.com/world/another-story",
    },
    {
      title: "AP article",
      snippet: "Independent evidence from AP.",
      link: "https://apnews.com/article/example",
    },
    {
      title: "BBC article",
      snippet: "Another independent account.",
      link: "https://www.bbc.co.uk/news/example",
    },
    {
      title: "BBC.com article",
      snippet: "Same publisher on another domain.",
      link: "https://www.bbc.com/news/another-example",
    },
    {
      title: "Spoofed source",
      snippet: "Not actually a Reuters source.",
      link: "https://reuters.com.attacker.example/story",
    },
  ]);

  assert.deepEqual(
    results.map((source) => source.publisherDomain),
    ["reuters.com", "apnews.com", "bbc.com"]
  );
  assert.deepEqual(
    results.map((source) => source.id),
    ["S1", "S2", "S3"]
  );
});

test("Indian government sources are grouped by their distinct publisher", () => {
  const source = classifyTrustedSource("https://www.pib.gov.in/pressrelease");

  assert.equal(source.publisherDomain, "pib.gov.in");
  assert.equal(source.sourceType, "Government source");
});
