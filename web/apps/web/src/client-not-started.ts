// SPDX-License-Identifier: MPL-2.0

/**
 * What the page says and tells the core's log when the client itself fails as it starts or draws
 * (client-failed.tsx draws the page saying so): what happened, for its person to copy, a page
 * refused before it ran, and the plain page written where React has not drawn.
 */

import { ApiProblem, reportFailure } from "@orpheum/sdk/problem";
import { builtScriptOf } from "./app-update.ts";
import { i18n } from "./i18n.ts";
import {
  loaderMajor,
  loaderMinor,
  loaderOf,
  loaderRefusal,
  type LoaderFound,
} from "./loader-interface.ts";
import { buildOfPage } from "./page-build.ts";
import { reloadPage } from "./screen-code-load.ts";
import { failedText } from "./what-happened-text.ts";

/** Which releases the page runs: its build, the client's script and, under a loader, the loader's. */
export interface ClientVersions {
  /** The build the page names (page-build.ts); undefined where it names none. */
  readonly pageBuild: string | undefined;
  /** The built client's script the page runs (app-update.ts); undefined where none is found. */
  readonly clientScript: string | undefined;
  /** Under a discovery's loader, its interface's version; undefined on the core's own origin. */
  readonly loader: { readonly major: number; readonly minor: number } | undefined;
}

/** The versions page runs, as it says. */
function clientVersionsOf(page: Window): ClientVersions {
  const loader = loaderOf(page);
  return {
    pageBuild: buildOfPage(page.document),
    clientScript: builtScriptOf(page.document),
    loader: loader === undefined ? undefined : { major: loader.major, minor: loader.minor },
  };
}

/** Whether the failure came as React drew the client, or as the page started, outside React. */
export type FailedWhile = "drawing" | "starting";

/** The problem, its kind named: "TypeError: x is not a function". */
function problemText(problem: unknown): string {
  return problem instanceof Error && problem.name !== "Error"
    ? `${problem.name}: ${failedText(problem)}`
    : failedText(problem);
}

/** The loader's line: its interface's version, and the one this client was built for. */
function loaderText(loader: ClientVersions["loader"]): string {
  return loader === undefined
    ? "no"
    : `yes, its interface ${String(loader.major)}.${String(loader.minor)} (this client's is ${String(loaderMajor)}.${String(loaderMinor)})`;
}

/**
 * A moment as ISO 8601 in the device's own zone, its offset written: "2026-12-01T21:04:05.120+01:00".
 * The person's own clock and zone are what they remember a failure by, and the offset finds it in
 * the core's log, written in UTC.
 */
export function isoWithOffset(at: Date): string {
  const offsetMinutes = -at.getTimezoneOffset();
  const local = new Date(at.getTime() + offsetMinutes * 60_000).toISOString().slice(0, -1);
  const sign = offsetMinutes < 0 ? "-" : "+";
  const hours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, "0");
  const minutes = String(Math.abs(offsetMinutes) % 60).padStart(2, "0");
  return `${local}${sign}${hours}:${minutes}`;
}

/**
 * The id the core gave the request whose refusal is the problem or one of its causes, a few deep,
 * which its log lines carry; undefined where no request failed or none was named.
 */
function failedRequestIdOf(problem: unknown, depth = 0): string | undefined {
  if (problem instanceof ApiProblem && problem.requestId !== undefined) {
    return problem.requestId;
  }
  return problem instanceof Error && depth < 4
    ? failedRequestIdOf(problem.cause, depth + 1)
    : undefined;
}

/**
 * What happened when the client could not start, for its person to copy and send (K16): when, by
 * the device's clock, and the failed request's id where one failed, so a report of it is found in
 * the core's log (the owner, 2026-12-01).
 */
export function clientNotStartedText(
  what: {
    readonly problem: unknown;
    readonly failedWhile: FailedWhile;
    readonly versions: ClientVersions;
    readonly page: string;
    readonly at: Date;
  },
  userAgent: string,
): string {
  const { versions } = what;
  const requestId = failedRequestIdOf(what.problem);
  return [
    what.failedWhile === "drawing"
      ? "This page could not start: it failed as it was drawn."
      : "This page could not start: it failed before it was drawn.",
    `When: ${isoWithOffset(what.at)}`,
    `Page: ${what.page}`,
    `What failed: ${problemText(what.problem)}`,
    ...(requestId === undefined ? [] : [`Failed request's id: ${requestId}`]),
    `Page's build: ${versions.pageBuild ?? "not named"}`,
    `Client's script: ${versions.clientScript ?? "not named"}`,
    `Under the discovery's loader: ${loaderText(versions.loader)}`,
    `Browser: ${userAgent}`,
  ].join("\n");
}

