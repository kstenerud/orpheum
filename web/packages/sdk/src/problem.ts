// SPDX-License-Identifier: MPL-2.0

import { Refusal } from "./failure-verdict.ts";
import { runtimeOrigin } from "./runtime-global.ts";
import type { components } from "./gen/api.ts";
import { traceEntriesMost, traceOf, type TraceEntry } from "./trace.ts";

/**
 * The server's error, as it sends it (cut-a §5.2): one form per code, so narrowing by the code
 * types the detail that code carries.
 */
export type ProblemBody = components["schemas"]["ProblemBody"];

/** Every code the server's API document names. */
export type ProblemCode = ProblemBody["code"];

/** The form of ProblemBody one code has, with that code's detail. */
export type ProblemWithCode<C extends ProblemCode> = Extract<ProblemBody, { code: C }>;

/**
 * An error in the server's shape whose code this client may not know: a newer server's code, or
 * a body read before its code could be checked.
 */
export interface UnknownProblemBody {
  code: string;
  message: string;
}

/**
 * A request the server refused, with its code and detail kept, so what the person is shown is
 * chosen by the code, in their language, rather than the server's English note for developers
 * (cut-a §5.2). It keeps the refused request's ID where its answer named one (X-Request-ID, D347),
 * so a report of it joins the core's lines for that request (the logging audit, 2026-12-01).
 */
export class ApiProblem extends Refusal {
  readonly code: string;
  readonly requestId: string | undefined;
  readonly #body: ProblemBody | UnknownProblemBody;

  constructor(body: ProblemBody | UnknownProblemBody, requestId?: string) {
    super(body.message);
    this.name = "ApiProblem";
    this.code = body.code;
    this.requestId = requestId;
    this.#body = body;
  }

  /** The problem as the form its code has, with that code's typed detail; undefined for another. */
  withCode<C extends ProblemCode>(code: C): ProblemWithCode<C> | undefined {
    const body = this.#body;
    return hasCode(body, code) ? body : undefined;
  }
}

function hasCode<C extends ProblemCode>(
  body: ProblemBody | UnknownProblemBody,
  code: C,
): body is ProblemWithCode<C> {
  return body.code === code;
}

/** An answer as the API client gives it: its data, or the error it refused with, and the answer. */
interface Answered<T> {
  data?: T;
  error?: { error: ProblemBody };
  response?: Response;
}

/** The answer's data, or the ApiProblem it refused with. */
export function dataOrThrow<T>(result: Answered<T>): T {
  if (result.data === undefined) {
    throw problemOf(result);
  }
  return result.data;
}

/** Nothing, or the ApiProblem an answer with no data refused with. */
export function throwIfRefused(result: Answered<unknown>): void {
  if (result.error !== undefined) {
    throw problemOf(result);
  }
}

function problemOf({ error, response }: Answered<unknown>): Error {
  return error === undefined
    ? new Error("the server did not answer")
    : new ApiProblem(error.error, requestIdOf(response));
}

/** The header naming the ID the core gave a request, on every answer of its (D347). */
const requestIdHeader = "X-Request-ID";

/** The form of a request's ID the core takes back in a page's report: one word, bounded. */
const requestIdForm = /^[A-Za-z0-9]{1,40}$/u;

/** The ID the core gave the request answer answered, or undefined where it named none of its form. */
function requestIdOf(answer: Response | undefined): string | undefined {
  const id = answer?.headers.get(requestIdHeader) ?? undefined;
  return id !== undefined && requestIdForm.test(id) ? id : undefined;
}

/**
 * The codes this client gives an error answer that is not in the server's shape, which the server
 * never sends: something between the client and the server answered instead. notAnswering is a
 * gateway's 502, 503 or 504, which a proxy in front of a server that is down or restarting
 * answers (Vite's dev proxy among them); unreadableAnswer is any other, which nothing expected
 * sends, so its words are the general ones and the console says what came.
 */
export const notAnsweringCode = "notAnswering";
export const unreadableAnswerCode = "unreadableAnswer";

/** The problem for an error answer with status that is not in the server's shape. */
export function foreignAnswerProblem(status: number): UnknownProblemBody {
  const isGateway = status === 502 || status === 503 || status === 504;
  return {
    code: isGateway ? notAnsweringCode : unreadableAnswerCode,
    message: `something other than the server answered ${String(status)}`,
  };
}

