// SPDX-License-Identifier: MPL-2.0

/**
 * Moving real DOM focus by an arrow, and pressing what has it (controller-input-2026-10-25.md §6.1
 * item 2): within the region a person can reach now (a full-screen element, else an open modal
 * dialog, else the page), by the focus engine bounded by containers, back into a container at what
 * last had focus there, and the element moved to scrolled into view no further than it must be.
 */

import { alongsideWay, firstAlongside, noteCameAlongside } from "./focus-alongside.ts";
import { nextInContainers } from "./focus-containers.ts";
import {
  awayFrom,
  entryAttribute,
  firstFocusTargetIn,
  geometricFocus,
  growsAttribute,
  isFocusTarget,
  searchBoxOf,
  sideAttribute,
  type FocusEngine,
} from "./focus-engine.ts";
import { caretOf, holdsArrowsAttribute } from "./focus-own-arrows.ts";
import {
  isFocusMovedOn,
  rememberingAround,
  watchWhileDrawn,
  type ContainerMemory,
} from "./focus-memory.ts";
import type { Direction } from "./input-buttons.ts";
import { leavingThePage, menuRowIn, menuRowOf, pageBesideMenuOf } from "./listed-pages-focus.ts";
import { isOnTelevision } from "./input-mode.ts";
import { scrollIntoViewGently } from "./scroll-into-view.ts";

/**
 * The region an arrow moves within: the element shown full screen, else the open modal dialog,
 * whose page behind is inert, else the document's body.
 */
export function focusRegion(): HTMLElement {
  const fullscreen = document.fullscreenElement;
  if (fullscreen instanceof HTMLElement) {
    return fullscreen;
  }
  const dialogs = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")];
  return dialogs.at(-1) ?? document.body;
}

/**
 * The attribute that marks where a page's first arrow starts, where that is not its main content's
 * first control (the player's video, the device lab's tiles); valued arrivalValue, it marks too where
 * focus goes as the page or dialog opens (arriveWhenDrawn).
 */
export const focusStartAttribute = "data-focus-start";

/**
 * focusStartAttribute's value that makes the element marked a page's or a dialog's arrival: where
 * focus is put as it opens, so the first press acts on what the page is for (ui-audit-2026-11-04.md
 * R3). Where several are drawn, the first in the page's order is the arrival: Home marks Continue
 * watching and the newest rows under it.
 */
export const arrivalValue = "arrival";

/** The attribute marking an element as its page's or dialog's arrival, spread into its JSX. */
export const arrivalMark: { readonly [focusStartAttribute]: typeof arrivalValue } = {
  [focusStartAttribute]: arrivalValue,
};

/**
 * Where focus goes into an element marked as a start: the element itself where it takes focus; else
 * its first empty text field, a form's first to fill in; else its first control.
 */
function startOf(marked: HTMLElement): HTMLElement | undefined {
  if (isFocusTarget(marked)) {
    return marked;
  }
  return (
    firstFocusTargetIn(marked, (element) => caretOf(element)?.valueLength === 0) ??
    firstFocusTargetIn(marked)
  );
}

/** The first start marked in root, of those marked selector, that has a control to go to. */
function firstMarkedIn(root: ParentNode, selector: string): HTMLElement | undefined {
  for (const marked of root.querySelectorAll<HTMLElement>(selector)) {
    const start = startOf(marked);
    if (start !== undefined) {
      return start;
    }
  }
  return undefined;
}

/** Where focus goes as the page or dialog root opens: its marked arrival, where it has drawn it. */
export function arrivalIn(root: ParentNode): HTMLElement | undefined {
  return firstMarkedIn(root, `[${focusStartAttribute}="${arrivalValue}"]`);
}

/**
 * The attribute marking what says its page is still loading (status-note.tsx's loading note, the
 * end of a list while its next page comes): while any is drawn in a page, or anything in it is
 * aria-busy or still growing (focus-engine.ts growsAttribute), the page has not drawn what it will.
 */
const stillLoadingAttribute = "data-still-loading";

