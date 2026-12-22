import { useState } from "react";
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconCpu,
  IconDownload,
  IconExternal,
  IconFlag,
  IconHelp,
  IconPrinter,
  IconShield,
  IconThumbsUp,
  IconTrash,
  IconX,
} from "./Icons.jsx";
import { submitFeedback } from "../lib/api.js";

const VERDICT_META = {
  Real: { color: "var(--pine)", cls: "real", Icon: IconCheck, stamp: "VERIFIED REAL" },
  Fake: { color: "var(--vermilion)", cls: "fake", Icon: IconX, stamp: "LIKELY FAKE" },
  Misleading: { color: "var(--ochre)", cls: "misleading", Icon: IconAlert, stamp: "MISLEADING" },
  Unverified: { color: "var(--stone)", cls: "unverified", Icon: IconHelp, stamp: "UNVERIFIED" },
};

const parseMultiClaim = (explanation) => {
  if (typeof explanation !== "string" || !explanation.trim().startsWith("[")) return null;
  try {
    const parsed = JSON.parse(explanation);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

/* Precision Camera / Optical Tick Dial SVG */
const OpticalDial = ({ value = 0, label, sublabel, color }) => {
  const safeVal = Math.max(0, Math.min(100, Number(value) || 0));
  const r = 38;
  const circ = 2 * Math.PI * r;
  const offset = circ - (safeVal / 100) * circ;
  const ticks = Array.from({ length: 24 }, (_, i) => i * 15);

  return (
    <div className="optical-dial">
      <div className="dial-svg-wrap">
        <svg viewBox="0 0 100 100" className="dial-svg">
          {ticks.map((deg) => (
            <line
              key={deg}
              x1="50"
              y1="5"
              x2="50"
              y2={deg % 90 === 0 ? "11" : "8.5"}
              stroke="var(--rule-strong)"
              strokeWidth={deg % 90 === 0 ? "1.6" : "1"}
              transform={`rotate(${deg} 50 50)`}
            />
          ))}
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--rule)" strokeWidth="5" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            transform="rotate(-90 50 50)"
            className="dial-arc"
          />
        </svg>
        <div className="dial-readout">
          <strong>{safeVal}</strong>
          <span>%</span>
        </div>
      </div>
      <div>
        <span className="dial-title">{label}</span>
        {sublabel && <small className="dial-sub">{sublabel}</small>}
      </div>
    </div>
  );
};

const CitedProse = ({ text = "", onJump }) => {
  const parts = String(text || "").split(/(\[S\d+\])/g);
  return (
    <p className="assessment-prose">
      {parts.map((part, idx) => {
        const m = part.match(/^\[(S\d+)\]$/);
        if (!m) return <span key={idx}>{part}</span>;
        return (
          <button
            key={idx}
            type="button"
            className="cite-bracket"
            onClick={() => onJump?.(m[1])}
            title={`Locate evidence exhibit ${m[1]}`}
          >
            {m[1]}
          </button>
        );
      })}
    </p>
  );
};

const FACTORS = [
  { key: "authority", label: "Source Authority" },
  { key: "stanceConsensus", label: "Stance Consensus" },
  { key: "retrievalGrounding", label: "Retrieval Grounding" },
  { key: "ensembleAgreement", label: "Ensemble Agreement" },
  { key: "temporalRecency", label: "Temporal Recency" },
];

const formatMarkdown = (item) => {
  const multi = parseMultiClaim(item.explanation);
  return [
    `# TruthLens-AI Verification Dossier`,
    ``,
    `- **Stamp:** ${item.result || "Unverified"}`,
    `- **Credibility:** ${item.credibilityScore ?? 0}/100`,
    item.confidenceScore ? `- **Confidence:** ${item.confidenceScore}/100` : null,
    `- **Mode:** ${item.inputType || "text"}`,
    item.sourceUrl ? `- **Source URL:** ${item.sourceUrl}` : null,
    ``,
    `## Claim`,
    `> ${String(item.claim || "").replace(/\n/g, "\n> ")}`,
    ``,
    `## Findings`,
    multi
      ? multi.map((c, i) => `### Claim ${i + 1}: ${c.result}\n${c.claim}\n\n${c.explanation}`).join("\n\n")
      : item.explanation || "",
    item.counterNarrative ? `\n## Verified Record\n${item.counterNarrative}` : null,
    item.evidence?.length
      ? `\n## Exhibits\n` +
        item.evidence
          .filter((e) => e.link)
          .map(
            (e) =>
              `- [${e.citationId || "SRC"}] [${e.title || e.domain}](${e.link}) — ${e.approved === false ? "Excluded" : e.sourceType || "Approved"}`
          )
          .join("\n")
      : null,
  ]
    .filter((l) => l !== null)
    .join("\n");
};

export default function VerdictReport({ item, onDelete, onNotify }) {
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [highlightedId, setHighlightedId] = useState("");
  const [feedbackCounts, setFeedbackCounts] = useState(item?.feedback || { helpful: 0, disputed: 0 });
  const [voted, setVoted] = useState("");

  if (!item) return null;

  const meta = VERDICT_META[item.result] || VERDICT_META.Unverified;
  const StampIcon = meta.Icon;
  const multiClaims = parseMultiClaim(item.explanation);
  const caseId = item._id ? `TL-${String(item._id).slice(-6).toUpperCase()}` : "TL-LIVE";

  const evidence = Array.isArray(item.evidence) ? item.evidence : [];
  const legacySources =
    evidence.length === 0 && Array.isArray(item.sources)
      ? item.sources.map((link, idx) => ({
          citationId: `H${idx + 1}`,
          title: (() => {
            try {
              return new URL(link).hostname.replace(/^www\./, "");
            } catch {
              return `Exhibit ${idx + 1}`;
            }
          })(),
          link,
          domain: "",
          sourceType: "Historical link · not rechecked",
          approved: true,
          cited: true,
        }))
      : [];

  const allEvidence = evidence.length > 0 ? evidence : legacySources;
  const citedApproved = allEvidence.filter((e) => e.approved !== false && e.cited === true);
  const uncitedApproved = allEvidence.filter((e) => e.approved !== false && e.cited === false);
  const unapprovedCandidates = allEvidence.filter((e) => e.approved === false);

  const stance = item.stanceDistribution || { supports: 0, refutes: 0, neutral: 0 };
  const totalStance = stance.supports + stance.refutes + stance.neutral;

  const handleJump = (citationId) => {
    setHighlightedId(citationId);
    const el = document.getElementById(`ex-${item._id || "live"}-${citationId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => setHighlightedId(""), 2000);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatMarkdown(item));
      onNotify?.("Markdown dossier copied to clipboard.");
    } catch {
      onNotify?.("Clipboard unavailable.", "error");
    }
  };

  const handleDownload = () => {
    const blob = new Blob([JSON.stringify(item, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${caseId.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.(`Exported ${caseId}.json`);
  };

  const handleVote = async (rating) => {
    if (!item._id || voted) return;
    try {
      const updated = await submitFeedback(item._id, rating);
      setFeedbackCounts(updated);
      setVoted(rating);
      onNotify?.(rating === "helpful" ? "Feedback recorded: accurate." : "Feedback recorded: flagged for audit.");
    } catch (err) {
      onNotify?.(err.message || "Feedback failed.", "error");
    }
  };

  const renderExhibit = (ev, idx) => {
    const isHit = highlightedId && ev.citationId === highlightedId;
    return (
      <div
        key={`${ev.citationId || "s"}-${idx}-${ev.link}`}
        id={`ex-${item._id || "live"}-${ev.citationId || idx}`}
        className={`ev-card ${ev.approved === false ? "is-unapproved" : ev.cited ? "is-cited" : ""} ${
          isHit ? "is-highlighted" : ""
        }`}
      >
        <div className="ev-top">
          <div className="ev-tags">
            {ev.citationId && <span className="ev-code">{ev.citationId}</span>}
            {ev.tier && <span className={`ev-tier tier-${ev.tier}`}>T{ev.tier}</span>}
            {ev.approved === false ? (
              <span className="ev-status excluded">Excluded</span>
            ) : ev.cited ? (
              <span className="ev-status cited">Cited</span>
            ) : (
              <span className="ev-status reviewed">Reviewed</span>
            )}
          </div>
          {ev.date && <span className="mono" style={{ fontSize: "10px", color: "var(--ink-muted)" }}>{ev.date}</span>}
        </div>

        <a href={ev.link} target="_blank" rel="noreferrer" className="ev-title">
          <span>{ev.title || ev.publisherDomain || ev.domain || "Source Exhibit"}</span>
          <IconExternal size={13} />
        </a>

        <div className="ev-meta">
          <strong>{ev.publisherDomain || ev.domain}</strong>
          {ev.sourceType ? ` · ${ev.sourceType}` : ""}
          {ev.stance ? ` · ${ev.stance.toUpperCase()}` : ""}
        </div>

        {ev.snippet && <p className="ev-snippet">{ev.snippet}</p>}
        {ev.stanceNote && <p className="caveat-line" style={{ margin: 0 }}>{ev.stanceNote}</p>}

        {ev.retrievalScore !== null && ev.retrievalScore !== undefined && (
          <div className="ev-scores">
            <span>RRF <b>{ev.retrievalScore.toFixed(2)}</b></span>
            {ev.bm25Score !== null && ev.bm25Score !== undefined && <span>BM25 <b>{ev.bm25Score.toFixed(2)}</b></span>}
            {ev.semanticScore !== null && ev.semanticScore !== undefined && <span>VEC <b>{ev.semanticScore.toFixed(2)}</b></span>}
            {ev.recencyScore !== null && ev.recencyScore !== undefined && <span>AGE <b>{ev.recencyScore.toFixed(2)}</b></span>}
          </div>
        )}
      </div>
    );
  };

  return (
    <article className="dossier">
      {/* Top Filing Strip */}
      <div className="dossier-topbar">
        <div className="dossier-id-group">
          <span className="dossier-case-id">FILE #{caseId}</span>
          <span className="meta-tag">{(item.inputType || "text").toUpperCase()}</span>
          {item.pipeline?.cacheHit && item.pipeline.cacheHit !== "none" && (
            <span className="meta-tag cache">
              {item.pipeline.cacheHit === "semantic"
                ? `Semantic Hit ${Math.round((item.pipeline.cacheSimilarity || 0) * 100)}%`
                : "Exact Cache"}
            </span>
          )}
          {item.createdAt && (
            <span>
              {new Date(item.createdAt).toLocaleString([], {
                month: "short",
                day: "numeric",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>

        <div className="dossier-actions no-print">
          <button type="button" className="act-btn" onClick={handleCopy} title="Copy Markdown Brief">
            <IconCopy size={14} />
          </button>
          <button type="button" className="act-btn" onClick={handleDownload} title="Download JSON">
            <IconDownload size={14} />
          </button>
          <button type="button" className="act-btn" onClick={() => window.print()} title="Print Dossier">
            <IconPrinter size={14} />
          </button>
          {onDelete && item._id && (
            <button type="button" className="act-btn danger" onClick={() => onDelete(item._id)} title="Delete File">
              <IconTrash size={14} />
            </button>
          )}
        </div>
      </div>

      <div className="dossier-body">
        {/* Pull-Quote Claim + Rubber Stamp Verdict */}
        <div className="dossier-headline-row">
          <div className="claim-quote-wrap">
            <span className="quote-mark" aria-hidden="true">“</span>
            <div className="claim-eyebrow">
              {item.articleTitle ? `Article · ${item.articleTitle}` : "Submitted Statement Under Audit"}
            </div>
            <p className="claim-display">{item.claim}</p>
            {item.sourceUrl && (
              <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="claim-url">
                {item.sourceUrl} <IconExternal size={11} />
              </a>
            )}
          </div>

          <div className={`verdict-stamp ${meta.cls}`}>
            <StampIcon size={15} />
            <span>{meta.stamp}</span>
          </div>
        </div>

        {/* Optical Calibration Dials + Findings Prose */}
        <div className="dossier-hero-grid">
          <div className="dials-column">
            <OpticalDial
              value={item.credibilityScore ?? 0}
              label="Credibility"
              sublabel="Truth score"
              color={meta.color}
            />
            <OpticalDial
              value={item.confidenceScore ?? (item.result === "Unverified" ? 20 : 72)}
              label="Confidence"
              sublabel="Evidence weight"
              color="var(--prussian)"
            />
          </div>

          <div>
            <h4 className="eyebrow-label">Forensic Assessment</h4>
            {multiClaims ? (
              <p className="assessment-prose">
                Extracted and independently examined <strong>{multiClaims.length}</strong> check-worthy claims from this{" "}
                {item.inputType === "url" ? "news article" : "uploaded document"}.
              </p>
            ) : (
              <CitedProse text={item.explanation} onJump={handleJump} />
            )}

            {item.counterNarrative && (
              <div className="counter-note">
                <IconShield size={16} />
                <div>
                  <strong>What Verified Sources Establish</strong>
                  <p>{item.counterNarrative}</p>
                </div>
              </div>
            )}

            {item.limitations && (
              <p className="caveat-line">Note: {item.limitations}</p>
            )}
          </div>
        </div>

        {/* Dual-LLM Ensemble Consensus */}
        {item.consensus?.providers?.length > 0 && (
          <div className="consensus-strip">
            <div className="consensus-left">
              <IconCpu size={14} />
              <strong>Dual-LLM Arbitration</strong>
              <span className={`consensus-badge status-${item.consensus.status}`}>
                {item.consensus.status === "agreed"
                  ? "Unanimous"
                  : item.consensus.status === "arbitrated"
                  ? "Arbitrated"
                  : item.consensus.status === "conflict"
                  ? "Conflict"
                  : "Single Engine"}
              </span>
            </div>
            <div className="provider-row">
              {item.consensus.providers.map((p, i) => (
                <div key={i} className="provider-card">
                  <span>{p.name}</span>
                  <span className={`p-verdict v-${String(p.verdict || "").toLowerCase()}`}>{p.verdict}</span>
                  <span className="p-ms">{p.latencyMs}ms</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5-Factor Ledger + Stance & Rhetoric Audit */}
        {(item.scoreBreakdown || totalStance > 0) && (
          <div className="ledger-split">
            {item.scoreBreakdown && (
              <div className="ledger-box">
                <h4 className="eyebrow-label">5-Factor Calibration Ledger</h4>
                <div className="factor-stack">
                  {FACTORS.map(({ key, label }) => {
                    const val = item.scoreBreakdown[key] ?? 0;
                    return (
                      <div key={key}>
                        <div className="factor-head">
                          <span>{label}</span>
                          <strong>{val}/100</strong>
                        </div>
                        <div className="factor-rail">
                          <div
                            className="factor-bar"
                            style={{
                              width: `${Math.min(100, Math.max(0, val))}%`,
                              background:
                                val >= 75 ? "var(--pine)" : val >= 50 ? "var(--prussian)" : "var(--vermilion)",
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="ledger-box">
              <h4 className="eyebrow-label">Independent Publisher Stance</h4>
              {totalStance > 0 ? (
                <>
                  <div className="stance-meter">
                    {stance.supports > 0 && (
                      <div className="stance-seg supports" style={{ width: `${(stance.supports / totalStance) * 100}%` }} />
                    )}
                    {stance.neutral > 0 && (
                      <div className="stance-seg neutral" style={{ width: `${(stance.neutral / totalStance) * 100}%` }} />
                    )}
                    {stance.refutes > 0 && (
                      <div className="stance-seg refutes" style={{ width: `${(stance.refutes / totalStance) * 100}%` }} />
                    )}
                  </div>
                  <div className="stance-key">
                    <span><i className="swatch supports" />Supports: {stance.supports}</span>
                    <span><i className="swatch neutral" />Neutral: {stance.neutral}</span>
                    <span><i className="swatch refutes" />Refutes: {stance.refutes}</span>
                  </div>
                </>
              ) : (
                <p className="muted-sm">No stance breakdown logged for this legacy file.</p>
              )}

              <div className="rhetoric-section">
                <div className="rhetoric-top">
                  <span>Rhetoric Audit</span>
                  <span className={`risk-tag level-${item.riskLevel || "low"}`}>
                    {(item.riskLevel || "low").toUpperCase()} · {item.riskScore ?? 0}/100
                  </span>
                </div>
                {item.manipulationSignals?.length > 0 ? (
                  <div className="signal-stack">
                    {item.manipulationSignals.map((sig, i) => (
                      <div key={i} className={`signal-note sev-${sig.severity || "low"}`}>
                        <strong>{sig.label}</strong>
                        {sig.excerpt && <div><code>“{sig.excerpt}”</code></div>}
                        {sig.reason && <p>{sig.reason}</p>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted-sm">Neutral phrasing — no clickbait, false urgency, or conspiracy framing detected.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Atomic Sub-Claims */}
        {item.claimBreakdown?.length > 0 && !multiClaims && (
          <div>
            <h4 className="eyebrow-label">Atomic Sub-Claim Check</h4>
            <div className="subclaim-list">
              {item.claimBreakdown.map((sc, i) => (
                <div key={i} className="subclaim-item">
                  <span className={`sc-badge status-${sc.status}`}>{sc.status}</span>
                  <span>{sc.statement}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Multi-claim Expansion */}
        {multiClaims && (
          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            <h4 className="eyebrow-label">Extracted Claim Audit Log</h4>
            {multiClaims.map((sub, i) => {
              const sm = VERDICT_META[sub.result] || VERDICT_META.Unverified;
              return (
                <div key={i} className="multi-claim-card">
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
                    <span className="ev-code">CLAIM {i + 1}</span>
                    <span className={`verdict-stamp sm ${sm.cls}`}>{sub.result}</span>
                    <span className="mono muted-sm">{sub.credibilityScore ?? 0}/100</span>
                  </div>
                  <strong className="editorial" style={{ fontSize: "16px" }}>{sub.claim}</strong>
                  <p>{sub.explanation}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Evidence Exhibits */}
        {allEvidence.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            {citedApproved.length > 0 && (
              <div>
                <h4 className="eyebrow-label">Cited Exhibits — Verified Registry ({citedApproved.length})</h4>
                <div className="ev-grid">{citedApproved.map((ev, i) => renderExhibit(ev, i))}</div>
              </div>
            )}
            {uncitedApproved.length > 0 && (
              <div>
                <h4 className="eyebrow-label">Additional Approved Exhibits Reviewed ({uncitedApproved.length})</h4>
                <div className="ev-grid">{uncitedApproved.map((ev, i) => renderExhibit(ev, i))}</div>
              </div>
            )}
            {unapprovedCandidates.length > 0 && (
              <div>
                <h4 className="eyebrow-label">Unapproved Search Hits · Excluded From Stamp ({unapprovedCandidates.length})</h4>
                <div className="ev-grid">{unapprovedCandidates.map((ev, i) => renderExhibit(ev, i))}</div>
              </div>
            )}
          </div>
        )}

        {/* Expandable RAG Telemetry */}
        {item.pipeline && (
          <div className="telemetry-drawer no-print">
            <button type="button" className="telemetry-btn" onClick={() => setShowTelemetry((v) => !v)}>
              <span>
                <IconCpu size={13} />
                PIPELINE TRACE · {item.pipeline.version || "v2"} · {item.pipeline.latencyMs ?? 0}ms ·{" "}
                {item.pipeline.embeddingMode || "hybrid"}
              </span>
              <IconChevronDown size={15} className={showTelemetry ? "rot-180" : ""} />
            </button>
            {showTelemetry && (
              <div className="telemetry-inner">
                <div className="telemetry-grid">
                  <div><span>Scanned</span><strong>{item.pipeline.totalCandidatesScanned ?? 0}</strong></div>
                  <div><span>Approved</span><strong>{item.pipeline.approvedMatched ?? 0}</strong></div>
                  <div><span>Publishers</span><strong>{item.pipeline.distinctPublishers ?? 0}</strong></div>
                  <div><span>Cache</span><strong>{item.pipeline.cacheHit || "none"}</strong></div>
                </div>
                {item.pipeline.queriesRun?.length > 0 && (
                  <div className="query-pills">
                    <span className="eyebrow-label" style={{ margin: 0 }}>Queries Dispatched</span>
                    {item.pipeline.queriesRun.map((q, i) => (
                      <code key={i}>{q}</code>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Feedback Footer */}
        {item._id && (
          <div className="dossier-footer no-print">
            <span>Reviewer audit — was this stamp rigorously supported by evidence?</span>
            <div className="fb-group">
              <button
                type="button"
                className={`fb-btn ${voted === "helpful" ? "voted-yes" : ""}`}
                onClick={() => handleVote("helpful")}
                disabled={Boolean(voted)}
              >
                <IconThumbsUp size={12} /> Accurate ({feedbackCounts?.helpful ?? 0})
              </button>
              <button
                type="button"
                className={`fb-btn ${voted === "disputed" ? "voted-no" : ""}`}
                onClick={() => handleVote("disputed")}
                disabled={Boolean(voted)}
              >
                <IconFlag size={12} /> Dispute ({feedbackCounts?.disputed ?? 0})
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
