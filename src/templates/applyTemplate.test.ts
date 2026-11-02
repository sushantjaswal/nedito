import { describe, expect, it } from "vitest";
import { applyTemplate, instantiate, uniquePageTitle } from "./applyTemplate";
import { loadTemplate } from "./registry";
import { validateDoc } from "../model/validate";
import { createEmptyDoc, useDocStore } from "../model/store";
import type { DiagramDocument, NestedNode } from "../model/types";

/** Deterministic ids, so a test can say exactly which ones changed. */
function counter() {
  let n = 0;
  return () => `new${++n}`;
}

async function nestedTemplate(): Promise<DiagramDocument> {
  return (await loadTemplate("flowchart-with-subprocess"))!.doc;
}

async function flatTemplate(): Promise<DiagramDocument> {
  return (await loadTemplate("basic-flowchart"))!.doc;
}

describe("instantiate", () => {
  it("re-issues every id, so applying twice can never collide", async () => {
    const template = await nestedTemplate();
    const a = instantiate(template);
    const b = instantiate(template);

    const idsOf = (r: ReturnType<typeof instantiate>) => [
      r.page.id,
      ...Object.keys(r.children),
      ...r.page.nodes.map((n) => n.id),
      ...r.page.edges.map((e) => e.id),
    ];
    const overlap = idsOf(a).filter((id) => idsOf(b).includes(id));
    expect(overlap).toEqual([]);
  });

  it("never mutates the template module, which is shared and cached", async () => {
    const template = await nestedTemplate();
    const before = JSON.stringify(template);
    instantiate(template);
    instantiate(template);
    expect(JSON.stringify(template)).toBe(before);
  });

  it("rewires a nested node at its new child diagram", async () => {
    const { page, children } = instantiate(await nestedTemplate(), counter());
    const nested = page.nodes.find((n): n is NestedNode => n.type === "nested")!;
    expect(children[nested.childDiagramId]).toBeDefined();
  });

  it("rewires ports to the copies of the nodes they map to", async () => {
    const { page, children } = instantiate(await nestedTemplate(), counter());
    const nested = page.nodes.find((n): n is NestedNode => n.type === "nested")!;
    const child = children[nested.childDiagramId];

    expect(nested.ports.length).toBeGreaterThan(0);
    for (const port of nested.ports) {
      expect(child.nodes.some((n) => n.id === port.innerNodeId)).toBe(true);
    }
  });

  it("rewires edges, including the ones that cross a nesting boundary", async () => {
    const { page } = instantiate(await nestedTemplate(), counter());
    const nodeIds = new Set(page.nodes.map((n) => n.id));
    const nested = page.nodes.find((n): n is NestedNode => n.type === "nested")!;
    const portIds = new Set(nested.ports.map((p) => p.id));

    const crossing = page.edges.filter((e) => e.source.portId || e.target.portId);
    expect(crossing.length).toBeGreaterThan(0);

    for (const edge of page.edges) {
      expect(nodeIds.has(edge.source.nodeId!)).toBe(true);
      expect(nodeIds.has(edge.target.nodeId!)).toBe(true);
      if (edge.source.portId) expect(portIds.has(edge.source.portId)).toBe(true);
      if (edge.target.portId) expect(portIds.has(edge.target.portId)).toBe(true);
    }
  });

  it("gives each copied diagram its own fresh layers", async () => {
    const { page } = instantiate(await flatTemplate(), counter());
    expect(page.layers?.length).toBeGreaterThan(0);
    for (const node of page.nodes) expect(node.layerId).toBeUndefined();
  });
});

