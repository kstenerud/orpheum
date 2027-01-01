// SPDX-License-Identifier: MPL-2.0

import { apiPrefix } from "@orpheum/sdk/client";
import { act, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";

import { keepLayoutOnRoot } from "./layout-decision.ts";
import type { Services } from "./services.ts";
import { heldUntilTakenDown } from "./test-mounts.ts";
import { testServices } from "./test-services.tsx";
import { closeSessionPanel } from "./session-panel-open.ts";
import { isScreenCodeLoading, resetLazyScreensOnMount } from "./screen-code-load.ts";

/**
 * Requests a stand-in server made by `servedBy` had no answer for, or that reached outside the
 * API's prefix, across every stand-in server a test makes: recorded as they happen, read and
 * cleared by `failOnUnexpectedRequests`, so a screen cannot quietly ask for something the test did
 * not expect (test-architecture-2026-10-26.md, finding 2). `unreachable` stays the way a test
 * declares a request meant to fail; this is only for a request `servedBy` was never told about.
 */
let unexpectedRequests: string[] = [];

/**
 * Requests a `servedBy` is still working out an answer for right now, across every stand-in server
 * a test made, each keyed by a marker unique to that one request: `settleAnswers` waits for this to
 * empty. A request answered by `unanswered` is removed from this the moment it is known to be one
 * — it is deliberately left pending until its signal aborts, so waiting on it here would hang
 * `settleAnswers` forever.
 */
const inFlightRequests = new Map<symbol, string>();

/**
 * Fails with every request recorded in unexpectedRequests since the last call, naming them, and
 * clears the record either way. `unmount()` below calls this as every mounted test's own cleanup
 * already does; a test that never mounts (a few call `servedBy` for its `api` alone) calls this
 * itself in its own `afterEach`, since this file is production-shaped (dependency-cruiser's
 * `not-to-dev-dep`) and may not import vitest to register a global one. test-dom.test.tsx calls it
 * directly to prove the mechanism itself goes red when it should.
 */
export function failOnUnexpectedRequests(): void {
  const found = unexpectedRequests;
  unexpectedRequests = [];
  if (found.length > 0) {
    throw new Error(`a stand-in server (servedBy) had no answer for: ${found.join(", ")}`);
  }
}

/** One answer of a stand-in server: a status and a body. */
export type Answer = readonly [number, unknown];

/**
 * What a stand-in server answers each request with, by "METHOD /path" with the path as the API
 * names it (no /api/v1): one answer, several given in turn, the last repeated, or one chosen by the
 * request's query, as a list read whole asks its pages in an order no test fixes, or by its body,
 * where how many requests come before the one a test means is no test's to fix.
 */
export type Answers = Readonly<
  Record<string, Answer | readonly InTurn[] | AnswerByRequest | typeof unreachable>
>;

/** One of several answers given in turn. */
type InTurn = Answer | typeof unanswered | HeldAnswer;

/** An answer chosen by the request's query string, or by its body (undefined where it has none). */
type AnswerByRequest = (query: URLSearchParams, body: unknown) => Answer | typeof unanswered;

/** An answer that never comes: the request fails as fetch fails when the server cannot be reached. */
export const unreachable = "unreachable";

/**
 * An answer, in a list given in turn, that never comes and never fails: the request waits until its
 * signal aborts, and then fails with the signal's reason, as fetch does.
 */
export const unanswered = "unanswered";

/**
 * An answer, in a list given in turn, that lands only as the test lands it (land), whether or not
 * its request's signal aborted meanwhile: an answer already on its way as its ask is given up.
 */
export class HeldAnswer {
  readonly landed: Promise<Answer>;
  private landNow: (answer: Answer) => void = () => undefined;

  constructor() {
    this.landed = new Promise((resolve) => {
      this.landNow = resolve;
    });
  }

  /** Lands answer on the request this was given to, heard or yet to be. */
  land(answer: Answer): void {
    this.landNow(answer);
  }
}

/**
 * A request the stand-in server heard: "METHOD /path", its body when it had one, and its query
 * string ("?a=1&b=2") when it had one, so a test can check the names a screen asks by; for a
 * request given unanswered or a HeldAnswer, its signal.
 */
export interface Heard {
  readonly methodAndPath: string;
  readonly body: unknown;
  readonly query?: string;
  /** The request's signal, kept for one unanswered or held, so a test sees it given up. */
  readonly signal?: AbortSignal;
}

/** A heard request body's field, or undefined when the body has none by that name. */
export function bodyField(heard: Heard, name: string): unknown {
  return typeof heard.body === "object" && heard.body !== null
    ? Reflect.get(heard.body, name)
    : undefined;
}

/** Why the page asked for each playback it asked for, in order (watching.ts's StartCause). */
export function playbackCauses(heard: readonly Heard[]): unknown[] {
  return heard
    .filter((each) => each.methodAndPath === "POST /playback")
    .map((each) => bodyField(each, "cause"));
}

/**
 * Services whose API is answered by a stand-in server: each request from answers, and one it has
 * no answer for, or one outside the API's prefix, fails the test (`failOnUnexpectedRequests`,
 * called by `unmount()`, or by the test's own `afterEach` where it never mounts), so a screen
 * cannot quietly ask for something the test did not expect. Every request is added to heard. The
 * session is signed in with token when one is given. Tests never touch the network.
 */
export function servedBy(answers: Answers, heard: Heard[] = [], token?: string): Services {
  const counts = new Map<string, number>();
  return testServices(token, "/browse?library=1", async (request) => {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(apiPrefix)) {
      unexpectedRequests.push(`${request.method} ${url.pathname} (outside ${apiPrefix})`);
      throw new Error(`the test's server answers only under ${apiPrefix}: ${url.pathname}`);
    }
    const path = url.pathname.slice(apiPrefix.length);
    const methodAndPath = `${request.method} ${path}`;
    const marker = Symbol(methodAndPath);
    inFlightRequests.set(marker, methodAndPath);
    try {
      const text = await request.text();
      const given = answers[methodAndPath];
      const sent: unknown = text === "" ? undefined : JSON.parse(text);
      const answer = answerTo(
        given,
        { query: url.searchParams, body: sent },
        counts.get(methodAndPath) ?? 0,
      );
      heard.push(heardOf(request, sent, answer === unanswered || answer instanceof HeldAnswer));
      if (given === unreachable) {
        throw new TypeError("Failed to fetch");
      }
      counts.set(methodAndPath, (counts.get(methodAndPath) ?? 0) + 1);
      if (answer === unanswered) {
        // Deliberately left pending until its signal aborts: not a wait settleAnswers should join.
        inFlightRequests.delete(marker);
        return await untilAborted(request.signal);
      }
      if (answer instanceof HeldAnswer) {
        // Held until the test lands it: not a wait settleAnswers should join either.
        inFlightRequests.delete(marker);
        return responseOf(await answer.landed);
      }
      if (answer === undefined) {
        unexpectedRequests.push(methodAndPath);
        throw new Error(`the test has no answer for ${methodAndPath}`);
      }
      return responseOf(answer);
    } finally {
      inFlightRequests.delete(marker);
    }
  });
}

