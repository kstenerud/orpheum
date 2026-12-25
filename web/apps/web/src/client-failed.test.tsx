// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { ApiProblem, sendFailuresTo } from "@orpheum/sdk/problem";
import { useSyncExternalStore, type JSX } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { ClientBoundary, StartRefusedPage } from "./client-failed.tsx";
import { loaderMajor, loaderMinor, loaderProperty } from "./loader-interface.ts";
import { createSession, type Session } from "./session.ts";
import { buttonWithText, click, mount, type Mounted } from "./test-dom.tsx";
import {
  clientNotStartedText,
  isoWithOffset,
  sayClientNotStarted,
  startOrSay,
  startRefusedText,
} from "./client-not-started.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  Reflect.deleteProperty(window, loaderProperty);
  sendFailuresTo(() => undefined);
  vi.restoreAllMocks();
});

/** A loader of this major and an older minor, as v0.8.17's under v0.8.18's client. */
function runUnderAnOlderLoader(): void {
  const does = (): undefined => undefined;
  Reflect.set(window, loaderProperty, {
    major: loaderMajor,
    minor: loaderMinor - 1,
    core: {},
    session: {},
    fetch: does,
    openTogetherSocket: does,
    onPathMove: does,
    setMediaCredentials: does,
    switchHousehold: does,
  });
}

/** A shell that throws as it draws while someone is signed in, as v0.8.18's did (2026-11-29). */
function ShellThatFailsSignedIn(props: { readonly session: Session }): JSX.Element {
  const token = useSyncExternalStore(props.session.subscribe, props.session.token);
  if (token !== undefined) {
    throw new TypeError("session.isKnownAdmin is not a function");
  }
  return <p>the sign-in page</p>;
}

function signedIn(): Session {
  const session = createSession(undefined);
  session.signIn("a-token");
  return session;
}

async function mountFailing(
  session: Session,
  signOut: () => void = () => undefined,
  reload: () => void = () => undefined,
): Promise<HTMLElement> {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  mounted = await mount(
    <ClientBoundary session={session} signOut={signOut} reload={reload}>
      <ShellThatFailsSignedIn session={session} />
    </ClientBoundary>,
  );
  return mounted.container;
}

it("says a client whose shell throws as it draws could not start, with Reload, Sign out and what happened naming its build, never a black page (the owner's production, 2026-11-29)", async () => {
  const sent: string[] = [];
  sendFailuresTo((text) => sent.push(text));
  const reload = vi.fn();
  const container = await mountFailing(signedIn(), undefined, reload);
  expect(container.querySelector('[role="alert"]')?.textContent).toBe("This page could not start.");
  expect(container.textContent).toContain(
    "Reload to try again. If this comes back, copy what happened and send it to the person who runs your server.",
  );
  expect(container.textContent).not.toContain("different releases");
  await click(buttonWithText(container, "Reload"));
  expect(reload).toHaveBeenCalledTimes(1);
  expect(buttonWithText(container, "Sign out")).toBeDefined();
  expect(buttonWithText(container, "Copy what happened")).toBeDefined();
  const text = container.querySelector(".what-happened pre")?.textContent ?? "";
  expect(text).toContain("This page could not start: it failed as it was drawn.");
  expect(text).toContain("What failed: TypeError: session.isKnownAdmin is not a function");
  expect(text).toContain("Page's build: not named");
  expect(text).toContain("Client's script: not named");
  expect(text).toContain("Under the discovery's loader: no");
  expect(sent.some((line) => line.includes("session.isKnownAdmin is not a function"))).toBe(true);
});

it("never reloads by itself: the page stays until its person presses Reload", async () => {
  const reload = vi.fn();
  const container = await mountFailing(signedIn(), undefined, reload);
  expect(container.querySelector('[role="alert"]')).not.toBeNull();
  expect(reload).not.toHaveBeenCalled();
});

it("signs out from its Sign out, once confirmed, and then draws the client again, signed out", async () => {
  const session = signedIn();
  const signOut = vi.fn(() => {
    session.signOut();
  });
  const container = await mountFailing(session, signOut);
  await click(buttonWithText(container, "Sign out"));
  const dialog = document.querySelector("dialog");
  expect(dialog?.textContent).toContain("Sign out of this device?");
  // Red, for signing out is destructive (D843).
  expect(buttonWithText(dialog as HTMLElement, "Sign out")?.className).toBe("irreversible");
  await click(buttonWithText(dialog as HTMLElement, "Sign out"));
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain("the sign-in page");
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it("offers no Sign out where no one is signed in", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  function Throws(): JSX.Element {
    throw new Error("broken");
  }
  mounted = await mount(
    <ClientBoundary session={createSession(undefined)} signOut={() => undefined}>
      <Throws />
    </ClientBoundary>,
  );
  expect(mounted.container.querySelector('[role="alert"]')?.textContent).toBe(
    "This page could not start.",
  );
  expect(buttonWithText(mounted.container, "Sign out")).toBeUndefined();
});

it("under a loader, says the server and the site that opened it are of different releases, and names the loader's interface", async () => {
  runUnderAnOlderLoader();
  const container = await mountFailing(signedIn());
  expect(container.textContent).toContain(
    "This server and the site that opened it are of different releases. Ask the person who runs your server to update it.",
  );
  expect(container.querySelector(".what-happened pre")?.textContent).toContain(
    `Under the discovery's loader: yes, its interface ${String(loaderMajor)}.${String(loaderMinor - 1)} (this client's is ${String(loaderMajor)}.${String(loaderMinor)})`,
  );
});

it("writes that the page could not start into the root, with what happened, when the client fails before React draws it", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sent: string[] = [];
  sendFailuresTo((text) => sent.push(text));
  runUnderAnOlderLoader();
  const rootElement = document.createElement("div");
  startOrSay(rootElement, () => {
    throw new TypeError("loader.setNeededHidden is not a function");
  });
  expect(rootElement.querySelector('[role="alert"]')?.textContent).toBe(
    "This page could not start.",
  );
  expect(rootElement.textContent).toContain("of different releases");
  expect(buttonWithText(rootElement, "Reload")).toBeDefined();
  const text = rootElement.querySelector("pre")?.textContent ?? "";
  expect(text).toContain("This page could not start: it failed before it was drawn.");
  expect(text).toContain("What failed: TypeError: loader.setNeededHidden is not a function");
  expect(text).toContain(
    `Under the discovery's loader: yes, its interface ${String(loaderMajor)}.${String(loaderMinor - 1)}`,
  );
  expect(sent.some((line) => line.includes("loader.setNeededHidden is not a function"))).toBe(true);
});