describe("applyTemplate", () => {
  it("fills an empty page in place, without adding one", async () => {
    const doc = createEmptyDoc();
    const pageId = doc.rootDiagramIds[0];
    const { doc: next, diagramId: landed } = applyTemplate(doc, await flatTemplate(), "into-current", pageId, counter());

    expect(next.rootDiagramIds).toEqual([pageId]);
    expect(landed).toBe(pageId);
    expect(next.diagrams[pageId].nodes.length).toBeGreaterThan(0);
    expect(validateDoc(next)).toEqual([]);
  });

  it("adds a new page directly after the current one", async () => {
    let doc = createEmptyDoc();
    const first = doc.rootDiagramIds[0];
    doc = applyTemplate(doc, await flatTemplate(), "new-page", first, counter()).doc;
    const { doc: next, diagramId: pageId } = applyTemplate(doc, await flatTemplate(), "new-page", first, counter());

    expect(next.rootDiagramIds).toHaveLength(3);
    expect(next.rootDiagramIds[1]).toBe(pageId);
    expect(validateDoc(next)).toEqual([]);
  });

  it("brings the child diagrams along as one document", async () => {
    const doc = createEmptyDoc();
    const { doc: next } = applyTemplate(doc, await nestedTemplate(), "new-page", doc.rootDiagramIds[0], counter());

    expect(Object.keys(next.diagrams).length).toBe(3); // the empty page, the template page, its child
    expect(validateDoc(next)).toEqual([]);
  });

  // "Replace" must not leave the old page's child diagrams behind as invisible orphans.
  it("replacing a page drops the child diagrams that page owned", async () => {
    const empty = createEmptyDoc();
    const pageId = empty.rootDiagramIds[0];
    const withNesting = applyTemplate(empty, await nestedTemplate(), "into-current", pageId, counter()).doc;
    expect(Object.keys(withNesting.diagrams)).toHaveLength(2);

    const replaced = applyTemplate(withNesting, await flatTemplate(), "replace-page", pageId, counter()).doc;
    expect(Object.keys(replaced.diagrams)).toHaveLength(1);
    expect(validateDoc(replaced)).toEqual([]);
  });

  it("names the page after the template", async () => {
    const doc = createEmptyDoc();
    const { doc: next, diagramId: pageId } = applyTemplate(doc, await flatTemplate(), "new-page", doc.rootDiagramIds[0], counter());
    expect(next.diagrams[pageId].title).toBe("Flowchart");
  });

  it("de-duplicates that name when the page already exists", async () => {
    let doc = createEmptyDoc();
    const first = doc.rootDiagramIds[0];
    doc = applyTemplate(doc, await flatTemplate(), "new-page", first, counter()).doc;
    const { doc: next, diagramId: pageId } = applyTemplate(doc, await flatTemplate(), "new-page", first, counter());
    expect(next.diagrams[pageId].title).toBe("Flowchart 2");
  });

  it("produces a new document rather than mutating the old one", async () => {
    const doc = createEmptyDoc();
    const before = JSON.stringify(doc);
    applyTemplate(doc, await flatTemplate(), "new-page", doc.rootDiagramIds[0], counter());
    expect(JSON.stringify(doc)).toBe(before);
  });
});

