import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  analyzeClaimStream,
  analyzeDocument,
  analyzeImage,
  analyzeUrl,
  checkHealth,
  deleteClaim,
  fetchHistory,
} from "./lib/api.js";
import VerdictReport from "./components/VerdictReport.jsx";
import AnalyticsView from "./components/AnalyticsView.jsx";
import ArchitectureView from "./components/ArchitectureView.jsx";
import {
  IconActivity,
  IconBarChart,
  IconCheck,
  IconFileText,
  IconGlobe,
  IconHistory,
  IconImage,
  IconLayers,
  IconMoon,
  IconSearch,
  IconSparkles,
  IconSun,
  IconTrash,
  IconUpload,
  IconX,
} from "./components/Icons.jsx";

const SAMPLE_CASES = [
  {
    id: "CASE 01",
    category: "Science",
    text: "ISRO successfully landed Chandrayaan-3 near the lunar south pole in August 2023.",
  },
  {
    id: "CASE 02",
    category: "Health Hoax",
    text: "SHOCKING!! Drinking bleach or hot lemon water with baking soda completely cures viral infections — share before deleted!",
  },
  {
    id: "CASE 03",
    category: "Conspiracy",
    text: "5G mobile towers directly cause COVID-19 and weaken human oxygen absorption.",
  },
  {
    id: "CASE 04",
    category: "Hindi Wire",
    text: "सावधान! RBI ने 500 रुपये के पुराने नोट कल से पूरी तरह बंद करने की घोषणा की है, तुरंत फॉरवर्ड करें!",
  },
];

const PIPELINE_STAGES = [
  { id: "normalizing", label: "Normalize & Rhetoric" },
  { id: "checking_memory", label: "Semantic Memory" },
  { id: "decomposing", label: "Multi-Angle Queries" },
  { id: "retrieving", label: "Source Retrieval" },
  { id: "reranking", label: "BM25 + Vector RRF" },
  { id: "verifying", label: "Dual-LLM Ensemble" },
  { id: "scoring", label: "5-Factor Calibration" },
];

const STAGE_INDEX = Object.fromEntries(PIPELINE_STAGES.map((s, i) => [s.id, i]));

const WIRE_ITEMS = [
  "HYBRID BM25 + GEMINI VECTOR RAG",
  "2-PUBLISHER CORROBORATION MANDATED",
  "DUAL-LLM ENSEMBLE ARBITRATION",
  "BILINGUAL ENGLISH + HINDI OCR",
  "SSRF-GUARDED ARTICLE INGESTION",
  "58+ TIER-1 & TIER-2 SOURCES",
  "ZERO FABRICATED CITATIONS POLICY",
];

const ApertureMark = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="16" cy="16" r="11" />
    <circle cx="16" cy="16" r="4.5" stroke="#C8412B" strokeWidth="2.2" />
    <line x1="16" y1="2" x2="16" y2="6.5" />
    <line x1="16" y1="25.5" x2="16" y2="30" />
    <line x1="2" y1="16" x2="6.5" y2="16" />
    <line x1="25.5" y1="16" x2="30" y2="16" />
  </svg>
);

