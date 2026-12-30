// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { ChannelClosedError } from "@orpheum/sdk/rtc-request";
import { act, createElement, Fragment, useState, type JSX } from "react";
import { describe, expect, it, vi } from "vitest";

import { answerFreshForMs } from "./answer-freshness.ts";
import { i18n } from "./i18n.ts";
import type { Ask, AskOutcome, Poller } from "./polling.ts";
import { ApiProblem, dataOrThrow, problemText } from "./problem.ts";
import { ServicesContext } from "./services.ts";
import { mount, refusal, servedBy } from "./test-dom.tsx";
import { testServices } from "./test-services.tsx";
import {
  forgetEveryAnswer,
  handAnswer,
  readAgain,
  readAhead,
  useHeldAnswer,
  useResource,
  type Given,
  type Resource,
} from "./use-resource.ts";

/** Where load leaves useResource, once it has settled. */
async function settledAfter(load: () => Promise<unknown>): Promise<Resource<unknown>> {
  const seen: Resource<unknown>[] = [];
  function Probe(): null {
    const [resource] = useResource("probe", load);
    seen.push(resource);
    return null;
  }
  const mounted = await mount(createElement(Probe));
  mounted.unmount();
  const last = seen.at(-1);
  if (last === undefined) {
    throw new Error("the probe never rendered");
  }
  return last;
}

/**
 * A poller a test runs by hand: each ask a hook starts is kept, and the test runs it and reads what
 * it answered; polling.test.ts holds when backgroundChangesPoller runs them (D237).
 */
function handPoller(): Poller & { readonly asks: Ask[] } {
  const asks: Ask[] = [];
  return {
    asks,
    start: (ask) => {
      asks.push(ask);
      return () => undefined;
    },
  };
}

