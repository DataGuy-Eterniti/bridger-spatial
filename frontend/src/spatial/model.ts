import type { AgencyKey, BoardView } from "../scenarios/player";

export type NodeId = AgencyKey | "BRIDGER";
export type Point = [number, number, number];
// Original, schematic drawing in arbitrary scene units. No geocoded offices,
// surveyed boundary, DEM, roads or government infrastructure data are used.
export const KWARA_OUTLINE: [number, number][] = [
  [-5.8, -3.4], [-4.8, -4.1], [-3.7, -3.9], [-2.7, -4.5], [-1.3, -4.1],
  [0, -3.1], [1.8, -2.9], [2.9, -2], [4.8, -1.8], [5.7, -.7],
  [5, .5], [3.8, .8], [3.1, 2.2], [1.7, 2.7], [.8, 4.2],
  [-.4, 4.6], [-1.6, 3.5], [-2.8, 3.6], [-3.5, 2.2], [-4.9, 1.5],
  [-5.4, .1], [-6, -1.3],
];
export const NODES: { id: NodeId; name: string; role: string; position: Point }[] = [
  { id: "BRIDGER", name: "BRIDGER", role: "Coordination & policy", position: [0, 1.2, .4] },
  { id: "KWIRS", name: "KW-IRS", role: "Revenue verification", position: [-3.7, .9, -1.3] },
  { id: "VIO", name: "VIO", role: "Competency endorsement", position: [-1.8, .9, 2.1] },
  { id: "FRSC", name: "FRSC", role: "Licence application", position: [3.3, .9, -.7] },
];
export const STATUS_COLORS = { idle: "#a9bcc7", ok: "#6de5bf", missing: "#ffbf69", offline: "#ff8792", routed: "#ffbf69", written: "#6de5bf" };
export function nodeColor(id: NodeId, view: BoardView): string {
  return id === "BRIDGER" ? "#c6ef82" : STATUS_COLORS[view.cards[id].state];
}
export function activeExchange(id: AgencyKey, view: BoardView): boolean {
  return view.pulse.includes(id) && view.cards[id].state !== "offline" && !view.finished;
}
export function agencyFields(id: AgencyKey, view: BoardView, fields: { label: string; value: string; after?: string }[]) {
  return fields.map(f => ({ label: f.label, value: !view.cards[id].read ? "Not read yet" :
    view.cards[id].written && f.after ? f.after : f.value }));
}
