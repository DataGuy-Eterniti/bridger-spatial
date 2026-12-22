import { useEffect, useRef, useState } from "react";
import type { BoardView } from "../scenarios/player";
import type { NodeId } from "./model";
import { createScene, type CameraAction } from "./scene";

export default function SpatialScene({ view, selected, playing, reduced, onSelect }: {
  view: BoardView; selected: NodeId; playing: boolean; reduced: boolean; onSelect: (id: NodeId) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<ReturnType<typeof createScene> | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    try { instance.current = createScene(host.current!, onSelect, () => setUnavailable(true)); }
    catch { setUnavailable(true); }
    return () => { instance.current?.dispose(); instance.current = null; };
  }, [onSelect]);
  useEffect(() => { instance.current?.update(view, selected, playing, reduced); }, [view, selected, playing, reduced]);
  const cameraButtons: [CameraAction, string][] = [["left", "Orbit left"], ["right", "Orbit right"], ["up", "Tilt up"], ["down", "Tilt down"], ["in", "Zoom in"], ["out", "Zoom out"], ["reset", "Reset camera"]];
  return <div className="spatial-stage">
    <div className="spatial-scene" ref={host} data-testid="spatial-scene" hidden={unavailable} />
    {unavailable && <div className="spatial-fallback" role="status">
      <h2>3D rendering unavailable</h2>
      <p>WebGL2 could not start or its context was lost. Agency panels and scenario replay remain available below. Reload to retry the scene.</p>
    </div>}
    {!unavailable && <>
      <div className="spatial-scene-caption"><span>KWARA / NIGERIA</span><small>Schematic landscape · fictional positions</small></div>
      <div className="spatial-camera" role="group" aria-label="Camera controls">
        {cameraButtons.map(([action, label]) => <button key={action} type="button" onClick={() => instance.current?.move(action)}>{label}</button>)}
      </div>
    </>}
  </div>;
}
