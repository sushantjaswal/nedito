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
  const country = (request as Request & { cf?: { country?: unknown } }).cf?.country;
  env.USAGE?.writeDataPoint({
    indexes: [count.event],
    blobs: [count.event, count.value, typeof country === "string" ? country.slice(0, 2) : "", count.app, count.text ?? ""],
    doubles: [1],
  });
  return empty(204);
}
