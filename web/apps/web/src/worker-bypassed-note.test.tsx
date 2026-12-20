// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { sendFailuresTo } from "@orpheum/sdk/problem";
import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mount, settleAnswers, type Mounted } from "./test-dom.tsx";
import { Banners } from "./banner.tsx";
import { probeWorker, suspectWorker, useWorkerBypassedNotice } from "./worker-bypassed-note.ts";

/** The note as the shell draws it, a warning Banner (D538 §1). */
function WorkerBypassedNote(props: {
  readonly probe: () => Promise<boolean>;
  readonly workers?: EventTarget;
}): JSX.Element {
  const notice = useWorkerBypassedNotice(props);
  return <Banners notices={notice === undefined ? [] : [notice]} />;
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

// With DevTools' "Bypass for network" ticked, a client origin's posters and films 404 and nothing
// says so (idiosyncrasies.md, the Bypass entry; agent-failures A51).
describe("WorkerBypassedNote", () => {
  it("says developer tools bypass the worker when its probe says so", async () => {
    mounted = await mount(<WorkerBypassedNote probe={() => Promise.resolve(true)} />);
    await settleAnswers();
    expect(mounted.container.textContent).toBe(
      "For testers: media won't load while developer tools bypass the service worker.",
    );
  });

  it("asks again when the page's art fails, saying so once the box is ticked after the page loaded (A51)", async () => {
    let isBypassed = false;
    mounted = await mount(<WorkerBypassedNote probe={() => Promise.resolve(isBypassed)} />);
    await settleAnswers();
    expect(mounted.container.textContent).toBe("");
    isBypassed = true;
    suspectWorker();
    await settleAnswers();
    expect(mounted.container.textContent).toBe(
      "For testers: media won't load while developer tools bypass the service worker.",
    );
  });

  // The owner's Mac, Firefox, production, 2026-10-31: the first visit after a deploy loads under the
  // last release's worker, which does not know the probe; the new one takes over a moment later.
  it("asks again as a new worker takes the page over, its false bypass gone", async () => {
    let isBypassed = true;
    const workers = new EventTarget();
    mounted = await mount(
      <WorkerBypassedNote probe={() => Promise.resolve(isBypassed)} workers={workers} />,
    );
    await settleAnswers();
    expect(mounted.container.textContent).not.toBe("");
    isBypassed = false;
    workers.dispatchEvent(new Event("controllerchange"));
    await settleAnswers();
    expect(mounted.container.textContent).toBe("");
  });

  it("says nothing while the worker answers", async () => {
    mounted = await mount(<WorkerBypassedNote probe={() => Promise.resolve(false)} />);
    await settleAnswers();
    expect(mounted.container.textContent).toBe("");
  });
});

describe("probeWorker", () => {
  it("asks, under a loader of a page a worker controls, and tells the core's log of a bypass", async () => {
    const sent: string[] = [];
    sendFailuresTo((text) => {
      sent.push(text);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const isBypassed = await probeWorker(
      { isUnderLoader: true, isControlled: true },
      () => Promise.resolve(true),
      () => Promise.resolve(false),
    );
    expect(isBypassed).toBe(true);
    expect(sent.filter((each) => each.includes("bypass the page's service worker"))).toHaveLength(
      1,
    );
    // Asked again as more art fails, the core's log is not told again.
    await probeWorker(
      { isUnderLoader: true, isControlled: true },
      () => Promise.resolve(true),
      () => Promise.resolve(false),
    );
    expect(sent.filter((each) => each.includes("bypass the page's service worker"))).toHaveLength(
      1,
    );
  });

  // A53, the owner's Mac, 2026-10-31: the release before's worker, kept by Firefox across a deploy,
  // sends the probe to the network; a newer worker on its way is no bypass.
  it("asks the browser for a newer worker first, saying nothing while one is coming", async () => {
    const isComing = vi.fn(() => Promise.resolve(true));
    const controlled = { isUnderLoader: true, isControlled: true };
    expect(await probeWorker(controlled, () => Promise.resolve(true), isComing)).toBe(false);
    expect(isComing).toHaveBeenCalledOnce();
    expect(
      await probeWorker(
        controlled,
        () => Promise.resolve(true),
        () => Promise.resolve(false),
      ),
    ).toBe(true);
    const isAnswered = vi.fn(() => Promise.resolve(false));
    expect(await probeWorker(controlled, () => Promise.resolve(false), isAnswered)).toBe(false);
    expect(isAnswered).not.toHaveBeenCalled();
  });

  it("asks nothing at a core's own origin, nor of a page no worker controls", async () => {
    const probe = vi.fn(() => Promise.resolve(true));
    expect(await probeWorker({ isUnderLoader: false, isControlled: true }, probe)).toBe(false);
    expect(await probeWorker({ isUnderLoader: true, isControlled: false }, probe)).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });
});
