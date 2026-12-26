// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { camelKey } from "./catalogue-key.ts";
import { i18n } from "./i18n.ts";
import { Jobs, targetId } from "./jobs.tsx";
import { parseRoute, routeHref } from "./router.ts";
import {
  buttonWithText,
  chooseIn,
  click,
  mount,
  refusal,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { Job } from "./jobs-read.ts";

/**
 * Every kind of job the API names. The type makes it complete: a kind the server adds, or a
 * renamed one, fails to compile here until the screen can say it.
 */
const everyKind = [
  "fetchMetadata",
  "makeArtworkSizes",
  "extractSubtitle",
  "convertFetchedSubtitle",
  "readThrough",
  "makeChunks",
  "scan",
  "examine",
  "backup",
  "renewCertificate",
  "hashWholeFile",
  "makeSystemVideos",
  "findRepeats",
  "trickplay",
  "sampleFields",
  "lookAtFields",
  "readProbe",
] as const satisfies readonly Job["kind"][];

/** True only when everyKind names every kind: a kind left out makes this fail to compile. */
const isEveryKind: Exclude<Job["kind"], (typeof everyKind)[number]> extends never ? true : never =
  true;

const making: Job = {
  id: 5,
  kind: "makeChunks",
  chunkStoreId: 3,
  state: "running",
  progressFraction: 0.4,
  reason: "someone is waiting to watch it",
  attemptCount: 1,
  createdAtMs: 1,
};

const lookedUp: Job = {
  id: 4,
  kind: "fetchMetadata",
  itemId: 9,
  state: "failed",
  reason: "a new title",
  lastFailure: "TMDB did not answer",
  attemptCount: 3,
  createdAtMs: 1,
  finishedAtMs: 2,
};

let mounted: Mounted | undefined;

/** The Needs you read every Activity page makes, with nothing in it. */
const noAttention = { "GET /needs-attention": [200, { items: [] }] } as const;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("the job view", () => {
  it("is the admin's page at /jobs", () => {
    expect(parseRoute("/jobs", "")).toEqual({ screen: "jobs" });
    expect(routeHref({ screen: "jobs" })).toBe("/jobs");
  });

  it("is headed Activity, with a crumb up to Diagnostics (D837 §4)", async () => {
    mounted = await mount(
      withServices(<Jobs />, servedBy({ ...noAttention, "GET /jobs": [200, { jobs: [making] }] })),
    );
    expect(mounted.container.querySelector("h1")?.textContent).toBe("Activity");
    const crumb = mounted.container.querySelector('nav a[href="/diagnostics"]');
    expect(crumb?.textContent).toBe("Diagnostics");
  });

  it("shows each job's kind, state, progress, reason and error, and cancels one not yet ended", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...noAttention,
        "GET /jobs": [
          [200, { jobs: [making, lookedUp] }],
          [200, { jobs: [{ ...making, state: "cancelled" }, lookedUp] }],
        ],
        "POST /jobs/5/cancel": [204, undefined],
      },
      heard,
    );
    mounted = await mount(withServices(<Jobs />, services));
    const shown = mounted.container.textContent;
    expect(shown).toContain("Making a film's chunks #3");
    expect(shown).toContain("Running");
    expect(shown).toContain("Why: someone is waiting to watch it");
    expect(shown).toContain("Last error: TMDB did not answer");
    expect(mounted.container.querySelector("progress")?.getAttribute("value")).toBe("0.4");
    const cancels = mounted.container.querySelectorAll("button");
    expect(cancels).toHaveLength(1); // the failed job has ended: nothing to cancel
    await click(cancels[0]);
    // It asks first (ui.md rule 8; confirmed-actions.test.tsx).
    await click(buttonWithText(document.body, "Stop the job"));
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "GET /needs-attention",
      "GET /jobs",
      "POST /jobs/5/cancel",
      "GET /jobs",
    ]);
    expect(mounted.container.textContent).toContain("Cancelled");
    expect(mounted.container.querySelectorAll("button")).toHaveLength(0);
  });

  it("says what a queued job waits on when no destination is down, beside its last error, and never twice", async () => {
    const snoozed: Job = {
      ...making,
      id: 8,
      state: "queued",
      lastFailure: "TMDB did not answer",
      waitingOn: "its file is being read",
    };
    const parked: Job = {
      ...snoozed,
      id: 9,
      destination: "tmdbApi",
      waitingOn: "no key",
      waitingFor: {
        destination: "tmdbApi",
        name: "TMDB",
        reason: "the key is not set",
        downAtMs: 1_790_000_000_000,
        isChecking: false,
      },
    };
    const services = servedBy({
      ...noAttention,
      "GET /jobs": [200, { jobs: [snoozed, parked] }],
    });
    mounted = await mount(withServices(<Jobs />, services));
    const lines = [...mounted.container.querySelectorAll(".jobs__waiting")].map(
      (line) => line.textContent,
    );
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Waiting: its file is being read");
    expect(lines[1]).toMatch(/^Waiting for TMDB: the key is not set since /);
    expect(mounted.container.textContent).not.toContain("no key");
    expect(mounted.container.querySelectorAll(".jobs__failure")).toHaveLength(2);
  });

  it("says what a waiting job waits for, why, since when, and when it is looked at next (D231 §12)", async () => {
    const waitingOnTMDB: Job = {
      id: 6,
      kind: "fetchMetadata",
      itemId: 9,
      state: "queued",
      reason: "a new title",
      attemptCount: 0,
      createdAtMs: 1,
      destination: "tmdbApi",
      waitingFor: {
        destination: "tmdbApi",
        name: "TMDB",
        reason: "unreachable",
        downAtMs: 1_790_000_000_000,
        nextCheckAtMs: 1_790_000_480_000,
        isChecking: false,
      },
    };
    const waitingOnNode: Job = {
      ...making,
      id: 7,
      state: "queued",
      destination: "node:1",
      waitingFor: {
        destination: "node:1",
        name: "node local",
        reason: "not connected",
        downAtMs: 1_790_000_000_000,
        isChecking: false,
      },
    };
    const services = servedBy({
      ...noAttention,
      "GET /jobs": [200, { jobs: [waitingOnTMDB, waitingOnNode] }],
    });
    mounted = await mount(withServices(<Jobs />, services));
    const waiting = [...mounted.container.querySelectorAll(".jobs__waiting")].map(
      (line) => line.textContent,
    );
    expect(waiting).toHaveLength(2);
    expect(waiting[0]).toMatch(/^Waiting for TMDB: unreachable since .+, next check .+$/);
    expect(waiting[1]).toMatch(/^Waiting for node local: not connected since .+$/);
    expect(waiting[1]).not.toContain("next check"); // its hello brings it back, not a check
  });

  it("says where a node holds the work: waiting for a slot, or paused for a film (D240 §6)", async () => {
    const waitingForSlot: Job = { ...making, id: 8, onNode: "waiting" };
    const paused: Job = {
      ...making,
      id: 9,
      kind: "readThrough",
      fileId: 2,
      onNode: "paused",
    };
    const running: Job = { ...making, id: 10, onNode: "running" };
    const services = servedBy({
      ...noAttention,
      "GET /jobs": [200, { jobs: [waitingForSlot, paused, running] }],
    });
    mounted = await mount(withServices(<Jobs />, services));
    const waiting = [...mounted.container.querySelectorAll(".jobs__waiting")].map(
      (line) => line.textContent,
    );
    expect(waiting).toEqual([
      "Waiting for a free slot on the media machine",
      "Paused while someone watches",
    ]);
  });

  // ui-audit-2026-11-04.md §3, Jobs; the filter runs on the newest jobs sent (the owner, Option A).
  it("lists running then waiting jobs first, then the failed ones open, folds the rest by day, and filters by state and kind", async () => {
    const at = (day: number, hour: number): number => new Date(2026, 10, day, hour).getTime();
    const waiting: Job = { ...making, id: 1, state: "queued" };
    const doneToday: Job = { ...lookedUp, id: 2, state: "done", finishedAtMs: at(4, 10) };
    const failedYesterday: Job = { ...lookedUp, id: 3, finishedAtMs: at(3, 22) };
    const scannedYesterday: Job = {
      id: 6,
      kind: "scan",
      scanId: 2,
      state: "done",
      reason: "a folder changed",
      attemptCount: 1,
      createdAtMs: 1,
      finishedAtMs: at(3, 9),
    };
    const jobs = [doneToday, waiting, failedYesterday, making, scannedYesterday];
    mounted = await mount(
      withServices(<Jobs />, servedBy({ ...noAttention, "GET /jobs": [200, { jobs }] })),
    );
    const page = mounted.container;
    const named = (within: Element | null | undefined): string[] =>
      [...(within?.querySelectorAll("strong") ?? [])].map((name) => name.textContent);
    expect(named(page.querySelector("h2 + ul.jobs"))).toEqual([
      "Making a film's chunks #3",
      "Making a film's chunks #3",
    ]);
    expect(page.querySelector("h2 + ul.jobs")?.textContent).toMatch(/Running.*Waiting/u);
    // A failure is never behind a closed day (D837 §4): it comes before the days, open.
    expect(named(page.querySelector("h2#jobs-failed + ul.jobs"))).toEqual(["Looking up #9"]);
    expect(page.querySelector("h2#jobs-failed ~ details.jobs__day")).not.toBeNull();
    const days = [...page.querySelectorAll("details.jobs__day")];
    expect(days.map((day) => day.hasAttribute("open"))).toEqual([false, false]);
    expect(
      days.map((day) => /\((\d+)\)$/u.exec(day.querySelector("summary")?.textContent ?? "")?.[1]),
    ).toEqual(["1", "1"]);
    expect(named(days[0])).toEqual(["Looking up #9"]);
    expect(named(days[1])).toEqual(["Listing a folder #2"]);
    await chooseIn(page, "State", "Failed");
    expect(named(page)).toEqual(["Looking up #9"]);
    expect(
      [...page.querySelectorAll("h2 + ul.jobs")].map((list) => list.previousElementSibling?.id),
    ).toEqual(["jobs-failed"]);
    await chooseIn(page, "State", "Every one");
    await chooseIn(page, "Kind", "Listing a folder");
    expect(named(page)).toEqual(["Listing a folder #2"]);
    await chooseIn(page, "State", "Running");
    expect(page.textContent).toContain("No job is of that state and kind.");
  });

  it("says so when the job had already ended", async () => {
    const services = servedBy({
      ...noAttention,
      "GET /jobs": [200, { jobs: [making] }],
      "POST /jobs/5/cancel": refusal(409, "conflict"),
    });
    mounted = await mount(withServices(<Jobs />, services));
    await click(mounted.container.querySelector("button"));
    await click(buttonWithText(document.body, "Stop the job"));
    expect(mounted.container.textContent).toContain("That job has already ended.");
  });

  it("says in Needs you how many jobs failed, leading to the ended ones with State set to Failed (pages-spec-3)", async () => {
    expect(parseRoute("/jobs", "?state=failed")).toEqual({ screen: "jobs", isFailedOnly: true });
    expect(routeHref({ screen: "jobs", isFailedOnly: true })).toBe("/jobs?state=failed");
    const failed: Job = { ...lookedUp, id: 3, finishedAtMs: 2 };
    const done: Job = { ...lookedUp, id: 2, state: "done", finishedAtMs: 1 };
    const failing = { kind: "workFailing", isProblem: true, count: 4, windowHours: 24 };
    const services = servedBy({
      "GET /needs-attention": [
        200,
        { pages: { diagnostics: { isProblem: true, itemCount: 1, items: [failing] } } },
      ],
      "GET /jobs": [200, { jobs: [making, failed, done] }],
    });
    mounted = await mount(withServices(<Jobs />, services));
    const lines = [...mounted.container.querySelectorAll(".attention-list a")];
    expect(lines.map((line) => [line.textContent, line.getAttribute("href")])).toEqual([
      ["4 jobs failed in the last 24 hours.", "/jobs?state=failed"],
    ]);
    mounted.unmount();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    mounted = await mount(withServices(<Jobs isFailedOnly />, services));
    const page = mounted.container;
    expect([...page.querySelectorAll("strong")].map((name) => name.textContent)).toEqual([
      "Looking up #9",
    ]);
    expect(
      [...page.querySelectorAll("h2 + ul.jobs")].map((list) => list.previousElementSibling?.id),
    ).toEqual(["jobs-failed"]);
    expect(document.activeElement).toBe(page.querySelector("h2#jobs-failed"));
    // The page moved focus there, not the person's key: no ring (the owner, 2026-12-07).
    expect(focus.mock.calls).toEqual([[{ focusVisible: false }]]);
    focus.mockRestore();
  });
});

