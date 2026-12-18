import { useEffect, useMemo, useState } from "react";
import { fetchTrustedSources } from "../lib/api.js";
import { IconArrowRight, IconCpu, IconLayers, IconSearch, IconShield } from "./Icons.jsx";

const PIPELINE_STEPS = [
  { num: "01", title: "Ingestion & Normalization", desc: "Text, SSRF-safe Article URL, Bilingual EN/HI OCR Screenshot, or PDF/DOCX extraction + check-worthiness scoring." },
  { num: "02", title: "Exact + Semantic Cache", desc: "Normalizes claim hash and runs L2-normalized cosine similarity (>= 0.94) against prior embedded verifications." },
  { num: "03", title: "Multi-Angle Retrieval", desc: "Decomposes claims into 3 search queries (fact-check, official report, debunk angle) with HTTPS anti-spoof filtering." },
  { num: "04", title: "Hybrid BM25 + Vector RRF", desc: "Fuses lexical BM25 scores (numeric boost) with Gemini Embeddings via Reciprocal Rank Fusion, Tier weights, and recency." },
  { num: "05", title: "Dual-LLM Ensemble", desc: "Parallel Gemini 3.5 Flash-Lite + Groq verification with strict citation validation & disagreement arbitration pass." },
  { num: "06", title: "5-Factor Calibration", desc: "Outputs transparent Authority, Stance Consensus, Retrieval, Agreement & Recency scores + rhetoric signal audit." },
];

export default function ArchitectureView() {
  const [sources, setSources] = useState([]);
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("all");

  useEffect(() => {
    const controller = new AbortController();
    fetchTrustedSources(controller.signal)
      .then((res) => setSources(res || []))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const filtered = useMemo(() => {
    return sources.filter((s) => {
      if (tierFilter !== "all" && String(s.tier) !== tierFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          s.domain.toLowerCase().includes(q) ||
          s.sourceType.toLowerCase().includes(q) ||
          s.region.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [sources, query, tierFilter]);

  return (
    <div className="arch-view">
      <div className="view-header">
        <div>
          <h2>Hybrid-RAG Architecture & Source Registry</h2>
          <p className="muted-sm">
            How TruthLens-AI v2 guarantees strict citation grounding, hallucination defense, and calibrated scoring.
          </p>
        </div>
      </div>

      {/* Pipeline Flow */}
      <div className="panel-card">
        <h3><IconLayers size={17} /> 6-Stage Verification Pipeline</h3>
        <div className="pipeline-flow">
          {PIPELINE_STEPS.map((step, i) => (
            <div key={step.num} className="flow-step">
              <div className="flow-num mono">{step.num}</div>
              <h4>{step.title}</h4>
              <p>{step.desc}</p>
              {i < PIPELINE_STEPS.length - 1 && (
                <div className="flow-arrow"><IconArrowRight size={14} /></div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Evaluation & Guardrails */}
      <div className="guardrails-grid">
        <div className="panel-card">
          <h3><IconShield size={17} /> Strict Grounding & Safety Policy</h3>
          <ul className="policy-list">
            <li><strong>Two-Publisher Corroboration Rule:</strong> Every non-Unverified verdict requires citations from at least two distinct approved publishers.</li>
            <li><strong>Hallucinated Citation Guard:</strong> Output IDs are validated strictly against retrieved chunks; fabricated citations reject the response.</li>
            <li><strong>SSRF-Protected URL Ingestion:</strong> Blocks private IPv4/IPv6 ranges, localhost, cloud metadata endpoints, and unsafe redirects.</li>
            <li><strong>Anti-Spoofing Hostname Check:</strong> Requires HTTPS and exact suffix matching (`notreuters.com` & `reuters.com.evil.net` are blocked).</li>
            <li><strong>Zero-Leak Upload Hygiene:</strong> Temporary OCR and PDF/DOCX uploads are MIME/size-checked and deleted immediately in `finally` blocks.</li>
          </ul>
        </div>

        <div className="panel-card">
          <h3><IconCpu size={17} /> Quantitative Evaluation Suite</h3>
          <p className="muted-sm">
            Run reproducible offline & live benchmarks directly from the backend repository:
          </p>
          <div className="code-block mono">
            <div><span className="dim">$</span> cd backend</div>
            <div><span className="dim">$</span> npm test          <span className="cmt"># Unit tests (RAG, SSRF, scoring)</span></div>
            <div><span className="dim">$</span> npm run eval      <span className="cmt"># Offline Precision/Recall/F1/MRR</span></div>
            <div><span className="dim">$</span> npm run eval:live <span className="cmt"># End-to-end LLM benchmark</span></div>
          </div>
          <p className="muted-sm" style={{ marginTop: "12px" }}>
            Benchmarks evaluate trusted source anti-spoofing, BM25+RRF Recall@2 & MRR, bilingual EN/HI manipulation detection, SSRF guard accuracy, and monotonic calibration separation.
          </p>
        </div>
      </div>

      {/* Source Authority Registry */}
      <div className="panel-card">
        <div className="registry-header">
          <div>
            <h3>Approved Source Authority Registry ({filtered.length})</h3>
            <p className="muted-sm">Tier 1 & Tier 2 official, IFCN fact-checking, peer-reviewed science, and established newsrooms.</p>
          </div>
          <div className="registry-controls">
            <div className="search-box">
              <IconSearch size={14} />
              <input
                type="text"
                placeholder="Search domain or region..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="filter-pills">
              {["all", "1", "2"].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`pill-btn ${tierFilter === t ? "active" : ""}`}
                  onClick={() => setTierFilter(t)}
                >
                  {t === "all" ? "All Tiers" : `Tier ${t}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="registry-grid">
          {filtered.map((s) => (
            <div key={s.domain} className="registry-item">
              <div className="reg-top">
                <span className="mono reg-domain">{s.domain}</span>
                <span className={`ev-tier tier-${s.tier}`}>T{s.tier}</span>
              </div>
              <div className="reg-meta">
                <span>{s.sourceType}</span>
                <span className="mono">{Math.round(s.authorityWeight * 100)}% wt</span>
              </div>
              <small className="muted-sm">{s.region}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
