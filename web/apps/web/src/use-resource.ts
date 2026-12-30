// SPDX-License-Identifier: MPL-2.0

import { reportFailure } from "@orpheum/sdk/problem";
import {
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

import { isFreshSince, neverFresh, readBegunNow, type ReadBegun } from "./answer-freshness.ts";
import type { AskOutcome, Poller } from "./polling.ts";
import { rememberedInTheSession } from "./remembered.ts";
import { forgottenWithTheSession } from "./session-forgetting.ts";
import { askWhileUnanswered, isUnanswered } from "./reopen.ts";
import { useLatest } from "./latest.ts";
import type { Resource } from "./resource.ts";
import { resetOnEachTestMount } from "./screen-code-load.ts";
import { ServicesContext } from "./services.ts";

export type { Resource } from "./resource.ts";

/**
 * A value another read already holds, which stands for a resource's first read (D476): given, or
 * still waited on ("waiting"), when that read has not answered yet.
 */
export type Given<T> = { readonly value: T } | "waiting";

/** How a resource reads besides its first read: a poller to ask again by, and a value given. */
export interface ResourceOptions<T> {
  readonly poller?: Poller | undefined;
  readonly given?: Given<T> | undefined;
  /**
   * Whether each answer is its reader's alone, good once: a playback opened, a grant, a pairing. It
   * is neither kept for the tab nor shared with another reader of the key (D478).
   */
  readonly isSingleUse?: boolean | undefined;
  /**
   * Whether a reload keeps the value it shows until the reload answers, rather than going back to
   * loading: a page of settings that save themselves, which reads itself again once one is saved,
   * so the setting keeps its Saved and its value (D538 §4). A page whose loading says something,
   * as playback's "Opening the film again", shows it.
   */
  readonly isKeptOnReload?: boolean | undefined;
  /**
   * Whether a read that fails keeps the answer shown rather than showing the failure: Cast's menu
   * while the live connection reconnects, which shows the devices it last had (D564 §4).
   */
  readonly isKeptThroughFailure?: boolean | undefined;
}

/**
 * An answer the tab holds for a key: read, or handed by the write that answered it (handAnswer); and
 * when its read began, for whether it is fresh (isFresh).
 */
interface HeldAnswer {
  readonly value: unknown;
  readonly isHanded: boolean;
  readonly begun: ReadBegun;
}

/**
 * Whether held is a fresh answer read (answer-freshness.ts), which a reader starting now shows and
 * asks nothing for, as of one a write handed (D891 §3).
 */
function isFresh(held: HeldAnswer | undefined): boolean {
  return held !== undefined && !held.isHanded && isFreshSince(held.begun);
}

/** A read's answer, and when the read began. */
interface Read {
  readonly value: unknown;
  readonly begun: ReadBegun;
}

/** How a mounted reader of a key hears an answer another reader of it had: its value, as JSON. */
type Hear = (value: unknown, answer: string | undefined) => void;

/**
 * How many keys' answers the tab holds, and how many characters of JSON they may come to together:
 * a few megabytes, past which the oldest go (D478).
 */
const answersAtMost = 200;
const answerCharactersAtMost = 4_000_000;

/**
 * The latest answer for each key this tab read (D478): a reader of the key starting later shows it
 * at once and reads again behind it. Forgotten as the session changes (session-forgetting.ts), and
 * at each test's mount, as a new tab would start.
 */
const answers = rememberedInTheSession<HeldAnswer>(answersAtMost, answerCharactersAtMost);

/** The read of each key under way, which a reader of the key starting now joins, asking nothing. */
const readsUnderway = new Map<string, Promise<Read>>();

/** The mounted readers of each key, each told what any of them reads. */
const readersOf = new Map<string, Set<Hear>>();

/** Which sign-in the reads under way are of: one begun under an earlier one is kept by no one. */
let readsOf = 0;

/**
 * How many reads of each key were begun, and which of them answered last: a read overtaken by one
 * begun after it gives that one's answer, never its own older one. Reads answer in any order, and the
 * last to land was kept, so a slow read begun while a Fire TV stick slept overwrote the newer answer
 * listing it on the phone's open Local devices sheet (staging, 2026-12-28).
 */
const readsBegun = new Map<string, number>();
const readsAnswered = new Map<string, number>();

function forgetReadsUnderway(): void {
  readsUnderway.clear();
  readsBegun.clear();
  readsAnswered.clear();
  readsOf += 1;
}

/**
 * The answer of read, a read of key begun now, or the one the tab holds for key where a read begun
 * after it answered first: an older answer never overwrites a newer one.
 */
async function newestOf(key: string, read: Promise<unknown>, begunAt: ReadBegun): Promise<Read> {
  const begun = (readsBegun.get(key) ?? 0) + 1;
  readsBegun.set(key, begun);
  const value = await read;
  if (begun < (readsAnswered.get(key) ?? 0)) {
    const held = answers.get(key);
    return held === undefined
      ? { value, begun: begunAt }
      : { value: held.value, begun: held.begun };
  }
  readsAnswered.set(key, begun);
  return { value, begun: begunAt };
}

resetOnEachTestMount(forgetReadsUnderway);
forgottenWithTheSession(forgetReadsUnderway);

/** Forgets every answer the tab holds and every read under way, as a sign-out does (D478). */
export function forgetEveryAnswer(): void {
  answers.clear();
  forgetReadsUnderway();
}

/**
 * Hands key the answer a write just had for it, as POST /together answers the session's details:
 * the next reader of key to start shows it and asks nothing, a poller asking at its first wait; the
 * readers after it take it as any answer read (D478).
 */
export function handAnswer(key: string, value: unknown): void {
  keep(key, value, { isRead: false });
}

/** Keeps value as key's answer, read apart from any reader of key, as a tray reads ahead for a page. */
export function rememberAnswer(key: string, value: unknown): void {
  keep(key, value, { isRead: true });
}

/**
 * Reads key ahead of any reader of it, as a press of a link reads the page it opens: a reader of key
 * starting while the read is under way joins it, and one starting after it answered shows its answer
 * and asks nothing then, as of an answer a write handed (handAnswer), a poller asking at its first
 * wait; readers mounted as it answers hear it as any read. A read of key under way already is that
 * read, so this asks nothing; one that fails is left to the readers, which read for themselves. A
 * film's page drew "Loading…" until its own read answered, though the press had named the film (the
 * owner, 2026-11-28).
 */
export function readAhead(key: string, load: () => Promise<unknown>): void {
  if (readsUnderway.has(key) || isFresh(answers.get(key))) {
    return;
  }
  readForTheTab(key, load, "join");
}

/**
 * Key's answer for code that is no reader, as Watch Together has back the person's sessions: the
 * tab's, where it is fresh (isFresh), asking nothing; else read by load, joining a read of key under
 * way, and kept for the tab and every reader of key. isAnew reads anew, as what the server said
 * changed (readAgain). GET /me/together was asked twice as the page opened (D891 §3).
 */
export async function readUnlessFresh<T>(
  key: string,
  load: () => Promise<T>,
  isAnew = false,
): Promise<T> {
  const held = answers.get(key);
  if (!isAnew && held !== undefined && isFresh(held)) {
    return asRead<T>(held.value);
  }
  const startedUnder = readsOf;
  const { value, begun } = await readOf(tabReader(key, load), {
    signal: undefined,
    how: isAnew ? "anew" : "join",
  });
  if (startedUnder === readsOf) {
    keep(key, value, { isRead: true, begun });
  }
  return asRead<T>(value);
}

/** A reader of key by load for the tab, which shows nothing: the tab keeps what it reads. */
function tabReader(key: string, load: () => Promise<unknown>): Reader<unknown> {
  return {
    key,
    load,
    show: () => undefined,
    willAskAgain: false,
    isSingleUse: false,
    isKeptThroughFailure: { current: false },
  };
}

/**
 * Reads key anew by load, where the tab holds an answer for it or a reader shows it, and keeps the
 * answer for the tab and every reader of the key: what the server said changed (D752 §6: a device
 * renamed reaches every list of devices open). A read under way, begun before the change, is not
 * joined. A failure is dropped: the readers keep what they show.
 */
export function readAgain(key: string, load: () => Promise<unknown>): void {
  if (answers.get(key) === undefined && !readersOf.has(key)) {
    return;
  }
  readForTheTab(key, load, "anew");
}

/** A read of key by load for the tab, as how says, kept for the tab and every reader of the key. */
function readForTheTab(key: string, load: () => Promise<unknown>, how: ReadHow): void {
  const startedUnder = readsOf;
  readOf(tabReader(key, load), { signal: undefined, how }).then(
    ({ value, begun }) => {
      if (startedUnder === readsOf) {
        keep(key, value, { isRead: readersOf.has(key), begun });
      }
    },
    () => undefined, // its readers read for themselves
  );
}

/**
 * The answer the tab holds for key, read or handed, if any, as the type its readers load: one key
 * names one read (D478), so asking for it as another reader's type is asking for that read.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- its caller names the type its key reads
export function heldAnswer<T = unknown>(key: string): T | undefined {
  const held = answers.get(key);
  return held === undefined ? undefined : asRead<T>(held.value);
}

/**
 * Whether value is the very answer the tab holds for key, read and not handed, and its reader shows
 * it: the client gives the value it read before for an answer its ETag says is unchanged (D891 §3),
 * which needs no reading of its text to say so.
 */
function isReadAgain(key: string, value: unknown, lastAnswer: string | undefined): boolean {
  const held = answers.get(key);
  return held !== undefined && !held.isHanded && held.value === value && lastAnswer !== undefined;
}

/** An answer as the JSON a reader compares it by, to say whether it changed. */
function answerOf(value: unknown): string | undefined {
  return value === undefined ? undefined : JSON.stringify(value);
}

/**
 * The tab's answer for a key as its reader's type, the one its own load names: one key names one read
 * (D478), so every reader of a key loads the same type. The tab's answers are kept apart from their
 * readers, under any key, so no type can say this; this is the one place it is taken on trust.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- its caller names the type its key reads
function asRead<T>(value: unknown): T {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- one key names one read: each reader of a key loads one type (D478)
  return value as T;
}

/** A read failed with cause, saying whether a poller will ask again after it. */
function failedWith(cause: unknown, willAskAgain: boolean): Resource<never> {
  return { state: "failed", cause, ...(willAskAgain ? { willAskAgain: true } : {}) };
}

/**
 * Keeps value as key's answer for the tab, read or handed, its read begun as begun says (now where
 * it says nothing), and tells every reader of key it.
 */
function keep(
  key: string,
  value: unknown,
  { isRead, begun = readBegunNow() }: { isRead: boolean; begun?: ReadBegun },
): void {
  const answer = answerOf(value);
  answers.set(key, { value, isHanded: !isRead, begun }, answer?.length ?? 0);
  for (const hear of readersOf.get(key) ?? []) {
    hear(value, answer);
  }
  for (const watch of watchersOf.get(key) ?? []) {
    watch();
  }
}

/**
 * Who watches a key's answer without reading it (useHeldAnswer), told of each answer kept. Apart
 * from its readers: a watcher is no reader, so an answer read ahead or handed stays the next
 * reader's, which asks nothing for it.
 */
const watchersOf = new Map<string, Set<() => void>>();

/**
 * The answer the tab holds for key, as the type its readers load, drawn again as another is kept. It
 * never reads key, so it asks the server nothing: the idle bar shows the last thing played from Home's
 * read as the tab holds it, reading ahead only where it holds none (home-read.ts's useHomeForTheBar),
 * rather than read Home on every page.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- its caller names the type its key reads
export function useHeldAnswer<T>(key: string): T | undefined {
  const subscribe = useCallback(
    (onKept: () => void) => {
      const watchers = watchersOf.get(key) ?? new Set<() => void>();
      watchersOf.set(key, watchers);
      watchers.add(onKept);
      return () => {
        watchers.delete(onKept);
        if (watchers.size === 0 && watchersOf.get(key) === watchers) {
          watchersOf.delete(key);
        }
      };
    },
    [key],
  );
  const held = (): T | undefined => heldAnswer<T>(key);
  return useSyncExternalStore(subscribe, held, held);
}

/**
 * Whether the answer a reader shows, lastAnswer, stays through a read that failed with cause: one its
 * WebRTC connection left unanswered (isUnanswered), while a poller asks again.
 */
function keepsAnswerThrough(
  reader: Pick<Reader<unknown>, "willAskAgain" | "isKeptThroughFailure">,
  lastAnswer: string | undefined,
  cause: unknown,
): boolean {
  if (lastAnswer === undefined) {
    return false;
  }
  return reader.isKeptThroughFailure.current || (reader.willAskAgain && isUnanswered(cause));
}

/** Has hear told every answer a reader of key has, until the returned function is called. */
function listen(key: string, hear: Hear): () => void {
  const readers = readersOf.get(key) ?? new Set<Hear>();
  readersOf.set(key, readers);
  readers.add(hear);
  return () => {
    readers.delete(hear);
    if (readers.size === 0 && readersOf.get(key) === readers) {
      readersOf.delete(key);
    }
  };
}

/**
 * How a read of a key asks: joining the one under way, if any ("join", a reader's first); anew, for
 * readers starting after to join ("anew", a reload, which must not take an answer begun before it);
 * or its own ("own", a single-use answer's).
 */
type ReadHow = "join" | "anew" | "own";

/** One reader of one key: what it loads, how it shows what it has, and how it reads. */
interface Reader<T> {
  readonly key: string;
  readonly load: (signal?: AbortSignal) => Promise<T>;
  readonly show: (resource: Resource<T>) => void;
  readonly willAskAgain: boolean;
  readonly isSingleUse: boolean;
  /** Whether a failed read keeps the answer shown, as the reader's options say now. */
  readonly isKeptThroughFailure: RefObject<boolean>;
}

/**
 * What load reads, asked again at once on a new connection while the core answered nothing over
 * WebRTC or the connection went under it (askWhileUnanswered): a read cut off as a phone comes back
 * from another app is read again, never told as a failure this app does not expect (the owner's
 * Android phone, staging, 2026-11-14). A single-use answer is asked once: the core may have made it.
 */
async function askedOf<T>(reader: Reader<T>, signal: AbortSignal | undefined): Promise<T> {
  const { load } = reader;
  return reader.isSingleUse
    ? await load(signal)
    : await askWhileUnanswered(() => load(signal), reportFailure);
}

/**
 * A read of the reader's key, as how says; a poll's (signal) is its own, so its give-up aborts no one
 * else's. One shared or polled answers as the newest read of the key begun (newestOf).
 */
async function readOf<T>(
  reader: Reader<T>,
  asked: { readonly signal: AbortSignal | undefined; readonly how: ReadHow },
): Promise<Read> {
  const { key } = reader;
  const begun = readBegunNow();
  if (asked.how === "own" || reader.isSingleUse) {
    return { value: await askedOf(reader, asked.signal), begun };
  }
  if (asked.signal !== undefined) {
    return await newestOf(key, askedOf(reader, asked.signal), begun);
  }
  const underway = readsUnderway.get(key);
  if (asked.how === "join" && underway !== undefined) {
    return await underway;
  }
  const started = newestOf(key, askedOf(reader, undefined), begun);
  readsUnderway.set(key, started);
  const settled = (): void => {
    if (readsUnderway.get(key) === started) {
      readsUnderway.delete(key);
    }
  };
  void started.then(settled, settled);
  return await started;
}

/** Whether a resource was given a value (Given), is waiting for one, or neither. */
function givenStateOf<T>(given: Given<T> | undefined): "none" | "waiting" | "given" {
  if (given === undefined) {
    return "none";
  }
  return given === "waiting" ? "waiting" : "given";
}

/**
 * One reader's reads of one key: one read, a value given or held by the tab shown as its answer,
 * and a way to drop every answer.
 */
interface KeyReads<T> {
  /** One read; answered, when polling, hears what it came to. */
  readonly read: (
    answered?: (outcome: AskOutcome) => void,
    signal?: AbortSignal,
    how?: ReadHow,
  ) => void;
  readonly showGiven: (value: T) => void;
  readonly showHeld: (value: unknown) => void;
  readonly stop: () => void;
}

/**
 * A read of reader's that failed with cause: reported, and shown unless the answer last shown
 * (lastAnswer) is kept through it or the reader is no longer current. Gives the answer kept, if any.
 */
function failedRead<T>(
  reader: Reader<T>,
  cause: unknown,
  {
    lastAnswer,
    isCurrent,
  }: { readonly lastAnswer: string | undefined; readonly isCurrent: boolean },
): string | undefined {
  reportFailure(cause);
  const isKept = keepsAnswerThrough(reader, lastAnswer, cause);
  if (isCurrent && !isKept) {
    reader.show(failedWith(cause, reader.willAskAgain));
  }
  return isKept ? lastAnswer : undefined;
}

/**
 * The reads of one key by one reader, each shown as show says unless stopped since or its answer is
 * unchanged; what another reader of the key reads is shown too. A failure says willAskAgain where a
 * poller asks again. A read its poll gave up is dropped, its failure already reported, so the screen
 * keeps what it shows; so is one its connection left unanswered (isUnanswered) while an answer shows
 * and a poller asks again: Home, its rows drawn, went blank on the owner's phone back from another
 * app until the next poll's answer, some 7 s on, the read cut off as the connection the core had
 * ended went (staging, 2026-11-14).
 */
function keyReads<T>(reader: Reader<T>): KeyReads<T> {
  const { key, show, isSingleUse } = reader;
  let isCurrent = true;
  let lastAnswer: string | undefined;
  const hear: Hear = (value, answer) => {
    const isChanged = answer !== lastAnswer;
    lastAnswer = answer;
    if (isCurrent && isChanged) {
      show({ state: "loaded", value: asRead<T>(value) });
    }
  };
  const showAnswer = (value: unknown): void => {
    lastAnswer = answerOf(value);
    show({ state: "loaded", value: asRead<T>(value) });
  };
  const stopListening = isSingleUse ? undefined : listen(key, hear);
  const read = (answered?: (outcome: AskOutcome) => void, signal?: AbortSignal, how?: ReadHow) => {
    const startedUnder = readsOf;
    readOf(reader, { signal, how: isSingleUse ? "own" : (how ?? "anew") }).then(
      ({ value, begun }) => {
        if (signal?.aborted === true) {
          return;
        }
        const isOwn = !isSingleUse && startedUnder === readsOf;
        if (isOwn && isReadAgain(key, value, lastAnswer)) {
          answered?.("unchanged"); // the very answer held: unchanged, by its ETag (D891 §3)
          return;
        }
        const answer = answerOf(value);
        const isChanged = answer !== lastAnswer;
        if (isOwn) {
          keep(key, value, { isRead: true, begun }); // this reader hears it with the rest
        } else {
          hear(value, answer);
        }
        answered?.(isChanged ? "changed" : "unchanged");
      },
      (cause: unknown) => {
        if (signal?.aborted !== true) {
          lastAnswer = failedRead(reader, cause, { lastAnswer, isCurrent });
          answered?.("failed");
        }
      },
    );
  };
  return {
    read,
    showGiven: (value) => {
      showAnswer(value);
      if (!isSingleUse) {
        keep(key, value, { isRead: true });
      }
    },
    showHeld: showAnswer,
    stop: () => {
      isCurrent = false;
      stopListening?.();
    },
  };
}

/** How a reader hears that the way to the core may work again (Services.onPathBack). */
type OnPathBack = (listener: () => void) => () => void;

/**
 * Shows what a reader has by setShown, and reads again, once, each time onPathBack tells the way to
 * the core may work again while what shows is a failure; reads undefined, a single-use answer's,
 * which the core may have made, hears nothing, nor does a reader where nothing tells.
 */
function readsAgainWhenBack<T>(setShown: (resource: Resource<T>) => void): {
  readonly show: (resource: Resource<T>) => void;
  readonly hear: (
    onPathBack: OnPathBack | undefined,
    reads: Pick<KeyReads<T>, "read"> | undefined,
  ) => (() => void) | undefined;
} {
  let isFailed = false;
  return {
    show: (resource) => {
      isFailed = resource.state === "failed";
      setShown(resource);
    },
    hear: (onPathBack, reads) =>
      reads === undefined
        ? undefined
        : onPathBack?.(() => {
            if (isFailed) {
              reads.read(undefined, undefined, "join");
            }
          }),
  };
}

/** Whether held already shows resource, loaded, for key: the same answer, not only an equal one. */
function isShowing<T>(
  held: { readonly key: string; readonly resource: Resource<T> },
  key: string,
  resource: Resource<T>,
): boolean {
  return (
    held.key === key &&
    held.resource.state === "loaded" &&
    resource.state === "loaded" &&
    held.resource.value === resource.value
  );
}

/** The key and attempt a reader read, or was given a value, for. */
interface ReadFor {
  readonly key: string;
  readonly attempt: number;
}

/** Whether a read of key at attempt is a reload: another attempt at the key last read. */
function isReloadOf(last: ReadFor | undefined, key: string, attempt: number): boolean {
  return last?.key === key && last.attempt !== attempt;
}

/** Whether a given value stands for the read of key at attempt: the first, or that one again. */
function isGivenFor(last: ReadFor | undefined, key: string, attempt: number): boolean {
  return last === undefined || (last.key === key && last.attempt === attempt);
}

/**
 * A reader's first read of its key, given nothing: the tab's answer shown at once, if it holds one;
 * one a write handed asks nothing, taken, so the reader after reads; one fresh (isFresh) asks
 * nothing either, nor does any reader starting while it stays fresh; else loading, unless a poller
 * keeps what shows, and a read, joining one under way, or anew for a reload.
 */
function readFirst<T>(
  reads: KeyReads<T>,
  key: string,
  how: { readonly isReload: boolean; readonly isSingleUse: boolean; showLoading?: () => void },
): void {
  const tabs = how.isReload || how.isSingleUse ? undefined : answers.get(key);
  if (tabs?.isHanded === true) {
    reads.showHeld(tabs.value);
    keep(key, tabs.value, { isRead: true, begun: neverFresh }); // taken: the reader after reads
    return;
  }
  if (tabs !== undefined && isFresh(tabs)) {
    reads.showHeld(tabs.value); // read a moment ago: asked nothing (D891 §3)
    return;
  }
  if (tabs === undefined) {
    how.showLoading?.();
  } else {
    reads.showHeld(tabs.value);
  }
  reads.read(undefined, undefined, how.isReload ? "anew" : "join");
}

/**
 * How a read shows that it loads: not over a value a reload's reader shows, which it keeps until the
 * answer (D538 §4: drawn anew from loading, a setting's field lost its Saved and its value).
 */
function loadingUnlessKept<T>(
  show: (resource: Resource<T>) => void,
  isReload: boolean,
  held: RefObject<{ readonly resource: Resource<T> }>,
): () => void {
  return () => {
    if (!isReload || held.current.resource.state !== "loaded") {
      show({ state: "loading" });
    }
  };
}

/** What a reader still loading shows before its effect runs: a value given, or the tab's answer. */
function shownBeforeItsRead<T>(
  key: string,
  before: {
    readonly given: { readonly value: T } | undefined;
    readonly isUnread: boolean;
    readonly isSingleUse: boolean;
  },
): Resource<T> {
  if (before.given !== undefined) {
    return { state: "loaded", value: before.given.value };
  }
  const tabs = before.isSingleUse || !before.isUnread ? undefined : answers.get(key);
  return tabs === undefined
    ? { state: "loading" }
    : { state: "loaded", value: asRead<T>(tabs.value) };
}

/**
 * Loads a value when the component mounts and whenever key changes, and reloads when the returned
 * function is called. An answer that arrives after the key changed is dropped. A poll's read hands
 * load the ask's signal, which aborts when the poll gives it up (askAnswersWithinMs).
 *
 * The answer is the tab's, by key (D478): a reader of a key the tab read before shows its latest
 * answer at once and reads again behind it; readers starting while a read of the key is under way
 * join it, one request for all; and every mounted reader of the key shows what any of them reads.
 * One key names one read, so two readers of it must load the same thing. An answer handed by a write
 * (handAnswer) stands for the first read, which asks nothing. A single-use answer (isSingleUse) is
 * its reader's alone. The tab forgets every answer as the session changes (session-forgetting.ts).
 *
 * Given options' poller, it also asks again for as long as the component shows it, as the poller's
 * schedule says (D237): backgroundChangesPoller backs off while the answer is unchanged. It keeps what it shows meanwhile,
 * so a view that follows something moving (the jobs, a scan's films) does not flicker. Given
 * isKeptOnReload, a reload keeps a value it shows too: going back to loading drew what showed it
 * anew, and a setting's field lost its Saved and its value with it (a person's role, the house's
 * network; D538 §4). A new key starts from loading, unless the tab holds an answer for it.
 * This is the one way the client polls the server; usePages polls a paged list the same way.
 *
 * Given options' given, a value another read holds, it shows that in place of its first read and
 * asks nothing then: a poller asks next at its first wait, and a reload reads. While that read is
 * waited on ("waiting"), it asks nothing and shows loading, or the tab's answer (D476: the shell's
 * one read hands each part on).
 *
 * A read that failed is read again at once each time the way to the core may work again
 * (Services.onPathBack: a WebRTC connection up after a time with none, or the browser back online),
 * unless its answer is single-use, showing the failure until it answers. Home, each ask of its one
 * read cut off on a link that kept dropping, failed and drew its heading alone until its person
 * reloaded the page: nothing heard the connection back, and its poll's ask, waiting in the
 * transport's queue for a connection, is given up only at askAnswersWithinMs and asked again after
 * the failed wait (the owner's Android phone, staging, 2026-11-15).
 */
export function useResource<T>(
  key: string,
  load: (signal?: AbortSignal) => Promise<T>,
  options: ResourceOptions<T> = {},
): [Resource<T>, () => void] {
  const { poller, given } = options;
  const isSingleUse = options.isSingleUse === true;
  const isKeptOnReload = options.isKeptOnReload === true;
  const onPathBack = use(ServicesContext)?.onPathBack; // none in a test that renders no services
  const [held, setHeld] = useState<{ readonly key: string; readonly resource: Resource<T> }>({
    key,
    resource: { state: "loading" },
  });
  const [attempt, setAttempt] = useState(0);
  const givenState = givenStateOf(given);
  const givenValue = given === undefined || given === "waiting" ? undefined : given;
  const givenRef = useRef(givenValue);
  givenRef.current = givenValue;
  // The key and attempt the given value stood for: a reload, or a new key, reads.
  const givenFor = useRef<ReadFor | undefined>(undefined);
  // The key and attempt last read for: another attempt at the same key is a reload, which reads anew.
  const readFor = useRef<ReadFor | undefined>(undefined);
  const heldRef = useLatest(held);
  const isKeptThroughFailure = useLatest(options.isKeptThroughFailure === true);
  useEffect(() => {
    if (givenState === "waiting") {
      return undefined;
    }
    const back = readsAgainWhenBack<T>((resource) => {
      // The very answer shown already, as a page kept hidden shows again (D637), draws nothing anew.
      setHeld((before) => (isShowing(before, key, resource) ? before : { key, resource }));
    });
    const { show } = back;
    const reader = { key, load, show, willAskAgain: poller !== undefined, isSingleUse };
    const reads = keyReads({ ...reader, isKeptThroughFailure });
    const isReload = isReloadOf(readFor.current, key, attempt);
    readFor.current = { key, attempt };
    if (isGivenFor(givenFor.current, key, attempt) && givenRef.current !== undefined) {
      givenFor.current = { key, attempt };
      reads.showGiven(givenRef.current.value);
    } else {
      const showLoading = loadingUnlessKept(show, isReload && isKeptOnReload, heldRef);
      readFirst(reads, key, { isReload, isSingleUse, ...(poller ? {} : { showLoading }) });
    }
    const stopPolling = poller?.start(reads.read);
    const stopHearingBack = back.hear(onPathBack, isSingleUse ? undefined : reads);
    return () => {
      reads.stop();
      stopPolling?.();
      stopHearingBack?.();
    };
  }, [key, attempt, poller, givenState, isSingleUse, onPathBack]);
  const reload = useCallback(() => {
    setAttempt((count) => count + 1);
  }, []);
  const resource: Resource<T> = held.key === key ? held.resource : { state: "loading" };
  if (resource.state !== "loading") {
    return [resource, reload];
  }
  const before = givenFor.current === undefined ? givenValue : undefined;
  const isUnread = readFor.current?.key !== key;
  return [shownBeforeItsRead(key, { given: before, isUnread, isSingleUse }), reload];
}