describe("each kind of job", () => {
  it("names what it works on: a scan's listing its scan, its reading the batch, a run its store", () => {
    const started = {
      state: "running",
      reason: "a scan",
      attemptCount: 1,
      createdAtMs: 1,
    } as const;
    const scanning: Job = { ...started, id: 6, kind: "scan", scanId: 4 };
    const examining: Job = { ...started, id: 7, kind: "examine", scanBatchId: 9 };
    const making: Job = { ...started, id: 8, kind: "makeChunks", chunkStoreId: 3 };
    expect([targetId(scanning), targetId(examining), targetId(making)]).toEqual([4, 9, 3]);
  });

  it("names a backup by its kind alone: it works on the whole server (D243 §11)", async () => {
    const backingUp: Job = {
      id: 8,
      kind: "backup",
      state: "queued",
      reason: "an admin asked for a backup now",
      attemptCount: 0,
      createdAtMs: 1,
    };
    mounted = await mount(
      withServices(
        <Jobs />,
        servedBy({ ...noAttention, "GET /jobs": [200, { jobs: [backingUp] }] }),
      ),
    );
    expect(mounted.container.querySelector("strong")?.textContent).toBe("Backing up");
    expect(mounted.container.querySelector("button")?.getAttribute("aria-label")).toBe(
      "Stop Backing up",
    );
  });

  it("names a season's comparison by its season, not one of its files (D101)", async () => {
    const comparing: Job = {
      id: 9,
      kind: "findRepeats",
      groupId: 12,
      state: "queued",
      reason: "finds the intro and credits a season's episodes share",
      attemptCount: 0,
      createdAtMs: 1,
    };
    mounted = await mount(
      withServices(
        <Jobs />,
        servedBy({ ...noAttention, "GET /jobs": [200, { jobs: [comparing] }] }),
      ),
    );
    expect(mounted.container.querySelector("strong")?.textContent).toBe(
      "Finding a season's intros and credits: season group #12",
    );
  });

  it("has words on the jobs screen", () => {
    expect(isEveryKind).toBe(true);
    for (const kind of everyKind) {
      const key = `jobs.kind.${camelKey(kind)}`;
      expect(i18n.exists(key), key).toBe(true);
    }
  });
});