/** Tells the core's log the client could not start, the text's lines but the browser's on one line. */
function tellTheLog(text: string): void {
  const lines = text.split("\n").filter((line) => !line.startsWith("Browser: "));
  reportFailure(new Error(lines.join("; ")), "Orpheum: the page could not start");
}

/** The text of what happened on page, now. */
function textOn(page: Window, problem: unknown, failedWhile: FailedWhile): string {
  return clientNotStartedText(
    {
      problem,
      failedWhile,
      versions: clientVersionsOf(page),
      page: page.location.pathname,
      at: new Date(),
    },
    page.navigator.userAgent,
  );
}

/**
 * Why the page was not started, refused before anything ran (D586 §1, §9): the words the side that
 * refused gives, and the link to recover by it names, "" for none.
 */
export interface StartRefusal {
  readonly words: string;
  readonly recover: string;
}

/** The address to recover by, when it is a web page's: never a script's or another scheme's. */
function recoverAddressOf(recover: string, base: string): string | undefined {
  if (recover === "") {
    return undefined;
  }
  try {
    const address = new URL(recover, base);
    return address.protocol === "https:" || address.protocol === "http:" ? address.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * What happened when the page was refused before anything of it ran, happened saying who refused
 * and why, for its person to copy; the core's log is told it too.
 */
export function startRefusedText(happened: string, page: Window = window): string {
  const text = textOn(page, new Error(happened), "starting");
  tellTheLog(text);
  return text;
}

/**
 * Why the client refuses the loader it found, in words and for the log, or undefined where it runs:
 * on the core's own origin, or under a loader of its major. A loader it does not recognise is
 * refused as one of another major is, not taken for none (D586 §9).
 */
export function loaderStartRefusal(
  found: LoaderFound,
): { readonly refusal: StartRefusal; readonly happened: string } | undefined {
  if (found.kind === "none") {
    return undefined;
  }
  if (found.kind === "unrecognised") {
    return {
      refusal: { words: i18n.t("loader.unrecognised"), recover: "" },
      happened: "The page was opened by a loader whose shape this client does not recognise.",
    };
  }
  const refused = loaderRefusal(found.loader);
  return refused === undefined
    ? undefined
    : {
        refusal: { words: i18n.t("loader.refused", { ...refused }), recover: "" },
        happened: `This client needs the loader interface ${String(refused.needs)}; its loader's is ${String(refused.has)}.`,
      };
}

/**
 * Writes that the client could not start into rootElement, as text, with Reload: where React has
 * not drawn, or a failure went past every boundary, the page says so rather than staying empty. It
 * tells the core's log too, where the page has an API to tell it by.
 */
export function sayClientNotStarted(
  rootElement: HTMLElement,
  failed: { readonly problem: unknown; readonly failedWhile: FailedWhile },
  reload: () => void = reloadPage,
): void {
  const page = rootElement.ownerDocument.defaultView ?? window;
  const text = textOn(page, failed.problem, failed.failedWhile);
  const make = (tag: string, words: string): HTMLElement => {
    const element = rootElement.ownerDocument.createElement(tag);
    element.textContent = words;
    return element;
  };
  const said = make("p", i18n.t("clientNotStarted.said"));
  said.setAttribute("role", "alert");
  const parts = [said];
  if (loaderOf(page) !== undefined) {
    parts.push(make("p", i18n.t("clientNotStarted.releasesDiffer")));
  }
  parts.push(make("p", i18n.t("clientNotStarted.next")));
  const button = make("button", i18n.t("screenNotLoaded.reload"));
  button.setAttribute("type", "button");
  button.addEventListener("click", reload);
  parts.push(button, make("pre", text));
  const holder = make("div", "");
  holder.className = "screen-not-loaded";
  holder.append(...parts);
  rootElement.replaceChildren(holder);
  tellTheLog(text);
}

/** Runs start, the page's starting outside React; a failure in it is said in rootElement. */
export function startOrSay(rootElement: HTMLElement, start: () => void): void {
  try {
    start();
  } catch (problem: unknown) {
    sayClientNotStarted(rootElement, { problem, failedWhile: "starting" });
  }
}

/** The address to recover a refused page by on this page, when it is a web page's. */
export function recoverAddressHere(recover: string): string | undefined {
  return recoverAddressOf(recover, window.location.href);
}

/** What happened on this page, now, as the client failed while it drew. */
export function drawingFailedText(cause: unknown): string {
  return textOn(window, cause, "drawing");
}

/** Tells the core's log the client failed on this page while it drew. */
export function tellDrawingFailed(cause: unknown): void {
  tellTheLog(drawingFailedText(cause));
}

/** Whether this page runs under a discovery's loader. */
export function isUnderLoaderHere(): boolean {
  return loaderOf(window) !== undefined;
}
