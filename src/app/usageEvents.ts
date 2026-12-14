// The anonymous usage counts: every event the app may report, and every value each may carry.
// Shared by the app (app/usage.ts), which sends them, and the worker (worker/events.ts), which
// accepts nothing else. A count is an event name and at most one short value from these lists —
// never an identifier, never anything from a diagram.
//
// Why these: the hosting dashboard counts every request, crawlers and scanners included, so it
// cannot say how many people use the app. "loaded" is a browser that ran the editor; "acted" is
// someone who did something in it, which a bot does not; "exported" and "template" say what is
// used. See the README's "Your diagrams are yours" for what is said to readers.

export const USAGE_EVENTS = ["loaded", "acted", "exported", "template"] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];

/** What "exported" may name: each way of taking work out of the app. */
export const EXPORT_KINDS = [
  "nedito",
  "png",
  "nedito-png",
  "svg",
  "pdf",
  "gif",
  "pptx",
  "docx",
  "copy-image",
  "share-link",
] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** A template's id, as the registry writes them: lower-case words joined by hyphens. */
const TEMPLATE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TEMPLATE_ID_MAX = 48;

/** The app's version, as package.json writes it. */
const APP_VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** The largest body the worker reads: a count is a few dozen bytes. */
export const USAGE_BODY_MAX = 512;

export interface UsageCount {
  event: UsageEvent;
  /** "" for an event that carries no value. */
  value: string;
  app: string;
}

/** The one value `event` may carry, or null if `value` is not one of them. */
export function checkValue(event: UsageEvent, value: unknown): string | null {
  switch (event) {
    case "loaded":
    case "acted":
      return value === undefined || value === "" ? "" : null;
    case "exported":
      return typeof value === "string" && (EXPORT_KINDS as readonly string[]).includes(value) ? value : null;
    case "template":
      return typeof value === "string" && value.length <= TEMPLATE_ID_MAX && TEMPLATE_ID.test(value) ? value : null;
  }
}

/**
 * Reads one count from a request body, or null for anything that is not exactly one: too long,
 * not JSON, an unknown event, a value it may not carry, or any field beyond the three.
 */
export function parseUsageCount(body: string): UsageCount | null {
  if (body.length === 0 || body.length > USAGE_BODY_MAX) return null;
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (Object.keys(record).some((k) => k !== "e" && k !== "v" && k !== "app")) return null;
  const event = record.e;
  if (typeof event !== "string" || !(USAGE_EVENTS as readonly string[]).includes(event)) return null;
  const value = checkValue(event as UsageEvent, record.v);
  if (value === null) return null;
  if (typeof record.app !== "string" || !APP_VERSION.test(record.app)) return null;
  return { event: event as UsageEvent, value, app: record.app };
}