/** The response a stand-in server sends for answer. */
function responseOf([status, body]: Answer): Response {
  if (status === 204) {
    return new Response(null, { status });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** What the stand-in server heard of request, with its body; its signal when unanswered. */
function heardOf(request: Request, body: unknown, isUnanswered: boolean): Heard {
  const url = new URL(request.url);
  return {
    methodAndPath: `${request.method} ${url.pathname.slice(apiPrefix.length)}`,
    body,
    ...(url.search === "" ? {} : { query: url.search }),
    ...(isUnanswered ? { signal: request.signal } : {}),
  };
}

/** A promise that fails with signal's reason once it aborts, as fetch does, and never otherwise. */
async function untilAborted(signal: AbortSignal): Promise<never> {
  return await new Promise<never>((_, fail) => {
    signal.addEventListener("abort", () => {
      const reason: unknown = signal.reason;
      fail(reason instanceof Error ? reason : new Error(String(reason)));
    });
  });
}

/**
 * The answer given holds for a request with its query and body, asked turn times before: none if
 * unreachable.
 */
function answerTo(
  given: Answers[string] | undefined,
  { query, body }: { readonly query: URLSearchParams; readonly body: unknown },
  turn: number,
): InTurn | undefined {
  if (given === unreachable) {
    return undefined;
  }
  if (typeof given === "function") {
    return given(query, body);
  }
  return inTurn(given, turn);
}

function inTurn(answer: Answer | readonly InTurn[] | undefined, turn: number): InTurn | undefined {
  if (answer === undefined || !isSeveral(answer)) {
    return answer;
  }
  return answer[Math.min(turn, answer.length - 1)];
}

/** Whether answer is several in turn: an Answer's first element is its status, a number. */
function isSeveral(answer: Answer | readonly InTurn[]): answer is readonly InTurn[] {
  return typeof answer[0] !== "number";
}

/** A server refusal, as cut-a §5.2 shapes it, with an English note no viewer should see. */
export function refusal(status: number, code: string): Answer {
  return [status, { error: { code, message: "a note for developers" } }];
}

/**
 * A tree rendered into a document, and taking it down. Taking it down also fails the test if any
 * request servedBy heard had no answer (`failOnUnexpectedRequests`): the one checkpoint every
 * mounted test already reaches at cleanup, since this file may not import vitest to register a
 * global `afterEach` (dependency-cruiser's `not-to-dev-dep`).
 */
export interface Mounted {
  readonly container: HTMLElement;
  readonly unmount: () => void;
}

/**
 * Renders a tree into the document, and lets its first requests answer. Each mount meets the
 * screens of later-screens.tsx cold (resetLazyScreensOnMount), so a test never passes only
 * because an earlier one in its file already warmed the same lazy-loaded screen or start's dialog
 * (start-dialog-code.tsx), and with no start's dialog open, as an earlier one may have left one
 * (session-panel-open.ts).
 */
export async function mount(tree: ReactNode): Promise<Mounted> {
  mountsSoFar += 1;
  await endedTestsActsClosed();
  resetLazyScreensOnMount();
  closeSessionPanel();
  // The device a test has named since the last mount, a television's agent or another viewport, is
  // on the root before the tree is drawn, as the app's own entry has it (layout-decision.ts).
  keepLayoutOnRoot();
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await actHere(async () => {
    root.render(tree);
    await settleAnswers();
  });
  return {
    container,
    unmount: heldUntilTakenDown(() => {
      act(() => {
        root.unmount();
      });
      container.remove();
      failOnUnexpectedRequests();
    }),
  };
}

/**
 * The Debug drawer's panel for DebugToolsContext when isShown, as the shell gives it while an
 * admin's debug switch is on (R72), in the page until the test's end; undefined when not, as for a
 * viewer. A test reads a debug tool in the panel, not where its screen is drawn.
 */
export function debugPanelIf(isShown: boolean): HTMLElement | undefined {
  if (!isShown) {
    return undefined;
  }
  const panel = document.createElement("div");
  panel.className = "debug-drawer";
  document.body.append(panel);
  heldUntilTakenDown(() => {
    panel.remove();
  });
  return panel;
}

/**
 * A mounted tree a test takes away and shows again, as a person leaves a page and comes back to it
 * in the same tab: what the tab remembers of its pages stays between (D478), which a second mount
 * would forget as a new tab does.
 */
export interface Revisitable extends Mounted {
  /** Takes the tree away, and lets what that sets off settle. */
  readonly leave: () => Promise<void>;
  /** Shows the tree again, and lets its requests answer. */
  readonly comeBack: () => Promise<void>;
}

/** Renders a tree as mount does, to be left and come back to within the one mount. */
export async function mountToRevisit(tree: ReactNode): Promise<Revisitable> {
  let showOrHide: (isShown: boolean) => void = () => undefined;
  function Shown(): ReactNode {
    const [isShown, setIsShown] = useState(true);
    showOrHide = setIsShown;
    return isShown ? tree : null;
  }
  const mounted = await mount(<Shown />);
  const show = async (isShown: boolean): Promise<void> => {
    await actHere(async () => {
      showOrHide(isShown);
      await settleAnswers();
    });
  };
  return {
    ...mounted,
    leave: async () => {
      await show(false);
    },
    comeBack: async () => {
      await show(true);
    },
  };
}

/** Clicks an element, and lets the requests it made answer. */
export async function click(element: Element | null | undefined): Promise<void> {
  if (!(element instanceof HTMLElement)) {
    throw new Error("nothing to click");
  }
  await actHere(async () => {
    element.click();
    await settleAnswers();
  });
}

/**
 * Submits a form as the browser would after its checks passed: a required field left empty does
 * not stop it, so a test can show what the server's refusal does.
 */
export async function submit(form: Element | null | undefined): Promise<void> {
  if (!(form instanceof HTMLFormElement)) {
    throw new Error("no form to submit");
  }
  await actHere(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await settleAnswers();
  });
}

/** Fires event at an element, as the browser does, and lets the requests it made answer. */
export async function fire(element: Element | null | undefined, event: Event): Promise<void> {
  if (element === null || element === undefined) {
    throw new Error("nothing to fire at");
  }
  await actHere(async () => {
    element.dispatchEvent(event);
    await settleAnswers();
  });
}

/**
 * A key event's init with the keyCode an old television browser sends: a field of its own, not the
 * DOM's deprecated one, which the tests set only as such a browser does.
 */
export type KeyEventInit = Omit<KeyboardEventInit, "keyCode"> & { readonly keyCode?: number };

/**
 * A KeyboardEvent of type carrying init's keyCode, as the press of an old television browser that
 * names its key by keyCode alone does; the app reads it by `keyCodeOf` (input-buttons.ts). The
 * keyCode is set on the event itself, so a test reads the same in every DOM, whatever its
 * constructor does with a keyCode in the init.
 */
export function keyEvent(type: string, init: KeyEventInit): KeyboardEvent {
  const { keyCode, ...rest } = init;
  const event = new KeyboardEvent(type, rest);
  if (keyCode !== undefined) {
    Object.defineProperty(event, "keyCode", { value: keyCode });
  }
  return event;
}

/**
 * Chooses the choice whose text is text in the chooser (route-chooser.tsx) whose field is named field
 * in container, as a person does: opens its list and presses the choice; lets the requests it made
 * answer.
 */
export async function chooseIn(container: Element, field: string, text: string): Promise<void> {
  const chooser = [...container.querySelectorAll(".route-chooser")].find(
    (each) => each.querySelector(".route-chooser__field")?.textContent === field,
  );
  const opener = chooser?.querySelector<HTMLElement>("[aria-haspopup]");
  if (opener === null || opener === undefined) {
    throw new Error(`no chooser of ${field}`);
  }
  await click(opener);
  const choice = [...(chooser?.querySelectorAll(`dialog .list-box :is(${anyButton})`) ?? [])].find(
    (button) => button.textContent === text,
  );
  if (choice === undefined) {
    throw new Error(`no choice ${text} in the chooser of ${field}`);
  }
  await click(choice);
}

/** The prototype whose value setter a field's typing calls, or undefined for one not a field. */
function fieldPrototypeOf(field: Element | null | undefined): object | undefined {
  if (field instanceof HTMLInputElement) {
    return HTMLInputElement.prototype;
  }
  return field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : undefined;
}

/**
 * Types text into an input or a textarea, as a person does, and lets the requests it made answer.
 * React reads a field's value through the element's own setter, so the value is set through it.
 */
export async function enter(input: Element | null | undefined, text: string): Promise<void> {
  const prototype = fieldPrototypeOf(input);
  if (input === null || input === undefined || prototype === undefined) {
    throw new Error("no input to type in");
  }
  await actHere(async () => {
    // The prototype's setter, with the field as its receiver: what a person's typing calls.
    Reflect.set(prototype, "value", text, input);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settleAnswers();
  });
}

/**
 * Types text in each of within's required fields still empty, as a person does before sending a
 * form: a form says what is missing at its field and sends nothing until it is filled (field.tsx's
 * check), so a test about what the server answers fills it in first.
 */
export async function fillRequired(within: Element | null | undefined, text = "x"): Promise<void> {
  if (within === null || within === undefined) {
    throw new Error("nothing to fill in");
  }
  for (const input of within.querySelectorAll<HTMLInputElement>("input[required]")) {
    if (input.value === "") {
      await enter(input, text);
    }
  }
}

/**
 * A button, a `<button>` or a button by role (button-by-role.tsx), as a screen reader finds one and
 * the tests' finders do.
 */
export const anyButton = 'button, [role="button"]';

/**
 * The button named name in container, as a screen reader names it: by its aria-label, else its
 * text. An icon button (icon-button.tsx) has no text, its name its label. A `<button>` or a button
 * by role (anyButton).
 */
export function buttonNamed(container: HTMLElement, name: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>(anyButton)].find(
    (each) => (each.getAttribute("aria-label") ?? each.textContent) === name,
  );
}

