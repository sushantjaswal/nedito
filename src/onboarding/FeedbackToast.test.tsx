// The feedback toast, step by step: each answer goes the moment it is given, closing sends
// nothing, and it never takes the keyboard focus.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND, SPONSOR_URL } from "../app/brand";
import { resetUsageForTests } from "../app/usage";
import { parseUsageCount } from "../app/usageEvents";
import { useDocStore } from "../model/store";
import { readFeedbackMemory, REASON_LABELS, THANKS_MS } from "./feedbackPrompt";
import { FeedbackToast } from "./FeedbackToast";

let beacon: ReturnType<typeof vi.fn>;

async function sent() {
  return Promise.all(
    beacon.mock.calls.map(async (call) => {
      const blob = (call as unknown as [string, Blob])[1];
      const text = await blob.text();
      expect(parseUsageCount(text), text).not.toBeNull();
      return JSON.parse(text) as Record<string, string>;
    }),
  );
}

function open() {
  render(<FeedbackToast />);
  act(() => useDocStore.getState().setFeedbackStep("ask"));
}

describe("FeedbackToast", () => {
  beforeEach(() => {
    localStorage.clear();
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    resetUsageForTests(BRAND.host);
    act(() => {
      useDocStore.getState().setFeedbackStep("closed");
      useDocStore.getState().setAboutOpen(false);
      useDocStore.setState((s) => ({ ui: { ...s.ui, viewerMode: false } }));
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    resetUsageForTests();
  });

  it("asks without taking the focus away from the work", () => {
    const before = document.createElement("button");
    document.body.appendChild(before);
    before.focus();
    open();
    expect(screen.getByRole("status", { name: "Feedback" })).toHaveTextContent(`Did ${BRAND.name} do what you needed?`);
    expect(document.activeElement).toBe(before);
    before.remove();
  });

  it("Yes: sends the answer at once, then thanks and offers ways to help", async () => {
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-yes"));
    expect(await sent()).toEqual([{ e: "feedback", v: "yes", app: expect.any(String) }]);
    expect(screen.getByText("Glad it helped.")).toBeInTheDocument();
    expect(screen.getByTestId("nd-feedback-star")).toHaveAttribute("href", BRAND.repository);
    // No Sponsors listing yet: no Sponsor button, and the other ways to help instead.
    expect(SPONSOR_URL).toBeNull();
    expect(screen.queryByTestId("nd-feedback-sponsor")).toBeNull();
    fireEvent.click(screen.getByTestId("nd-feedback-ways"));
    expect(useDocStore.getState().ui.feedbackStep).toBe("closed");
    expect(useDocStore.getState().ui.aboutOpen).toBe(true);
    expect(useDocStore.getState().ui.aboutSection).toBe("support");
  });

  it("Not quite: a fixed reason is required, the line is optional, and both go together", async () => {
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-no"));
    expect(screen.getByText("What got in the way?")).toBeInTheDocument();
    expect([...screen.getAllByRole("button", { pressed: false })].map((b) => b.textContent)).toEqual(Object.values(REASON_LABELS));
    const send = screen.getByTestId("nd-feedback-send");
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByTestId("nd-feedback-reason-connect"));
    expect(screen.getByTestId("nd-feedback-reason-connect")).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByTestId("nd-feedback-text"), { target: { value: "  Lines snap\tto the wrong side  " } });
    expect(send).toBeEnabled();
    fireEvent.click(send);
    const bodies = await sent();
    expect(bodies).toEqual([
      { e: "feedback", v: "no", app: expect.any(String) },
      { e: "reason", v: "connect", t: "Lines snap to the wrong side", app: expect.any(String) },
    ]);
    expect(screen.getByText("Thanks, that helps.")).toBeInTheDocument();
  });

  it("thanks, then closes by itself", () => {
    vi.useFakeTimers();
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-no"));
    fireEvent.click(screen.getByTestId("nd-feedback-reason-slow"));
    fireEvent.click(screen.getByTestId("nd-feedback-send"));
    act(() => vi.advanceTimersByTime(THANKS_MS + 10));
    expect(screen.queryByTestId("nd-feedback")).toBeNull();
  });

  it("the line is capped at 140 characters", () => {
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-no"));
    expect(screen.getByTestId("nd-feedback-text")).toHaveAttribute("maxLength", "140");
  });

  it("closing or skipping sends nothing; × before answering is remembered, Don't ask again too", () => {
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-close"));
    expect(screen.queryByTestId("nd-feedback")).toBeNull();
    expect(readFeedbackMemory().closes).toBe(1);
    act(() => useDocStore.getState().setFeedbackStep("ask"));
    fireEvent.click(screen.getByTestId("nd-feedback-never"));
    expect(readFeedbackMemory().never).toBe(true);
    expect(beacon).not.toHaveBeenCalled();
  });

  it("sends nothing from another host, and shows nothing in the share-link viewer", () => {
    resetUsageForTests("localhost:5173");
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-yes"));
    expect(beacon).not.toHaveBeenCalled();
    act(() => useDocStore.setState((s) => ({ ui: { ...s.ui, viewerMode: true } })));
    act(() => useDocStore.getState().setFeedbackStep("ask"));
    expect(screen.queryByTestId("nd-feedback")).toBeNull();
  });

  it("sends an answer even with the counts switched off: it was given on purpose", async () => {
    localStorage.setItem(`${BRAND.storagePrefix}:usage`, "off");
    open();
    fireEvent.click(screen.getByTestId("nd-feedback-yes"));
    expect((await sent()).map((b) => b.v)).toEqual(["yes"]);
  });
});