const ReticleScanner = () => (
  <svg viewBox="0 0 60 60" className="reticle-svg" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <circle cx="30" cy="30" r="24" strokeDasharray="6 4" />
    <circle cx="30" cy="30" r="14" strokeWidth="2" />
    <circle cx="30" cy="30" r="3" fill="currentColor" />
    <line x1="30" y1="2" x2="30" y2="10" strokeWidth="2" />
    <line x1="30" y1="50" x2="30" y2="58" strokeWidth="2" />
    <line x1="2" y1="30" x2="10" y2="30" strokeWidth="2" />
    <line x1="50" y1="30" x2="58" y2="30" strokeWidth="2" />
  </svg>
);

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("tl_theme_v3") || "light");
  const [activeTab, setActiveTab] = useState("verify");
  const [inputMode, setInputMode] = useState("text");

  const [claimText, setClaimText] = useState("");
  const [articleUrl, setArticleUrl] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [docFile, setDocFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [bypassCache, setBypassCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeStage, setActiveStage] = useState("");
  const [stageMessage, setStageMessage] = useState("");
  const [activeReport, setActiveReport] = useState(null);
  const [extractedPreview, setExtractedPreview] = useState("");

  const [history, setHistory] = useState([]);
  const [historySearch, setHistorySearch] = useState("");
  const [verdictFilter, setVerdictFilter] = useState("All");
  const [sortBy, setSortBy] = useState("newest");
  const [archiveLayout, setArchiveLayout] = useState("cards");
  const [modalReport, setModalReport] = useState(null);

  const [apiHealth, setApiHealth] = useState({ status: "checking", data: null });
  const [toast, setToast] = useState(null);

  const fileInputRef = useRef(null);
  const imgInputRef = useRef(null);

  const notify = useCallback((message, type = "info") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("tl_theme_v3", theme);
  }, [theme]);

  useEffect(() => {
    const controller = new AbortController();
    checkHealth(controller.signal)
      .then((data) => setApiHealth({ status: "online", data }))
      .catch(() => setApiHealth({ status: "offline", data: null }));

    fetchHistory({ signal: controller.signal })
      .then((items) => setHistory(items || []))
      .catch((err) => {
        if (err.name !== "AbortError") {
          console.warn("History load warning:", err.message);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!imagePreview) return undefined;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const selectImageFile = (file) => {
    setImageFile(file || null);
    setImagePreview(file ? URL.createObjectURL(file) : "");
  };

  const refreshHistory = async () => {
    try {
      const items = await fetchHistory();
      setHistory(items || []);
    } catch (err) {
      console.warn("Failed refreshing history:", err.message);
    }
  };

  const handleVerify = async (e) => {
    e?.preventDefault();
    if (loading) return;

    setExtractedPreview("");
    setActiveStage("normalizing");
    setStageMessage("Calibrating optical lens & initiating verification desk...");

    try {
      setLoading(true);

      if (inputMode === "text") {
        const trimmed = claimText.trim();
        if (trimmed.length < 6) {
          notify("Enter a claim of at least 6 characters.", "error");
          return;
        }

        const report = await analyzeClaimStream(trimmed, {
          bypassCache,
          onProgress: (prog) => {
            if (prog.stage) {
              setActiveStage(prog.stage === "arbitrating" ? "verifying" : prog.stage);
            }
            if (prog.message) setStageMessage(prog.message);
          },
        });

        setActiveReport(report);
        notify(`Dossier stamped: ${report.result.toUpperCase()} (${report.credibilityScore}/100)`);
        await refreshHistory();
      } else if (inputMode === "url") {
        const trimmed = articleUrl.trim();
        if (!trimmed) {
          notify("Paste an article URL to inspect.", "error");
          return;
        }
        setActiveStage("retrieving");
        setStageMessage("Fetching article via SSRF-guarded wire & isolating check-worthy claims...");
        const res = await analyzeUrl(trimmed);
        setActiveReport(res.data);
        notify(`Audited ${res.article?.claimsExtracted || 1} claims from article.`);
        await refreshHistory();
      } else if (inputMode === "image") {
        if (!imageFile) {
          notify("Attach a screenshot or image first.", "error");
          return;
        }
        setActiveStage("normalizing");
        setStageMessage("Running bilingual EN + HI OCR scan & cross-checking extracted text...");
        const res = await analyzeImage(imageFile);
        setExtractedPreview(res.extractedText || "");
        setActiveReport(res.data);
        notify("OCR transcript verified & filed.");
        await refreshHistory();
      } else if (inputMode === "file") {
        if (!docFile) {
          notify("Attach a PDF or DOCX dossier first.", "error");
          return;
        }
        setActiveStage("decomposing");
        setStageMessage("Parsing document, ranking check-worthy assertions & verifying in parallel...");
        const res = await analyzeDocument(docFile);
        setExtractedPreview(res.extractedText || "");
        setActiveReport(res.data);
        notify(`Document audited (${res.claimsAnalyzed || 1} claims).`);
        await refreshHistory();
      }
    } catch (err) {
      notify(err.message || "Verification failed. Check API status.", "error");
    } finally {
      setLoading(false);
      setActiveStage("");
      setStageMessage("");
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteClaim(id);
      setHistory((prev) => prev.filter((item) => item._id !== id));
      if (activeReport?._id === id) setActiveReport(null);
      if (modalReport?._id === id) setModalReport(null);
      notify("Case file removed from archive.");
    } catch (err) {
      notify(err.message || "Delete failed.", "error");
    }
  };

  const handleDrop = (e, mode) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer?.files?.[0];
    if (!dropped) return;
    if (mode === "image") selectImageFile(dropped);
    if (mode === "file") setDocFile(dropped);
  };

  const filteredHistory = useMemo(() => {
    const list = history.filter((item) => {
      if (verdictFilter !== "All" && item.result !== verdictFilter) return false;
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase();
        return (
          String(item.claim || "").toLowerCase().includes(q) ||
          String(item.explanation || "").toLowerCase().includes(q) ||
          String(item.articleTitle || "").toLowerCase().includes(q)
        );
      }
      return true;
    });

    const sorted = [...list];
    if (sortBy === "highest") {
      sorted.sort((a, b) => (b.credibilityScore || 0) - (a.credibilityScore || 0));
    } else if (sortBy === "lowest") {
      sorted.sort((a, b) => (a.credibilityScore || 0) - (b.credibilityScore || 0));
    } else {
      sorted.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    }
    return sorted;
  }, [history, verdictFilter, historySearch, sortBy]);

  const currentStageIdx = STAGE_INDEX[activeStage] ?? -1;
  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <div className="press-shell">
      <div className="paper-grain" aria-hidden="true" />
      <div className="desk-grid" aria-hidden="true" />

      {/* Top Live Wire Ticker */}
      <div className="wire-bar no-print" aria-label="Verification engine ticker">
        <div className="wire-track">
          {[0, 1].map((dup) => (
            <div key={dup} className="wire-chunk">
              <span>
                <i className="wire-dot" />
                TRUTHLENS WIRE
              </span>
              {WIRE_ITEMS.map((item) => (
                <span key={`${dup}-${item}`}>
                  <span className="sep">✦</span> {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Editorial Masthead */}
      <header className="masthead no-print">
        <div className="masthead-inner">
          <div className="brand-lockup" onClick={() => setActiveTab("verify")} role="button" tabIndex={0}>
            <div className="aperture-logo">
              <ApertureMark size={24} />
            </div>
            <div>
              <div className="brand-wordmark">
                TruthLens<em>.ai</em>
              </div>
              <div className="brand-edition">Forensic Verification Desk · Vol II</div>
            </div>
          </div>

          <nav className="desk-nav" aria-label="Primary sections">
            {[
              { id: "verify", label: "Press Desk", Icon: IconSparkles },
              { id: "history", label: `Case Archive (${history.length})`, Icon: IconHistory },
              { id: "analytics", label: "Observatory", Icon: IconBarChart },
              { id: "arch", label: "Blueprint", Icon: IconLayers },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`desk-tab ${activeTab === id ? "active" : ""}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="masthead-right">
            <div
              className={`status-tag ${apiHealth.status}`}
              title={
                apiHealth.status === "online"
                  ? `API v${apiHealth.data?.version || "2.0"} · DB: ${apiHealth.data?.database || "ok"}`
                  : "Backend offline or cold-starting on Render"
              }
            >
              <span className="status-led" />
              <span>{apiHealth.status === "online" ? "Wire Live" : apiHealth.status === "checking" ? "Syncing" : "Offline"}</span>
            </div>

            <button
              type="button"
              className="theme-switch"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label="Switch editorial theme"
            >
              {theme === "light" ? <IconMoon size={13} /> : <IconSun size={13} />}
              <span>{theme === "light" ? "Darkroom" : "Newsroom"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="desk-main">
        {/* ================= PRESS DESK (VERIFY STUDIO) ================= */}
        {activeTab === "verify" && (
          <div className="broadsheet-grid">
            {/* LEFT EDITORIAL RAIL */}
            <aside className="editorial-rail no-print">
              <div className="issue-meta">
                <span className="tag">● EDITION II</span>
                <span>{todayLabel}</span>
              </div>

              <h1 className="rail-headline">
                Separate <em>verified</em> signal from viral noise.
              </h1>

              <p className="rail-deck">
                An independent forensic desk that cross-examines headlines, URLs, bilingual screenshots, and reports against official agencies and IFCN fact-checkers.
              </p>

              <div className="rail-metrics">
                <div>
                  <strong>{apiHealth.data?.trustedRegistryCount || 58}</strong>
                  <span>Sources</span>
                </div>
                <div>
                  <strong>2+</strong>
                  <span>Corroboration</span>
                </div>
                <div>
                  <strong>{history.length}</strong>
                  <span>Filed Cases</span>
                </div>
              </div>

              <div>
                <div className="cases-heading">Pinned Sample Dossiers — Click to Load</div>
                <div className="case-stack">
                  {SAMPLE_CASES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="case-card"
                      onClick={() => {
                        setInputMode("text");
                        setClaimText(c.text);
                      }}
                    >
                      <div className="case-card-top">
                        <span>{c.id}</span>
                        <span>{c.category}</span>
                      </div>
                      <p>{c.text}</p>
                    </button>
                  ))}
                </div>
              </div>
            </aside>

            {/* RIGHT VERIFICATION CONSOLE + RESULT */}
            <section className="console-column">
              <form
                className={`console-frame no-print ${loading ? "is-scanning" : ""}`}
                onSubmit={handleVerify}
              >
                <div className="console-header">
                  <div className="folder-tabs">
                    {[
                      { id: "text", label: "Text Claim", Icon: IconSparkles },
                      { id: "url", label: "URL Wire", Icon: IconGlobe },
                      { id: "image", label: "OCR Scan", Icon: IconImage },
                      { id: "file", label: "Doc Dossier", Icon: IconFileText },
                    ].map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        className={`folder-tab ${inputMode === id ? "active" : ""}`}
                        onClick={() => setInputMode(id)}
                      >
                        <Icon size={13} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="console-code">DESK / 01</div>
                </div>

                {inputMode === "text" && (
                  <div className="console-body">
                    <textarea
                      value={claimText}
                      onChange={(e) => setClaimText(e.target.value)}
                      placeholder="Enter or paste a headline, social forward, or statement in English or Hindi…"
                      rows={5}
                      maxLength={4000}
                    />
                    <p className="helper-caption">
                      Every verdict requires exact HTTPS citations from at least two distinct approved publishers. Otherwise the desk issues an honest <strong>Unverified</strong> stamp.
                    </p>
                  </div>
                )}

                {inputMode === "url" && (
                  <div className="console-body">
                    <div className="wire-url-input">
                      <IconGlobe size={16} />
                      <input
                        type="url"
                        value={articleUrl}
                        onChange={(e) => setArticleUrl(e.target.value)}
                        placeholder="https://www.reuters.com/world/..."
                      />
                    </div>
                    <p className="helper-caption">
                      SSRF-protected article fetcher strips navigation/scripts, reads publish metadata, and verifies top check-worthy claims.
                    </p>
                  </div>
                )}

                {inputMode === "image" && (
                  <div className="console-body">
                    <div
                      className={`evidence-drop ${dragActive ? "drag-over" : ""}`}
                      onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => handleDrop(e, "image")}
                      onClick={() => imgInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                    >
                      <input
                        ref={imgInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/bmp"
                        hidden
                        onChange={(e) => selectImageFile(e.target.files?.[0] || null)}
                      />
                      {imagePreview ? (
                        <div className="drop-preview">
                          <img src={imagePreview} alt="Attached screenshot" className="drop-thumb" />
                          <div>
                            <strong>{imageFile?.name}</strong>
                            <p className="muted-sm">
                              {Math.round((imageFile?.size || 0) / 1024)} KB · Click to swap evidence image
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                          <IconUpload size={26} />
                          <strong>Attach screenshot for bilingual OCR scan</strong>
                          <small className="muted-sm">English + Hindi Tesseract · PNG, JPG, WEBP up to 8MB</small>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {inputMode === "file" && (
                  <div className="console-body">
                    <div
                      className={`evidence-drop ${dragActive ? "drag-over" : ""}`}
                      onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={(e) => handleDrop(e, "file")}
                      onClick={() => fileInputRef.current?.click()}
                      role="button"
                      tabIndex={0}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        hidden
                        onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                      />
                      {docFile ? (
                        <div className="drop-preview">
                          <IconFileText size={28} />
                          <div>
                            <strong>{docFile.name}</strong>
                            <p className="muted-sm">
                              {Math.round(docFile.size / 1024)} KB · Ready for multi-claim extraction
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                          <IconUpload size={26} />
                          <strong>Drop PDF or DOCX report onto the desk</strong>
                          <small className="muted-sm">Extracts & verifies up to 5 check-worthy assertions (max 12MB)</small>
                        </>
                      )}
                    </div>
                  </div>
                )}

                <div className="console-footer">
                  <div className="console-meta">
                    {inputMode === "text" && (
                      <label className="cache-check">
                        <input
                          type="checkbox"
                          checked={bypassCache}
                          onChange={(e) => setBypassCache(e.target.checked)}
                        />
                        <span>Force live wire (skip cache)</span>
                      </label>
                    )}
                    <span>
                      {inputMode === "text"
                        ? `${claimText.length} / 4000 CHARS`
                        : "AUTO-CLEANUP · NO RETAINED UPLOADS"}
                    </span>
                  </div>

                  <button type="submit" className="stamp-btn" disabled={loading}>
                    {loading ? (
                      <>
                        <span className="reticle-mini" />
                        <span>Inspecting…</span>
                      </>
                    ) : (
                      <>
                        <IconActivity size={14} />
                        <span>Verify Claim →</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Optical Scanner Stepper */}
              {loading && (
                <div className="scanner-panel no-print">
                  <div className="scanner-head">
                    <ReticleScanner />
                    <div>
                      <span className="scanner-eyebrow">Active Forensic Pipeline</span>
                      <strong>{stageMessage || "Executing Hybrid-RAG verification…"}</strong>
                    </div>
                  </div>
                  <div className="scanner-track">
                    {PIPELINE_STAGES.map((stage, idx) => {
                      const done = currentStageIdx > idx;
                      const active = currentStageIdx === idx;
                      return (
                        <div key={stage.id} className={`scan-cell ${done ? "done" : active ? "active" : ""}`}>
                          <span className="scan-num">
                            {done ? <IconCheck size={11} /> : `0${idx + 1}`}
                          </span>
                          <span className="scan-label">{stage.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* OCR / Document Extract Strip */}
              {extractedPreview && !loading && (
                <div className="extracted-strip no-print">
                  <strong>Extracted Transcript Preview</strong>
                  {extractedPreview.slice(0, 750)}{extractedPreview.length > 750 ? "…" : ""}
                </div>
              )}

              {/* Active Verdict Dossier */}
              {activeReport && !loading && (
                <VerdictReport item={activeReport} onDelete={handleDelete} onNotify={notify} />
              )}

              {/* Recent Filed Cases */}
              {!activeReport && !loading && history.length > 0 && (
                <div className="no-print">
                  <div className="section-bar">
                    <h3>Recently Filed Dossiers</h3>
                    <button type="button" className="text-link" onClick={() => setActiveTab("history")}>
                      Open Full Archive →
                    </button>
                  </div>
                  <div className="ledger-grid">
                    {history.slice(0, 4).map((item) => (
                      <div
                        key={item._id}
                        className="dossier-mini"
                        onClick={() => setModalReport(item)}
                        role="button"
                        tabIndex={0}
                      >
                        <div className="mini-top">
                          <span className={`verdict-stamp sm ${String(item.result || "unverified").toLowerCase()}`}>
                            {item.result || "Unverified"}
                          </span>
                          <span className="mono" style={{ fontSize: "12px", fontWeight: 700 }}>
                            {item.credibilityScore ?? 0}/100
                          </span>
                        </div>
                        <p className="mini-claim">{item.articleTitle || item.claim}</p>
                        <div className="mini-foot">
                          <span>{(item.inputType || "text").toUpperCase()}</span>
                          <span>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ================= CASE ARCHIVE ================= */}
        {activeTab === "history" && (
          <div>
            <div className="page-head">
              <div>
                <h2>Case <em>Archive</em></h2>
                <p>Searchable ledger of every MongoDB-persisted verification dossier.</p>
              </div>
              <div className="filter-strip">
                <button
                  type="button"
                  className={`filter-chip ${archiveLayout === "cards" ? "active" : ""}`}
                  onClick={() => setArchiveLayout("cards")}
                >
                  Cards
                </button>
                <button
                  type="button"
                  className={`filter-chip ${archiveLayout === "table" ? "active" : ""}`}
                  onClick={() => setArchiveLayout("table")}
                >
                  Ledger Table
                </button>
              </div>
            </div>

            <div className="toolbar-bar">
              <div className="search-field">
                <IconSearch size={15} />
                <input
                  type="text"
                  placeholder="Search claim text, headline, or verdict notes..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>
              <div className="filter-strip">
                {["All", "Real", "Fake", "Misleading", "Unverified"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`filter-chip ${verdictFilter === v ? "active" : ""}`}
                    onClick={() => setVerdictFilter(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <select
                className="select-box"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort archive"
              >
                <option value="newest">Newest Filed</option>
                <option value="highest">Highest Credibility</option>
                <option value="lowest">Lowest Credibility</option>
              </select>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="empty-sheet">
                <IconHistory size={30} />
                <p>No case files match those filters.</p>
              </div>
            ) : archiveLayout === "table" ? (
              <div className="archive-table-wrap">
                <table className="archive-table">
                  <thead>
                    <tr>
                      <th>Stamp</th>
                      <th>Claim / Headline</th>
                      <th>Mode</th>
                      <th>Score</th>
                      <th>Filed</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.map((item) => (
                      <tr key={item._id} onClick={() => setModalReport(item)}>
                        <td>
                          <span className={`verdict-stamp sm ${String(item.result || "unverified").toLowerCase()}`}>
                            {item.result || "Unverified"}
                          </span>
                        </td>
                        <td className="editorial" style={{ maxWidth: "460px" }}>
                          {item.articleTitle || String(item.claim || "").slice(0, 120)}
                        </td>
                        <td className="mono" style={{ fontSize: "11px" }}>
                          {(item.inputType || "text").toUpperCase()}
                        </td>
                        <td className="mono" style={{ fontWeight: 700 }}>
                          {item.credibilityScore ?? 0}/100
                        </td>
                        <td className="mono" style={{ fontSize: "11px", color: "var(--ink-muted)" }}>
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="mini-del"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(item._id);
                            }}
                            title="Delete"
                          >
                            <IconTrash size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ledger-grid">
                {filteredHistory.map((item) => (
                  <div
                    key={item._id}
                    className="dossier-mini"
                    onClick={() => setModalReport(item)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="mini-top">
                      <span className={`verdict-stamp sm ${String(item.result || "unverified").toLowerCase()}`}>
                        {item.result || "Unverified"}
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <span className="mono" style={{ fontSize: "12px", fontWeight: 700 }}>
                          {item.credibilityScore ?? 0}/100
                        </span>
                        <button
                          type="button"
                          className="mini-del"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(item._id);
                          }}
                          title="Delete"
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    </div>
                    <p className="mini-claim">{item.articleTitle || item.claim}</p>
                    <div className="mini-foot">
                      <span>{(item.inputType || "text").toUpperCase()}</span>
                      <span>{item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= OBSERVATORY ================= */}
        {activeTab === "analytics" && <AnalyticsView history={history} />}

        {/* ================= BLUEPRINT ================= */}
        {activeTab === "arch" && <ArchitectureView />}
      </main>

      {/* Dossier Modal */}
      {modalReport && (
        <div className="modal-backdrop" onClick={() => setModalReport(null)} role="dialog" aria-modal="true">
          <div className="modal-frame" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-x no-print"
              onClick={() => setModalReport(null)}
              aria-label="Close dossier"
            >
              <IconX size={16} />
            </button>
            <VerdictReport item={modalReport} onDelete={handleDelete} onNotify={notify} />
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className={`toast-banner toast-${toast.type} no-print`} role="status">
          {toast.message}
        </div>
      )}

      <footer className="colophon no-print">
        <span>
          TRUTHLENS-AI · EDITION II · ENGINEERED BY{" "}
          <a href="https://github.com/shivam-js" target="_blank" rel="noreferrer">
            SHIVAM PRASAD
          </a>
        </span>
        <span>Independent corroboration improves reliability but cannot guarantee absolute truth.</span>
      </footer>
    </div>
  );
}
