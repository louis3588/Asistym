import { useCallback, useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import WellnessLoading from "../../components/WellnessLoading";

const metrics = [
  { key: "physical", label: "Physical", colour: "#136b42" },
  { key: "dietary", label: "Dietary", colour: "#a54e18" },
  { key: "social", label: "Social", colour: "#2459a6" },
  { key: "emotional", label: "Emotional", colour: "#a52d52" },
  { key: "intellectual", label: "Intellectual", colour: "#693a99" },
  { key: "habitual", label: "Habitual", colour: "#82630b" },
  { key: "financial", label: "Financial", colour: "#156e79" },
  { key: "preos", label: "PREOS", colour: "#525464" },
] as const;

type Assessment = { id: number; assessmentDate: string; mean: number; total: number } & Record<typeof metrics[number]["key"], number>;
type GraphKey = "mean" | typeof metrics[number]["key"];

const graphMetrics: { key: GraphKey; label: string; colour: string }[] = [
  { key: "mean", label: "Average Wellness Score", colour: "#28744a" },
  ...metrics,
];

export default function ClientAssessments({ clientId, compact = false }: { clientId: number; compact?: boolean }) {
  const [data, setData] = useState<Assessment[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [selectedMetric, setSelectedMetric] = useState<GraphKey>("mean");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/admin/clients/${clientId}/assessments/`, { credentials: "same-origin", cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const result: Assessment[] = await response.json();
      if (!signal?.aborted) { setData(result); setState("ready"); }
    } catch { if (!signal?.aborted) setState("error"); }
  }, [clientId]);

  useEffect(() => {
    const controller = new AbortController();
    setData([]);
    setState("loading");
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const selected = graphMetrics.find(metric => metric.key === selectedMetric) || graphMetrics[0];

  return <section className={`assessment-section${compact ? " assessment-section-compact" : ""}`} aria-labelledby="assessments-title">
    {!compact && <><h3 id="assessments-title">Wellness assessments</h3><p>Subjective coaching indicators, including the administrator-only PREOS rating.</p></>}
    {state === "loading" && <WellnessLoading label="assessments" />}
    {state === "error" && <p role="alert">Unable to load assessments. <button type="button" onClick={() => { setState("loading"); void load(); }}>Try again</button></p>}
    {state === "ready" && data.length === 0 && <p>No assessments recorded yet.</p>}
    {state === "ready" && data.length > 0 && <>
      <div className="assessment-chart-card assessment-interactive-card">
        <div className="assessment-graph-heading"><div><h4>{selected.label}</h4><p>Scores over time, out of 10.</p></div></div>
        <div className="assessment-graph-body"><div className="assessment-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{ top: 10, right: 14, bottom: 4, left: -20 }}>
          <CartesianGrid stroke="#d9e6d7" strokeDasharray="3 3" /><XAxis dataKey="assessmentDate" tick={{ fontSize: 11 }} tickFormatter={value => String(value).split("-").reverse().join("/")} minTickGap={20} /><YAxis domain={[0, 10]} tickCount={6} /><Tooltip position={{ y: 0 }} formatter={value => typeof value === "number" ? value.toFixed(2) : value} /><Line type="monotone" dataKey={selectedMetric} name={selected.label} stroke={selected.colour} strokeWidth={3} dot={{ r: 4, fill: selected.colour }} isAnimationActive={false} />
        </LineChart></ResponsiveContainer></div><div className="assessment-graph-selector" role="group" aria-label="Wellness metric"><span className="sr-only">Choose a metric</span>{graphMetrics.map(metric => <button type="button" key={metric.key} className={`assessment-graph-dot${metric.key === selectedMetric ? " is-selected" : ""}`} aria-label={`Show ${metric.label}`} aria-pressed={metric.key === selectedMetric} title={metric.label} onClick={() => setSelectedMetric(metric.key)}><span aria-hidden="true" style={{ background: metric.colour }} /></button>)}</div></div>
      </div>
      {!compact && <details className="assessment-table"><summary>View assessment data</summary><div className="assessment-table-scroll"><table><caption>Assessment scores and averages</caption><thead><tr><th scope="col">Date</th>{metrics.map(m => <th scope="col" key={m.key}>{m.label}</th>)}<th scope="col">Mean /10</th></tr></thead><tbody>{data.map(a => <tr key={a.id}><th scope="row">{a.assessmentDate.split("-").reverse().join("/")}</th>{metrics.map(m => <td key={m.key}>{a[m.key]}</td>)}<td>{a.mean.toFixed(2)}</td></tr>)}</tbody></table></div></details>}
    </>}
    {!compact && <p>New assessments are created after a client submits a weekly review and the discussion and PREOS rating are completed.</p>}
  </section>;
}