// A template fills a page. Drilling into a Nested Block does not change which page you are on,
// so a template applied from down there still has to land on the page — the bug this covers
// landed it on the child diagram instead, keeping that diagram's id while replacing everything
// in it, so the parent's ports went on pointing at nodes that no longer existed and the document
// failed validation the next time it was read.
describe("applying while inside a Nested Block", () => {
  /**
   * Loads the nesting template onto the first of two pages and drills into its Nested Block.
   * The second page is what makes "after the page being viewed" mean something: with one page,
   * landing a new page at the end and landing it in the right place are the same answer.
   */
  async function drilledIn(): Promise<{ pageId: string; childId: string; otherPageId: string }> {
    useDocStore.getState().loadDoc(createEmptyDoc());
    useDocStore.getState().applyTemplate(await nestedTemplate(), "into-current");

    const pageId = useDocStore.getState().doc.rootDiagramIds[0];
    const otherPageId = useDocStore.getState().addPage("Elsewhere");
    useDocStore.getState().switchPage(pageId);

    const nested = useDocStore
      .getState()
      .doc.diagrams[pageId].nodes.find((n): n is NestedNode => n.type === "nested")!;
    useDocStore.getState().navigateInto(nested.id);

    expect(useDocStore.getState().navStack).toEqual([pageId, nested.childDiagramId]);
    return { pageId, childId: nested.childDiagramId, otherPageId };
  }

  it("replace-page replaces the page, not the child diagram being viewed", async () => {
    const { pageId, childId, otherPageId } = await drilledIn();

    const landed = useDocStore.getState().applyTemplate(await flatTemplate(), "replace-page");

    const { doc, navStack } = useDocStore.getState();
    expect(landed).toBe(pageId);
    // The page took the template in place, keeping its place in the page list, and the child
    // diagram it owned went with it rather than lingering as an orphan whose ports nothing
    // points at any more.
    expect(doc.rootDiagramIds).toEqual([pageId, otherPageId]);
    expect(Object.keys(doc.diagrams).sort()).toEqual([pageId, otherPageId].sort());
    expect(doc.diagrams[childId]).toBeUndefined();
    expect(doc.diagrams[pageId].nodes.length).toBeGreaterThan(0);
    // The level that was being viewed is gone, so the reader is carried back out to the page.
    expect(navStack).toEqual([pageId]);
    expect(validateDoc(doc)).toEqual([]);
  });

  it("new-page adds a page beside the one being viewed, leaving the nesting intact", async () => {
    const { pageId, childId, otherPageId } = await drilledIn();

    const landed = useDocStore.getState().applyTemplate(await flatTemplate(), "new-page");

    const { doc, navStack } = useDocStore.getState();
    expect(landed).not.toBe(pageId);
    expect(landed).not.toBe(childId);
    // Directly after the page being viewed, not after whatever the nav stack happened to point
    // at: a child diagram is not a page, and is not a position in the page list either.
    expect(doc.rootDiagramIds).toEqual([pageId, landed, otherPageId]);
    expect(doc.diagrams[childId]).toBeDefined();
    expect(doc.diagrams[pageId].nodes.some((n) => n.type === "nested")).toBe(true);
    expect(navStack).toEqual([landed]);
    expect(validateDoc(doc)).toEqual([]);
  });

  it("into-nested fills the block being viewed and leaves the rest of the page alone", async () => {
    const { pageId, childId, otherPageId } = await drilledIn();
    const before = useDocStore.getState().doc.diagrams[pageId].nodes.length;

    const landed = useDocStore.getState().applyTemplate(await flatTemplate(), "into-nested");

    const { doc, navStack } = useDocStore.getState();
    // The block keeps its id, so the parent's nested node still points at it, and the page itself
    // is untouched — only what is inside the block changed.
    expect(landed).toBe(childId);
    expect(doc.rootDiagramIds).toEqual([pageId, otherPageId]);
    expect(doc.diagrams[pageId].nodes).toHaveLength(before);
    expect(doc.diagrams[childId].nodes.length).toBeGreaterThan(0);
    // The reader stays where they were: the level they filled is the level they are looking at.
    expect(navStack).toEqual([pageId, childId]);
    expect(validateDoc(doc)).toEqual([]);
  });

  // The block's name is its label on the parent and its crumb in the breadcrumb. A template
  // renaming it would silently rename a shape on a page the reader cannot see.
  it("into-nested keeps the block's own name rather than taking the template's", async () => {
    const { pageId, childId } = await drilledIn();
    const nameBefore = useDocStore.getState().doc.diagrams[childId].title;

    useDocStore.getState().applyTemplate(await flatTemplate(), "into-nested");

    const { doc } = useDocStore.getState();
    expect(doc.diagrams[childId].title).toBe(nameBefore);
    expect(doc.diagrams[childId].title).not.toBe("Flowchart");
    // And the block on the parent still carries that same name.
    const block = doc.diagrams[pageId].nodes.find((n): n is NestedNode => n.type === "nested")!;
    expect(block.childDiagramId).toBe(childId);
  });

  /**
   * The crux of offering this at all. Filling a block replaces every node a parent's port mapped
   * to, which is exactly the state that used to corrupt the document. Those ports are *unmapped*
   * rather than deleted, so the external edge survives and shows inside as a link waiting to be
   * relinked — the same answer deleting an inner node gives.
   */
  it("into-nested unmaps the ports it orphans, keeping the edges that ran through them", async () => {
    const { pageId, childId } = await drilledIn();
    const blockBefore = useDocStore
      .getState()
      .doc.diagrams[pageId].nodes.find((n): n is NestedNode => n.type === "nested")!;
    const mappedBefore = blockBefore.ports.filter((p) => p.innerNodeId !== undefined);
    expect(mappedBefore.length).toBeGreaterThan(0);
    const edgesBefore = useDocStore
      .getState()
      .doc.diagrams[pageId].edges.filter((e) => e.source.portId || e.target.portId).length;
    expect(edgesBefore).toBeGreaterThan(0);

    useDocStore.getState().applyTemplate(await flatTemplate(), "into-nested");

    const { doc } = useDocStore.getState();
    const blockAfter = doc.diagrams[pageId].nodes.find((n): n is NestedNode => n.type === "nested")!;
    // Same block, same child diagram: only its contents were replaced.
    expect(blockAfter.childDiagramId).toBe(childId);
    // Every port is still there, every one of them now waiting to be linked.
    expect(blockAfter.ports.map((p) => p.id)).toEqual(blockBefore.ports.map((p) => p.id));
    for (const port of blockAfter.ports) expect(port.innerNodeId).toBeUndefined();
    // The edges that crossed the boundary are still crossing it.
    expect(doc.diagrams[pageId].edges.filter((e) => e.source.portId || e.target.portId)).toHaveLength(edgesBefore);
    expect(validateDoc(doc)).toEqual([]);
  });

  it("into-nested drops what the block itself nested, rather than orphaning it", async () => {
    const { childId } = await drilledIn();
    // Give the block a Nested Block of its own, so there is a grandchild to lose.
    const grandchildId = useDocStore.getState().addNestedNode({ x: 10, y: 10 }, { w: 180, h: 110 }, "Deeper")
      .childDiagramId;
    expect(useDocStore.getState().doc.diagrams[grandchildId]).toBeDefined();

    useDocStore.getState().applyTemplate(await flatTemplate(), "into-nested");

    const { doc } = useDocStore.getState();
    expect(doc.diagrams[grandchildId]).toBeUndefined();
    expect(doc.diagrams[childId]).toBeDefined();
    expect(validateDoc(doc)).toEqual([]);
  });

  it("into-nested brings a nesting template's own children with it", async () => {
    const { childId } = await drilledIn();

    useDocStore.getState().applyTemplate(await nestedTemplate(), "into-nested");

    const { doc } = useDocStore.getState();
    const inner = doc.diagrams[childId].nodes.find((n): n is NestedNode => n.type === "nested")!;
    expect(doc.diagrams[inner.childDiagramId]).toBeDefined();
    expect(validateDoc(doc)).toEqual([]);
  });

  it("leaves no port pointing at a node that is no longer there", async () => {
    await drilledIn();
    useDocStore.getState().applyTemplate(await nestedTemplate(), "replace-page");

    const { doc } = useDocStore.getState();
    for (const diagram of Object.values(doc.diagrams)) {
      for (const node of diagram.nodes) {
        if (node.type !== "nested") continue;
        for (const port of node.ports) {
          if (!port.innerNodeId) continue;
          expect(doc.diagrams[node.childDiagramId]?.nodes.some((n) => n.id === port.innerNodeId)).toBe(true);
        }
      }
    }
    expect(validateDoc(doc)).toEqual([]);
  });
});

