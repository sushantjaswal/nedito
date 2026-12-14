// When the feedback toast (FeedbackToast.tsx) may ask "Did Nedito do what you needed?" on its own.
// Asking at the wrong moment costs more than the answer is worth, so every rule here leans towards
// not asking:
//   - only just after someone finished something: an export, Save a copy, a copied image or link;
//   - never on the first visit to the app in this browser;
//   - at most once in ASK_EVERY_DAYS, and once per visit;
//   - never again after MAX_CLOSES closes without an answer, or after "Don't ask again";
//   - never while anything else is open — a dialog, the tour, a notice, the export reminder — the
//     offer waits up to OFFER_WINDOW_MS for those to close, then lapses;
//   - never once the diagram changes after the export: they are back at work;
//   - never when the Preferences switch is off, in the share-link viewer, or on a copy of the app
//     anywhere but the hosted one, which has nowhere to send the answer.
// What is remembered for this lives in this browser only and is never sent: how many visits, when
// it last asked, how many closes, and "Don't ask again".
import { useEffect } from "react";
import { BRAND } from "../app/brand";
import { reportsFrom, setAfterExport } from "../app/usage";
import type { FeedbackReason } from "../app/usageEvents";
import { TOUR_LAST_STEP, useDocStore, type UiState } from "../model/store";

/** The fixed choices after "Not quite", with the words the toast shows for each. */
export const REASON_LABELS: Record<FeedbackReason, string> = {
  shape: "Couldn't find a shape",
  connect: "Connecting or moving things",
  export: "Export didn't look right",
  slow: "Too slow",
  other: "Something else",
};

/** How long "Thanks" stays before it closes by itself. */
export const THANKS_MS = 4000;

export const ASK_EVERY_DAYS = 30;
export const MAX_CLOSES = 2;
/** How long after finishing something the toast appears. */
export const ASK_DELAY_MS = 2000;
/** How long an offer waits for whatever else is open to close before it lapses. */
export const OFFER_WINDOW_MS = 60_000;

const MEMORY_KEY = `${BRAND.storagePrefix}:feedback`;
const ASK_KEY = `${BRAND.storagePrefix}:askFeedback`;

export interface FeedbackMemory {
  /** Visits to the app in this browser, this one included. */
  visits: number;
  /** When the toast last asked on its own, as an ISO date. */
  lastAsked?: string;
  /** Closes without an answer. */
  closes: number;
  /** "Don't ask again". */
  never: boolean;
}

const FRESH: FeedbackMemory = { visits: 0, closes: 0, never: false };

export function readFeedbackMemory(): FeedbackMemory {
  try {
    const raw = localStorage.getItem(MEMORY_KEY);
    if (!raw || raw.length > 500) return { ...FRESH };
    const data = JSON.parse(raw) as Partial<FeedbackMemory>;
    return {
      visits: Number.isFinite(data.visits) ? Math.max(0, Math.floor(data.visits as number)) : 0,
      lastAsked: typeof data.lastAsked === "string" ? data.lastAsked : undefined,
      closes: Number.isFinite(data.closes) ? Math.max(0, Math.floor(data.closes as number)) : 0,
      never: data.never === true,
    };
  } catch {
    return { ...FRESH };
  }
}

function writeFeedbackMemory(memory: FeedbackMemory): void {
  try {
    localStorage.setItem(MEMORY_KEY, JSON.stringify(memory));
  } catch {
    // best-effort: at worst it asks once more than it should, at most once a month
  }
}

const updateMemory = (change: (m: FeedbackMemory) => Partial<FeedbackMemory>) => {
  const memory = readFeedbackMemory();
  writeFeedbackMemory({ ...memory, ...change(memory) });
};

