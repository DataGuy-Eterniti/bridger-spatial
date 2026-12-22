// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Spatial from "../pages/SpatialWorkflow";
import { DATA, derive } from "../scenarios/player";
import { activeExchange, agencyFields, NODES } from "../spatial/model";

const scene = vi.hoisted(() => ({ move: vi.fn(), update: vi.fn(), dispose: vi.fn() }));
const create = vi.hoisted(() => vi.fn());
vi.mock("../spatial/scene", () => ({ createScene: create }));
function isVisible(element: HTMLElement): boolean {
  if (!element.isConnected) return false;
  for (let target: HTMLElement | null = element; target; target = target.parentElement) {
    const style = window.getComputedStyle(target);
    if (target.hidden || style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || style.opacity === "0") return false;
  }
  return true;
}
const get = (id: string) => DATA.scenarios.find(s => s.id === id)!;
function open(id = "S02") { return render(<MemoryRouter initialEntries={[`/spatial?scenario=${id}`]}><Spatial /></MemoryRouter>); }
beforeEach(() => { vi.clearAllMocks(); create.mockReturnValue(scene); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Spatial scenario semantics", () => {
  it("only includes the existing three integrations and a logical hub", () => {
    expect(NODES.map(n => n.id).sort()).toEqual(["BRIDGER", "FRSC", "KWIRS", "VIO"]);
  });
  it("hides unread fields and only applies recorded payment syncs", () => {
    const sc = get("S02");
    expect(agencyFields("FRSC", derive(sc, 0), sc.agencies.FRSC.fields).every(f => f.value === "Not read yet")).toBe(true);
    const write = sc.steps.findIndex(s => s.kind === "write");
    expect(agencyFields("FRSC", derive(sc, write), sc.agencies.FRSC.fields).find(f => f.label === "Payment")?.value).toBe("PENDING");
    expect(agencyFields("FRSC", derive(sc, write + 1), sc.agencies.FRSC.fields).find(f => f.label === "Payment")?.value).toBe("VERIFIED");
  });
  it("does not animate successful exchanges for outages or completed replays", () => {
    const sc = get("S05");
    const outage = sc.steps.findIndex(s => s.kind === "outage");
    expect(activeExchange("FRSC", derive(sc, outage + 1))).toBe(false);
    expect(activeExchange("FRSC", derive(get("S02"), 1))).toBe(true);
    expect(activeExchange("FRSC", derive(get("S02"), get("S02").steps.length))).toBe(false);
  });
});

describe("Spatial controls and lifecycle", () => {
  it("selects panels, sends camera controls and disposes the scene", () => {
    const result = open();
    fireEvent.click(screen.getByRole("button", { name: /FRSC/ }));
    expect(document.body.contains(within(screen.getByRole("complementary")).getByRole("heading", { name: "FRSC" }))).toBe(true);
    expect(screen.getAllByText("Not read yet").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(scene.move).toHaveBeenCalledWith("in");
    result.unmount(); expect(scene.dispose).toHaveBeenCalledOnce();
  });
  it("plays, pauses, steps and resets without fetching or writing records", () => {
    vi.useFakeTimers(); const fetch = vi.fn(); vi.stubGlobal("fetch", fetch); open();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => vi.advanceTimersByTime(1300));
    expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    act(() => vi.advanceTimersByTime(10000));
    expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "Reset replay" }));
    expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("0");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("switches all nine scenarios and resets stale selection and playback", () => {
    open();
    for (const sc of DATA.scenarios) {
      fireEvent.change(screen.getByLabelText("Scenario"), { target: { value: sc.id } });
      expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("0");
      for (let i = 0; i < sc.steps.length; i++) fireEvent.click(screen.getByRole("button", { name: "Next step" }));
      expect((screen.getByRole("button", { name: "Next step" }) as HTMLButtonElement).disabled).toBe(true);
      expect(document.body.contains(within(screen.getByRole("complementary")).getByText(sc.outcome.verdict))).toBe(true);
      expect((screen.getByRole("link", { name: /Open full scenario/ })).getAttribute("href")).toBe(`/scenarios#${sc.anchor}`);
    }
  });
  it("pauses when the tab is hidden", () => {
    open(); fireEvent.click(screen.getByRole("button", { name: "Play" }));
    const spy = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(document.body.contains(screen.getByRole("button", { name: "Play" }))).toBe(true); spy.mockRestore();
  });
  it("keeps panels and replay functional without WebGL", () => {
    create.mockImplementationOnce(() => { throw new Error("WebGL unavailable"); }); open();
    expect(document.body.contains(screen.getByRole("heading", { name: "3D rendering unavailable" }))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next step" }));
    expect((screen.getByRole("progressbar")).getAttribute("value")).toBe("1");
  });
  it("reports context loss and preserves non-3D controls", () => {
    open(); act(() => create.mock.calls[0][2]());
    expect(document.body.contains(screen.getByRole("heading", { name: "3D rendering unavailable" }))).toBe(true);
    expect(isVisible(screen.getByRole("group", { name: "Agency selection" }))).toBe(true);
  });
  it("honours reduced motion without autoplay", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    open(); expect(document.body.contains(screen.getByText(/Reduced motion: packet animation/))).toBe(true);
    expect(scene.update.mock.calls.at(-1)?.slice(2)).toEqual([false, true]);
  });
});