/** The mark of what says its page is still loading, spread into its JSX. */
export const stillLoadingMark: { readonly [stillLoadingAttribute]: "" } = {
  [stillLoadingAttribute]: "",
};

/**
 * The arrival of the page drawn in the document's main content once it has drawn what it will: no
 * loading note, busy part or growing list left in it (stillLoadingAttribute); undefined before, or
 * where the page marks none. Where Back gives focus when the page no longer draws what had it
 * (input-layer-run.ts startOnEntry).
 */
export function arrivalOnceDrawn(): HTMLElement | undefined {
  const main = document.querySelector("main");
  return main?.querySelector(stillLoading) === null ? arrivalIn(main) : undefined;
}

/** What is in a page that has not drawn what it will (stillLoadingAttribute). */
const stillLoading = `[${stillLoadingAttribute}], [aria-busy="true"], [${growsAttribute}]`;

/**
 * Where focus goes as a page opens from the navigation (input-layer-run.ts), focus still on the
 * place that opened it, and where an arrow off the navigation enters a page that remembers nothing:
 * in Server's and Manage's frames, the menu's row of the page shown (menuRowIn; the owner,
 * 2026-12-16: "focus should land on the first item of the menu of each, not on the page that menu
 * entry represents"); else the page's own (pageOwnArrivalIn).
 */
export function pageArrivalIn(page: ParentNode): HTMLElement | undefined {
  return menuRowIn(page) ?? pageOwnArrivalIn(page);
}

/**
 * Where focus goes in a page of its own content, and in the page a frame shows beside its menu as a
 * row of the menu is chosen: the page's marked arrival; else, once the page has drawn
 * what it will, where its first arrow would start (startIn), for a page of a few controls marks no
 * arrival (About, Switch user or sign out, the Server and Manage pages), and focus stayed on a
 * desktop's rail with no arrow leading off it (the owner, 2026-12-16). That first control is never
 * a dangerous action where the page offers another, as a dialog's is not (choiceArrivalIn, D733),
 * nor the way up (beforeArrivalAttribute) where the page has anything under it. A page of nothing
 * else takes focus on what it has: a page has no frame for focus to rest on as a dialog has, and
 * focus left on the navigation was the fault this rule mended.
 */
export function pageOwnArrivalIn(page: ParentNode): HTMLElement | undefined {
  const marked = arrivalIn(page);
  if (marked !== undefined || page.querySelector(stillLoading) !== null) {
    return marked;
  }
  return (
    firstMarkedIn(page, `[${focusStartAttribute}]`) ??
    firstFocusTargetIn(page, (target) => isSafeToArriveOn(target) && !isTheWayUp(target)) ??
    firstFocusTargetIn(page, isSafeToArriveOn) ??
    firstFocusTargetIn(page)
  );
}

/** Whether focus may be put on target unasked: it is no dangerous action (D421 §3). */
function isSafeToArriveOn(target: HTMLElement): boolean {
  return target.closest(`[${dangerousActionAttribute}]`) === null;
}

/** Whether target is the page's way up, which stands before its arrival. */
function isTheWayUp(target: HTMLElement): boolean {
  return target.closest(`[${beforeArrivalAttribute}]`) !== null;
}

/**
 * The attribute on what stands before its page's arrival, the way up (up-trail.tsx): Down from it
 * does not pass the arrival. A title's trail is over its poster, its Play beside the poster and its
 * list under both, and the nearest control below the trail by the engine's measure was the list's,
 * so Down went past the whole head, on a television scrolling there with focus still on the trail
 * (a walk of staging, 2026-11-28).
 */
const beforeArrivalAttribute = "data-focus-before-arrival";

/** The mark of what stands before its page's arrival, spread into its JSX. */
export const beforeArrivalMark: { readonly [beforeArrivalAttribute]: "" } = {
  [beforeArrivalAttribute]: "",
};

/**
 * focusStartAttribute's value marking where focus starts as the app opens, before any key, controller
 * or pointer has pressed: the top bar's Home mark (the owner, 2026-11-26: "I'd like the home icon on
 * the top bar to start out highlighted on TVs, and selected but not showing the ring on desktop").
 * Outside the page's main content, it is no start of an arrow's (startIn).
 */
