// The two counts that are not tied to one action (app/usage.ts): the editor loaded, and the
// first real change in this tab. A real change is anything that lands on the undo history.
// Loading a document, the first-visit sample included, clears that history, so a sample that
// merely appeared is not counted as someone using the app.
import { useEffect } from "react";
import { useDocStore } from "../model/store";
import { countActed, countLoaded } from "./usage";

export function useUsageCounts(): void {
  useEffect(() => {
    countLoaded();
    const acted = () => useDocStore.temporal.getState().pastStates.length > 0;
    if (acted()) {
      countActed();
      return;
    }
    const unsubscribe = useDocStore.temporal.subscribe(() => {
      if (!acted()) return;
      countActed();
      unsubscribe();
    });
    return unsubscribe;
  }, []);
}