describe("uniquePageTitle", () => {
  it("leaves a free name alone", () => {
    expect(uniquePageTitle(createEmptyDoc(), "Flowchart")).toBe("Flowchart");
  });

  it("counts up past every taken name", () => {
    const doc = createEmptyDoc();
    const a = doc.rootDiagramIds[0];
    doc.diagrams[a].title = "Flowchart";
    doc.diagrams["b"] = { id: "b", title: "Flowchart 2", nodes: [], edges: [] };
    doc.rootDiagramIds.push("b");
    expect(uniquePageTitle(doc, "Flowchart")).toBe("Flowchart 3");
  });
});

// D79: a picture travels with a template like everything else, and like everything else its id
// is re-issued, so applying the template twice never shares an asset between the copies.
describe("templates with pictures", () => {
  const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
  const withPicture: DiagramDocument = {
    formatVersion: 3,
    meta: { title: "Logo card", created: "", modified: "", appVersion: "0.0.1" },
    rootDiagramIds: ["tplPage"],
    diagrams: {
      tplPage: {
        id: "tplPage",
        title: "Logo card",
        nodes: [
          { id: "tplLogo", type: "shape", shapeRef: "image", imageId: "tplAsset", position: { x: 0, y: 0 }, size: { w: 40, h: 40 }, z: 1, style: {} },
          { id: "tplLogo2", type: "shape", shapeRef: "image", imageId: "tplAsset", position: { x: 60, y: 0 }, size: { w: 40, h: 40 }, z: 2, style: {} },
        ],
        edges: [],
      },
    },
    assets: { tplAsset: { mime: "image/png", data: PNG_1PX, width: 1, height: 1 } },
  };

  it("carries the picture with a new id, stored once, and leaves a valid document", () => {
    const start = createEmptyDoc();
    const { doc } = applyTemplate(start, withPicture, "new-page", start.rootDiagramIds[0]);
    const ids = Object.keys(doc.assets ?? {});
    expect(ids).toHaveLength(1);
    expect(ids[0]).not.toBe("tplAsset");
    expect(validateDoc(doc)).toEqual([]);
  });

  it("gives each application its own copy", () => {
    const start = createEmptyDoc();
    const once = applyTemplate(start, withPicture, "new-page", start.rootDiagramIds[0]).doc;
    const twice = applyTemplate(once, withPicture, "into-current", once.rootDiagramIds[0]).doc;
    expect(Object.keys(twice.assets ?? {})).toHaveLength(2);
    expect(validateDoc(twice)).toEqual([]);
  });
});