export const openingValue = "opening";

/** The attribute marking the top bar's Home mark as where the app's opening focus goes. */
export const openingMark: { readonly [focusStartAttribute]: typeof openingValue } = {
  [focusStartAttribute]: openingValue,
};

/**
 * Where focus goes as the app opens on the page root, before any press: the top bar's Home mark
 * (openingMark) in place of the page's own arrival, once that is drawn, so all the keyboard's moving
 * starts from the mark. The page's own arrival where it is a text field, which the first keys type
 * into (Your account's code), or where the page is drawn under no top bar; none, as before, where
 * the page marks no arrival, as the Play page, whose picture takes focus for its keys. Undefined
 * while the mark waits inert for the shell's first read (app-shell.tsx BannerNav).
 */
export function openingArrivalIn(root: ParentNode): HTMLElement | undefined {
  const own = arrivalIn(root);
  if (own === undefined || caretOf(own) !== undefined) {
    return own;
  }
  const opening = document.querySelector<HTMLElement>(`[${focusStartAttribute}="${openingValue}"]`);
  if (opening === null) {
    return own;
  }
  return startOf(opening);
}

/**
 * The attribute marking a choice as a dangerous action where it is written (D421 §3): one that
 * changes something a press too many should not, as a red confirm (D278 §4) or Sign out. A dialog's
 * focus never arrives on one as it opens (choiceArrivalIn). It says nothing of the choice's colour.
 */
export const dangerousActionAttribute = "data-dangerous-action";

/** The attribute marking a choice as a dangerous action (D421), spread into its JSX. */
export const dangerousMark: { readonly [dangerousActionAttribute]: "" } = {
  [dangerousActionAttribute]: "",
};

/**
 * Where focus goes as the dialog root opens (D421): its marked arrival, where it has one; else its
 * first control not marked a dangerous action, nor its standard Close; else, every choice it offers
 * being dangerous, none (undefined), and focus rests on the dialog itself.
 */
export function choiceArrivalIn(root: HTMLElement): HTMLElement | undefined {
  return (
    arrivalIn(root) ??
    firstFocusTargetIn(root, (target) => target.closest(`[${dangerousActionAttribute}]`) === null)
  );
}

/**
 * Where the first arrow goes while nothing in region has focus: in the page's main content (not the
 * shell's banner, the owner, 2026-10-25), its marked start, else its first control; in a dialog, its
 * first control.
 */
export function startIn(region: HTMLElement): HTMLElement | undefined {
  const main = region.querySelector("main") ?? region;
  return (
    firstMarkedIn(main, `[${focusStartAttribute}]`) ??
    firstFocusTargetIn(main) ??
    firstFocusTargetIn(region)
  );
}

/**
 * Gives focus by focus to the arrival of the page or dialog within root as it is drawn
 * (ui-audit-2026-11-04.md R3): a page reads its data after it opens, so its posters come later.
 * Focus is taken only from nothing (what the page left took with it), from what had it as the page
 * or dialog opened where that is no text field (the banner's place that opened the page; the first
 * control the browser focuses in a dialog it opens, which in Cast to, its list still read, was its
 * Close), or from the arrival given before, which an earlier one drawn after it replaces (Home's
 * Continue watching, read apart from its newest rows); never while a dialog or a full-screen element
 * over root holds focus, nor once focus has gone anywhere else, the person having moved on
 * (watchWhileDrawn). The first look waits a frame, for the page opened to replace the one left,
 * whose arrival it would otherwise show for a moment. arrivalOf finds the arrival: a page's marked
 * one (arrivalIn), or a dialog's, from its marks (choiceArrivalIn). Returns the stopping.
 */