/** The server's error in an answer's body, or undefined when the body is not in its shape. */
export async function serversProblemIn(answer: Response): Promise<UnknownProblemBody | undefined> {
  try {
    const body: unknown = await answer.json();
    if (typeof body === "object" && body !== null && "error" in body && isProblemBody(body.error)) {
      return body.error;
    }
  } catch {
    // Not JSON: not the server's shape.
  }
  return undefined;
}

/** The ApiProblem in an error answer's body, or foreignAnswerProblem's when it is not the server's. */
export async function problemFromAnswer(answer: Response): Promise<ApiProblem> {
  return new ApiProblem(
    (await serversProblemIn(answer)) ?? foreignAnswerProblem(answer.status),
    requestIdOf(answer),
  );
}

/** Whether a value is the server's error shape: a code and a message. */
export function isProblemBody(value: unknown): value is UnknownProblemBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

/**
 * Writes a failure to the browser's console with its cause. A person is shown only words chosen
 * by an ApiProblem's code, and general words for anything else, so the console is where what
 * actually failed can be read: an empty answer, a reply that is not JSON, a request cut off.
 * consoleLead heads the console's line; a report that is no request's failure, such as the page's
 * freeze, gives its own, or the console read "a request failed the page froze 2.0 s" (the owner,
 * 2026-11-01). facts go to the core's log beside the line: a player's failure's code, what failed and
 * its file, where the line alone said only the viewer's words (D590 §2), and what the cause says of
 * itself: its trace, in the client's own scripts, and the server's code where it is an ApiProblem
 * (D590 §3). Its bound is which of the page's bounds it is sent within (ReportBound): a page's
 * freeze within its own, a player's fatal failure within one nothing else spends.
 */
export function reportFailure(
  cause: unknown,
  consoleLead = "Orpheum: a request failed",
  reported?: ReportedFailure,
): void {
  // eslint-disable-next-line no-console -- this is the reporter the console is for (standards/typescript.md)
  console.error(consoleLead, cause);
  const text = failureText(cause);
  const { bound = "failures", ...said } = reported ?? {};
  const detail = typeof cause === "object" && cause !== null ? logDetails.get(cause) : undefined;
  const given =
    said.whatFailed === undefined && detail !== undefined ? { ...said, whatFailed: detail } : said;
  const facts = Object.keys(given).length === 0 ? undefined : given;
  keepRecent(text, facts);
  sendOn({ text, level: "failure", bound, facts: withCause(facts, cause) });
}

/** The detail each failure given attachLogDetail carries to the core's log. */
const logDetails = new WeakMap<object, string>();

/**
 * Has cause carry detail to the core's log as what failed (FailureFacts' whatFailed) once it is
 * reported (reportFailure), where the report gives none: what the code that met the failure saw on
 * its way to it, which the code reporting it, further up, cannot see (a cast to a Google Cast
 * device's events, VQ482). A cause that is no object carries none; the detail is for the log alone,
 * never a person's words, and never holds a secret.
 */
export function attachLogDetail(cause: unknown, detail: string): void {
  if (typeof cause === "object" && cause !== null) {
    logDetails.set(cause, detail);
  }
}

/** A failure's facts as reportFailure is given them, with the bound it is sent within. */
export interface ReportedFailure extends FailureFacts {
  /** Which of the page's bounds the failure is sent within: the failures' when omitted. */
  readonly bound?: ReportBound | undefined;
}

/**
 * One of the failures this page load met, as a problem report holds it (D590 §2): its line, a
 * player's failure's code and what failed, and when, each text one line.
 */
export type RecentFailure = components["schemas"]["ProblemReportClientFailureBody"];

/** How many of its failures a page load keeps for a problem report: its last. */
export const recentFailuresMost = 20;

/** The page load's last failures, oldest first, kept whether or not each could be sent on. */
const recent: RecentFailure[] = [];

/**
 * Keeps a failure in the page's recent ones, its oldest dropped past recentFailuresMost. Kept apart
 * from the line sent on, so a failure met while signed out, or past the page's bound of those sent,
 * is still in the person's report.
 */
function keepRecent(text: string, facts: FailureFacts | undefined): void {
  const message = oneLine(text);
  const kept: RecentFailure = { message: message === "" ? "-" : message, failedAtMs: Date.now() };
  if (facts?.code !== undefined && /^[A-Za-z0-9_]{1,40}$/u.test(facts.code)) {
    kept.code = facts.code;
  }
  const whatFailed = oneLine(facts?.whatFailed?.slice(0, textMost) ?? "");
  if (whatFailed !== "") {
    kept.whatFailed = whatFailed;
  }
  recent.push(kept);
  if (recent.length > recentFailuresMost) {
    recent.shift();
  }
}

