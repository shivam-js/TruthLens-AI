import { useState } from "react";
import {
  IconAlert,
  IconCheck,
  IconChevronDown,
  IconClock,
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
  Real: { color: "var(--emerald)", cls: "real", Icon: IconCheck, label: "Verified Real" },
  Fake: { color: "var(--crimson)", cls: "fake", Icon: IconX, label: "Likely Fake" },
  Misleading: { color: "var(--amber)", cls: "misleading", Icon: IconAlert, label: "Misleading" },
  Unverified: { color: "var(--slate)", cls: "unverified", Icon: IconHelp, label: "Unverified" },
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

const RadialGauge = ({ value = 0, label, color, sublabel }) => {
  const safeVal = Math.max(0, Math.min(100, Number(value) || 0));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeVal / 100) * circumference;

  return (
    <div className="radial-gauge">
      <div className="radial-svg-wrap">
        <svg viewBox="0 0 96 96" className="radial-svg">
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="var(--border-subtle)"
            strokeWidth="7"
          />
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform="rotate(-90 48 48)"
            className="radial-progress"
          />
        </svg>
        <div className="radial-value">
          <strong>{safeVal}</strong>
          <span>%</span>
        </div>
      </div>
      <div className="radial-labels">
        <span className="radial-title">{label}</span>
        {sublabel && <small className="radial-sub">{sublabel}</small>}
      </div>
    </div>
  );
};

const ExplanationWithCitations = ({ text = "", onJumpToSource }) => {
  const parts = String(text || "").split(/(\[S\d+\])/g);
  return (
    <p className="verdict-explanation">
      {parts.map((part, idx) => {
        const match = part.match(/^\[(S\d+)\]$/);
        if (!match) return <span key={idx}>{part}</span>;
        const id = match[1];
        return (
          <button
            key={idx}
            type="button"
            className="citation-chip"
            onClick={() => onJumpToSource?.(id)}
            title={`Jump to evidence source ${id}`}
          >
            {id}
          </button>
        );
      })}
    </p>
  );
};

const SCORE_LABELS = [
  { key: "authority", label: "Source Authority", desc: "Tier-weighted credibility of cited publishers" },
  { key: "stanceConsensus", label: "Stance Consensus", desc: "Cross-publisher agreement ratio" },
  { key: "retrievalGrounding", label: "Retrieval Grounding", desc: "Hybrid BM25 + semantic relevance" },
  { key: "ensembleAgreement", label: "Ensemble Agreement", desc: "Gemini + Groq verdict consensus" },
  { key: "temporalRecency", label: "Temporal Recency", desc: "Publication freshness vs claim date" },
];

const formatMarkdownReport = (item) => {
  const multi = parseMultiClaim(item.explanation);
  const lines = [
    `# TruthLens-AI Verification Report`,
    ``,
    `- **Verdict:** ${item.result || "Unverified"}`,
    `- **Credibility Score:** ${item.credibilityScore ?? 0}/100`,
    item.confidenceScore ? `- **Confidence:** ${item.confidenceScore}/100` : null,
    `- **Input Mode:** ${item.inputType || "text"}`,
    item.sourceUrl ? `- **Source URL:** ${item.sourceUrl}` : null,
    `- **Generated:** ${item.createdAt ? new Date(item.createdAt).toLocaleString() : new Date().toLocaleString()}`,
    ``,
    `## Claim / Content`,
    `> ${String(item.claim || "").replace(/\n/g, "\n> ")}`,
    ``,
    `## Assessment`,
    multi
      ? multi.map((c, i) => `### Claim ${i + 1}: ${c.result}\n${c.claim}\n\n${c.explanation}`).join("\n\n")
      : item.explanation || "",
    item.counterNarrative ? `\n## Verified Context\n${item.counterNarrative}` : null,
    item.evidence?.length
      ? `\n## Evidence Sources\n` +
        item.evidence
          .filter((e) => e.link)
          .map(
            (e) =>
              `- [${e.citationId || "SRC"}] [${e.title || e.domain}](${e.link}) — *${e.approved === false ? "Unapproved / Excluded" : e.sourceType || "Source"}*${e.cited ? " **(Cited)**" : ""}`
          )
          .join("\n")
      : null,
  ];
  return lines.filter((l) => l !== null).join("\n");
};

