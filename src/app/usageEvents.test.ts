// The counts the worker accepts: exactly one known event, with only a value it may carry.
import { describe, expect, it } from "vitest";
import { checkText, EXPORT_KINDS, FEEDBACK_REASONS, FEEDBACK_TEXT_MAX, parseUsageCount, USAGE_BODY_MAX } from "./usageEvents";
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

describe("feedback counts", () => {
  it("reads the answers and the reasons, a reason with its line", () => {
    expect(parseUsageCount(body({ e: "feedback", v: "yes", app: "0.1.0" }))).toEqual({ event: "feedback", value: "yes", app: "0.1.0" });
    expect(parseUsageCount(body({ e: "feedback", v: "no", app: "0.1.0" }))?.value).toBe("no");
    for (const reason of FEEDBACK_REASONS) expect(parseUsageCount(body({ e: "reason", v: reason, app: "0.1.0" }))?.value).toBe(reason);
    expect(parseUsageCount(body({ e: "reason", v: "slow", t: " Big diagrams lag ", app: "0.1.0" }))).toEqual({
      event: "reason",
      value: "slow",
      app: "0.1.0",
      text: "Big diagrams lag",
    });
    // 140 characters, counted as characters, not UTF-16 units.
    expect(parseUsageCount(body({ e: "reason", v: "other", t: "🙂".repeat(FEEDBACK_TEXT_MAX), app: "0.1.0" }))).not.toBeNull();
  });

  it("refuses a line anywhere but on a reason, too long, empty, or carrying control characters", () => {
    const refused = [
      body({ e: "feedback", v: "maybe", app: "0.1.0" }),
      body({ e: "feedback", v: "yes", t: "great", app: "0.1.0" }),
      body({ e: "loaded", t: "hi", app: "0.1.0" }),
      body({ e: "reason", v: "bugs", app: "0.1.0" }),
      body({ e: "reason", v: "other", t: "x".repeat(FEEDBACK_TEXT_MAX + 1), app: "0.1.0" }),
      body({ e: "reason", v: "other", t: "   ", app: "0.1.0" }),
      body({ e: "reason", v: "other", t: 42, app: "0.1.0" }),
      body({ e: "reason", v: "other", t: "two\nlines", app: "0.1.0" }),
      body({ e: "reason", v: "other", t: "bell\u0007", app: "0.1.0" }),
      body({ e: "reason", v: "other", t: "sep x", app: "0.1.0" }),
    ];
    for (const b of refused) expect(parseUsageCount(b), b).toBeNull();
    expect(checkText("  fine  ")).toBe("fine");
  });
});