/**
 * The row named name of the list of the person's own pages, which the rail's Manage leads to
 * (OwnFrame, D724 §4); undefined where no page of theirs is shown or the list has no such row.
 */
export function ownRowNamed(container: HTMLElement, name: string): HTMLElement | undefined {
  return [
    ...container.querySelectorAll<HTMLElement>(".listed-pages__list .listed-pages__row"),
  ].find((row) => row.textContent === name);
}

/** The switch (switch.tsx) named name in container, as a screen reader names it. */
export function switchNamed(container: HTMLElement, name: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('[role="switch"]')].find(
    (each) => each.textContent === name,
  );
}

/** Whether a switch (switch.tsx) is on; undefined for no switch. */
export function isSwitchOn(element: Element | null | undefined): boolean | undefined {
  return element === null || element === undefined
    ? undefined
    : element.getAttribute("aria-checked") === "true";
}

/**
 * Leaves a Watch Together session as a guest does (P18): opener, a Leave or a ‹, pressed, then the
 * question's own Leave, nothing sent between. The question is the open dialog that asks it, not a
 * panel it may stand in.
 */
export async function leaveAsAGuest(opener: Element | null | undefined): Promise<void> {
  await click(opener);
  const question = [...document.querySelectorAll<HTMLElement>("dialog[open]")]
    .reverse()
    .find((each) => each.textContent.includes("Leave Watch Together?"));
  if (question === undefined) {
    throw new Error("no question was asked before leaving");
  }
  await click(buttonWithText(question, "Leave"));
}