export default function VerdictReport({
  item,
  onDelete,
  onNotify,
  compact = false,
}) {
  const [showTelemetry, setShowTelemetry] = useState(false);
  const [highlightedId, setHighlightedId] = useState("");
  const [feedbackCounts, setFeedbackCounts] = useState(item?.feedback || { helpful: 0, disputed: 0 });
  const [voted, setVoted] = useState("");

  if (!item) return null;

  const meta = VERDICT_META[item.result] || VERDICT_META.Unverified;
  const VerdictIcon = meta.Icon;
  const multiClaims = parseMultiClaim(item.explanation);

  const evidence = Array.isArray(item.evidence) ? item.evidence : [];
  const legacySources =
    evidence.length === 0 && Array.isArray(item.sources)
      ? item.sources.map((link, idx) => ({
          citationId: `H${idx + 1}`,
          title: (() => {
            try {
              return new URL(link).hostname.replace(/^www\./, "");
            } catch {
              return `Source ${idx + 1}`;
            }
          })(),
          link,
          domain: "",
          sourceType: "Historical link (not rechecked)",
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
    const el = document.getElementById(`ev-${item._id || "active"}-${citationId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    setTimeout(() => setHighlightedId(""), 2200);
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(formatMarkdownReport(item));
      onNotify?.("Markdown fact-check brief copied to clipboard.");
    } catch {
      onNotify?.("Could not access clipboard.", "error");
    }
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(item, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `truthlens-report-${String(item._id || Date.now()).slice(-6)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.("Downloaded structured JSON report.");
  };

  const handleVote = async (rating) => {
    if (!item._id || voted) return;
    try {
      const updated = await submitFeedback(item._id, rating);
      setFeedbackCounts(updated);
      setVoted(rating);
      onNotify?.(
        rating === "helpful"
          ? "Thanks — marked as accurate for active-learning evaluation."
          : "Thanks — flagged for review."
      );
    } catch (err) {
      onNotify?.(err.message || "Could not submit feedback.", "error");
    }
  };

  const renderEvidenceCard = (ev, idx) => {
    const isHighlighted = highlightedId && ev.citationId === highlightedId;
    return (
      <div
        key={`${ev.citationId || "s"}-${idx}-${ev.link}`}
        id={`ev-${item._id || "active"}-${ev.citationId || idx}`}
        className={`evidence-card ${ev.approved === false ? "is-unapproved" : ev.cited ? "is-cited" : ""} ${
          isHighlighted ? "is-highlighted" : ""
        }`}
      >
        <div className="evidence-top">
          <div className="evidence-badges">
            {ev.citationId && <span className="ev-id">{ev.citationId}</span>}
            {ev.tier && <span className={`ev-tier tier-${ev.tier}`}>Tier {ev.tier}</span>}
            {ev.approved === false ? (
              <span className="ev-pill excluded">Excluded · Unapproved</span>
            ) : ev.cited ? (
              <span className="ev-pill cited">Cited in Verdict</span>
            ) : (
              <span className="ev-pill reviewed">Reviewed</span>
            )}
            {ev.stance && (
              <span className={`ev-stance stance-${ev.stance}`}>
                {ev.stance}
              </span>
            )}
          </div>
          {ev.date && <span className="ev-date">{ev.date}</span>}
        </div>

        <a
          href={ev.link}
          target="_blank"
          rel="noreferrer"
          className="evidence-title"
        >
          <span>{ev.title || ev.publisherDomain || ev.domain || "Evidence Source"}</span>
          <IconExternal size={14} />
        </a>

        <div className="evidence-meta">
          <span className="mono">{ev.publisherDomain || ev.domain}</span>
          {ev.sourceType && <span>· {ev.sourceType}</span>}
          {ev.region && ev.region !== "Unknown" && <span>· {ev.region}</span>}
        </div>

        {ev.snippet && <p className="evidence-snippet">{ev.snippet}</p>}
        {ev.stanceNote && <p className="evidence-note">Stance note: {ev.stanceNote}</p>}

        {(ev.retrievalScore !== null && ev.retrievalScore !== undefined) && (
          <div className="ev-rag-scores">
            <span title="Hybrid Retrieval Rank Score">RRF: <b>{ev.retrievalScore.toFixed(2)}</b></span>
            {ev.bm25Score !== null && ev.bm25Score !== undefined && (
              <span title="BM25 Lexical Match">BM25: <b>{ev.bm25Score.toFixed(2)}</b></span>
            )}
            {ev.semanticScore !== null && ev.semanticScore !== undefined && (
              <span title="Gemini Embedding Cosine Similarity">Vector: <b>{ev.semanticScore.toFixed(2)}</b></span>
            )}
            {ev.recencyScore !== null && ev.recencyScore !== undefined && (
              <span title="Temporal Recency Decay">Recency: <b>{ev.recencyScore.toFixed(2)}</b></span>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <article className={`verdict-report verdict-glow-${meta.cls}`}>
      {/* Header Row */}
      <div className="verdict-header">
        <div className="verdict-title-group">
          <div className={`verdict-badge ${meta.cls}`}>
            <VerdictIcon size={16} />
            <span>{meta.label}</span>
          </div>
          <span className="meta-pill">{(item.inputType || "text").toUpperCase()}</span>
          {item.pipeline?.cacheHit && item.pipeline.cacheHit !== "none" && (
            <span className="meta-pill cache">
              {item.pipeline.cacheHit === "semantic"
                ? `Semantic Cache (${Math.round((item.pipeline.cacheSimilarity || 0) * 100)}%)`
                : "Exact Cache Hit"}
            </span>
          )}
          {item.createdAt && (
            <span className="verdict-time">
              <IconClock size={13} />
              {new Date(item.createdAt).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          )}
        </div>

        <div className="verdict-actions no-print">
          <button type="button" className="icon-btn" onClick={handleCopyMarkdown} title="Copy Markdown Brief">
            <IconCopy size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={handleDownloadJson} title="Download JSON Report">
            <IconDownload size={15} />
          </button>
          <button type="button" className="icon-btn" onClick={() => window.print()} title="Print Report">
            <IconPrinter size={15} />
          </button>
          {onDelete && item._id && (
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => onDelete(item._id)}
              title="Delete Report"
            >
              <IconTrash size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Analyzed Claim */}
      <div className="claim-banner">
        <span className="claim-label">
          {item.articleTitle ? `Article · ${item.articleTitle}` : "Analyzed Claim"}
        </span>
        <p className="claim-text">{item.claim}</p>
        {item.sourceUrl && (
          <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="source-url-link">
            {item.sourceUrl} <IconExternal size={12} />
          </a>
        )}
      </div>

      {/* Core Metrics & Verdict Grid */}
      <div className="verdict-hero-grid">
        <div className="gauges-panel">
          <RadialGauge
            value={item.credibilityScore ?? 0}
            label="Credibility"
            sublabel="Claim truthfulness"
            color={meta.color}
          />
          <RadialGauge
            value={item.confidenceScore ?? (item.result === "Unverified" ? 20 : 72)}
            label="Confidence"
            sublabel="Evidence strength"
            color="var(--indigo)"
          />
        </div>

        <div className="assessment-panel">
          <h4>Evidence-Grounded Assessment</h4>
          {multiClaims ? (
            <div className="multi-claim-summary">
              <p className="verdict-explanation">
                Analyzed <strong>{multiClaims.length}</strong> check-worthy claims extracted from this{" "}
                {item.inputType === "url" ? "article" : "document"}. See each claim verdict below.
              </p>
            </div>
          ) : (
            <ExplanationWithCitations text={item.explanation} onJumpToSource={handleJump} />
          )}

          {item.counterNarrative && (
            <div className="callout-box info">
              <IconShield size={16} />
              <div>
                <strong>What verified sources report</strong>
                <p>{item.counterNarrative}</p>
              </div>
            </div>
          )}

          {item.limitations && (
            <p className="limitations-note">
              <strong>Limitations:</strong> {item.limitations}
            </p>
          )}
        </div>
      </div>

      {/* Dual-LLM Ensemble Consensus Strip */}
      {item.consensus?.providers?.length > 0 && (
        <div className="consensus-strip">
          <div className="consensus-left">
            <IconCpu size={15} />
            <span className="consensus-title">Dual-LLM Ensemble</span>
            <span className={`consensus-pill status-${item.consensus.status}`}>
              {item.consensus.status === "agreed"
                ? "Unanimous Agreement"
                : item.consensus.status === "arbitrated"
                ? "Arbitrated Consensus"
                : item.consensus.status === "conflict"
                ? "Provider Conflict"
                : "Single Provider Fallback"}
            </span>
          </div>
          <div className="provider-chips">
            {item.consensus.providers.map((p, idx) => (
              <div key={idx} className={`provider-chip ${p.status}`}>
                <span className="p-name">{p.name}</span>
                <span className={`p-verdict v-${String(p.verdict || "").toLowerCase()}`}>
                  {p.verdict}
                </span>
                <span className="p-latency mono">{p.latencyMs}ms</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Stance Bar + 5-Factor Score Breakdown */}
      {(item.scoreBreakdown || totalStance > 0) && (
        <div className="analytics-split">
          {item.scoreBreakdown && (
            <div className="sub-card">
              <h4>5-Factor Calibration Breakdown</h4>
              <div className="factor-list">
                {SCORE_LABELS.map(({ key, label, desc }) => {
                  const val = item.scoreBreakdown[key] ?? 0;
                  return (
                    <div key={key} className="factor-row" title={desc}>
                      <div className="factor-meta">
                        <span>{label}</span>
                        <strong className="mono">{val}/100</strong>
                      </div>
                      <div className="factor-track">
                        <div
                          className="factor-fill"
                          style={{
                            width: `${Math.min(100, Math.max(0, val))}%`,
                            background:
                              val >= 75 ? "var(--emerald)" : val >= 50 ? "var(--indigo)" : "var(--amber)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sub-card">
            <h4>Independent Source Stance</h4>
            {totalStance > 0 ? (
              <>
                <div className="stance-bar">
                  {stance.supports > 0 && (
                    <div
                      className="stance-seg supports"
                      style={{ width: `${(stance.supports / totalStance) * 100}%` }}
                      title={`Supports: ${stance.supports}`}
                    />
                  )}
                  {stance.neutral > 0 && (
                    <div
                      className="stance-seg neutral"
                      style={{ width: `${(stance.neutral / totalStance) * 100}%` }}
                      title={`Neutral: ${stance.neutral}`}
                    />
                  )}
                  {stance.refutes > 0 && (
                    <div
                      className="stance-seg refutes"
                      style={{ width: `${(stance.refutes / totalStance) * 100}%` }}
                      title={`Refutes: ${stance.refutes}`}
                    />
                  )}
                </div>
                <div className="stance-legend">
                  <span><i className="dot supports" /> Supports: <b>{stance.supports}</b></span>
                  <span><i className="dot neutral" /> Neutral: <b>{stance.neutral}</b></span>
                  <span><i className="dot refutes" /> Refutes: <b>{stance.refutes}</b></span>
                </div>
              </>
            ) : (
              <p className="muted-sm">No stance tallies recorded for this legacy report.</p>
            )}

            {/* Manipulation Risk Summary inside right card */}
            <div className="risk-summary">
              <div className="risk-header">
                <span>Rhetoric / Manipulation Risk</span>
                <span className={`risk-badge level-${item.riskLevel || "low"}`}>
                  {(item.riskLevel || "low").toUpperCase()} · {item.riskScore ?? 0}/100
                </span>
              </div>
              {item.manipulationSignals?.length > 0 ? (
                <div className="signal-list">
                  {item.manipulationSignals.map((sig, i) => (
                    <div key={i} className={`signal-item sev-${sig.severity || "low"}`}>
                      <div className="signal-top">
                        <strong>{sig.label}</strong>
                        <span>{sig.severity}</span>
                      </div>
                      {sig.excerpt && <code className="signal-excerpt">"{sig.excerpt}"</code>}
                      {sig.reason && <p>{sig.reason}</p>}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="muted-sm">No sensationalism, false urgency, or conspiracy framing detected.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Atomic Claim Breakdown */}
      {item.claimBreakdown?.length > 0 && !multiClaims && (
        <div className="sub-card">
          <h4>Atomic Sub-Claim Verification</h4>
          <div className="subclaim-grid">
            {item.claimBreakdown.map((sc, i) => (
              <div key={i} className="subclaim-row">
                <span className={`subclaim-pill status-${sc.status}`}>{sc.status}</span>
                <span>{sc.statement}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Multi-claim expansion for PDF/DOCX/URL reports */}
      {multiClaims && (
        <div className="multi-claims-list">
          {multiClaims.map((sub, i) => {
            const subMeta = VERDICT_META[sub.result] || VERDICT_META.Unverified;
            return (
              <div key={i} className="sub-card multi-item">
                <div className="multi-item-head">
                  <span className="ev-id">Claim {i + 1}</span>
                  <span className={`verdict-badge sm ${subMeta.cls}`}>{sub.result}</span>
                  <span className="mono muted-sm">{sub.credibilityScore ?? 0}/100</span>
                </div>
                <p className="multi-statement">{sub.claim}</p>
                <p className="muted-sm">{sub.explanation}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* Evidence Sources */}
      {!compact && allEvidence.length > 0 && (
        <div className="evidence-section">
          {citedApproved.length > 0 && (
            <div>
              <h4 className="section-heading">
                Approved & Cited Evidence ({citedApproved.length})
              </h4>
              <div className="evidence-grid">
                {citedApproved.map((ev, i) => renderEvidenceCard(ev, i))}
              </div>
            </div>
          )}

          {uncitedApproved.length > 0 && (
            <div style={{ marginTop: "18px" }}>
              <h4 className="section-heading muted">
                Additional Approved Sources Reviewed ({uncitedApproved.length})
              </h4>
              <div className="evidence-grid">
                {uncitedApproved.map((ev, i) => renderEvidenceCard(ev, i))}
              </div>
            </div>
          )}

          {unapprovedCandidates.length > 0 && (
            <div style={{ marginTop: "18px" }}>
              <h4 className="section-heading muted">
                Unapproved Search Candidates · Excluded From Verdict ({unapprovedCandidates.length})
              </h4>
              <div className="evidence-grid">
                {unapprovedCandidates.map((ev, i) => renderEvidenceCard(ev, i))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expandable RAG Pipeline Telemetry */}
      {item.pipeline && (
        <div className="telemetry-box no-print">
          <button
            type="button"
            className="telemetry-toggle"
            onClick={() => setShowTelemetry((v) => !v)}
          >
            <span>
              <IconCpu size={14} /> RAG Pipeline Telemetry ·{" "}
              <span className="mono">{item.pipeline.version || "v2"}</span> ·{" "}
              <span className="mono">{item.pipeline.latencyMs ?? 0}ms</span> ·{" "}
              <span className="mono">{item.pipeline.embeddingMode || "hybrid"}</span>
            </span>
            <IconChevronDown size={16} className={showTelemetry ? "rot-180" : ""} />
          </button>
          {showTelemetry && (
            <div className="telemetry-body">
              <div className="telemetry-stats">
                <div><span>Candidates Scanned</span><strong className="mono">{item.pipeline.totalCandidatesScanned ?? 0}</strong></div>
                <div><span>Approved Matched</span><strong className="mono">{item.pipeline.approvedMatched ?? 0}</strong></div>
                <div><span>Distinct Publishers</span><strong className="mono">{item.pipeline.distinctPublishers ?? 0}</strong></div>
                <div><span>Cache Mode</span><strong className="mono">{item.pipeline.cacheHit || "none"}</strong></div>
              </div>
              {item.pipeline.queriesRun?.length > 0 && (
                <div className="queries-list">
                  <span className="queries-label">Multi-Angle Queries Executed:</span>
                  {item.pipeline.queriesRun.map((q, i) => (
                    <code key={i} className="query-pill">{q}</code>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Reviewer Feedback Footer */}
      {item._id && (
        <div className="feedback-bar no-print">
          <span className="muted-sm">Help calibrate TruthLens-AI — was this verdict well-supported?</span>
          <div className="feedback-btns">
            <button
              type="button"
              className={`fb-btn ${voted === "helpful" ? "active-yes" : ""}`}
              onClick={() => handleVote("helpful")}
              disabled={Boolean(voted)}
            >
              <IconThumbsUp size={13} /> Accurate ({feedbackCounts?.helpful ?? 0})
            </button>
            <button
              type="button"
              className={`fb-btn ${voted === "disputed" ? "active-no" : ""}`}
              onClick={() => handleVote("disputed")}
              disabled={Boolean(voted)}
            >
              <IconFlag size={13} /> Dispute ({feedbackCounts?.disputed ?? 0})
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
