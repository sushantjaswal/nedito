// POST /e: one anonymous usage count. Every request is untrusted, so the body is read up to a
// small limit and no further, and anything that is not exactly one known count is refused without
// being stored (src/app/usageEvents.ts holds the lists).
import { APP_ORIGIN } from "../src/app/brand";
import { parseUsageCount, USAGE_BODY_MAX } from "../src/app/usageEvents";

/** The one Analytics Engine call the worker makes; declared here rather than pulling in types. */
export interface UsageDataset {
  writeDataPoint(point: { blobs?: string[]; doubles?: number[]; indexes?: string[] }): void;
}

export interface UsageEnv {
  USAGE?: UsageDataset;
}

/** What Cloudflare reports about where a request came from; only these fields are ever read. */
interface RequestPlace {
  country?: unknown;
  region?: unknown;
  asn?: unknown;
  asOrganization?: unknown;
}

/** Longest place or network name kept; Cloudflare's own are far shorter. */
export const PLACE_MAX = 64;

/**
 * One of Cloudflare's own fields as stored text: a string, trimmed and cut to `max` characters,
 * with no control characters; anything else is "". Cloudflare sets these, not the visitor, but
 * nothing reaches the dataset unbounded.
 */
export function placeText(value: unknown, max = PLACE_MAX): string {
  if (typeof value !== "string") return "";
  // Cut before splitting into characters, so a long value costs no more than a short one.
  // eslint-disable-next-line no-control-regex
  return [...value.slice(0, max * 2).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim()].slice(0, max).join("");
}

/** The network's number as "AS13335", or "" when there is none. */
export function asnText(value: unknown): string {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value < 2 ** 32 ? `AS${value}` : "";
}

const empty = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/** The body as text, or null once it passes `max` bytes; reads no more than that. */
export async function readCapped(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > max) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

export async function handleUsage(request: Request, env: UsageEnv): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  // Only the app itself sends counts; a browser always names the page's origin on a POST.
  if (request.headers.get("Origin") !== APP_ORIGIN) return empty(403);
  const body = await readCapped(request, USAGE_BODY_MAX);
  if (body === null) return empty(413);
  const count = parseUsageCount(body);
  if (!count) return empty(400);
  // Where the count came from, as far as a country, a region and the network that carried it: the
  // network's owner ("a cloud provider" against "a home broadband provider") is what tells a bot
  // from a person. Never the IP address or the city, which can come close to naming someone.
  const place: RequestPlace = (request as Request & { cf?: RequestPlace }).cf ?? {};
  env.USAGE?.writeDataPoint({
    indexes: [count.event],
    blobs: [
      count.event,
      count.value,
      placeText(place.country, 2),
      count.app,
      count.text ?? "",
      placeText(place.region),
      placeText(place.asOrganization),
      asnText(place.asn),
    ],
    doubles: [1],
  });
  return empty(204);
}