/**
 * Opens a guest's session sheet as they do, by the bar's pill (D766 §3, D752 §4), once the bar draws
 * it: the bar's code comes in a chunk of its own, after the page.
 */
export async function openTheSessionSheet(): Promise<HTMLDialogElement> {
  const pill = (): HTMLElement | null =>
    document.querySelector<HTMLElement>('.session-chip[aria-label^="Playing and watching: "]');
  await settleUntil(() => pill() !== null);
  await click(pill());
  await settleUntil(() => document.querySelector("dialog[open]") !== null);
  const sheet = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (sheet === null) {
    throw new Error("no session sheet opened");
  }
  return sheet;
}

/** The button whose text is text, in container (anyButton). */

export function buttonWithText(container: HTMLElement, text: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>(anyButton)].find(
    (each) => each.textContent === text,
  );
}

/**
 * Presses the one button a cast taken on a page never pressed waits for (D468 §2, cast-start.tsx),
 * once the server has taken it: a test's page is never pressed, so each cast to one waits so.
 */
export async function pressToStartTheCast(): Promise<void> {
  const shown = (): HTMLElement | undefined => buttonWithText(document.body, "Click to start");
  await settleUntil(() => shown() !== undefined);
  await click(shown());
}

/** The first button whose text holds text, as a list's row holds several words (anyButton). */
export function buttonContaining(container: HTMLElement, text: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>(anyButton)].find((each) =>
    each.textContent.includes(text),
  );
}