/** The failures this page load met, at most recentFailuresMost, oldest first: a problem report's. */
export function recentFailures(): readonly RecentFailure[] {
  return [...recent];
}

/**
 * facts with what cause says of itself (D590 §3): its stack trace, the entries in the client's own
 * scripts at the page's origin alone, and, for a refusal, the server's code; facts as they are when
 * it says neither.
 */
function withCause(facts: FailureFacts | undefined, cause: unknown): FailureFacts | undefined {
  const trace = traceOf(cause, runtimeOrigin());
  let told = facts;
  if (trace.length > 0) {
    told = { ...told, trace };
  }
  if (cause instanceof ApiProblem) {
    told = { ...told, problemCode: cause.code };
    if (cause.requestId !== undefined) {
      told = { ...told, requestId: cause.requestId };
    }
  }
  return told;
}

/**
 * What the core's log takes of a failure beside its line: a player's code (its PlaybackFailure), what
 * failed where the player says, the file that was playing (D590 §2) and the playback, where the code
 * that failed holds it; and what its cause says of itself, reportFailure's to give: its stack trace
 * and, for a refusal, the server's code (D590 §3) and the refused request's ID (the logging audit,
 * 2026-12-01). droppedBefore is the sink's own: how many lines the page's bounds dropped before it.
 */
export interface FailureFacts {
  readonly code?: string | undefined;
  readonly whatFailed?: string | undefined;
  readonly fileId?: number | undefined;
  readonly playbackId?: number | undefined;
  readonly trace?: readonly TraceEntry[] | undefined;
  readonly problemCode?: string | undefined;
  readonly requestId?: string | undefined;
  readonly droppedBefore?: number | undefined;
}

/** The longest line the core's log takes from a page (a log archive entry's message). */
const textMost = 500;

/**
 * Notes a line for the core's log at level, its debug level unless told, beside the console's: what
 * the page did, not what failed, so a rare misbehaviour on a device no one watches explains itself
 * the next time it comes (a Fire TV's sign-in that submitted on a checkbox's OK, the owner,
 * 2026-10-30). At the info level the core's log keeps it as long as a failure, where the debug level's
 * lines go in half an hour: a cast receiver's notes of what its remote did, read days after (D851 §4).
 * It goes as a failure goes (sendFailuresTo), within the same bound.
 */
export function noteForTheLog(text: string, level: NoteLevel = "debug"): void {
  // eslint-disable-next-line no-console -- the console is this note's first reader (standards/typescript.md)
  console.debug("Orpheum:", text);
  sendOn({ text: text.slice(0, textMost), level, bound: "failures" });
}

/** The levels a note of what the page did is logged at in the core's log (noteForTheLog). */
export type NoteLevel = "debug" | "info";

/** How a line sent to the core's log is logged there: a failure, or a note at its level. */
export type SentLevel = "failure" | NoteLevel;

/**
 * Sends text on as level within bound, or holds it until there is somewhere to send it; past the
 * bound it is dropped and counted, and the count goes with the next line let through, so a page that
 * went quiet at its bound says how much it left unsaid (the logging audit, 2026-12-01).
 */
function sendOn({ text, level, bound, facts }: HeldLine): void {
  if (failureSink.sent[bound] >= reportsSentMost[bound]) {
    failureSink.dropped += 1;
    return;
  }
  failureSink.sent[bound] += 1;
  let told = facts;
  if (failureSink.dropped > 0) {
    told = { ...told, droppedBefore: failureSink.dropped };
    failureSink.dropped = 0;
  }
  if (failureSink.send === undefined) {
    failureSink.held.push({ text, level, facts: told, bound });
  } else {
    failureSink.send(text, level, told);
  }
}

/** Where a page's failures go beside the console: its line, its level and, for a failure, its facts. */
export type FailureSend = (text: string, level: SentLevel, facts?: FailureFacts) => void;

/**
 * The bounds a page load's lines are sent within, each its own, so one kind cannot spend another's:
 * failures and notes; the page's freezes, which a weak device met often enough to spend the failures'
 * bound before the player's fatal failure came (the logging audit, 2026-12-01); and a player's fatal
 * failures, which nothing else spends.
 */