/** Runs the newest poll's ask once and returns whether it said what is shown changed. */
async function pollOnce(poller: { readonly asks: readonly Ask[] }): Promise<AskOutcome> {
  const ask = poller.asks.at(-1);
  if (ask === undefined) {
    throw new Error("nothing is polling");
  }
  let cameTo: AskOutcome | undefined;
  await act(async () => {
    ask((outcome) => {
      cameTo = outcome;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  if (cameTo === undefined) {
    throw new Error("the ask never answered");
  }
  return cameTo;
}

describe("useResource", () => {
  it("polls as its poller says, says whether each answer changed what it shows, and keeps it meanwhile", async () => {
    const poller = handPoller();
    const answers = [1, 1, 2, 2];
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource("probe", () => Promise.resolve(answers.shift() ?? 2), {
        poller,
      });
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    expect(await pollOnce(poller)).toBe("unchanged"); // 1 again: the wait doubles
    expect(await pollOnce(poller)).toBe("changed"); // 2: back to 2 s
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 2 });
    expect(await pollOnce(poller)).toBe("unchanged");
    const firstLoaded = seen.findIndex((state) => state.state === "loaded");
    expect(seen.slice(firstLoaded).every((state) => state.state === "loaded")).toBe(true);
    mounted.unmount();
  });

  it("takes the very answer it holds, as the client gives one its ETag says is unchanged, as unchanged without reading its text (D891 §3)", async () => {
    const poller = handPoller();
    const answer = { films: [1, 2] };
    function Probe(): null {
      useResource("probe-revalidated", () => Promise.resolve(answer), { poller });
      return null;
    }
    const mounted = await mount(createElement(Probe));
    const stringify = vi.spyOn(JSON, "stringify");
    try {
      expect(await pollOnce(poller)).toBe("unchanged");
      expect(stringify).not.toHaveBeenCalled();
    } finally {
      stringify.mockRestore();
      mounted.unmount();
    }
  });

  it("says a failed read failed, so its poller asks again at the first wait (2026-10-06)", async () => {
    const poller = handPoller();
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let isServerUp = false;
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        () => (isServerUp ? Promise.resolve(1) : Promise.reject(new TypeError("Failed to fetch"))),
        { poller },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(await pollOnce(poller)).toBe("failed");
    expect(seen.at(-1)).toMatchObject({ state: "failed", willAskAgain: true });
    isServerUp = true;
    expect(await pollOnce(poller)).toBe("changed");
    mounted.unmount();
    written.mockRestore();
  });

  it("reads again at once a read whose connection went under it, and shows its answer, not a failure (the owner's phone, 2026-11-14)", async () => {
    // Back from another app, GET /api/v1/items/8's channel closed as the connection the core had
    // ended went, and the film's page said a failure this app does not expect.
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cutOff = [new ChannelClosedError("/api/v1/items/8", "closed")];
    let asked = 0;
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource("probe", () => {
        asked += 1;
        const cut = cutOff.shift();
        return cut === undefined ? Promise.resolve(8) : Promise.reject(cut);
      });
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(asked).toBe(2);
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 8 });
    expect(seen.some((each) => each.state === "failed")).toBe(false);
    mounted.unmount();
    written.mockRestore();
  });

  it("keeps the answer it shows through a poll its connection left unanswered, and shows the next (the owner's phone, 2026-11-14)", async () => {
    // Home's rows, drawn, went blank on the owner's phone back from another app, until a later
    // poll answered: the poll's read was cut off as the connection the core had ended went.
    const poller = handPoller();
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let isCutOff = false;
    let answer = 1;
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        () =>
          isCutOff
            ? Promise.reject(new ChannelClosedError("/api/v1/home", "closed"))
            : Promise.resolve(answer),
        { poller },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    const shownBefore = seen.length;
    isCutOff = true;
    expect(await pollOnce(poller)).toBe("failed"); // each of its asks cut off: the poll asks again
    expect(seen.slice(shownBefore).every((each) => each.state === "loaded")).toBe(true);
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    isCutOff = false;
    answer = 2;
    expect(await pollOnce(poller)).toBe("changed");
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 2 });
    mounted.unmount();
    written.mockRestore();
  });

  it("says a poll's failure that is not its connection's, a drawn answer or not", async () => {
    const poller = handPoller();
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let isRefused = false;
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        () =>
          isRefused
            ? Promise.reject(new ApiProblem({ code: "internal", message: "a note for developers" }))
            : Promise.resolve(1),
        { poller },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    isRefused = true;
    expect(await pollOnce(poller)).toBe("failed");
    expect(seen.at(-1)).toMatchObject({ state: "failed", willAskAgain: true });
    mounted.unmount();
    written.mockRestore();
  });

  it("reads a failed read again at once as the connection to the core is back, and shows its answer (the owner's phone, 2026-11-15)", async () => {
    // Home on a link that kept dropping: each ask of its read cut off as a connection went, it failed
    // and drew its heading alone, and stayed so, its poll not due, once a connection was back.
    const poller = handPoller();
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let isLinkDown = true;
    const backListeners = new Set<() => void>();
    const services = {
      ...testServices("token"),
      onPathBack: (listener: () => void) => {
        backListeners.add(listener);
        return () => {
          backListeners.delete(listener);
        };
      },
    };
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        () =>
          isLinkDown
            ? Promise.reject(new ChannelClosedError("/api/v1/home", "closed"))
            : Promise.resolve(1),
        { poller },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(
      createElement(ServicesContext, { value: services }, createElement(Probe)),
    );
    expect(seen.at(-1)).toMatchObject({ state: "failed", willAskAgain: true });
    isLinkDown = false;
    await act(async () => {
      for (const listener of backListeners) {
        listener();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    mounted.unmount();
    expect(backListeners.size).toBe(0);
    written.mockRestore();
  });

  it("asks a read that shows its answer nothing as the connection is back, nor a single-use one", async () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const backListeners = new Set<() => void>();
    const services = {
      ...testServices("token"),
      onPathBack: (listener: () => void) => {
        backListeners.add(listener);
        return () => {
          backListeners.delete(listener);
        };
      },
    };
    let shownAsked = 0;
    let singleUseAsked = 0;
    function Probe(): null {
      useResource("shown", () => {
        shownAsked += 1;
        return Promise.resolve(1);
      });
      useResource(
        "single-use",
        () => {
          singleUseAsked += 1;
          return Promise.reject(new ChannelClosedError("/api/v1/playback", "closed"));
        },
        { isSingleUse: true },
      );
      return null;
    }
    const mounted = await mount(
      createElement(ServicesContext, { value: services }, createElement(Probe)),
    );
    expect([shownAsked, singleUseAsked]).toEqual([1, 1]);
    await act(async () => {
      for (const listener of backListeners) {
        listener();
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect([shownAsked, singleUseAsked]).toEqual([1, 1]);
    mounted.unmount();
    written.mockRestore();
  });

  it("asks a single-use read once, its connection gone under it or not: the core may have made its answer", async () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let asked = 0;
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        () => {
          asked += 1;
          return Promise.reject(new ChannelClosedError("/api/v1/playback", "closed"));
        },
        { isSingleUse: true },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    expect(asked).toBe(1);
    expect(seen.at(-1)).toMatchObject({ state: "failed" });
    mounted.unmount();
    written.mockRestore();
  });

  it("hands a poll's read its signal, and drops the read its poll gave up, keeping what it shows (the owner, 2026-10-24)", async () => {
    const poller = handPoller();
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const signals: (AbortSignal | undefined)[] = [];
    const seen: Resource<number>[] = [];
    function Probe(): null {
      const [resource] = useResource(
        "probe",
        (signal) => {
          signals.push(signal);
          if (signal === undefined) {
            return Promise.resolve(1);
          }
          return new Promise<number>((_, fail) => {
            signal.addEventListener("abort", () => {
              fail(new Error("given up"));
            });
          });
        },
        { poller },
      );
      seen.push(resource);
      return null;
    }
    const mounted = await mount(createElement(Probe));
    const ask = poller.asks.at(-1);
    const aborter = new AbortController();
    const outcomes: AskOutcome[] = [];
    await act(async () => {
      ask?.((outcome) => outcomes.push(outcome), aborter.signal);
      aborter.abort();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(signals.at(-1)).toBe(aborter.signal);
    // The poll reported it and asks again; the read's own failure is neither shown nor written.
    expect(outcomes).toEqual([]);
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    expect(written).not.toHaveBeenCalled();
    mounted.unmount();
    written.mockRestore();
  });

  it("keeps the cause, and an error the server sent becomes an ApiProblem", async () => {
    const services = servedBy({ "GET /me": refusal(404, "notFound") });
    const fromServer = await settledAfter(async () => dataOrThrow(await services.api.GET("/me")));
    expect(fromServer.state === "failed" && fromServer.cause instanceof ApiProblem).toBe(true);
    const network = new TypeError("Failed to fetch");
    expect(await settledAfter(() => Promise.reject(network))).toEqual({
      state: "failed",
      cause: network,
    });
  });

  it("writes a failed load's cause to the console, as the person's words leave it out", async () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const cause = new SyntaxError("JSON.parse: unexpected end of data");
    await settledAfter(() => Promise.reject(cause));
    expect(written.mock.calls.map((call): unknown => call.at(-1))).toEqual([cause]);
    vi.restoreAllMocks();
  });

  it("tells the person what went wrong in their words, with what to do", () => {
    const t = i18n.t.bind(i18n);
    const notFound = new ApiProblem({ code: "notFound", message: "no such title or series" });
    expect(problemText(t, notFound)).toBe(
      "That is no longer here: it may have been removed. Go back and try again.",
    );
    const ended = new ApiProblem({
      code: "authRequired",
      message: "sign in first",
      detail: { reason: "sessionEnded" },
    });
    expect(problemText(t, ended)).toContain("This device was signed out");
    expect(problemText(t, ended, { authRequired: "a code that does not work" })).toBe(
      "a code that does not work",
    );
    const unknown = problemText(t, new ApiProblem({ code: "brand_new", message: "odd" }));
    expect(unknown).toContain("Something went wrong");
    // A proxy's answer for a server that is down is expected, with words of its own; any other
    // answer not in the server's shape is not, and gets the words that ask for a fix.
    expect(problemText(t, new ApiProblem({ code: "notAnswering", message: "502" }))).toBe(
      "The server is not answering: it may be restarting, or the machine it runs on may be off.",
    );
    expect(problemText(t, new ApiProblem({ code: "unreadableAnswer", message: "418" }))).toBe(
      unknown,
    );
    expect(unknown).not.toContain("odd");
    expect(problemText(t, new Error("the browser's own words"))).toBe(unknown);
    expect(problemText(t, new TypeError("Failed to fetch"))).toBe(
      "The server could not be reached. Check the connection and try again.",
    );
  });
});

describe("useResource, given a value another read holds (D476)", () => {
  it("shows it in place of its first read, asks nothing while that read is waited on, and its poller asks next", async () => {
    const poller = handPoller();
    let reads = 0;
    const seen: Resource<number>[] = [];
    let give: (given: Given<number>) => void = () => undefined;
    let reloadNow: () => void = () => undefined;
    function Probe(): null {
      const [given, setGiven] = useState<Given<number>>("waiting");
      give = setGiven;
      const [resource, reload] = useResource(
        "probe",
        () => {
          reads += 1;
          return Promise.resolve(2);
        },
        { poller, given },
      );
      reloadNow = reload;
      seen.push(resource);
      return null;
    }
    const settle = async (step: () => void): Promise<void> => {
      await act(async () => {
        step();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    };
    const mounted = await mount(createElement(Probe));
    expect(seen.at(-1)).toEqual({ state: "loading" });
    expect([reads, poller.asks.length]).toEqual([0, 0]);
    await settle(() => {
      give({ value: 1 });
    });
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 1 });
    expect(reads).toBe(0);
    expect(await pollOnce(poller)).toBe("changed"); // the poll's first ask reads
    expect(seen.at(-1)).toEqual({ state: "loaded", value: 2 });
    const readsBefore = reads;
    await settle(reloadNow);
    expect(reads).toBeGreaterThan(readsBefore); // a reload reads
    mounted.unmount();
  });
});

/** The readers a test of the tab's answers mounts. */
type Name = "a" | "b" | "c";

/**
 * Readers of "shared" a test mounts and unmounts by hand, all in one mount (each mount forgets the
 * tab's answers, as a new tab would): each keeps what it showed, and can reload.
 */
function sharedReaders(
  load: () => Promise<number>,
  options: { readonly isSingleUse?: boolean; readonly isKeptOnReload?: boolean },
) {
  const seen: Partial<Record<Name, Resource<number>[]>> = {};
  const reloads: Partial<Record<Name, () => void>> = {};
  let show: (names: readonly Name[]) => void = () => undefined;
  function Reader(props: { readonly name: Name }): null {
    const [resource, reload] = useResource("shared", load, options);
    (seen[props.name] ??= []).push(resource);
    reloads[props.name] = reload;
    return null;
  }
  function Readers(): JSX.Element {
    const [names, setNames] = useState<readonly Name[]>([]);
    show = setNames;
    return createElement(
      Fragment,
      null,
      names.map((name) => createElement(Reader, { key: name, name })),
    );
  }
  const settle = async (step: () => void): Promise<void> => {
    await act(async () => {
      step();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  };
  return {
    seen,
    tree: createElement(Readers),
    showOnly: async (...names: Name[]): Promise<void> => {
      await settle(() => {
        show(names);
      });
    },
    reload: async (name: Name): Promise<void> => {
      await settle(() => {
        reloads[name]?.();
      });
    },
  };
}

/** A load counting its reads, each answering the count so far. */
function counted(): { readonly load: () => Promise<number>; readonly reads: () => number } {
  let reads = 0;
  return {
    load: () => {
      reads += 1;
      return Promise.resolve(reads);
    },
    reads: () => reads,
  };
}

describe("useResource's answers, kept for the tab by key (D478)", () => {
  it("has two readers of one key mounted together share one request, and each shows its answer", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    await readers.showOnly("a", "b");
    expect(reads()).toBe(1);
    expect(readers.seen.a?.at(-1)).toEqual({ state: "loaded", value: 1 });
    expect(readers.seen.b?.at(-1)).toEqual({ state: "loaded", value: 1 });
    mounted.unmount();
  });

  it("shows a later reader the key's last answer from its first draw, reads again behind it, and tells every reader the newer one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { load, reads } = counted();
      const readers = sharedReaders(load, {});
      const mounted = await mount(readers.tree);
      await readers.showOnly("a");
      await readers.showOnly();
      vi.setSystemTime(Date.now() + answerFreshForMs); // its answer no longer fresh (D891 §3)
      await readers.showOnly("b");
      expect(readers.seen.b?.[0]).toEqual({ state: "loaded", value: 1 }); // never loading
      expect(reads()).toBe(2);
      expect(readers.seen.b?.at(-1)).toEqual({ state: "loaded", value: 2 });
      vi.setSystemTime(Date.now() + answerFreshForMs);
      await readers.showOnly("b", "c");
      expect(reads()).toBe(3);
      await readers.reload("b"); // a reload reads anew, and the other reader of its key hears it
      expect(reads()).toBe(4);
      expect(readers.seen.c?.at(-1)).toEqual({ state: "loaded", value: 4 });
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  // Play read its film again a moment after the film's page had (D891 §3).
  it("shows a later reader an answer read a moment ago and asks nothing, until a write is sent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { load, reads } = counted();
      const readers = sharedReaders(load, {});
      const mounted = await mount(readers.tree);
      await readers.showOnly("a");
      await readers.showOnly();
      vi.setSystemTime(Date.now() + answerFreshForMs - 1);
      await readers.showOnly("b");
      expect(reads()).toBe(1);
      expect(new Set(readers.seen.b?.map((each) => JSON.stringify(each)))).toEqual(
        new Set([JSON.stringify({ state: "loaded", value: 1 })]),
      ); // never loading, nothing newer
      await readers.showOnly();
      const sent = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
      await testServices(undefined, undefined, sent).api.DELETE("/invitations/{id}", {
        params: { path: { id: 1 } },
      });
      expect(sent).toHaveBeenCalledOnce();
      await readers.showOnly("c");
      expect(reads()).toBe(2);
      expect(readers.seen.c?.at(-1)).toEqual({ state: "loaded", value: 2 });
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  // A slow read begun while a Fire TV stick slept overwrote the newer answer listing it on the
  // phone's open Local devices sheet (staging, 2026-12-28).
  it("never has a read answering after a newer one overwrite its answer", async () => {
    const answerOf: ((value: number) => void)[] = [];
    const load = async (): Promise<number> =>
      await new Promise<number>((resolve) => answerOf.push(resolve));
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    await readers.showOnly("a");
    await act(async () => {
      answerOf[0]?.(1);
      await Promise.resolve();
    });
    await readers.reload("a"); // the older read, still under way
    await act(async () => {
      readAgain("shared", load); // a newer one, begun after a change
      await Promise.resolve();
    });
    await act(async () => {
      answerOf[2]?.(3);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      answerOf[1]?.(2);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(answerOf).toHaveLength(3);
    expect(readers.seen.a?.at(-1)).toEqual({ state: "loaded", value: 3 });
    mounted.unmount();
  });

  // D538 §4: going back to loading drew the view anew, and a setting's field lost its Saved.
  it("kept on reload, keeps the value it shows through one, never loading, and shows its answer", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, { isKeptOnReload: true });
    const mounted = await mount(readers.tree);
    await readers.showOnly("a");
    const before = readers.seen.a?.length ?? 0;
    await readers.reload("a");
    expect(reads()).toBe(2);
    const after = readers.seen.a?.slice(before) ?? [];
    expect(after.some((each) => each.state === "loading")).toBe(false);
    expect(after.at(-1)).toEqual({ state: "loaded", value: 2 });
    mounted.unmount();
  });

  // Playback's reload says "Opening the film again" while it loads (play.tsx).
  it("not kept on reload, shows loading through one, then its answer", async () => {
    const { load } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    await readers.showOnly("a");
    const before = readers.seen.a?.length ?? 0;
    await readers.reload("a");
    const after = readers.seen.a?.slice(before) ?? [];
    expect(after.some((each) => each.state === "loading")).toBe(true);
    expect(after.at(-1)).toEqual({ state: "loaded", value: 2 });
    mounted.unmount();
  });

  it("not kept on reload, shows an answer the same as before, not loading for ever", async () => {
    const readers = sharedReaders(() => Promise.resolve(7), {});
    const mounted = await mount(readers.tree);
    await readers.showOnly("a");
    const before = readers.seen.a?.length ?? 0;
    await readers.reload("a");
    const after = readers.seen.a?.slice(before) ?? [];
    expect(after.some((each) => each.state === "loading")).toBe(true);
    expect(after.at(-1)).toEqual({ state: "loaded", value: 7 });
    mounted.unmount();
  });

  it("forgets every answer as the person signs out, so the next reader waits for its own read", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    await readers.showOnly("a");
    await readers.showOnly();
    forgetEveryAnswer();
    await readers.showOnly("b");
    expect(readers.seen.b?.[0]).toEqual({ state: "loading" });
    expect(reads()).toBe(2);
    mounted.unmount();
  });

  it("shows the answer a write handed it, asking nothing, and the reader after it reads again behind it", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    handAnswer("shared", 7);
    await readers.showOnly("a");
    expect(readers.seen.a?.every((shown) => shown.state === "loaded" && shown.value === 7)).toBe(
      true,
    );
    expect(reads()).toBe(0);
    await readers.showOnly();
    await readers.showOnly("b");
    expect(readers.seen.b?.[0]).toEqual({ state: "loaded", value: 7 });
    expect(reads()).toBe(1);
    mounted.unmount();
  });

  it("keeps a single-use answer its reader's alone: none is shared, and no later reader is shown it", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, { isSingleUse: true });
    const mounted = await mount(readers.tree);
    handAnswer("shared", 7);
    await readers.showOnly("a", "b");
    expect(reads()).toBe(2);
    await readers.showOnly();
    await readers.showOnly("c");
    expect(readers.seen.c?.[0]).toEqual({ state: "loading" });
    expect(readers.seen.c?.at(-1)).toEqual({ state: "loaded", value: 3 });
    mounted.unmount();
  });

  it("shows useHeldAnswer the answer the tab holds as it is kept, reading nothing, and leaves a handed one to its first reader", async () => {
    const { load, reads } = counted();
    const held: (number | undefined)[] = [];
    function Watcher(): null {
      held.push(useHeldAnswer<number>("shared"));
      return null;
    }
    const readers = sharedReaders(load, {});
    // One mount for both: each mount starts the tab afresh, its answers forgotten (test-dom.tsx).
    const mounted = await mount(
      createElement(Fragment, null, createElement(Watcher), readers.tree),
    );
    try {
      expect(held.at(-1)).toBeUndefined();
      await act(async () => {
        handAnswer("shared", 7);
        await Promise.resolve();
      });
      expect(held.at(-1)).toBe(7);
      await readers.showOnly("a");
      expect(readers.seen.a?.[0]).toEqual({ state: "loaded", value: 7 });
      expect(reads()).toBe(0);
    } finally {
      mounted.unmount();
    }
  });
});

describe("readAhead: a key read before its page's reader starts (the owner, 2026-11-28)", () => {
  it("has a reader starting after it answered show its answer from its first draw and ask nothing", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    await act(async () => {
      readAhead("shared", load);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await readers.showOnly("a");
    expect(readers.seen.a?.[0]).toEqual({ state: "loaded", value: 1 }); // never loading
    expect(reads()).toBe(1);
    mounted.unmount();
  });

  it("has a reader starting while it is under way join it, one request for both", async () => {
    const { load, reads } = counted();
    const readers = sharedReaders(load, {});
    const mounted = await mount(readers.tree);
    readAhead("shared", load);
    await readers.showOnly("a");
    expect(reads()).toBe(1);
    expect(readers.seen.a?.at(-1)).toEqual({ state: "loaded", value: 1 });
    mounted.unmount();
  });
});