/**
 * The text of each notice of what needs fixing told politely in container: an `<output>`, a polite
 * status, drawn in the warning yellow (needs-fixing, base.css), not an alert that breaks into what a
 * screen reader is reading.
 */
export function politeNotices(container: Element): string[] {
  return [...container.querySelectorAll(".needs-fixing output, output.needs-fixing")].map(
    (each) => each.textContent,
  );
}

/**
 * What element says in words, each person's chip left out (PersonChip): its letters only stand for
 * the name drawn beside it, and a screen reader skips them.
 */
export function wordsWithoutChips(element: Element | null | undefined): string | undefined {
  if (element === null || element === undefined) {
    return undefined;
  }
  const copy = element.cloneNode(true);
  if (!(copy instanceof Element)) {
    return undefined;
  }
  for (const chip of copy.querySelectorAll(".person-chip")) {
    chip.remove();
  }
  // The space that stood between a chip and its name is the chip's, gone with it.
  return copy.textContent.replace(/\s+/g, " ");
}

/**
 * How long settleUntil and settleAnswers wait for real time before failing: a passing test never
 * reaches this. It is under the unit tests' own 15 s timeout (web/vitest.config.ts), so a wait that
 * never ends fails its test with its own message, naming what it waited on. A minute, past that
 * timeout, left its test abandoned at 15 s, not stopped, its work running on into the tests after it:
 * some 25 of app.test.tsx's timed out together under load (check-pr-time-2026-12-18.md §3, item 4).
 * A bound shorter still, 2 s, failed under the gate's own load (test-architecture-2026-10-26.md,
 * finding 3).
 */
