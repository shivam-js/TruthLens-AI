import { useEffect, useState } from "react";
import { fetchAnalytics } from "../lib/api.js";
import { IconActivity, IconBarChart, IconShield } from "./Icons.jsx";

const StampDonut = ({ verdicts }) => {
  const entries = [
    { key: "Real", value: verdicts.Real || 0, color: "var(--pine)" },
    { key: "Fake", value: verdicts.Fake || 0, color: "var(--vermilion)" },
    { key: "Misleading", value: verdicts.Misleading || 0, color: "var(--ochre)" },
    { key: "Unverified", value: verdicts.Unverified || 0, color: "var(--stone)" },
  ];
  const total = entries.reduce((sum, e) => sum + e.value, 0);
  const r = 52;
  const circ = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 140 140" className="donut-svg">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--rule)" strokeWidth="18" />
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
        <text x="70" y="68" textAnchor="middle" className="donut-total">
          {total}
        </text>
        <text x="70" y="86" textAnchor="middle" className="donut-sub">
          dossiers
        </text>
      </svg>

      <div className="donut-legend">
        {entries.map((e) => (
          <div key={e.key} className="legend-row">
            <span className="legend-sq" style={{ background: e.color }} />
            <span>{e.key}</span>
            <strong className="mono">{e.value}</strong>
            <small className="mono muted-sm">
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
      <div className="empty-sheet">
        <p className="mono">Compiling broadsheet telemetry…</p>
      </div>
    );
  }

  const maxPub = Math.max(...(data.topPublishers || []).map((p) => p.count), 1);
  const maxSig = Math.max(...(data.topSignals || []).map((s) => s.count), 1);
  const maxDay = Math.max(...(data.dailyTrend || []).map((d) => d.count), 1);

  return (
    <div>
      <div className="page-head">
        <div>
          <h2>Statistical <em>Observatory</em></h2>
          <p>Broadsheet ledger of Hybrid-RAG retrieval health, ensemble agreement, and rhetoric patterns.</p>
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-cell">
          <span>Filed Dossiers</span>
          <strong>{data.total}</strong>
          <small>MongoDB persisted</small>
        </div>
        <div className="kpi-cell">
          <span>Avg Credibility</span>
          <strong style={{ color: "var(--pine)" }}>{data.avgCredibility}%</strong>
          <small>Mean truth score</small>
        </div>
        <div className="kpi-cell">
          <span>Consensus Rate</span>
          <strong style={{ color: "var(--prussian)" }}>{data.consensusRate}%</strong>
          <small>Gemini & Groq match</small>
        </div>
        <div className="kpi-cell">
          <span>Approved Hits</span>
          <strong style={{ color: "var(--vermilion)" }}>{data.approvedEvidenceRatio}%</strong>
          <small>Registry verified</small>
        </div>
        <div className="kpi-cell">
          <span>Source Registry</span>
          <strong>{data.registrySize}</strong>
          <small>Tier 1 & Tier 2</small>
        </div>
        <div className="kpi-cell">
          <span>Cache Hit Rate</span>
          <strong>{data.cacheHitRate}%</strong>
          <small>Exact + semantic</small>
        </div>
      </div>

      <div className="obs-grid">
        <div className="sheet-card">
          <h3><IconBarChart size={14} /> Stamp Distribution</h3>
          <StampDonut verdicts={data.verdicts || {}} />
        </div>

        <div className="sheet-card">
          <h3><IconActivity size={14} /> 14-Day Press Activity</h3>
          {data.dailyTrend?.length > 0 ? (
            <div className="hist-chart">
              {data.dailyTrend.map((d) => {
                const h = Math.max(4, (d.count / maxDay) * 100);
                return (
                  <div key={d.date} className="hist-col" title={`${d.date}: ${d.count}`}>
                    <div className="hist-track">
                      <div className="hist-fill" style={{ height: `${d.count === 0 ? 3 : h}%` }} />
                    </div>
                    <span className="hist-label">{d.date.slice(8)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted-sm">No time-series logs recorded yet.</p>
          )}
        </div>

        <div className="sheet-card">
          <h3><IconShield size={14} /> Most Cited Publishers</h3>
          {data.topPublishers?.length > 0 ? (
            <div className="hbar-list">
              {data.topPublishers.map((p) => (
                <div key={p.domain} className="hbar-row">
                  <span className="mono">{p.domain}</span>
                  <div className="hbar-track">
                    <div className="hbar-fill pine" style={{ width: `${(p.count / maxPub) * 100}%` }} />
                  </div>
                  <strong className="mono">{p.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">Verify claims to rank cited authority sources.</p>
          )}
        </div>

        <div className="sheet-card">
          <h3><IconActivity size={14} /> Rhetoric Signals Logged</h3>
          {data.topSignals?.length > 0 ? (
            <div className="hbar-list">
              {data.topSignals.map((s) => (
                <div key={s.label} className="hbar-row">
                  <span>{s.label}</span>
                  <div className="hbar-track">
                    <div className="hbar-fill vermilion" style={{ width: `${(s.count / maxSig) * 100}%` }} />
                  </div>
                  <strong className="mono">{s.count}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-sm">No sensationalism or urgency flags recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
