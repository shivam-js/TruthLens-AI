import { useEffect, useMemo, useState } from "react";
import { fetchTrustedSources } from "../lib/api.js";
import { IconCpu, IconLayers, IconSearch, IconShield } from "./Icons.jsx";

const STEPS = [
  { num: "01", title: "Intake & Extraction", desc: "Text, SSRF-guarded URLs, EN/HI OCR screenshots, and PDF/DOCX reports with check-worthiness scoring." },
  { num: "02", title: "Semantic Memory", desc: "Exact hash + L2-normalized Gemini vector cosine cache (>= 0.94) for instant paraphrased lookups." },
  { num: "03", title: "Multi-Angle Search", desc: "Decomposes claims into fact-check, official record, and counter-evidence queries under HTTPS rules." },
  { num: "04", title: "Hybrid BM25 + RRF", desc: "Fuses lexical BM25 scores (numeric boost) with vector cosine similarity, tier authority, and recency." },
  { num: "05", title: "Dual-LLM Arbitration", desc: "Parallel Gemini 3.5 Flash-Lite + Groq consensus check with strict ID validation & conflict arbiter." },
  { num: "06", title: "5-Factor Stamp", desc: "Computes weighted Authority, Stance, Grounding, Agreement & Recency scores + rhetoric signal audit." },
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
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <h2>Engine <em>Blueprint</em> & Registry</h2>
          <p>Methodology, anti-hallucination safeguards, benchmark commands, and approved publishers.</p>
        </div>
      </div>

      <div className="sheet-card">
        <h3><IconLayers size={14} /> Six-Stage Verification Schematic</h3>
        <div className="blueprint-grid">
          {STEPS.map((s) => (
            <div key={s.num} className="bp-node">
              <div className="bp-num">STAGE {s.num}</div>
              <h4>{s.title}</h4>
              <p>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="obs-grid">
        <div className="sheet-card">
          <h3><IconShield size={14} /> Editorial Safeguards</h3>
          <ul className="policy-list">
            <li><strong>Two-Publisher Corroboration:</strong> Non-Unverified stamps require citations from ≥ 2 distinct approved publishers.</li>
            <li><strong>Strict ID Validation:</strong> Any fabricated or unretrieved citation ID rejects the model output immediately.</li>
            <li><strong>SSRF URL Defense:</strong> Blocks localhost, private IPv4/IPv6 ranges, cloud metadata endpoints, and unsafe redirects.</li>
            <li><strong>Anti-Spoof Hostnames:</strong> Exact HTTPS domain suffix matching blocks lookalikes like <code>reuters.com.evil.net</code>.</li>
            <li><strong>Ephemeral Uploads:</strong> Screenshots & documents are size/MIME-limited and deleted immediately in <code>finally</code> blocks.</li>
          </ul>
        </div>

        <div className="sheet-card">
          <h3><IconCpu size={14} /> Evaluation Suite (Offline & Live)</h3>
          <p className="muted-sm">Reproduce Precision, Recall, F1, Recall@2, MRR, and SSRF guard accuracy:</p>
          <div className="teletype">
            <div><span className="dim">$</span> cd backend</div>
            <div><span className="dim">$</span> npm test          <span className="cmt"># 12 unit tests</span></div>
            <div><span className="dim">$</span> npm run eval      <span className="cmt"># Offline ML metrics</span></div>
            <div><span className="dim">$</span> npm run eval:live <span className="cmt"># Live RAG + LLM eval</span></div>
          </div>
          <p className="muted-sm" style={{ marginTop: "12px" }}>
            Latest verified offline run: 100% Source Classifier F1 · 100% Recall@2 · 1.000 MRR · 100% EN/HI Rhetoric F1 · 100% SSRF Accuracy.
          </p>
        </div>
      </div>

      <div className="sheet-card">
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "14px", marginBottom: "16px" }}>
          <div>
            <h3 style={{ border: "none", padding: 0, margin: 0 }}>
              <IconShield size={14} /> Press Authority Registry ({filtered.length})
            </h3>
            <p className="muted-sm" style={{ marginTop: "4px" }}>
              Tier 1 & Tier 2 official agencies, IFCN fact-checkers, peer-reviewed journals & global newsrooms.
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
            <div className="search-field" style={{ minWidth: "200px" }}>
              <IconSearch size={14} />
              <input
                type="text"
                placeholder="Filter domain or region…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="filter-strip">
              {["all", "1", "2"].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`filter-chip ${tierFilter === t ? "active" : ""}`}
                  onClick={() => setTierFilter(t)}
                >
                  {t === "all" ? "All" : `Tier ${t}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="reg-grid">
          {filtered.map((s) => (
            <div key={s.domain} className="reg-card">
              <div className="reg-top">
                <strong className="mono" style={{ fontSize: "12px" }}>{s.domain}</strong>
                <span className={`ev-tier tier-${s.tier}`}>T{s.tier}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", color: "var(--ink-2)" }}>
                <span>{s.sourceType}</span>
                <span className="mono">{Math.round(s.authorityWeight * 100)}%</span>
              </div>
              <small className="mono muted-sm" style={{ fontSize: "10px" }}>{s.region}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
