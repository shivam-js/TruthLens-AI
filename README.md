# TruthLens-AI v2 — Hybrid-RAG & Dual-LLM Misinformation Verification Studio

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Netlify-10b981?style=for-the-badge)](https://truthlenss-ai.netlify.app/)
[![Backend API](https://img.shields.io/badge/API-Render-6366f1?style=for-the-badge)](https://truthlens-ai-backend-vs64.onrender.com/health)
[![Tests](https://img.shields.io/badge/Unit%20Tests-12%2F12%20Passing-22c55e?style=for-the-badge)](#quantitative-evaluation--benchmarks)
[![Node.js](https://img.shields.io/badge/Node.js-Express%205%20%7C%20ESM-339933?style=for-the-badge)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React%2019-Vite%208-0ea5e9?style=for-the-badge)](https://react.dev/)

**TruthLens-AI v2** is an evidence-grounded, production-engineered **Hybrid-RAG & Dual-LLM Ensemble** platform built to verify viral news, social media/WhatsApp forwards, article URLs, bilingual **English + Hindi** screenshots (OCR), and **PDF/DOCX** reports.

Unlike naive "LLM wrapper" fake-news detectors that hallucinate verdicts from parametric memory, TruthLens-AI v2 enforces **multi-source independent corroboration**, **strict citation validation**, **hybrid BM25 + Gemini vector embedding reranking (RRF)**, **dual-model agreement arbitration**, and a **transparent 5-factor calibration score**.

---

## Why This Project Stands Out

| Capability | Typical Detector | TruthLens-AI v2 |
|---|---|---|
| **Retrieval** | Single keyword query | **Multi-angle query decomposition** (fact-check + official + debunk angles) |
| **Ranking** | Raw search order | **Hybrid BM25 + Gemini Embeddings (`gemini-embedding-001`) + Reciprocal Rank Fusion (RRF)** + Tier Authority + Recency Decay |
| **Grounding & Anti-Hallucination** | Free-form LLM opinion | **HTTPS exact-domain registry (50+ Tier 1/2 sources)**, requires **>= 2 distinct approved publishers**, rejects fabricated citation IDs |
| **Model Verification** | Single LLM call | **Parallel Dual-LLM Ensemble** (`gemini-3.5-flash-lite` + Groq `openai/gpt-oss-20b`) with **disagreement arbitration** |
| **Caching** | Exact string match or none | **Exact + Semantic Vector Cache** (L2-normalized cosine similarity `>= 0.94`) |
| **Scoring** | Arbitrary `0–100` guess | **5-Factor Calibrated Score Breakdown** (Authority, Stance Consensus, Retrieval Grounding, Ensemble Agreement, Temporal Recency) |
| **Real-World Signals** | Binary Real/Fake | **Rhetoric & Manipulation Detector** (EN/HI viral urgency, conspiracy framing, clickbait, unattributed authority) + Atomic Sub-Claim Breakdown |
| **Input Modalities** | Text only | **Text (SSE streaming)**, **SSRF-Safe Article URL**, **EN/HI Screenshot OCR**, **PDF / DOCX Multi-Claim Extraction** |
| **Evaluation** | No metrics | **Reproducible Offline & Live Evaluation Harness** (`Precision`, `Recall`, `F1`, `Recall@2`, `MRR`, `SSRF Accuracy`, `Monotonicity`) |

---

## System Architecture

```mermaid
flowchart LR
    A["Input: Text / URL / OCR Image / PDF·DOCX"] --> B["Normalization + Check-Worthiness Scoring + Rhetoric Scan"]
    B --> C{"Exact / Semantic Cache?"}
    C -- "Hit (>=0.94 cosine)" --> J["Return Cached Report + Telemetry"]
    C -- "Miss" --> D["Multi-Angle Query Decomposition (3 Queries)"]
    D --> E["Web Evidence Retrieval + HTTPS Anti-Spoof Registry"]
    E --> F{"Distinct Approved Publishers >= 2?"}
    F -- "No" --> U["Safe Unverified Fallback (Unapproved Candidates Flagged)"]
    F -- "Yes" --> G["Hybrid Reranker: BM25 + Gemini Embeddings + RRF + Recency"]
    G --> H1["Gemini 3.5 Flash-Lite Verifier"]
    G --> H2["Groq (gpt-oss-20b) Verifier"]
    H1 --> I{"Ensemble Consensus Check"}
    H2 --> I
    I -- "Disagree" --> AR["Cautious Arbiter Pass"]
    I -- "Agree" --> S["5-Factor Credibility & Confidence Calibration"]
    AR --> S
    S --> DB["MongoDB Persistence + SSE Live Stream"]
```

---

## Key Features

### Verify Studio
- **Unified Multi-Modal Composer:** Verify pasted claims, live news article URLs, screenshots/images (drag-and-drop with preview), or PDF/DOCX documents.
- **Real-Time Streaming Pipeline (SSE):** Watch each AI/ML stage execute live via `POST /api/news/analyze-stream`.
- **Interactive Verdict Reports:**
  - Dual **SVG Radial Gauges** for *Credibility* (claim truthfulness) and *Confidence* (evidence strength).
  - Inline clickable citation chips (`[S1]`, `[S2]`) that scroll to and highlight the exact evidence card.
  - **5-Factor Calibration Breakdown**, **Stance Distribution Bar** (Supports / Neutral / Refutes), **Dual-LLM Consensus Strip**, and **Atomic Sub-Claim Verification**.
  - Expandable **RAG Pipeline Telemetry** (multi-angle queries run, candidates scanned, embedding mode, cache hit/similarity, latency, per-source BM25/Vector/RRF/Recency scores).
  - Clearly separates **Cited Approved Evidence**, **Additional Approved Sources**, and **Unapproved Search Candidates (Excluded)**.
  - **Export & Active Learning:** Copy Markdown fact-check brief, download structured JSON, print-ready view, and submit reviewer feedback (`Accurate` / `Dispute`).

### Verification Archive & AI Observatory
- Searchable, filterable, sortable history backed by MongoDB with an interactive report inspector modal.
- **Analytics Observatory:** Live KPI cards, Verdict Distribution Donut Chart, 14-Day Activity Chart, Top Cited Approved Publishers, and Detected Manipulation Tactics.
- **Architecture & Source Registry Explorer:** Filterable Tier 1 & Tier 2 registry covering official agencies (`who.int`, `nasa.gov`, `isro.gov.in`, `pib.gov.in`, `rbi.org.in`), IFCN fact-checkers (`factcheck.org`, `politifact.com`, `snopes.com`, `altnews.in`, `boomlive.in`, `factly.in`), peer-reviewed journals (`nature.com`, `science.org`, `thelancet.com`), and global/Indian newsrooms (`reuters.com`, `apnews.com`, `afp.com`, `bbc.com`, `thehindu.com`, `indianexpress.com`).

---

## Quantitative Evaluation & Benchmarks

Run the reproducible offline suite (no API keys required):

```bash
cd backend
npm test       # 12 unit tests covering RAG, scoring, SSRF, OCR/claim extraction, anti-spoofing
npm run eval   # Quantitative AI/ML evaluation suite
```

Latest verified offline benchmark results:

| Benchmark Module | Metric | Result |
|---|---|---|
| **Trusted Source & Anti-Spoof Classifier** (`n=14`) | Precision / Recall / F1 / Canonicalization | **100.0% / 100.0% / 100.0% / 100.0%** |
| **Hybrid Retrieval Reranker (BM25 + RRF)** (`n=3` queries) | Recall@2 / MRR | **100.0% / 1.000** |
| **Rhetoric & Manipulation Detector (EN/HI)** (`n=6`) | Precision / Recall / F1 | **100.0% / 100.0% / 100.0%** |
| **URL SSRF Security Guard** (`n=7`) | Accuracy | **100.0%** |
| **Calibration Scoring Sanity** | Real / Misleading / Fake / Monotonic | **96 / 44 / 8 — PASS** |

To benchmark live end-to-end RAG + Dual-LLM accuracy (requires configured API keys):

```bash
cd backend
npm run eval:live
```

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Readiness probe, DB state, registry size, provider configuration status |
| `POST` | `/api/news/analyze` | Verify a text claim and persist full v2 report |
| `POST` | `/api/news/analyze-stream` | Verify a text claim with **SSE real-time pipeline progress** |
| `POST` | `/api/url/analyze` | SSRF-guarded article extraction + multi-claim verification |
| `POST` | `/api/image/analyze` | Bilingual EN/HI OCR (8MB max, auto-cleanup) + verification |
| `POST` | `/api/file/analyze` | PDF/DOCX extraction (12MB max, auto-cleanup) + parallel multi-claim verification |
| `GET` | `/api/news` | List/filter/search verification history |
| `GET` | `/api/news/analytics` | Aggregated observatory KPIs, trends, publishers, manipulation signals |
| `GET` | `/api/news/sources` | Full Tier 1 & Tier 2 approved source authority registry |
| `GET` | `/api/news/:id` | Retrieve single detailed report |
| `POST` | `/api/news/:id/feedback` | Record reviewer feedback (`helpful` / `disputed`) |
| `DELETE` | `/api/news/:id` | Delete a verification report |

---

## Local Setup

### 1. Clone the repository
```bash
git clone https://github.com/shivam-js/TruthLens-AI.git
cd TruthLens-AI
```

### 2. Configure & start the backend
```bash
cd backend
npm install
cp .env.example .env   # Fill in MONGO_URI, GEMINI_API_KEY, GROQ_API_KEY, SERP_API_KEY
npm run dev
```

### 3. Configure & start the frontend
```bash
cd ../frontend
npm install
cp .env.example .env   # Optional: defaults to http://localhost:8080 locally
npm run dev
```

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Custom CSS Design System (Dark/Light themes, print-ready stylesheet), SVG Data Visualizations, Fetch + ReadableStream SSE client
- **Backend:** Node.js (ESM), Express 5, MongoDB + Mongoose 9, Multer (strict MIME/size limits + auto-cleanup), Sliding-Window Rate Limiter, Security Headers, SSRF Guard
- **AI / ML / RAG:** `@google/genai` (`gemini-3.5-flash-lite` & `gemini-embedding-001`), Groq (`openai/gpt-oss-20b`), Custom BM25 + RRF Hybrid Reranker, SerpAPI Multi-Query Retrieval, Tesseract.js (`eng+hin` OCR), `pdf-parse`, `mammoth`
- **Deployment:** Netlify (Frontend) · Render (Backend) · MongoDB Atlas (Database)

---

## Security & Reliability Notes

- Every non-Unverified verdict requires **exact HTTPS domain approval** and **at least 2 independent publishers**.
- Article URL ingestion validates protocols and blocks `localhost`, private IPv4/IPv6 ranges, link-local metadata endpoints (`169.254.169.254`), and unsafe redirects.
- Uploaded screenshots and documents are validated, capped (`8MB` / `12MB`), and deleted in `finally` blocks after extraction.
- Source approval and independent corroboration improve reliability but cannot guarantee absolute correctness.

---

## Developer

**Shivam Prasad** — Full-Stack & Applied AI/ML Engineer  
GitHub: [https://github.com/shivam-js](https://github.com/shivam-js)