export function arriveWhenDrawn(
  root: () => HTMLElement | null,
  focus: (element: HTMLElement) => void,
  arrivalOf: (root: HTMLElement) => HTMLElement | undefined = arrivalIn,
): () => void {
  const atOpening = document.activeElement;
  let given: Element | undefined;
  let hasMovedOn = false;
  const movedOn = (event: Event): void => {
    hasMovedOn ||= isFocusMovedOn(event, atOpening);
  };
  document.addEventListener("focusin", movedOn);
  let stopWatching = (): void => undefined;
  const frame = requestAnimationFrame(() => {
    document.removeEventListener("focusin", movedOn);
    if (hasMovedOn) {
      return;
    }
    stopWatching = watchWhileDrawn(document.body, (give) => {
      const within = root();
      const arrival = within === null ? undefined : arrivalOf(within);
      if (within === null || arrival === undefined || arrival === given) {
        return false;
      }
      const focused = document.activeElement;
      if (given?.isConnected === true && focused !== given) {
        return true; // focus left the arrival, a pointer's press on no control taking it
      }
      if (focused !== given && !isFreeToTake(focused, atOpening, within)) {
        return false;
      }
      given = arrival;
      give(arrival, focus);
      return false;
    });
  });
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener("focusin", movedOn);
    stopWatching();
  };
}

/**
 * Whether focus on focused may be taken for an arrival within root: it is on nothing, or still on
 * atOpening, what had it as root opened, which is no text field; and no dialog or full-screen
 * element over root holds it.
 */
function isFreeToTake(
  focused: Element | null,
  atOpening: Element | null,
  root: HTMLElement,
): boolean {
  const region = focusRegion();
  if (region !== document.body && !region.contains(root)) {
    return false;
  }
  return (
    focused === null ||
    focused === document.body ||
    (focused === atOpening && caretOf(focused) === undefined)
  );
}

/**
 * Focuses element by script where no key or controller the app hears has pressed: with no ring
 * (`focusVisible: false`, which Chromium and Firefox honour), as a pointer's own focus has none. A
 * browser draws one for a script's focus on a page nothing has pressed on yet, and Firefox for one
 * given where the element left showed it: Home's first poster ringed as the page loaded, and the Play
 * page a click on it opened ringed its picture (the owner, Firefox on a Mac, 2026-11-26); Chromium
 * ringed the picture after a key the app had not heard. On a television the remote is the only
 * input, so the ring is shown (`focusVisible: true`): Firefox drew none for the top bar's Home mark
 * focused as the app opened, nothing having shown focus before it (idiosyncrasies.md, "Firefox
 * counts a script's focus as a key's only when focus was already shown").
 */
export function focusAfterNoPress(element: HTMLElement, options: FocusOptions = {}): void {
  element.focus({ ...options, focusVisible: isOnTelevision() });
}

/**
 * Focuses element by script, its ring left to the browser's own rule (shown after a key, not after a
 * pointer), and nothing where there is no element. Every focus the app gives goes through this
 * module, by this or one of its neighbours, so what a focus shows is decided in one place (the
 * architecture audit of 2026-12-05, item 11; the lint refuses `.focus()` anywhere else).
 */
export function focusWithTheBrowsersRing(
  element: HTMLElement | null | undefined,
  options: FocusOptions = {},
): void {
  element?.focus(options);
}

/**
 * Focuses element by script with no ring, whatever pressed: what is no place a press would land, or a
 * move the page made by itself, not the person's key.
 */
export function focusWithNoRing(element: HTMLElement, options: FocusOptions = {}): void {
  element.focus({ ...options, focusVisible: false });
}

/**
 * Focuses a place the page moves to by itself (a heading, the player's picture), not a control a
 * person reached: tabindex -1 where it has none, so only a script focuses it, and no ring, as the page
 * moved there, not the person's key (the owner, 2026-11-26, 2026-12-07). Nothing where there is none.
 */
export function focusAPlace(place: HTMLElement | null | undefined): void {
  if (place === null || place === undefined) {
    return;
  }
  if (!place.hasAttribute("tabindex")) {
    place.setAttribute("tabindex", "-1");
  }
  focusWithNoRing(place);
}

