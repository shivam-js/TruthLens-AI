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
  IconShield,
  IconSparkles,
  IconSun,
  IconTrash,
  IconUpload,
  IconX,
} from "./components/Icons.jsx";

const SAMPLE_CLAIMS = [
  {
    label: "ISRO Science",
    text: "ISRO successfully landed Chandrayaan-3 near the lunar south pole in August 2023.",
  },
  {
    label: "Viral Health Hoax",
    text: "SHOCKING!! Drinking bleach or hot lemon water with baking soda completely cures viral infections — share before deleted!",
  },
  {
    label: "5G Conspiracy",
    text: "5G mobile towers directly cause COVID-19 and weaken human oxygen absorption.",
  },
  {
    label: "Hindi Forward",
    text: "सावधान! RBI ने 500 रुपये के पुराने नोट कल से पूरी तरह बंद करने की घोषणा की है, तुरंत फॉरवर्ड करें!",
  },
];

const PIPELINE_STAGES = [
  { id: "normalizing", label: "Normalize & Rhetoric Scan" },
  { id: "checking_memory", label: "Semantic Memory Lookup" },
  { id: "decomposing", label: "Multi-Angle Queries" },
  { id: "retrieving", label: "Trusted Source Retrieval" },
  { id: "reranking", label: "BM25 + Vector RRF" },
  { id: "verifying", label: "Gemini + Groq Ensemble" },
  { id: "scoring", label: "5-Factor Calibration" },
];

