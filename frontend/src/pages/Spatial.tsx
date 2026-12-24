import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";

const SpatialWorkflow = lazy(() => import("./SpatialWorkflow"));

export default function Spatial() {
  const [params] = useSearchParams(); // the Atlas map links here with ?view=workflow
  const [view, setView] = useState<"map" | "workflow">(params.get("view") === "workflow" ? "workflow" : "map");
  return (
    <section aria-label="BRIDGER Spatial" style={{ width: "100%", minHeight: "80vh" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 12px", background: "#0c1d26", color: "#e5f5f5" }}>
        <button type="button" onClick={() => setView("map")} aria-pressed={view === "map"} style={{ border: "1px solid #38646b", background: view === "map" ? "#16454a" : "#142c34", color: "#fff", padding: "8px 12px", borderRadius: 6 }}>Kwara command map</button>
        <button type="button" onClick={() => setView("workflow")} aria-pressed={view === "workflow"} style={{ border: "1px solid #38646b", background: view === "workflow" ? "#16454a" : "#142c34", color: "#fff", padding: "8px 12px", borderRadius: 6 }}>Agency workflow replay</button>
        <a href="/spatial-command/index.html" target="_blank" rel="noopener noreferrer" style={{ color: "#9bf3e9", marginLeft: "auto", textDecoration: "underline" }}>Open full-screen map</a>
      </div>
      {view === "map" ? (
        <iframe title="Kwara geographic infrastructure command map" src="/spatial-command/index.html" style={{ border: 0, display: "block", width: "100%", height: "calc(100dvh - 150px)", minHeight: 560, background: "#07141b" }} allowFullScreen />
      ) : (
        <Suspense fallback={<p style={{ padding: 16 }}>Loading workflow replay…</p>}><SpatialWorkflow /></Suspense>
      )}
    </section>
  );
}