const SETTLE_FAILURE_LIMIT_MS = 12_000;

/**
 * The trees mount has rendered in this test file: each test mounts its own, so a wait that sees the
 * count move on is waiting in a test that has ended. This file may not import vitest to ask it which
 * test runs (dependency-cruiser's `not-to-dev-dep`).
 */
let mountsSoFar = 0;

/**
 * Whether the test running now has since ended, as a later mount shows. A test that timed out is
 * abandoned, not stopped: its waits went on polling into the tests after it, and a condition reading
 * the next test's page threw there ("no video", play-state.test.ts, after the test before it timed
 * out under make check's load, 2026-11-24). A wait that asks this stops with its own test instead.
 */
function endOfTheRunningTest(): () => boolean {
  const at = mountsSoFar;
  return () => mountsSoFar !== at;
}

/** This file's act scopes still open: a test's, or one an abandoned test left waiting. */
let actsOpen = 0;

/** React's act over work, counted while it is open (actsOpen). */
async function actHere(work: () => Promise<void>): Promise<void> {
  actsOpen += 1;
  try {
    await act(work);
  } finally {
    actsOpen -= 1;
  }
}

/** How long a mount waits for an ended test's act scopes to close; each closes at its next tick. */
const ENDED_ACTS_LIMIT_MS = 2_000;

/**
 * Waits until no act scope of this file's is open, before a mount opens its own: the waits of a
 * test that timed out stop at their next tick once the mount is counted (endOfTheRunningTest). An
 * act begun while another was open, the other closing first, left React's count of act scopes one
 * too high for good: every act after it was taken as nested, its renders never flushed, and every
 * test after a timed-out one in app.test.tsx failed, no page drawn (F7, 2026-12-31).
 */