const STAGE_INDEX = Object.fromEntries(PIPELINE_STAGES.map((s, i) => [s.id, i]));

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("tl_theme") || "dark");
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
    localStorage.setItem("tl_theme", theme);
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
    setStageMessage("Starting TruthLens-AI verification pipeline...");

    try {
      setLoading(true);

      if (inputMode === "text") {
        const trimmed = claimText.trim();
        if (trimmed.length < 6) {
          notify("Please enter a claim of at least 6 characters.", "error");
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
        notify(`Verdict ready: ${report.result} (${report.credibilityScore}/100)`);
        await refreshHistory();
      } else if (inputMode === "url") {
        const trimmed = articleUrl.trim();
        if (!trimmed) {
          notify("Please paste an article URL.", "error");
          return;
        }
        setActiveStage("retrieving");
        setStageMessage("Fetching article safely (SSRF-guarded) & extracting top claims...");
        const res = await analyzeUrl(trimmed);
        setActiveReport(res.data);
        notify(`Verified ${res.article?.claimsExtracted || 1} claims from article.`);
        await refreshHistory();
      } else if (inputMode === "image") {
        if (!imageFile) {
          notify("Please upload a screenshot or image first.", "error");
          return;
        }
        setActiveStage("normalizing");
        setStageMessage("Running bilingual English + Hindi OCR & verifying extracted claim...");
        const res = await analyzeImage(imageFile);
        setExtractedPreview(res.extractedText || "");
        setActiveReport(res.data);
        notify("Screenshot OCR & fact-check complete.");
        await refreshHistory();
      } else if (inputMode === "file") {
        if (!docFile) {
          notify("Please upload a PDF or DOCX document first.", "error");
          return;
        }
        setActiveStage("decomposing");
        setStageMessage("Parsing document, scoring check-worthy claims & verifying in parallel...");
        const res = await analyzeDocument(docFile);
        setExtractedPreview(res.extractedText || "");
        setActiveReport(res.data);
        notify(`Document verified (${res.claimsAnalyzed || 1} claims analyzed).`);
        await refreshHistory();
      }
    } catch (err) {
      notify(err.message || "Verification failed. Please check the backend connection.", "error");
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
      notify("Report deleted.");
    } catch (err) {
      notify(err.message || "Failed to delete report.", "error");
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

  return (
    <div className="app-shell">
      <div className="bg-ambient" aria-hidden="true" />

      {/* Top Navigation Header */}
      <header className="top-nav no-print">
        <div className="nav-inner">
          <div className="brand" onClick={() => setActiveTab("verify")} role="button" tabIndex={0}>
            <div className="brand-mark">
              <IconShield size={20} />
            </div>
            <div>
              <div className="brand-name">
                TruthLens<span className="accent">-AI</span>
                <span className="version-tag">v2</span>
              </div>
              <small>Hybrid-RAG Fact Verification</small>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary navigation">
            {[
              { id: "verify", label: "Verify Studio", Icon: IconSparkles },
              { id: "history", label: `Archive (${history.length})`, Icon: IconHistory },
              { id: "analytics", label: "Observatory", Icon: IconBarChart },
              { id: "arch", label: "Architecture", Icon: IconLayers },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`nav-tab ${activeTab === id ? "active" : ""}`}
                onClick={() => setActiveTab(id)}
              >
                <Icon size={15} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="nav-right">
            <div
              className={`health-pill ${apiHealth.status}`}
              title={
                apiHealth.status === "online"
                  ? `API v${apiHealth.data?.version || "2.0"} · DB: ${apiHealth.data?.database || "ok"} · ${apiHealth.data?.trustedRegistryCount || 50}+ trusted sources`
                  : "Backend may be cold-starting on Render or offline"
              }
            >
              <span className="health-dot" />
              <span>
                {apiHealth.status === "online"
                  ? "Engine Ready"
                  : apiHealth.status === "checking"
                  ? "Connecting…"
                  : "Offline"}
              </span>
            </div>

            <button
              type="button"
              className="theme-toggle"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              title="Toggle light / dark theme"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <IconSun size={17} /> : <IconMoon size={17} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* ================= VERIFY STUDIO ================= */}
        {activeTab === "verify" && (
          <div className="studio-view">
            <section className="hero-section no-print">
              <div className="hero-kicker">
                <IconActivity size={13} />
                <span>Hybrid BM25 + Vector RAG · Dual-LLM Ensemble · 2-Publisher Corroboration</span>
              </div>
              <h1>
                Verify viral claims with{" "}
                <span className="gradient-text">auditable evidence.</span>
              </h1>
              <p className="hero-sub">
                Cross-check breaking news, article URLs, Hindi/English screenshots, and PDF/DOCX reports against official agencies, IFCN fact-checkers, and global wire services.
              </p>
            </section>

            {/* Unified Multi-Modal Composer */}
            <form className="composer-card no-print" onSubmit={handleVerify}>
              <div className="mode-tabs">
                {[
                  { id: "text", label: "Text Claim", Icon: IconSparkles },
                  { id: "url", label: "Article URL", Icon: IconGlobe },
                  { id: "image", label: "Screenshot OCR", Icon: IconImage },
                  { id: "file", label: "PDF / DOCX", Icon: IconFileText },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`mode-tab ${inputMode === id ? "active" : ""}`}
                    onClick={() => setInputMode(id)}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {inputMode === "text" && (
                <div className="composer-body">
                  <textarea
                    value={claimText}
                    onChange={(e) => setClaimText(e.target.value)}
                    placeholder="Paste a news headline, viral WhatsApp forward, or factual claim in English or Hindi..."
                    rows={4}
                    maxLength={4000}
                  />
                  <div className="sample-row">
                    <span className="sample-label">Try sample:</span>
                    {SAMPLE_CLAIMS.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className="sample-chip"
                        onClick={() => setClaimText(s.text)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {inputMode === "url" && (
                <div className="composer-body">
                  <div className="url-input-wrap">
                    <IconGlobe size={18} />
                    <input
                      type="url"
                      value={articleUrl}
                      onChange={(e) => setArticleUrl(e.target.value)}
                      placeholder="https://www.reuters.com/world/... or any public news article URL"
                    />
                  </div>
                  <p className="helper-note">
                    Protected by strict SSRF guards. Extracts headline, publish date, main text, and decomposes top check-worthy claims automatically.
                  </p>
                </div>
              )}

              {inputMode === "image" && (
                <div className="composer-body">
                  <div
                    className={`dropzone ${dragActive ? "drag-over" : ""}`}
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
                      <div className="preview-wrap">
                        <img src={imagePreview} alt="Upload preview" className="img-preview" />
                        <div>
                          <strong>{imageFile?.name}</strong>
                          <small className="muted-sm">
                            {Math.round((imageFile?.size || 0) / 1024)} KB · Click to change
                          </small>
                        </div>
                      </div>
                    ) : (
                      <>
                        <IconUpload size={26} />
                        <strong>Drop a screenshot or click to upload</strong>
                        <small className="muted-sm">Supports English + Hindi OCR (PNG, JPG, WEBP up to 8MB)</small>
                      </>
                    )}
                  </div>
                </div>
              )}

              {inputMode === "file" && (
                <div className="composer-body">
                  <div
                    className={`dropzone ${dragActive ? "drag-over" : ""}`}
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
                      <div className="file-picked">
                        <IconFileText size={24} />
                        <div>
                          <strong>{docFile.name}</strong>
                          <small className="muted-sm">
                            {Math.round(docFile.size / 1024)} KB · Ready for multi-claim extraction
                          </small>
                        </div>
                      </div>
                    ) : (
                      <>
                        <IconUpload size={26} />
                        <strong>Drop a PDF or DOCX report or click to browse</strong>
                        <small className="muted-sm">Scores check-worthy statements & verifies up to 5 claims in parallel (max 12MB)</small>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="composer-footer">
                <div className="composer-options">
                  {inputMode === "text" && (
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={bypassCache}
                        onChange={(e) => setBypassCache(e.target.checked)}
                      />
                      <span>Force live search (bypass cache)</span>
                    </label>
                  )}
                  <span className="char-meta mono">
                    {inputMode === "text"
                      ? `${claimText.length}/4000 chars`
                      : "Strict 2-publisher rule active"}
                  </span>
                </div>

                <button type="submit" className="primary-btn" disabled={loading}>
                  {loading ? (
                    <>
                      <span className="btn-spinner" />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <>
                      <IconShield size={16} />
                      <span>Run Verification</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Live Pipeline Progress Stepper */}
            {loading && (
              <section className="panel-card stepper-card no-print">
                <div className="stepper-head">
                  <div className="pulse-dot" />
                  <strong>{stageMessage || "Executing Hybrid-RAG verification pipeline..."}</strong>
                </div>
                <div className="pipeline-stepper">
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const done = currentStageIdx > idx;
                    const active = currentStageIdx === idx;
                    return (
                      <div
                        key={stage.id}
                        className={`step-node ${done ? "done" : active ? "active" : ""}`}
                      >
                        <span className="step-circle">
                          {done ? <IconCheck size={12} /> : idx + 1}
                        </span>
                        <span className="step-text">{stage.label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Extracted Text Preview for OCR/File */}
            {extractedPreview && !loading && (
              <section className="panel-card extracted-card no-print">
                <h4>Extracted Text Preview</h4>
                <p>{extractedPreview.slice(0, 800)}{extractedPreview.length > 800 ? "…" : ""}</p>
              </section>
            )}

            {/* Active Verdict Report */}
            {activeReport && !loading && (
              <section className="active-result">
                <VerdictReport
                  item={activeReport}
                  onDelete={handleDelete}
                  onNotify={notify}
                />
              </section>
            )}

            {/* Recent Verifications Preview */}
            {!activeReport && !loading && history.length > 0 && (
              <section className="recent-section no-print">
                <div className="section-row">
                  <h3>Recent Verifications</h3>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setActiveTab("history")}
                  >
                    View all {history.length} →
                  </button>
                </div>
                <div className="history-grid">
                  {history.slice(0, 4).map((item) => (
                    <div
                      key={item._id}
                      className="history-card"
                      onClick={() => setModalReport(item)}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="hcard-top">
                        <span className={`verdict-badge sm ${String(item.result || "unverified").toLowerCase()}`}>
                          {item.result || "Unverified"}
                        </span>
                        <span className="mono hcard-score">{item.credibilityScore ?? 0}/100</span>
                      </div>
                      <p className="hcard-claim">{item.articleTitle || item.claim}</p>
                      <div className="hcard-foot">
                        <span className="meta-pill">{(item.inputType || "text").toUpperCase()}</span>
                        <small className="muted-sm">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ""}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ================= HISTORY ARCHIVE ================= */}
        {activeTab === "history" && (
          <div className="archive-view">
            <div className="view-header">
              <div>
                <h2>Verification Archive</h2>
                <p className="muted-sm">
                  Search, filter, inspect, export, and audit all MongoDB-persisted verification reports.
                </p>
              </div>
            </div>

            <div className="archive-toolbar panel-card">
              <div className="search-box grow">
                <IconSearch size={15} />
                <input
                  type="text"
                  placeholder="Search claims, explanations, or article titles..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>
              <div className="filter-pills">
                {["All", "Real", "Fake", "Misleading", "Unverified"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={`pill-btn ${verdictFilter === v ? "active" : ""}`}
                    onClick={() => setVerdictFilter(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <select
                className="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort claims"
              >
                <option value="newest">Newest first</option>
                <option value="highest">Highest score</option>
                <option value="lowest">Lowest score</option>
              </select>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="panel-card empty-state">
                <IconHistory size={32} />
                <h3>No matching reports</h3>
                <p className="muted-sm">Try clearing your search filters or verify a new claim in the Studio.</p>
              </div>
            ) : (
              <div className="history-grid archive-grid">
                {filteredHistory.map((item) => (
                  <div
                    key={item._id}
                    className="history-card"
                    onClick={() => setModalReport(item)}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="hcard-top">
                      <span className={`verdict-badge sm ${String(item.result || "unverified").toLowerCase()}`}>
                        {item.result || "Unverified"}
                      </span>
                      <div className="hcard-right">
                        <span className="mono hcard-score">{item.credibilityScore ?? 0}/100</span>
                        <button
                          type="button"
                          className="mini-del"
                          title="Delete report"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(item._id);
                          }}
                        >
                          <IconTrash size={13} />
                        </button>
                      </div>
                    </div>
                    <p className="hcard-claim">{item.articleTitle || item.claim}</p>
                    <div className="hcard-foot">
                      <span className="meta-pill">{(item.inputType || "text").toUpperCase()}</span>
                      <small className="muted-sm">
                        {item.createdAt ? new Date(item.createdAt).toLocaleString([], { month: "short", day: "numeric", year: "numeric" }) : ""}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================= ANALYTICS OBSERVATORY ================= */}
        {activeTab === "analytics" && <AnalyticsView history={history} />}

        {/* ================= ARCHITECTURE & REGISTRY ================= */}
        {activeTab === "arch" && <ArchitectureView />}
      </main>

      {/* Report Detail Modal */}
      {modalReport && (
        <div
          className="modal-backdrop"
          onClick={() => setModalReport(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close no-print"
              onClick={() => setModalReport(null)}
              aria-label="Close report"
            >
              <IconX size={18} />
            </button>
            <VerdictReport
              item={modalReport}
              onDelete={handleDelete}
              onNotify={notify}
            />
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`toast toast-${toast.type} no-print`} role="status">
          <span>{toast.message}</span>
        </div>
      )}

      <footer className="app-footer no-print">
        <span>
          TruthLens-AI v2 · Hybrid-RAG Fact Verification Studio · Built by{" "}
          <a href="https://github.com/shivam-js" target="_blank" rel="noreferrer">
            Shivam Prasad
          </a>
        </span>
        <span className="muted-sm">
          Source corroboration improves reliability but cannot guarantee absolute truth.
        </span>
      </footer>
    </div>
  );
}
