// When the feedback toast may ask on its own: only just after finishing something, never on a
// first visit, rarely, never beside anything else, never once they are back at work.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "../app/brand";
import { countExport, resetUsageForTests } from "../app/usage";
import { useDocStore } from "../model/store";
import {
  ASK_DELAY_MS,
  ASK_EVERY_DAYS,
  memoryAllowsAsking,
  noteFeedbackClosed,
  noteFeedbackNever,
  OFFER_WINDOW_MS,
  readFeedbackMemory,
  resetFeedbackPromptForTests,
  useFeedbackPrompt,
  writeAskEnabled,
} from "./feedbackPrompt";

const DAY = 24 * 60 * 60 * 1000;
const step = () => useDocStore.getState().ui.feedbackStep;

/** A second visit: the hook counts one visit each time it mounts. */
function secondVisit() {
  const first = renderHook(() => useFeedbackPrompt());
  first.unmount();
  return renderHook(() => useFeedbackPrompt());
}

describe("memoryAllowsAsking", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  it("asks from the second visit, then once a month at most", () => {
    expect(memoryAllowsAsking({ visits: 1, closes: 0, never: false }, now)).toBe(false);
    expect(memoryAllowsAsking({ visits: 2, closes: 0, never: false }, now)).toBe(true);
    const recently = new Date(now.getTime() - (ASK_EVERY_DAYS - 1) * DAY).toISOString();
    const longAgo = new Date(now.getTime() - ASK_EVERY_DAYS * DAY).toISOString();
    expect(memoryAllowsAsking({ visits: 9, closes: 0, never: false, lastAsked: recently }, now)).toBe(false);
    expect(memoryAllowsAsking({ visits: 9, closes: 0, never: false, lastAsked: longAgo }, now)).toBe(true);
  });

  it("stops for good after two closes or Don't ask again", () => {
    expect(memoryAllowsAsking({ visits: 9, closes: 1, never: false }, now)).toBe(true);
    expect(memoryAllowsAsking({ visits: 9, closes: 2, never: false }, now)).toBe(false);
    expect(memoryAllowsAsking({ visits: 9, closes: 0, never: true }, now)).toBe(false);
  });

  it("reads back garbage as a fresh memory, not a crash", () => {
    localStorage.setItem(`${BRAND.storagePrefix}:feedback`, "{not json");
    expect(readFeedbackMemory()).toEqual({ visits: 0, closes: 0, never: false });
    localStorage.setItem(`${BRAND.storagePrefix}:feedback`, JSON.stringify({ visits: "lots", closes: -3, never: "yes" }));
    expect(readFeedbackMemory()).toEqual({ visits: 0, closes: 0, never: false, lastAsked: undefined });
  });
});

describe("the offer after an export", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    resetFeedbackPromptForTests(BRAND.host);
    resetUsageForTests(BRAND.host);
    Object.defineProperty(navigator, "sendBeacon", { value: vi.fn(() => true), configurable: true });
    act(() => {
      useDocStore.getState().setFeedbackStep("closed");
      useDocStore.getState().setFeedbackOffer(null);
      useDocStore.setState((s) => ({ ui: { ...s.ui, notice: null, viewerMode: false } }));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    resetFeedbackPromptForTests();
    resetUsageForTests();
  });

  it("asks two seconds after an export, on a later visit, and remembers when", () => {
    secondVisit();
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(ASK_DELAY_MS - 100));
    expect(step()).toBe("closed");
    act(() => vi.advanceTimersByTime(200));
    expect(step()).toBe("ask");
    expect(readFeedbackMemory().lastAsked).toBeDefined();
  });

  it("never asks on the first visit", () => {
    renderHook(() => useFeedbackPrompt());
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
  });

  it("asks once per visit at most", () => {
    secondVisit();
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(ASK_DELAY_MS + 100));
    act(() => useDocStore.getState().setFeedbackStep("closed"));
    act(() => countExport("svg"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
  });

  it("drops the offer once they are back at work", () => {
    secondVisit();
    act(() => countExport("png"));
    act(() => useDocStore.getState().setDiagramBackground("#fafafa"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
  });

  it("waits while something else is open, then asks a moment after it closes", () => {
    secondVisit();
    act(() => useDocStore.getState().showNotice({ message: "A tip", tone: "info" }));
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(step()).toBe("closed");
    act(() => useDocStore.getState().dismissNotice());
    act(() => vi.advanceTimersByTime(1300));
    expect(step()).toBe("ask");
  });

  it("lets the offer lapse if the other thing stays open too long", () => {
    secondVisit();
    act(() => useDocStore.getState().setAboutOpen(true));
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS + 1000));
    act(() => useDocStore.getState().setAboutOpen(false));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
  });

  it("never asks when switched off, from another host, or after Don't ask again or two closes", () => {
    secondVisit();
    writeAskEnabled(false);
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
    writeAskEnabled(true);

    resetFeedbackPromptForTests("localhost:5173");
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");

    resetFeedbackPromptForTests(BRAND.host);
    noteFeedbackNever();
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");

    localStorage.clear();
    secondVisit();
    noteFeedbackClosed();
    noteFeedbackClosed();
    act(() => countExport("png"));
    act(() => vi.advanceTimersByTime(OFFER_WINDOW_MS));
    expect(step()).toBe("closed");
  });
});
