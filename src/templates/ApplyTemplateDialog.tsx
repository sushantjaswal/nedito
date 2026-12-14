import { useCallback, useEffect, useState } from "react";
import { useDocStore } from "../model/store";
import { loadTemplate } from "./registry";
import styles from "./ApplyTemplateDialog.module.css";
import { countTemplate } from "../app/usage";

// Shown when the active page already has content, and always from inside a Nested Block. An empty
// page takes the template directly — asking a question whose answer is obvious is just a click in
// the way — but inside a block the answer is never obvious, however empty that level looks.
export function ApplyTemplateDialog() {
  const pendingId = useDocStore((s) => s.ui.pendingTemplateId);
  const dismiss = useDocStore((s) => s.dismissTemplatePlacement);
  // Inside a Nested Block, "apply a template" is two different wishes and the dialog cannot tell
  // them apart: fill the block in front of you, or start a fresh diagram on the page this block
  // sits on. So it asks, naming both, rather than picking one and being wrong half the time.
  // "This page" is no use as a label down here either — it points at something off screen.
  const insideNested = useDocStore((s) => s.navStack.length > 1);
  const pageTitle = useDocStore((s) => s.doc.diagrams[s.navStack[0]]?.title ?? "");
  const blockTitle = useDocStore((s) => s.doc.diagrams[s.navStack[s.navStack.length - 1]]?.title ?? "");
  const namesThePage = insideNested && pageTitle.length > 0;
  const [name, setName] = useState("");

  useEffect(() => {
    if (!pendingId) return;
    let cancelled = false;
    void loadTemplate(pendingId).then((t) => {
      if (!cancelled && t) setName(t.name);
    });
    return () => {
      cancelled = true;
    };
  }, [pendingId]);

  useEffect(() => {
    if (!pendingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingId, dismiss]);

  const apply = useCallback(
    async (mode: "new-page" | "replace-page" | "into-nested") => {
      if (!pendingId) return;
      const template = await loadTemplate(pendingId);
      if (!template) return;
      useDocStore.getState().applyTemplate(template.doc, mode);
      countTemplate(pendingId);
    },
    [pendingId],
  );

  if (!pendingId) return null;

  return (
    <div className={styles.backdrop} onPointerDown={(e) => e.target === e.currentTarget && dismiss()}>
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={`Add ${name || "template"}`}
        data-testid="nd-template-dialog"
      >
        <h2 className={styles.title}>Add “{name}”</h2>
        <p className={styles.body}>
          {insideNested
            ? `You are inside the Nested Block “${blockTitle}”, on the page “${pageTitle}”. Where should this template go?`
            : "This page already has something on it."}
        </p>

        <div className={styles.choices}>
          {/* Default and focused: the answer that cannot lose anything. */}
          <button
            type="button"
            className={styles.primary}
            autoFocus
            onClick={() => void apply("new-page")}
            data-testid="nd-template-new-page"
          >
            Add as new page
            {insideNested && <span className={styles.hint}>Leaves this Nested Block and the page as they are.</span>}
          </button>
          {insideNested && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => void apply("into-nested")}
              data-testid="nd-template-into-nested"
            >
              {`Put it inside “${blockTitle}”`}
              <span className={styles.hint}>
                Fills the level you are looking at. Links into this block wait to be relinked.
              </span>
            </button>
          )}
          <button
            type="button"
            className={styles.secondary}
            onClick={() => void apply("replace-page")}
            data-testid="nd-template-replace"
          >
            {namesThePage ? `Replace the page “${pageTitle}”` : "Replace this page"}
            <span className={styles.hint}>
              {insideNested
                ? "Starts a new diagram on the page, this Nested Block included. Undo with Ctrl+Z."
                : "This can be undone with Ctrl+Z."}
            </span>
          </button>
          <button type="button" className={styles.ghost} onClick={dismiss} data-testid="nd-template-cancel">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