/**
 * Focuses element and scrolls it into view gently. Where a controller moved it, the focus is shown as
 * a key's is: a browser draws :focus-visible only after a key, and a gamepad's press is none (the
 * owner, Firefox on a Mac, 2026-10-25: the D-pad moved focus, the log said, and the page showed
 * nothing move); a pointer's never is. On a television it is always shown: the remote is the only
 * input, and the browser's own rule, which follows what had focus before or the last press, left
 * Manage's and Switch user's arrivals unshown on the owner's television until an arrow (the walk of
 * D732–D735, 2026-12-18).
 */
export function focusAndShow(element: HTMLElement, isShownAsAKeys: boolean): void {
  element.focus(
    isShownAsAKeys || isOnTelevision()
      ? { preventScroll: true, focusVisible: true }
      : { preventScroll: true },
  );
  scrollIntoViewGently(element, true);
}

/** How an arrow moves focus: by which engine, and with which containers' memory. */
export interface FocusMoving {
  readonly engine?: FocusEngine;
  readonly memory: ContainerMemory;
}

/**
 * Where an arrow in direction goes from from within region: the engine's choice, unless that enters
 * a container from outside it which marks its entry (entryAttribute) or remembers what last had focus
 * in it, which is then where it goes, the entry first. From what stands at a side of the screen
 * (sideAttribute, the navigation's rail) into a page that remembers nothing, it goes to the page's
 * arrival, the topmost poster of Home and of a library, not to the controls over it that are nearer
 * (the owner, 2026-12-16: "It should default to the topmost poster"); one who came to the rail from
 * those controls goes back to them, the page remembering them. An arrow between a list and what
 * stands alongside it, the alphabet rail, is focus-alongside.ts's, before any of this. An arrow
 * that leaves the page beside a frame's menu is leavingThePage's.
 */
function destinationOf(
  from: HTMLElement,
  direction: Direction,
  { region, moving }: { readonly region: HTMLElement; readonly moving: FocusMoving },
): HTMLElement | undefined {
  const engine = moving.engine ?? geometricFocus;
  const alongside =
    alongsideWay(from, direction, { region, engine }) ?? offTheMenu(from, direction, moving);
  if (alongside !== undefined) {
    return alongside;
  }
  const next = leavingThePage(
    from,
    direction,
    nextInContainers(from, direction, { root: region, engine }),
  );
  const across = isOnThePage(next, region)
    ? undefined
    : acrossFromTheSide(from, direction, { region, moving });
  if (across !== undefined || next === undefined) {
    return across;
  }
  const first = firstAlongside(from, next);
  if (first !== undefined) {
    return first;
  }
  const passed = arrivalPassedOver(from, next, { direction, region });
  if (passed !== undefined) {
    return passed;
  }
  return enteringFrom(from, { next, direction }, { region, moving });
}

/** Where an arrow from from to next goes: what the remembering it enters keeps, if that way; or next. */
function enteringFrom(
  from: HTMLElement,
  { next, direction }: { readonly next: HTMLElement; readonly direction: Direction },
  { region, moving }: { readonly region: HTMLElement; readonly moving: FocusMoving },
): HTMLElement {
  const entered = rememberingAround(next, region)
    .filter((around) => !around.contains(from))
    .at(-1);
  if (entered === undefined) {
    return next;
  }
  const remembered = keptIn(entered, from, { region, moving });
  return remembered !== undefined && liesThatWay(from, remembered, direction) ? remembered : next;
}

/**
 * Where Right goes from a row of a frame's menu (listed-pages-focus.ts): into the page beside it,
 * to what last had focus there, else where the page's focus arrives (the owner, 2026-12-16: "They
 * can also move focus to the page by pressing right"), whatever lies level with the row.
 */
function offTheMenu(
  from: HTMLElement,
  direction: Direction,
  moving: FocusMoving,
): HTMLElement | undefined {
  const page =
    direction === "right" && menuRowOf(from) !== undefined ? pageBesideMenuOf(from) : undefined;
  return page === undefined
    ? undefined
    : (moving.memory.rememberedIn(page) ?? pageOwnArrivalIn(page));
}

