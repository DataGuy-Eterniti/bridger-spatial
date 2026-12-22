import { useEffect, useReducer, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { delayBefore, derive, initialPlayer, ORDERED, playerReducer } from "../scenarios/player";
import { plainLine } from "../scenarios/plain";
import { useReducedMotion } from "../motion";
import { agencyFields, NODES, type NodeId } from "../spatial/model";
import SpatialScene from "../spatial/SpatialScene";
import "../spatial/spatial.css";

export default function Spatial() {
  const [params, setParams] = useSearchParams();
  const scenario = ORDERED.find(s => s.id === params.get("scenario")) ?? ORDERED[0];
  // Keying the session makes scenario changes atomic: no old step or selected record flashes.
  return <SpatialSession key={scenario.id} scenario={scenario} change={id => setParams({ scenario: id })} />;
}

function SpatialSession({ scenario, change }: { scenario: typeof ORDERED[number]; change: (id: string) => void }) {
  const [player, dispatch] = useReducer(playerReducer, scenario.steps.length, initialPlayer);
  const [selected, setSelected] = useState<NodeId>("BRIDGER");
  const reduced = useReducedMotion();
  const view = derive(scenario, player.pos);
  useEffect(() => {
    if (!player.playing || document.hidden) return;
    const timer = window.setTimeout(() => dispatch({ type: "tick" }), delayBefore(scenario.steps[player.pos], player.speed));
    return () => window.clearTimeout(timer);
  }, [player.playing, player.pos, player.speed, scenario]);
  useEffect(() => {
    const pause = () => { if (document.hidden) dispatch({ type: "pause" }); };
    document.addEventListener("visibilitychange", pause);
    return () => document.removeEventListener("visibilitychange", pause);
  }, []);
  const node = NODES.find(n => n.id === selected)!;
  const card = selected === "BRIDGER" ? null : view.cards[selected];
  return <section className="spatial-page" aria-labelledby="spatial-title">
    <header className="spatial-heading">
      <div><p className="label">BRIDGER SPATIAL / NETWORK EXPLORER</p><h1 id="spatial-title">Kwara, connected.</h1>
        <p>Explore how three agencies coordinate a public service.</p></div>
      <span className="spatial-tag">SYNTHETIC REPLAY</span>
    </header>
    <p className="spatial-disclosure">Simulated agency locations and transactions. The Kwara landscape is an illustrative schematic, not a surveyed map or real government infrastructure. No live agency data.</p>
    <div className="spatial-scenario">
      <label htmlFor="spatial-scenario">Scenario</label>
      <select id="spatial-scenario" value={scenario.id} onChange={e => change(e.target.value)}>
        {ORDERED.map(s => <option key={s.id} value={s.id}>{s.id} · {s.title}</option>)}
      </select>
      <Link to={`/scenarios#${scenario.anchor}`}>Open full scenario ↗</Link>
    </div>
    <div className="spatial-layout">
      <div>
        <SpatialScene view={view} selected={selected} playing={player.playing} reduced={reduced} onSelect={setSelected} />
        <p className="spatial-help">Drag: orbit · Right-drag: pan · Wheel: zoom. Focus the scene: arrows orbit, WASD pan, +/− zoom, R reset. Select a tower or an agency below.</p>
        <div className="spatial-nodes" role="group" aria-label="Agency selection">
          {NODES.map(n => <button type="button" key={n.id} aria-pressed={n.id === selected} onClick={() => setSelected(n.id)}>
            <strong>{n.name}</strong><span>{n.id === "BRIDGER" ? "Coordination" : view.cards[n.id].badge.value.replaceAll("_", " ")}</span>
          </button>)}
        </div>
      </div>
      <aside className="spatial-panel" aria-label="Agency information">
        <p className="label">SELECTED NODE / SIMULATED</p><h2>{node.name}</h2><p>{node.role}</p>
        <p className="spatial-panel-status">{card ? card.badge.label : "Deterministic scenario replay"}</p>
        <dl><dt>Location</dt><dd>Fictional display position</dd><dt>Application</dt><dd>{scenario.application_id}</dd></dl>
        {selected === "BRIDGER" ? <>
          <p>Coordinates the existing KW-IRS, VIO and FRSC integrations. This is a logical hub, not a physical government site.</p>
          <dl><dt>Policy gate</dt><dd>{view.gate ?? "Not reached"}</dd><dt>Outcome</dt><dd>{view.finished ? scenario.outcome.verdict : "Replay in progress"}</dd></dl>
        </> : <>
          {card?.state === "offline" && <p>Agency unavailable. Any previously read fields below are stale evidence, not current confirmation.</p>}
          <dl>{agencyFields(selected, view, scenario.agencies[selected].fields).map(f => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
          <p className="spatial-last">{card?.last?.text ?? "Advance the replay to read this agency."}</p>
        </>}
      </aside>
    </div>
    <div className="spatial-replay">
      <div className="spatial-replay-top"><span className="label">TRANSACTION REPLAY</span><span>Step {player.pos} of {player.total}</span></div>
      <progress aria-label="Scenario progress" max={player.total} value={player.pos} />
      <div className="spatial-playback" role="group" aria-label="Spatial replay controls">
        <button type="button" onClick={() => dispatch({ type: "toggle" })}>{player.playing ? "Pause" : view.finished ? "Replay" : "Play"}</button>
        <button type="button" disabled={!player.pos} onClick={() => dispatch({ type: "prev" })}>Previous step</button>
        <button type="button" disabled={view.finished} onClick={() => dispatch({ type: "next" })}>Next step</button>
        <button type="button" onClick={() => dispatch({ type: "load", total: scenario.steps.length, instant: false })}>Reset replay</button>
        <button type="button" onClick={() => dispatch({ type: "speed" })}>Speed {player.speed}×</button>
      </div>
      <div className="spatial-event" role="status" aria-live="polite">
        <strong>{view.finished ? scenario.outcome.verdict : view.current?.result ?? "READY"}</strong>
        <p>{view.finished ? scenario.outcome.next : view.current ? plainLine(view.current, scenario) : scenario.story}</p>
      </div>
      <p className="spatial-help">Recorded deterministic steps from BRIDGER’s synthetic scenarios. Animated links illustrate exchanges; they are not live traffic or measured throughput. No model call or record write occurs here.{reduced ? " Reduced motion: packet animation is disabled." : ""}</p>
    </div>
  </section>;
}
