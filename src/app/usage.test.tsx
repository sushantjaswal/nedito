// What the app sends, and when it sends nothing at all.
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDocStore } from "../model/store";
import { BRAND } from "./brand";
import {
  countActed,
  countExport,
  countLoaded,
  countTemplate,
  readUsageEnabled,
  reportsFrom,
  resetUsageForTests,
  USAGE_ENDPOINT,
  writeUsageEnabled,
} from "./usage";
import { parseUsageCount } from "./usageEvents";

let beacon: ReturnType<typeof vi.fn>;

async function sent(): Promise<unknown[]> {
  return Promise.all(beacon.mock.calls.map(async (call) => {
    const [url, blob] = call as unknown as [string, Blob];
    expect(url).toBe(USAGE_ENDPOINT);
    expect(blob.type).toBe("text/plain");
    return JSON.parse(await blob.text());
  }));
}

describe("usage counts", () => {
  beforeEach(() => {
    localStorage.clear();
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    Object.defineProperty(navigator, "globalPrivacyControl", { value: undefined, configurable: true });
    resetUsageForTests(BRAND.host);
    act(() => useDocStore.setState((s) => ({ ui: { ...s.ui, viewerMode: false } })));
  });
  afterEach(() => resetUsageForTests());

  it("sends counts the worker accepts, and nothing that names anyone", async () => {
    countLoaded();
    countExport("png");
    countTemplate("kanban-board");
    const bodies = await sent();
    expect(bodies.map((b) => (b as { e: string }).e)).toEqual(["loaded", "exported", "template", "acted"]);
    for (const b of bodies) {
      expect(parseUsageCount(JSON.stringify(b))).not.toBeNull();
      expect(Object.keys(b as object).sort()).toEqual(expect.arrayContaining(["app", "e"]));
    }
  });

  it("sends 'loaded' and 'acted' once per tab", async () => {
    countLoaded();
    countLoaded();
    countActed();
    countActed();
    countExport("svg");
    countExport("svg");
    expect((await sent()).map((b) => (b as { e: string }).e)).toEqual(["loaded", "acted", "exported", "exported"]);
  });

  it("sends nothing from any other host: a local copy or someone else's deployment", () => {
    expect(reportsFrom(BRAND.host)).toBe(true);
    for (const host of ["localhost:5173", `www.${BRAND.host}`, "example.com", ""]) expect(reportsFrom(host)).toBe(false);
    resetUsageForTests("localhost:5173");
    countLoaded();
    countExport("png");
    expect(beacon).not.toHaveBeenCalled();
  });

  it("sends nothing in the share-link viewer", () => {
    act(() => useDocStore.setState((s) => ({ ui: { ...s.ui, viewerMode: true } })));
    countLoaded();
    countExport("png");
    expect(beacon).not.toHaveBeenCalled();
  });

  it("sends nothing once the switch is off", () => {
    writeUsageEnabled(false);
    expect(readUsageEnabled()).toBe(false);
    countLoaded();
    expect(beacon).not.toHaveBeenCalled();
    writeUsageEnabled(true);
    countLoaded();
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it("starts off when the browser sends Global Privacy Control, until the reader turns it on", () => {
    Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
    expect(readUsageEnabled()).toBe(false);
    countLoaded();
    expect(beacon).not.toHaveBeenCalled();
    writeUsageEnabled(true);
    expect(readUsageEnabled()).toBe(true);
  });

  it("writes nothing to the browser but the switch itself", () => {
    countLoaded();
    countExport("pdf");
    expect(Object.keys(localStorage)).toEqual([]);
    expect(document.cookie).toBe("");
  });
});

describe("useUsageCounts", () => {
  beforeEach(() => {
    localStorage.clear();
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    resetUsageForTests(BRAND.host);
    act(() => useDocStore.getState().loadDoc(useDocStore.getState().doc));
  });
  afterEach(() => resetUsageForTests());

  it("counts the editor loading, and 'acted' only once something lands on the undo history", async () => {
    const { renderHook } = await import("@testing-library/react");
    const { useUsageCounts } = await import("./useUsageCounts");
    renderHook(() => useUsageCounts());
    expect((await sent()).map((b) => (b as { e: string }).e)).toEqual(["loaded"]);
    // Loading a document (the first-visit sample does) clears the history: nobody acted yet.
    act(() => useDocStore.getState().loadDoc(useDocStore.getState().doc));
    expect(beacon).toHaveBeenCalledTimes(1);
    act(() => useDocStore.getState().setDiagramBackground("#fafafa"));
    expect((await sent()).map((b) => (b as { e: string }).e)).toEqual(["loaded", "acted"]);
  });
});

describe("Preferences › Send anonymous usage counts", () => {
  it("shows the switch's state and remembers it per browser", async () => {
    localStorage.clear();
    const { render, screen, fireEvent } = await import("@testing-library/react");
    const { PreferencesDialog } = await import("./PreferencesDialog");
    render(<PreferencesDialog />);
    act(() => useDocStore.getState().setPreferencesOpen(true));
    const toggle = screen.getByTestId("nd-pref-usage") as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
    expect(readUsageEnabled()).toBe(false);
    fireEvent.click(toggle);
    expect(readUsageEnabled()).toBe(true);
    act(() => useDocStore.getState().setPreferencesOpen(false));
  });
});