/** The Preferences switch "Ask me for feedback now and then". On by default. */
export function readAskEnabled(): boolean {
  try {
    return localStorage.getItem(ASK_KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeAskEnabled(on: boolean): void {
  try {
    localStorage.setItem(ASK_KEY, on ? "on" : "off");
  } catch {
    // best-effort
  }
}

/** Whether this browser's history allows asking now: the rules that outlast a visit. */
export function memoryAllowsAsking(memory: FeedbackMemory, now: Date): boolean {
  if (memory.never || memory.closes >= MAX_CLOSES) return false;
  if (memory.visits < 2) return false;
  if (!memory.lastAsked) return true;
  const last = Date.parse(memory.lastAsked);
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= ASK_EVERY_DAYS * 24 * 60 * 60 * 1000;
}

/** Anything open that the toast must not appear beside or on top of. */
export function somethingElseOpen(s: { ui: UiState }): boolean {
  const ui = s.ui;
  return (
    ui.viewerMode ||
    ui.notice !== null ||
    ui.onboarding.reminderOpen ||
    (ui.onboarding.tourStep >= 1 && ui.onboarding.tourStep <= TOUR_LAST_STEP) ||
    ui.paletteOpen ||
    ui.preferencesOpen ||
    ui.aboutOpen ||
    ui.shareDialogOpen ||
    ui.pptxDialogOpen ||
    ui.gifDialogOpen ||
    ui.shortcutsDialogOpen ||
    ui.pageSettingsOpen ||
    ui.findReplaceOpen ||
    ui.pendingTemplateId !== null ||
    ui.feedbackStep !== "closed"
  );
}

// Per visit: whether it has asked already, and the diagram as it was when the offer was made.
let askedThisVisit = false;
let docAtOffer: unknown = null;
let hostOf = (): string => window.location.host;

/** Start a fresh visit, standing in for the page's host (tests only). */
export function resetFeedbackPromptForTests(host?: string): void {
  askedThisVisit = false;
  docAtOffer = null;
  hostOf = host === undefined ? () => window.location.host : () => host;
}

/** Someone just finished something: offer to ask, if every rule allows it. */
export function offerFeedback(now = new Date()): void {
  const s = useDocStore.getState();
  if (askedThisVisit || s.ui.viewerMode || !reportsFrom(hostOf()) || !readAskEnabled()) return;
  if (!memoryAllowsAsking(readFeedbackMemory(), now)) return;
  docAtOffer = s.doc;
  s.setFeedbackOffer(now.getTime());
}

/** The toast was closed without an answer (×). */
export function noteFeedbackClosed(): void {
  updateMemory((m) => ({ closes: m.closes + 1 }));
}

/** "Don't ask again". */
export function noteFeedbackNever(): void {
  updateMemory(() => ({ never: true }));
}

/**
 * Counts this visit, and turns a pending offer into the toast once nothing else is open — or drops
 * it once the diagram changes or the offer is too old.
 */
export function useFeedbackPrompt(): void {
  useEffect(() => {
    updateMemory((m) => ({ visits: m.visits + 1 }));
    setAfterExport(() => offerFeedback());
    return () => setAfterExport(null);
  }, []);

  const offerAt = useDocStore((s) => s.ui.feedbackOfferAt);
  const blocked = useDocStore(somethingElseOpen);

  useEffect(() => {
    if (offerAt === null || blocked) return;
    const lapse = () => useDocStore.getState().setFeedbackOffer(null);
    if (Date.now() - offerAt > OFFER_WINDOW_MS) {
      lapse();
      return;
    }
    // Two seconds after finishing, or a moment after whatever else was open closes.
    const wait = Math.max(offerAt + ASK_DELAY_MS - Date.now(), 1200);
    const timer = window.setTimeout(() => {
      const s = useDocStore.getState();
      lapse();
      if (s.doc !== docAtOffer || somethingElseOpen(s) || askedThisVisit) return;
      askedThisVisit = true;
      updateMemory(() => ({ lastAsked: new Date().toISOString() }));
      s.setFeedbackStep("ask");
    }, wait);
    return () => window.clearTimeout(timer);
  }, [offerAt, blocked]);
}