export type ReportBound = "failures" | "freezes" | "fatal";

/** How many lines of each bound one page load sends on at most: a few say what went wrong, more only flood. */
export const reportsSentMost: Readonly<Record<ReportBound, number>> = {
  failures: 20,
  freezes: 5,
  fatal: 5,
};

/** How many failures and notes one page load sends on at most (reportsSentMost's failures). */
export const failuresSentMost: number = reportsSentMost.failures;

/** No line of any bound sent yet. */
function noneSent(): Record<ReportBound, number> {
  return { failures: 0, freezes: 0, fatal: 0 };
}

/** A line held until there is somewhere to send it, with the bound it counted against. */
interface HeldLine extends SentLine {
  readonly bound: ReportBound;
}

/**
 * Where failures go beside the console, how many of each bound this page load let through, how many
 * it dropped since the last it let through, and those met before there was anywhere to send them: a
 * sign-in's own connections are made before it, and one that took half a minute said so nowhere
 * (staging, 2026-10-23).
 */
const failureSink: {
  send?: FailureSend;
  sent: Record<ReportBound, number>;
  dropped: number;
  held: HeldLine[];
} = {
  sent: noneSent(),
  dropped: 0,
  held: [],
};

/**
 * Sends each failure reportFailure is given, and each note noteForTheLog is, on to send as well as
 * to the console, with its level, at most reportsSentMost of each bound for the page's life: on a
 * phone no one reads the console, and a playback that started over by itself left nothing to say why
 * (staging, 2026-10-14). Those held until now go first, and count against the page's bounds; a sink
 * set in place of another starts its count afresh. send must not report its own failure, or one
 * failure would send another.
 */
export function sendFailuresTo(send: FailureSend): void {
  const isFirst = failureSink.send === undefined;
  failureSink.send = send;
  failureSink.sent = noneSent();
  if (!isFirst) {
    failureSink.dropped = 0;
  }
  for (const { text, level, facts, bound } of failureSink.held.splice(0)) {
    failureSink.sent[bound] += 1;
    send(text, level, facts);
  }
}

/**
 * What a log archive's entry (POST /client-log-archives) holds of one failure or note a page sent
 * on, but when the device met it, which the store adds (log-archive.ts).
 */
export type ClientProblem = Omit<components["schemas"]["ClientLogEntryBody"], "metAtMs">;

/** The longest page path the core takes with a failure. */
const pageMost = 200;

/** A line a page sent on (sendFailuresTo): its text, its level and, for a failure, its facts. */
export interface SentLine {
  readonly text: string;
  readonly level: SentLevel;
  readonly facts?: FailureFacts | undefined;
}

/** What a line end, a terminal escape or a line or paragraph separator is: no text's the core takes. */
const notPlainText = /[\p{Cc}\p{Zl}\p{Zp}]/gu;

/**
 * text as one line of plain text, each control character, so each line end and terminal escape, and
 * each line or paragraph separator a space: the core refuses a report holding one (D590 §3).
 */
export function oneLine(text: string): string {
  return text.replace(notPlainText, " ");
}

/**
 * The client a page's failure came from: the build its page names and the built script it runs, so
 * a failure that is one client's can be told from another's (the logging drill, 2026-12-01).
 */
export interface ClientBuild {
  readonly pageBuild?: string | undefined;
  readonly clientScript?: string | undefined;
}

/** The forms of a page's build and its client's script the core takes: one word each, bounded. */
const pageBuildForm = /^[A-Za-z0-9._+-]{1,60}$/u;
const clientScriptForm = /^[A-Za-z0-9._-]{1,64}$/u;

/**
 * The log archive entry, but its time, of a line the page sent on at page: its level where it is a
 * note, a player's failure's facts and its cause's trace, each text one line cut to the core's bound,
 * so a long detail costs its tail and not the whole report; and, for a failure, the client it came
 * from, each of the form the core takes.
 */
export function clientProblemOf(line: SentLine, page: string, client?: ClientBuild): ClientProblem {
  const { text, level, facts } = line;
  let body: ClientProblem = { message: oneLine(text), page: oneLine(page.slice(0, pageMost)) };
  if (level !== "failure") {
    body.level = level;
  } else if (client !== undefined) {
    body = withClient(body, client);
  }
  return facts === undefined ? body : withFacts(body, facts);
}

