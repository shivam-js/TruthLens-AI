import { useEffect, useState } from "react";
import { fetchAnalytics } from "../lib/api.js";
import { IconActivity, IconBarChart, IconCpu, IconShield } from "./Icons.jsx";

const DonutChart = ({ verdicts }) => {
  const entries = [
    { key: "Real", value: verdicts.Real || 0, color: "var(--emerald)" },
    { key: "Fake", value: verdicts.Fake || 0, color: "var(--crimson)" },
    { key: "Misleading", value: verdicts.Misleading || 0, color: "var(--amber)" },
    { key: "Unverified", value: verdicts.Unverified || 0, color: "var(--slate)" },
  ];
  const total = entries.reduce((sum, e) => sum + e.value, 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 140 140" className="donut-svg">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--border-subtle)" strokeWidth="18" />
        {total > 0 &&
          entries.map((e) => {
            if (e.value === 0) return null;
            const len = (e.value / total) * circ;
            const dashOffset = -cumulative;
            cumulative += len;
            return (
              <circle
                key={e.key}
                cx="70"
                cy="70"
                r={r}
                fill="none"
                stroke={e.color}
                strokeWidth="18"
                strokeDasharray={`${len} ${circ}`}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 70 70)"
              />
            );
          })}
        <text x="70" y="66" textAnchor="middle" className="donut-total">
          {total}
        </text>
        <text x="70" y="84" textAnchor="middle" className="donut-sub">
          verifications
        </text>
      </svg>

      <div className="donut-legend">
        {entries.map((e) => (
          <div key={e.key} className="legend-row">
            <span className="legend-dot" style={{ background: e.color }} />
            <span>{e.key}</span>
            <strong className="mono">{e.value}</strong>
            <small className="muted-sm">
              {total > 0 ? `${Math.round((e.value / total) * 100)}%` : "0%"}
            </small>
          </div>
        ))}
      </div>
    </div>
  );
};

export default function AnalyticsView({ history = [] }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetchAnalytics(controller.signal)
      .then((res) => setData(res))
      .catch(() => {
        // Fallback: compute live summary from already-loaded history
        const verdicts = { Real: 0, Fake: 0, Misleading: 0, Unverified: 0 };
        const pubMap = new Map();
        const sigMap = new Map();
        let credSum = 0;

        for (const item of history) {
          if (item.result && verdicts[item.result] !== undefined) verdicts[item.result] += 1;
          credSum += Number(item.credibilityScore || 0);
          for (const ev of item.evidence || []) {
            if (ev.cited && ev.publisherDomain) {
              pubMap.set(ev.publisherDomain, (pubMap.get(ev.publisherDomain) || 0) + 1);
            }
          }
          for (const sig of item.manipulationSignals || []) {
            if (sig.label) sigMap.set(sig.label, (sigMap.get(sig.label) || 0) + 1);
          }
        }

        setData({
          total: history.length,
          verdicts,
          avgCredibility: history.length ? Math.round(credSum / history.length) : 0,
          avgConfidence: 0,
          cacheHitRate: 0,
          consensusRate: 0,
          approvedEvidenceRatio: 0,
          registrySize: 58,
          topPublishers: [...pubMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([domain, count]) => ({ domain, count })),
          topSignals: [...sigMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, count]) => ({ label, count })),
          dailyTrend: [],
        });
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [history]);

  if (loading || !data) {
    return (
      <div className="panel-card loading-panel">
        <div className="spinner" />
        <p className="muted-sm">Aggregating AI verification telemetry...</p>
      </div>
    );
  }

  const maxPub = Math.max(...(data.topPublishers || []).map((p) => p.count), 1);
  const maxSig = Math.max(...(data.topSignals || []).map((s) => s.count), 1);
  const maxDay = Math.max(...(data.dailyTrend || []).map((d) => d.count), 1);

  return (
    <div className="analytics-view">
      <div className="view-header">
        <div>
          <h2>AI Verification Observatory</h2>
          <p className="muted-sm">
            Real-time metrics across Hybrid-RAG evidence retrieval, ensemble agreement, and rhetoric signals.
          </p>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon"><IconActivity size={18} /></div>
          <span>Total Verified</span>
          <strong className="mono">{data.total}</strong>
          <small>Stored reports</small>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon emerald"><IconShield size={18} /></div>
          <span>Avg Credibility</span>
          <strong className="mono">{data.avgCredibility}%</strong>
          <small>Claim truthfulness</small>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon indigo"><IconCpu size={18} /></div>
          <span>Ensemble Consensus</span>
          <strong className="mono">{data.consensusRate}%</strong>
          <small>Gemini & Groq agree</small>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon amber"><IconBarChart size={18} /></div>
          <span>Approved Evidence</span>
          <strong className="mono">{data.approvedEvidenceRatio}%</strong>
          <small>Registry verified</small>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon"><IconShield size={18} /></div>
          <span>Source Registry</span>
          <strong className="mono">{data.registrySize}</strong>
          <small>Trusted publishers</small>
        </div>
        <div className="kpi-card">
          <div className="kpi-icon indigo"><IconActivity size={18} /></div>
          <span>Cache Hit Rate</span>
          <strong className="mono">{data.cacheHitRate}%</strong>
          <small>Exact + semantic</small>
        </div>
      </div>

      <div className="charts-grid">
        <div className="panel-card">
          <h3>Verdict Distribution</h3>
          <DonutChart verdicts={data.verdicts || {}} />
        </div>

        <div className="panel-card">
          <h3>14-Day Verification Activity</h3>
          {data.dailyTrend?.length > 0 ? (
            <div className="bar-chart">
              {data.dailyTrend.map((d) => {
                const h = Math.max(4, (d.count / maxDay) * 100);
                return (
                  <div key={d.date} className="bar-col" title={`${d.date}: ${d.count} claims`}>
                    <div className="bar-track">
                      <div className="bar-fill" style={{ height: `${d.count === 0 ? 3 : h}%` }} />
                    </div>
                    <span className="bar-label">{d.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted-sm">No time-series trend data available yet.</p>
          )}
        </div>

        <div className="panel-card">
          <h3>Top Cited Approved Publishers</h3>
          {data.topPublishers?.length > 0 ? (
            <div className="h-bars">
              {data.topPublishers.map((p) => (
                <div key={p.domain} className="h-bar-row">
                  <span className="mono">{p.domain}</span>
                  <div className="h-bar-track">
                    <div
                      className="h-bar-fill emerald"
                      style={{ width: `${(p.count / maxPub) * 100}%` }}
                    />
                  </div>
                  <strong className="mono">{p.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">Verify claims to populate publisher authority metrics.</p>
          )}
        </div>

        <div className="panel-card">
          <h3>Detected Manipulation Tactics</h3>
          {data.topSignals?.length > 0 ? (
            <div className="h-bars">
              {data.topSignals.map((s) => (
                <div key={s.label} className="h-bar-row">
                  <span>{s.label}</span>
                  <div className="h-bar-track">
                    <div
                      className="h-bar-fill amber"
                      style={{ width: `${(s.count / maxSig) * 100}%` }}
                    />
                  </div>
                  <strong className="mono">{s.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">No rhetoric or manipulation flags triggered across saved reports yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