/** Whether the engine's next is one, and on region's page rather than fixed beside it. */
function isOnThePage(next: HTMLElement | undefined, region: HTMLElement): next is HTMLElement {
  return next !== undefined && (region.querySelector("main") ?? region).contains(next);
}

/**
 * Where an arrow sent to nothing or off the page goes from what stands at a side of the screen: into
 * the page all the same, to what it remembers, else its arrival (keptIn); else undefined. Right from
 * the rail's foot, level with the bar of what plays (D722 §6), went to its chips (the owner,
 * 2026-12-16, confirmed 2026-12-19).
 */
function acrossFromTheSide(
  from: HTMLElement,
  direction: Direction,
  { region, moving }: { readonly region: HTMLElement; readonly moving: FocusMoving },
): HTMLElement | undefined {
  const side = from.closest(`[${sideAttribute}]`)?.getAttribute(sideAttribute);
  if (side === undefined || side === null || awayFrom[side] !== direction) {
    return undefined;
  }
  const page = region.querySelector("main") ?? region;
  const kept = moving.memory.rememberedIn(page) ?? pageArrivalIn(page);
  return kept !== undefined && liesThatWay(from, kept, direction) ? kept : undefined;
}

/**
 * Where an arrow from from that enters entered goes, where that is not the engine's choice: its
 * entry, else what it remembers, else, from what stands at a side of the screen, its arrival.
 */
function keptIn(
  entered: Element,
  from: HTMLElement,
  { region, moving }: { readonly region: HTMLElement; readonly moving: FocusMoving },
): HTMLElement | undefined {
  // An entry is its own container's, the nearest that remembers around it: a rail's entry is
  // where an arrow entering the rail goes, not one entering the page around the rail, which goes
  // back to what last had focus in the page (the list's tools, left for the banner).
  const entry = [...entered.querySelectorAll<HTMLElement>(`[${entryAttribute}]`)].find(
    (each) => rememberingAround(each, region)[0] === entered,
  );
  return (
    (entry !== undefined && isFocusTarget(entry) ? entry : undefined) ??
    moving.memory.rememberedIn(entered) ??
    (from.closest(`[${sideAttribute}]`) === null ? undefined : arrivalIn(entered))
  );
}

/**
 * The page's arrival where Down from what stands before it (beforeArrivalAttribute) would pass it:
 * the arrival lies below from and next below the arrival. What the engine finds above the arrival
 * (a list's tools over its first poster) is still where the arrow goes.
 */
function arrivalPassedOver(
  from: HTMLElement,
  next: HTMLElement,
  { direction, region }: { readonly direction: Direction; readonly region: HTMLElement },
): HTMLElement | undefined {
  if (direction !== "down" || from.closest(`[${beforeArrivalAttribute}]`) === null) {
    return undefined;
  }
  const arrival = arrivalIn(region);
  const isPassed =
    arrival !== undefined &&
    arrival !== next &&
    liesThatWay(from, arrival, "down") &&
    liesThatWay(arrival, next, "down");
  return isPassed ? arrival : undefined;
}

/**
 * Whether to's middle lies in direction from from's: a container's entry or what it remembers is
 * where an arrow goes only then. A phone's overlay holds the steps and play in the picture's middle
 * and its menus under the scrub bar in one container, and Up from the scrub bar went down to the
 * menu last focused (the owner, 2026-11-28: "it moves to unexpected positions").
 */
function liesThatWay(from: Element, to: Element, direction: Direction): boolean {
  const a = from.getBoundingClientRect();
  const b = to.getBoundingClientRect();
  // Where nothing is laid out (a test's page with no layout), no place says otherwise.
  if (a.width === 0 || b.width === 0) {
    return true;
  }
  const across = (b.left + b.right - a.left - a.right) / 2;
  const down = (b.top + b.bottom - a.top - a.bottom) / 2;
  const ahead = { left: -across, right: across, up: -down, down };
  return ahead[direction] > 0;
}