/** lineBody with the client's build and script, each where it is of the form the core takes. */
function withClient(lineBody: ClientProblem, client: ClientBuild): ClientProblem {
  const body = { ...lineBody };
  if (client.pageBuild !== undefined && pageBuildForm.test(client.pageBuild)) {
    body.pageBuild = client.pageBuild;
  }
  if (client.clientScript !== undefined && clientScriptForm.test(client.clientScript)) {
    body.clientScript = client.clientScript;
  }
  return body;
}

/** The form of a refusal's code the core takes in a page's report: one word, bounded. */
const problemCodeForm = /^[A-Za-z0-9_]{1,60}$/u;

/** The most lines dropped a page's report says it dropped: the core's bound. */
const droppedMost = 1_000_000;

/**
 * body with facts, each text one line cut to the core's bound, the trace to its most entries, and
 * what joins the line to the core's own (withJoining).
 */
function withFacts(lineBody: ClientProblem, facts: FailureFacts): ClientProblem {
  const body = withJoining(lineBody, facts);
  if (facts.code !== undefined) {
    body.code = facts.code;
  }
  if (facts.whatFailed !== undefined && facts.whatFailed !== "") {
    body.whatFailed = oneLine(facts.whatFailed.slice(0, textMost));
  }
  if (facts.fileId !== undefined) {
    body.fileId = facts.fileId;
  }
  if (facts.trace !== undefined && facts.trace.length > 0) {
    body.trace = facts.trace.slice(0, traceEntriesMost);
  }
  return body;
}

/**
 * body with what joins its line to the core's own lines (the logging audit, 2026-12-01): the
 * refusal's code where it is of the form the core takes, the refused request's ID and the playback;
 * and how many lines the page's bounds dropped before it, within the core's bound.
 */
function withJoining(lineBody: ClientProblem, facts: FailureFacts): ClientProblem {
  const body = { ...lineBody };
  if (facts.problemCode !== undefined && problemCodeForm.test(facts.problemCode)) {
    body.problemCode = facts.problemCode;
  }
  if (facts.requestId !== undefined) {
    body.requestId = facts.requestId;
  }
  if (facts.playbackId !== undefined) {
    body.playbackId = facts.playbackId;
  }
  if (facts.droppedBefore !== undefined) {
    body.droppedBefore = Math.min(facts.droppedBefore, droppedMost);
  }
  return body;
}

/** What POST /client-problems/stranger takes of a failure a page with no sign-in met (D590 §3). */
export type StrangerProblem = components["schemas"]["StrangerProblemBody"];

/** The longest message, and the most trace entries, a stranger's report holds (D590 §3). */
const strangerMessageMost = 120;
const strangerTraceMost = 10;

/** A release's version, the only form of version a stranger's report holds. */
const releaseVersion = /^v\d{1,4}\.\d{1,4}\.\d{1,4}$/u;

/**
 * The reduced report POST /client-problems/stranger takes of a failure a page met at page with no
 * sign-in (D590 §3): the server's code where its cause was a refusal and unknown otherwise, its line
 * cut to 120 characters, the page, build where it is a release's version, and its trace's innermost
 * ten entries. Nothing else of its facts goes: no player's code, no file, so nothing of a stranger's
 * reaches what is counted against a file.
 */
export function strangerProblemOf(line: SentLine, page: string, build: string): StrangerProblem {
  const code = line.facts?.problemCode;
  const isTheServers =
    code !== undefined && code !== notAnsweringCode && code !== unreadableAnswerCode;
  const body: StrangerProblem = {
    code: isTheServers ? code : "unknown",
    page: oneLine(page.slice(0, pageMost)),
  };
  const message = oneLine(line.text).slice(0, strangerMessageMost);
  if (message !== "") {
    body.message = message;
  }
  if (releaseVersion.test(build)) {
    body.version = build;
  }
  const trace = line.facts?.trace ?? [];
  if (trace.length > 0) {
    body.trace = trace.slice(0, strangerTraceMost);
  }
  return body;
}

/** A failure as a line of text, its kind and its words, at most 500 characters. */
export function failureText(cause: unknown): string {
  let text: string;
  if (cause instanceof ApiProblem) {
    text = `${cause.code}: ${cause.message}`;
  } else if (cause instanceof Error) {
    text = `${cause.name}: ${cause.message}`;
  } else if (typeof cause === "object" && cause !== null) {
    text = JSON.stringify(cause);
  } else {
    // A string, or what JSON cannot say: undefined, a function, a symbol.
    text = String(cause);
  }
  return text.slice(0, textMost);
}
