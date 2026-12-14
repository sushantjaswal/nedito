// The counts the worker accepts: exactly one known event, with only a value it may carry.
import { describe, expect, it } from "vitest";
import { EXPORT_KINDS, parseUsageCount, USAGE_BODY_MAX } from "./usageEvents";
import { listTemplates } from "../templates/registry";

const body = (o: unknown) => JSON.stringify(o);

describe("parseUsageCount", () => {
  it("reads each event with the value it may carry", () => {
    expect(parseUsageCount(body({ e: "loaded", app: "0.1.0" }))).toEqual({ event: "loaded", value: "", app: "0.1.0" });
    expect(parseUsageCount(body({ e: "acted", v: "", app: "1.2.3" }))).toEqual({ event: "acted", value: "", app: "1.2.3" });
    for (const kind of EXPORT_KINDS) {
      expect(parseUsageCount(body({ e: "exported", v: kind, app: "0.1.0" }))?.value).toBe(kind);
    }
    expect(parseUsageCount(body({ e: "template", v: "kanban-board", app: "0.1.0" }))?.value).toBe("kanban-board");
  });

  it("accepts every template id the registry has", () => {
    for (const entry of listTemplates()) {
      expect(parseUsageCount(body({ e: "template", v: entry.id, app: "0.1.0" })), entry.id).not.toBeNull();
    }
  });

  it("refuses anything that is not exactly one known count", () => {
    const refused = [
      "",
      "not json",
      "[]",
      "null",
      body("loaded"),
      body({ e: "visited", app: "0.1.0" }),
      body({ e: "loaded", v: "something", app: "0.1.0" }),
      body({ e: "exported", v: "exe", app: "0.1.0" }),
      body({ e: "exported", app: "0.1.0" }),
      body({ e: "template", v: "Kanban Board", app: "0.1.0" }),
      body({ e: "template", v: "a".repeat(49), app: "0.1.0" }),
      body({ e: "template", v: "../../x", app: "0.1.0" }),
      body({ e: "loaded" }),
      body({ e: "loaded", app: "latest" }),
      body({ e: "loaded", app: "0.1.0", id: "abc123" }),
      body({ e: "loaded", app: "0.1.0", t: "hello" }),
      body({ e: "loaded", app: "0.1.0", pad: "x".repeat(USAGE_BODY_MAX) }),
    ];
    for (const b of refused) expect(parseUsageCount(b), b.slice(0, 60)).toBeNull();
  });
});