it("leaves the root to the client when it starts", () => {
  const rootElement = document.createElement("div");
  startOrSay(rootElement, () => {
    rootElement.textContent = "the client";
  });
  expect(rootElement.textContent).toBe("the client");
});

it("reloads from the written page's Reload, at its person's press alone", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const rootElement = document.createElement("div");
  const reload = vi.fn();
  sayClientNotStarted(
    rootElement,
    { problem: new Error("broken"), failedWhile: "starting" },
    reload,
  );
  expect(reload).not.toHaveBeenCalled();
  buttonWithText(rootElement, "Reload")?.click();
  expect(reload).toHaveBeenCalledTimes(1);
});

it("says a refusal before the page ran in its words, linking only a web page to recover by (D586 §9)", async () => {
  const reload = vi.fn();
  const text = startRefusedText("The loader asked the server whether they work together.");
  expect(text).toContain("The loader asked the server whether they work together.");
  mounted = await mount(
    <StartRefusedPage
      refusal={{
        words: "The site is too old for this server.",
        recover: "https://example.invalid/how",
      }}
      text={text}
      reload={reload}
    />,
  );
  const page = mounted.container;
  expect(page.textContent).toContain("This page could not start.");
  expect(page.textContent).toContain("The site is too old for this server.");
  // The refusal's words say why, in place of the guess that the releases differ.
  expect(page.textContent).not.toContain("are of different releases");
  const link = page.querySelector("a");
  expect(link?.textContent).toBe("How to fix this");
  expect(link?.getAttribute("href")).toBe("https://example.invalid/how");
  await click(buttonWithText(page, "Reload"));
  expect(reload).toHaveBeenCalledOnce();
  mounted.unmount();
  for (const recover of ["", "javascript:alert(1)", "data:text/html,x"]) {
    mounted = await mount(
      <StartRefusedPage refusal={{ words: "Too old.", recover }} text={text} reload={reload} />,
    );
    expect(mounted.container.querySelector("a")).toBeNull();
    mounted.unmount();
  }
  mounted = undefined;
});

// A vague report could not be found in the core's log: what happened named neither when nor which
// request (the owner, 2026-12-01).
it("says in what happened when the page failed, by its clock with its zone, and the failed request's id", () => {
  const at = new Date("2026-12-01T20:04:05.120Z");
  const versions = { pageBuild: "b1", clientScript: "s1", loader: undefined };
  const refused = new ApiProblem({ code: "internal", message: "the server failed" }, "req7Kx2");
  const lines = clientNotStartedText(
    {
      problem: new Error("the shell could not load", { cause: refused }),
      failedWhile: "starting",
      versions,
      page: "/",
      at,
    },
    "Firefox",
  ).split("\n");
  const when = lines.find((line) => line.startsWith("When: "))?.slice("When: ".length) ?? "";
  expect(when).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}[+-]\d\d:\d\d$/u);
  expect(new Date(when).getTime()).toBe(at.getTime());
  expect(lines).toContain("Failed request's id: req7Kx2");
  const unnamed = clientNotStartedText(
    { problem: new TypeError("x"), failedWhile: "drawing", versions, page: "/", at },
    "Firefox",
  );
  expect(unnamed).not.toContain("Failed request's id");
});

it("writes a moment in the device's zone with its offset, the same moment as it was", () => {
  const at = new Date("2026-06-30T23:59:59.999Z");
  const written = isoWithOffset(at);
  expect(written).toMatch(/[+-]\d\d:\d\d$/u);
  expect(new Date(written).getTime()).toBe(at.getTime());
});

it("says when in the copied text of a client that failed as it drew", async () => {
  const container = await mountFailing(signedIn());
  const text = container.querySelector(".what-happened pre")?.textContent ?? "";
  expect(text).toMatch(/^When: \d{4}-\d\d-\d\dT[^\n]*[+-]\d\d:\d\d$/mu);
});
