// Anonymous usage counts: the app tells nedito.app, in one small request per event, that something
// happened — "the editor loaded", "someone did something", "a PNG was exported", "the Kanban
// template was applied". The events and their values are fixed (usageEvents.ts) and the worker
// accepts nothing else (worker/events.ts).
//
// What makes it anonymous: no identifier of any kind, nothing written to the browser for it (the
// on/off preference aside), no cookie, nothing from a diagram, and the request goes to the app's
// own host, nowhere else. "loaded" and "acted" are sent at most once per tab, so a tab that is
// left open does not count twice, and nobody can be followed from one visit to the next.
//
// When nothing is sent at all:
//   - on any host but the hosted app's own: a copy run locally, or someone else's deployment;
//   - in the share-link viewer, whose reader came to look, not to use the app;
//   - once the Preferences switch is off, or before it is ever touched when the browser sends
//     Global Privacy Control.
import { useDocStore } from "../model/store";
import { BRAND } from "./brand";
import { checkText, FEEDBACK_TEXT_MAX, type ExportKind, type FeedbackAnswer, type FeedbackReason, type UsageEvent } from "./usageEvents";
import { APP_VERSION } from "./version";

const KEY = `${BRAND.storagePrefix}:usage`;

/** The path the worker answers counts on. */
export const USAGE_ENDPOINT = "/e";

function sendsGpc(): boolean {
  try {
    return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
  } catch {
    return false;
  }
}

/** The Preferences switch. On by default, unless the browser sends Global Privacy Control. */
export function readUsageEnabled(): boolean {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === "on") return true;
    if (stored === "off") return false;
  } catch {
    // storage blocked: fall through to the default
  }
  return !sendsGpc();
}

export function writeUsageEnabled(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // best-effort, same pattern as motionPreference.ts
  }
}

/** Only the hosted app reports: a copy run anywhere else has no connection to it. */
export function reportsFrom(host: string): boolean {
  return host === BRAND.host;
}

const sentOnce = new Set<UsageEvent>();
let hostOf = (): string => window.location.host;

/** Forget which once-per-tab events were sent, and stand in for the page's host (tests only). */
export function resetUsageForTests(host?: string): void {
  sentOnce.clear();
  hostOf = host === undefined ? () => window.location.host : () => host;
}

/**
 * Whether feedback has anywhere to go: the hosted app, or the dev server, where the request goes
 * nowhere but the feedback toast can still be seen and tested.
 */
export function feedbackAvailable(): boolean {
  return reportsFrom(hostOf()) || import.meta.env.DEV;
}

function post(body: object): void {
  try {
    // A beacon survives the page closing, needs no answer, and carries no cookies to a host that
    // sets none. text/plain keeps it a simple request.
    navigator.sendBeacon?.(USAGE_ENDPOINT, new Blob([JSON.stringify(body)], { type: "text/plain" }));
  } catch {
    // A count that cannot be sent is simply not counted.
  }
}

function send(event: UsageEvent, value = ""): void {
  if (!reportsFrom(hostOf())) return;
  if (useDocStore.getState().ui.viewerMode) return;
  if (!readUsageEnabled()) return;
  if (event === "loaded" || event === "acted") {
    if (sentOnce.has(event)) return;
    sentOnce.add(event);
  }
  post(value ? { e: event, v: value, app: APP_VERSION } : { e: event, app: APP_VERSION });
}

// Feedback is an answer someone chose to give, by tapping it, so it goes even when the counts
// switch is off; only the hosted app sends it, and never from the share-link viewer.
function sendAnswer(body: object): void {
  if (!reportsFrom(hostOf())) return;
  if (useDocStore.getState().ui.viewerMode) return;
  post({ ...body, app: APP_VERSION });
}

/** "Did Nedito do what you needed?": Yes or Not quite. */
export const sendFeedback = (answer: FeedbackAnswer): void => sendAnswer({ e: "feedback", v: answer });

/** What got in the way, with the line typed beside it if there is one (trimmed, cut to fit). */
export function sendReason(reason: FeedbackReason, typed = ""): void {
  // eslint-disable-next-line no-control-regex
  const flat = typed.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ");
  const text = checkText([...flat.trim()].slice(0, FEEDBACK_TEXT_MAX).join(""));
  sendAnswer(text ? { e: "reason", v: reason, t: text } : { e: "reason", v: reason });
}

/** The editor started in this tab. */
export const countLoaded = (): void => send("loaded");
/** Someone did something in this tab: an edit, a template, an opened file. */
export const countActed = (): void => send("acted");
let afterExport: (() => void) | null = null;

/** What else happens when work leaves the app: the feedback toast's offer (onboarding/feedbackPrompt). */
export function setAfterExport(listener: (() => void) | null): void {
  afterExport = listener;
}

/** Work left the app, and how. */
export function countExport(kind: ExportKind): void {
  send("exported", kind);
  afterExport?.();
}
/** A template was applied, by its id. */
export const countTemplate = (id: string): void => {
  send("template", id);
  send("acted");
};