/**
 * Moves real DOM focus one step in direction within the region a person can reach now; while nothing
 * there has focus, to where the first arrow starts. Whether it moved: false where nothing lies that
 * way (but inside what holds its arrows, holdsArrowsAttribute, where the press ends there), so the
 * browser does with the arrow what it would, as scrolling a page past its last control,
 * the focus it stays on shown, which neither browser shows for an arrow that could not move where it
 * was held with no ring, as the app's opening holds the top bar's Home mark (focusAfterNoPress); true,
 * focus shown where it is, where a container still growing that way holds it.
 */
export function moveFocus(
  direction: Direction,
  moving: FocusMoving,
  isFromAController: boolean,
): boolean {
  const region = focusRegion();
  const from = document.activeElement;
  const isFromFocused = from instanceof HTMLElement && from !== region && region.contains(from);
  if (isFromFocused && isReadThrough(from, direction)) {
    return true;
  }
  const next = isFromFocused ? destinationOf(from, direction, { region, moving }) : startIn(region);
  if (next === undefined) {
    return isFromFocused && staysOn(from);
  }
  if (isFromFocused && isReadOnTheWay(from, next, direction)) {
    return true;
  }
  focusAndShow(next, isFromAController);
  noteCameAlongside(from, next, direction);
  return true;
}

/**
 * Where an arrow from from, which has focus, finds nothing that way: from's focus shown, and whether
 * the press ends there, inside what holds its arrows (holdsArrowsAttribute).
 */
function staysOn(from: HTMLElement): boolean {
  showFocusOn(from);
  return from.closest(`[${holdsArrowsAttribute}]`) !== null;
}

/**
 * Shows the ring on element, which has focus, where it has none: its focus taken off and given again,
 * shown, since neither Chromium nor Firefox changes what they show for a focus given again to what
 * has it.
 */
function showFocusOn(element: HTMLElement): void {
  if (!element.matches(":focus-visible")) {
    element.blur();
    element.focus({ preventScroll: true, focusVisible: true });
  }
}

/**
 * How far apart two controls must be, in screens, for an arrow from one to the other to scroll the
 * page first: half a screen and more of text between them, which a person moving by a remote would
 * otherwise jump past unread (a film's overview, About, the System page). A justified constant.
 */
const readingGapScreens = 0.5;

/** How far such an arrow scrolls the page, in screens: as Page Down does. A justified constant. */
const readingStepScreens = 0.8;

/**
 * Scrolls the page a step toward next instead of moving focus to it, where Up or Down passes more
 * than readingGapScreens of what takes no focus and next is not on the screen yet; whether it did.
 * Once next comes on the screen, the arrow moves focus to it.
 */
function isReadOnTheWay(from: HTMLElement, next: HTMLElement, direction: Direction): boolean {
  if (direction !== "up" && direction !== "down") {
    return false;
  }
  const [fromBox, nextBox] = [searchBoxOf(from), searchBoxOf(next)];
  const isDown = direction === "down";
  const gap = isDown ? nextBox.top - fromBox.bottom : fromBox.top - nextBox.bottom;
  const height = window.innerHeight;
  const isNextOnScreen = nextBox.bottom > 0 && nextBox.top < height;
  if (gap <= height * readingGapScreens || isNextOnScreen) {
    return false;
  }
  const scrolledBefore = window.scrollY;
  window.scrollBy({ top: (isDown ? 1 : -1) * height * readingStepScreens });
  return window.scrollY !== scrolledBefore;
}

/**
 * The attribute on a text that takes focus to be read, longer than the box it scrolls in can show: a
 * file's whole error in its dialog (failed-files.tsx). Up and Down on it scroll its box a step at a
 * time while it runs past the box's edge that way, and only then move focus on, so a remote reads it
 * whole: an arrow on text that takes no focus goes to the next control, past what is in between.
 */
const readThroughAttribute = "data-focus-read-through";

/** The mark of a text read through by Up and Down, spread into its JSX. */
export const readThroughMark: { readonly [readThroughAttribute]: "" } = {
  [readThroughAttribute]: "",
};

/** The box that scrolls element: its nearest ancestor that scrolls, else the page. */
function scrollerOf(element: HTMLElement): HTMLElement | undefined {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const overflow = getComputedStyle(at).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && at.scrollHeight > at.clientHeight) {
      return at;
    }
  }
  return undefined;
}