describe("how the work goes as a whole", () => {
  it("shows the queue's health, what is down and what each machine runs, as GET /jobs' first page carries them (the plan's §7, 6a)", async () => {
    const down = {
      destination: "tmdbApi",
      name: "TMDB",
      reason: "unreachable",
      downAtMs: 1_790_000_000_000,
      nextCheckAtMs: 1_790_000_480_000,
      isChecking: false,
    };
    mounted = await mount(
      withServices(
        <Jobs />,
        servedBy({
          ...noAttention,
          "GET /jobs": [
            200,
            {
              jobs: [making],
              activity: {
                queue: [{ kind: "readThrough", queuedCount: 3, failedLastDayCount: 0 }],
                destinations: [down],
                nodes: [{ name: "local", runningCount: 1, slotCount: 6, waitingCount: 0 }],
              },
            },
          ],
        }),
      ),
    );
    const text = mounted.container.textContent;
    expect(text).toMatch(/Work waiting.*Reading a video through 3 waiting/u);
    expect(text).toMatch(/Not answering.*Waiting for TMDB: unreachable since .+, next check/u);
    expect(text).toContain("Work running1 of 6 jobs it runs at once are running.");
  });

  it("says nothing of the work as a whole where all is quiet (ruling K3)", async () => {
    mounted = await mount(
      withServices(
        <Jobs />,
        servedBy({
          ...noAttention,
          "GET /jobs": [
            200,
            { jobs: [making], activity: { queue: [], destinations: [], nodes: [] } },
          ],
        }),
      ),
    );
    const text = mounted.container.textContent;
    expect(text).not.toContain("Work waiting");
    expect(text).not.toContain("Not answering");
    expect(text).not.toContain("Work running");
  });
});