async function endedTestsActsClosed(): Promise<void> {
  const start = Date.now();
  while (actsOpen > 0) {
    if (Date.now() - start >= ENDED_ACTS_LIMIT_MS) {
      throw new Error(
        `mount: ${String(actsOpen)} act scope(s) of a test that ended still open after ${String(ENDED_ACTS_LIMIT_MS / 1000)} s`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

/**
 * Lets work outside the page's requests settle until condition holds, for what waits on more than
 * answers (WebCrypto, which runs off the main thread and may take longer than a few turns on a busy
 * machine). It fails the test after about 12 s, naming the condition that never held: a wait
 * that gave up silently let a test pass that never saw what it waited for (account.test.tsx held a
 * checkbox the page had replaced, the audit of 2026-10-25, W11).
 */
export async function settleUntil(condition: () => boolean): Promise<void> {
  const start = Date.now();
  const hasItsTestEnded = endOfTheRunningTest();
  while (!condition() && Date.now() - start < SETTLE_FAILURE_LIMIT_MS) {
    if (hasItsTestEnded()) {
      throw new Error(
        `settleUntil: its test ended (timed out) while it waited: ${condition.toString()}`,
      );
    }
    await actHere(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  if (!condition()) {
    throw new Error(
      `settleUntil: this never held within about ${String(SETTLE_FAILURE_LIMIT_MS / 1000)} s: ${condition.toString()}`,
    );
  }
}

/**
 * How many consecutive quiet ticks (no request in flight, no DOM mutation) settleAnswers needs
 * before it calls the page settled. More than one: a response's handler can itself start another
 * request or render in the same tick its predecessor cleared.
 */
const QUIET_TICKS_NEEDED = 3;

/**
 * What settleAnswers was still waiting on as it gave up: the requests in flight, a lazily loaded
 * screen's code, or else the DOM's changes.
 */
function stillWaitingOn(inFlight: readonly string[]): string {
  if (inFlight.length > 0) {
    return `in flight: ${inFlight.join(", ")}`;
  }
  return isScreenCodeLoading() ? "a screen's code was still coming" : "the DOM kept changing";
}

/**
 * Lets pending answers and the renders they cause finish: waits until no request servedBy is
 * holding is in flight, no lazily loaded screen's code is still coming (isScreenCodeLoading: the code
 * itself, not its Loading…, which inside mount's act stays until the act ends) and the DOM
 * has stopped changing, for QUIET_TICKS_NEEDED ticks running, so it settles as soon as the page does
 * rather than after a fixed guess at how many ticks that takes (test-architecture-2026-10-26.md,
 * finding 3). The quiet ticks alone ended before a screen's code came on a loaded machine
 * (check-pr-time-2026-12-18.md §3, item 4). A page that never quiets fails after about 12 s, naming
 * what was still in flight.
 */
export async function settleAnswers(): Promise<void> {
  const start = Date.now();
  const hasItsTestEnded = endOfTheRunningTest();
  let hasMutated: boolean;
  const observer = new MutationObserver(() => {
    hasMutated = true;
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  try {
    let quietTicks = 0;
    while (quietTicks < QUIET_TICKS_NEEDED) {
      if (hasItsTestEnded()) {
        throw new Error("settleAnswers: its test ended (timed out) while it waited");
      }
      if (Date.now() - start >= SETTLE_FAILURE_LIMIT_MS) {
        const inFlight = [...inFlightRequests.values()];
        throw new Error(
          `settleAnswers: still waiting after about ${String(SETTLE_FAILURE_LIMIT_MS / 1000)} s: ` +
            stillWaitingOn(inFlight),
        );
      }
      hasMutated = false;
      // A positive delay, not 0: a chain of same-instant timers never advances a faked clock, so a
      // test driving this with vi.advanceTimersByTimeAsync would spin forever rather than time out.
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (observer.takeRecords().length > 0) {
        hasMutated = true;
      }
      quietTicks =
        inFlightRequests.size === 0 && !hasMutated && !isScreenCodeLoading() ? quietTicks + 1 : 0;
    }
  } finally {
    observer.disconnect();
  }
}