/**
 * Scrolls the box from scrolls in a step toward direction, instead of moving focus, where from is a
 * text read through (readThroughAttribute) that runs past the box's edge that way; whether it did.
 * A step is readingStepScreens of the box, as the page's reading step is of the screen.
 */
function isReadThrough(from: HTMLElement, direction: Direction): boolean {
  if ((direction !== "up" && direction !== "down") || !from.hasAttribute(readThroughAttribute)) {
    return false;
  }
  const scroller = scrollerOf(from);
  const shown = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
  const text = from.getBoundingClientRect();
  const isDown = direction === "down";
  const isPast = isDown ? text.bottom > shown.bottom + 1 : text.top < shown.top - 1;
  if (!isPast) {
    return false;
  }
  const step = (isDown ? 1 : -1) * (shown.bottom - shown.top) * readingStepScreens;
  if (scroller === undefined) {
    const before = window.scrollY;
    window.scrollBy({ top: step });
    return window.scrollY !== before;
  }
  const before = scroller.scrollTop;
  scroller.scrollBy({ top: step });
  return scroller.scrollTop !== before;
}

/** The input types whose value is typed. */
const typedInputTypes: readonly string[] = [
  "text",
  "search",
  "url",
  "tel",
  "email",
  "password",
  "number",
];

/** The input types whose Enter is the browser's own: a typed one's submits its form, a button's presses. */
const enterOwnInputTypes: readonly string[] = [
  ...typedInputTypes,
  "submit",
  "button",
  "reset",
  "image",
];

/** Whether a key's Enter on element is the browser's own to act on: a link's, a button's, a form's. */
function isEntersOwn(element: HTMLElement): boolean {
  if (element instanceof HTMLInputElement) {
    return enterOwnInputTypes.includes(element.type);
  }
  return (
    element instanceof HTMLAnchorElement ||
    element instanceof HTMLButtonElement ||
    element instanceof HTMLTextAreaElement ||
    element.tagName === "SUMMARY"
  );
}

/**
 * Presses what has focus, as OK on a remote or a controller does: a list's choices opened by a key,
 * its next chosen by a controller, anything else clicked. A key's Enter is left to the browser where it acts on its own (a link, a button, a
 * text field submitting its form), and a controller's OK does nothing to a text field, whose typing
 * is the keyboard's; a checkbox, which a browser's Enter does not tick, is clicked. Whether it
 * pressed anything.
 */
export function pressFocused(isFromAController: boolean): boolean {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || focused === document.body) {
    return false;
  }
  if (focused instanceof HTMLSelectElement) {
    return isFromAController ? chooseNext(focused) : openChoices(focused);
  }
  if (!isFromAController && isEntersOwn(focused)) {
    return false;
  }
  if (focused instanceof HTMLTextAreaElement || isTextInput(focused)) {
    return false;
  }
  focused.click();
  return true;
}

/** Whether element is an input whose value is typed. */
function isTextInput(element: HTMLElement): boolean {
  return element instanceof HTMLInputElement && typedInputTypes.includes(element.type);
}

/**
 * Opens a list's choices, where the browser lets a page (showPicker, which wants a key's press): a
 * remote's OK is the only way a TV opens one; else chooses the next.
 */
function openChoices(select: HTMLSelectElement): boolean {
  try {
    select.showPicker();
    return true;
  } catch {
    return chooseNext(select);
  }
}

/**
 * Chooses select's next choice, after the last the first, telling the page as a choice made does;
 * whether it could. A controller's OK does this in place of opening the choices: its press is no
 * activation a browser opens them by (the HTML standard's are keys and pointers), and a list a key's
 * recent press let open would stay open, its own popup out of the controller's reach.
 */
function chooseNext(select: HTMLSelectElement): boolean {
  const count = select.options.length;
  if (count < 2) {
    return false;
  }
  // eslint-disable-next-line no-param-reassign -- choosing is what the press asks of the list
  select.selectedIndex = (select.selectedIndex + 1) % count;
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
