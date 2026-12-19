// SPDX-License-Identifier: MPL-2.0

/** Whether a key is a keyboard's own for a context menu: the Menu key, or Shift+F10 (D597 §1). */
export function isMenuKey(event: KeyboardEvent): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
}

/** What a finger's long press, which a browser tells as a context menu too, does where a menu is asked for. */
export type FingersLongPress =
  /** The browser's own menu, a link's say: the press is not a request for ours. */
  | "browsers-menu"
  /** Nothing: the press is a hold the element takes for its own (a row it carries). */
  | "nothing";

/**
 * Listens on element for a person asking for the menu of what is at an event's target, menuAt giving
 * what opens it there, or undefined where nothing has one: at the Menu key or Shift+F10 (isMenuKey), and
 * at a mouse's secondary button in place of the browser's menu. A finger's long press does what
 * fingers says. The one way the app hears a request for a menu (the audit of the forms' differences,
 * P2: a card's and a row of Your libraries'). Returns what stops it listening.
 */
export function listenForMenuAsked(
  element: HTMLElement,
  {
    menuAt,
    fingers,
  }: {
    readonly menuAt: (target: EventTarget | null) => (() => void) | undefined;
    readonly fingers: FingersLongPress;
  },
): () => void {
  let isLastPressAFingers = false;
  const pressed = (event: PointerEvent): void => {
    isLastPressAFingers = event.pointerType !== "mouse";
  };
  const asked = (event: MouseEvent): void => {
    const open = menuAt(event.target);
    if (open === undefined || (isLastPressAFingers && fingers === "browsers-menu")) {
      return;
    }
    event.preventDefault();
    if (!isLastPressAFingers) {
      open();
    }
  };
  const keyed = (event: KeyboardEvent): void => {
    const open = isMenuKey(event) ? menuAt(event.target) : undefined;
    if (open !== undefined) {
      event.preventDefault();
      open();
    }
  };
  element.addEventListener("pointerdown", pressed);
  element.addEventListener("contextmenu", asked);
  element.addEventListener("keydown", keyed);
  return () => {
    element.removeEventListener("pointerdown", pressed);
    element.removeEventListener("contextmenu", asked);
    element.removeEventListener("keydown", keyed);
  };
}
