// POST /e, as the worker sees it: only the app's own origin, only a small body, only a known
// count — and what it stores is the event, its value, the version, and where it came from as far as
// country, region and network, nothing more: never the IP address, the city or the browser.
import { describe, expect, it, vi } from "vitest";
import { APP_ORIGIN } from "../src/app/brand";
import { asnText, handleUsage, placeText, PLACE_MAX, readCapped } from "./events";

function post(body: BodyInit | null, headers: Record<string, string> = {}, cf?: unknown): Request {
  const request = new Request("https://nedito.app/e", {
    method: "POST",
    body,
    headers: { Origin: APP_ORIGIN, "Content-Type": "text/plain", ...headers },
  });
  if (cf) Object.defineProperty(request, "cf", { value: cf });
  return request;
}

function env() {
  const writeDataPoint = vi.fn();
  return { env: { USAGE: { writeDataPoint } }, writeDataPoint };
}

describe("POST /e", () => {
  it("stores one count: event, value, version, country, region and network, and nothing else", async () => {
    const { env: e, writeDataPoint } = env();
    const response = await handleUsage(
      post(JSON.stringify({ e: "exported", v: "png", app: "0.1.0" }), {
        "User-Agent": "Mozilla/5.0 test",
        "CF-Connecting-IP": "203.0.113.9",
        Cookie: "a=b",
      }, {
        country: "NZ",
        region: "Wellington Region",
        regionCode: "WGN",
        city: "Lower Hutt",
        postalCode: "5010",
        latitude: "-41.2",
        longitude: "174.9",
        timezone: "Pacific/Auckland",
        asn: 1234,
        asOrganization: "Example Broadband",
        clientTcpRtt: 42,
      }),
      e,
    );
    expect(response.status).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledTimes(1);
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["exported"],
      blobs: ["exported", "png", "NZ", "0.1.0", "", "Wellington Region", "Example Broadband", "AS1234"],
      doubles: [1],
    });
    const stored = JSON.stringify(writeDataPoint.mock.calls);
    for (const leak of ["203.0.113.9", "Mozilla", "Lower Hutt", "5010", "-41.2", "174.9", "Pacific/Auckland", "a=b", "WGN"]) {
      expect(stored).not.toContain(leak);
    }
  });

  it("refuses other methods, other origins and anything but a known count, storing nothing", async () => {
    const { env: e, writeDataPoint } = env();
    const get = new Request("https://nedito.app/e", { method: "GET" });
    expect((await handleUsage(get, e)).status).toBe(405);
    const ok = JSON.stringify({ e: "loaded", app: "0.1.0" });
    expect((await handleUsage(post(ok, { Origin: "https://evil.example" }), e)).status).toBe(403);
    expect((await handleUsage(new Request("https://nedito.app/e", { method: "POST", body: ok }), e)).status).toBe(403);
    expect((await handleUsage(post("{\"e\":\"visited\",\"app\":\"0.1.0\"}"), e)).status).toBe(400);
    expect((await handleUsage(post("not json"), e)).status).toBe(400);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it("stops reading a body past the limit, whatever Content-Length claims", async () => {
    const { env: e, writeDataPoint } = env();
    expect((await handleUsage(post("x".repeat(1100)), e)).status).toBe(413);
    // A stream that never ends is cut off after the limit rather than read to the end.
    let pulled = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(256));
      },
    });
    const request = new Request("https://nedito.app/e", { method: "POST", body: endless, duplex: "half" } as RequestInit);
    expect(await readCapped(request, 512)).toBeNull();
    expect(pulled).toBeLessThan(10);
    expect(writeDataPoint).not.toHaveBeenCalled();
  });

  it("refuses bytes that are not UTF-8", async () => {
    const request = post(new Uint8Array([0xff, 0xfe, 0x7b]));
    expect(await readCapped(request, 512)).toBeNull();
  });

  it("keeps Cloudflare's place and network fields short and plain, whatever they hold", async () => {
    expect(placeText("  Île-de-France ")).toBe("Île-de-France");
    expect(placeText("Evil\nCorp\u2028Ltd\u0007")).toBe("Evil Corp Ltd");
    expect([...placeText("あ".repeat(500))]).toHaveLength(PLACE_MAX);
    expect(placeText("x".repeat(10_000_000))).toHaveLength(PLACE_MAX);
    for (const odd of [undefined, null, 42, {}, ["a"]]) expect(placeText(odd)).toBe("");
    expect(asnText(13335)).toBe("AS13335");
    for (const odd of [0, -1, 1.5, 2 ** 32, "13335", NaN, undefined]) expect(asnText(odd)).toBe("");

    const { env: e, writeDataPoint } = env();
    const cf = { country: "GBR-extra", region: 7, asn: "AS1", asOrganization: "A".repeat(300) };
    expect((await handleUsage(post(JSON.stringify({ e: "loaded", app: "0.1.0" }), {}, cf), e)).status).toBe(204);
    expect(writeDataPoint.mock.calls[0][0].blobs).toEqual(["loaded", "", "GB", "0.1.0", "", "", "A".repeat(PLACE_MAX), ""]);
  });

  it("still answers when no dataset is bound (a preview deploy)", async () => {
    const response = await handleUsage(post(JSON.stringify({ e: "loaded", app: "0.1.0" })), {});
    expect(response.status).toBe(204);
  });
});

describe("POST /e, feedback", () => {
  it("keeps a reason's typed line, and nothing else beside it", async () => {
    const { env: e, writeDataPoint } = env();
    const body = JSON.stringify({ e: "reason", v: "connect", t: "  Lines snap to the wrong side  ", app: "0.1.0" });
    expect((await handleUsage(post(body, {}, { country: "DE" }), e)).status).toBe(204);
    expect(writeDataPoint).toHaveBeenCalledWith({
      indexes: ["reason"],
      blobs: ["reason", "connect", "DE", "0.1.0", "Lines snap to the wrong side", "", "", ""],
      doubles: [1],
    });
  });

  it("stores a one-tap answer with no line", async () => {
    const { env: e, writeDataPoint } = env();
    expect((await handleUsage(post(JSON.stringify({ e: "feedback", v: "yes", app: "0.1.0" })), e)).status).toBe(204);
    expect(writeDataPoint.mock.calls[0][0].blobs).toEqual(["feedback", "yes", "", "0.1.0", "", "", "", ""]);
  });
});
