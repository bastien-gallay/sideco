/**
 * The keys of a card's panel (T405): E writes the detail there, as on the card,
 * unless it was typed in a field of the panel or with a chord.
 */
/** A key pressed in the panel of a card, as far as E cares: `field` when it was typed in a field there. */
export interface PanelKey {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  isComposing: boolean;
  field: boolean;
}

/** E writes the detail from the panel, as on the card (T405); not typed in a field, nor with a chord. */
export function editsDetail(k: PanelKey): boolean {
  return (
    (k.key === "e" || k.key === "E") && !k.field && !k.metaKey && !k.ctrlKey && !k.altKey && !k.isComposing
  );
}

/** E in the panel calls `edit`, its card the one it shows. */
export function editFromPanel(panel: HTMLElement, edit: () => void): void {
  panel.addEventListener("keydown", (event) => {
    const field =
      (event.target as Element | null)?.closest?.("input, textarea, select, [contenteditable]") != null;
    const { key, metaKey, ctrlKey, altKey, isComposing } = event;
    if (!editsDetail({ key, metaKey, ctrlKey, altKey, isComposing, field })) return;
    event.preventDefault();
    edit();
  });
}
