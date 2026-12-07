/**
 * A sheet closed by a click beside it, on what dims the page: pressed there and released there. Words selected in the
 * sheet, the pointer let go beside it, are no such click. Moved out of keys-sheet.ts for the boards' palette (T536).
 */
export function closeOnClickBeside(sheet: HTMLDialogElement): void {
  const beside = (event: MouseEvent): boolean => {
    const box = sheet.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    return event.target === sheet && !inside;
  };
  let pressedBeside = false;
  sheet.addEventListener("pointerdown", (event) => {
    pressedBeside = beside(event);
  });
  sheet.addEventListener("click", (event) => {
    if (pressedBeside && beside(event)) sheet.close();
    pressedBeside = false;
  });
}
