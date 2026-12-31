// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// The owner's Chrome, 2026-12-31: a Play page whose playback the server never answered, over a dying
// WebRTC connection. The bar still showed the film before, whose × did nothing for the page, and the
// page said "Loading…" with no way out until a reload.

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OpenedAsContext } from "./around-file.ts";
import { emptyDeviceFilm, putDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { fillsWindowClass } from "./film-fullscreen.ts";
import { Play } from "./play.tsx";
import { playbackStartSlowAfterMs } from "./play-start-timing.ts";
import { playbackUnansweredAfterMs } from "./play-start-wait.ts";
import { usePlayWayBack } from "./play-way-back.ts";
import { resumes } from "./router.ts";
import {
  buttonWithText,
  click,
  HeldAnswer,
  mount,
  playbackCauses,
  refusal,
  servedBy,
  settleUntil,
  unanswered,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  emptyDeviceFilm();
  vi.useRealTimers();
});

/** Says whether the bar would have the Play page's way back for file 2. */
function WayBackProbe(): JSX.Element {
  return <output data-way-back={usePlayWayBack(2) === undefined ? "none" : "held"} />;
}

/** Mounts the Play page for file 2, opened as title 10, on the faked timers, its first asks heard. */
async function mountOnFakedTimers(services: ReturnType<typeof servedBy>): Promise<Mounted> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const mounting = mount(
    withServices(
      <OpenedAsContext value={10}>
        <Play fileId={2} start={resumes} />
        <WayBackProbe />
      </OpenedAsContext>,
      services,
    ),
  );
  for (let stepped = 0; stepped < 500; stepped += 50) {
    await vi.advanceTimersByTimeAsync(50);
  }
  return await mounting;
}

/** What the stand-in server answers a page playing the playback mediaToken names. */
function playing(mediaToken: string): Answers {
  return {
    "GET /items/10": [200, { id: 10, name: "A film", playCount: 0 }],
    "GET /files/2/waits": [200, {}],
    "GET /files/2/up-next": [200, {}],
    "GET /files/2/trickplay": [404, {}],
    [`POST /playback/${mediaToken}/report`]: [200, {}],
    [`DELETE /playback/${mediaToken}`]: [204, null],
  };
}

/** The playback given up at Try again, whose answer lands after the page asked again. */
const lateDecision = directDecision({
  mediaToken: "late",
  url: "/api/v1/bytes/media/direct/late",
});

/** Lets ms pass on the faked timers, a step at a time, and what they start settle. */
async function passMs(ms: number): Promise<void> {
  for (let stepped = 0; stepped < ms; stepped += 250) {
    await vi.advanceTimersByTimeAsync(250);
  }
}

describe("a Play page whose playback start is not answered (the owner's Chrome, 2026-12-31)", () => {
  it("puts the film being started in the bar, with the bar's way back, not the film before it", async () => {
    putDeviceFilm({ fileId: 7, itemId: 70 });
    const services = servedBy({
      "POST /playback": [unanswered],
      "GET /items/10": [200, { id: 10, name: "A film", playCount: 0 }],
    });
    mounted = await mount(
      withServices(
        <OpenedAsContext value={10}>
          <Play fileId={2} start={resumes} />
          <WayBackProbe />
        </OpenedAsContext>,
        services,
      ),
    );
    await settleUntil(() => readDeviceFilm()?.fileId === 2);
    expect(readDeviceFilm()?.itemId).toBe(10);
    expect(
      mounted.container.querySelector("output[data-way-back]")?.getAttribute("data-way-back"),
    ).toBe("held");
  });

  it("says the server has not answered once the start has waited its bound, and asks again at Try again", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /playback": [unanswered, unanswered],
        "GET /items/10": [200, { id: 10, name: "A film", playCount: 0 }],
      },
      heard,
    );
    mounted = await mountOnFakedTimers(services);
    const page = mounted.container;
    expect(page.textContent).toContain("Loading");
    expect(buttonWithText(page, "Try again")).toBeUndefined();
    await passMs(playbackUnansweredAfterMs);
    expect(page.textContent).toContain("The server has not answered yet.");
    expect(playbackCauses(heard)).toEqual(["playPage"]);
    // A click settles its answers on the timers, which are faked here: they are stepped meanwhile.
    const clicking = click(buttonWithText(page, "Try again"));
    await passMs(500);
    await clicking;
    expect(playbackCauses(heard)).toEqual(["playPage", "playPage"]);
    // The first ask is given up as the page is drawn afresh, never waited on.
    expect(heard.find((each) => each.methodAndPath === "POST /playback")?.signal?.aborted).toBe(
      true,
    );
    expect(page.textContent).toContain("Loading");
    expect(page.textContent).not.toContain("The server has not answered yet.");
  });

  it("uncovers the window, the page's ways out with it, once Next's start has gone unanswered a while", async () => {
    // The page before, a film filling the window, as Next draws the Play page again.
    const before = document.createElement("div");
    before.className = `film-player__stage ${fillsWindowClass}`;
    document.body.append(before);
    const services = servedBy({
      "POST /playback": [unanswered],
      "GET /items/10": [200, { id: 10, name: "A film", playCount: 0 }],
    });
    mounted = await mountOnFakedTimers(services);
    before.remove();
    const standIn = (): Element | null =>
      document.querySelector(`.${fillsWindowClass}[aria-hidden="true"]`);
    expect(standIn()).not.toBeNull();
    await passMs(playbackStartSlowAfterMs);
    expect(standIn()).toBeNull();
    expect(document.querySelector(`.${fillsWindowClass}`)).toBeNull();
  });

  it("gives up its unanswered ask as the page is left, by its ‹, never waiting on it", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "POST /playback": [unanswered] }, heard);
    const page = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    const ask = heard.find((each) => each.methodAndPath === "POST /playback");
    expect(ask?.signal?.aborted).toBe(false);
    page.unmount();
    expect(ask?.signal?.aborted).toBe(true);
  });

  it("plays an answer that lands while it says the server has not answered, asking nothing more", async () => {
    const heard: Heard[] = [];
    const late = new HeldAnswer();
    const services = servedBy({ "POST /playback": [late], ...playing("t") }, heard);
    mounted = await mountOnFakedTimers(services);
    const page = mounted.container;
    await passMs(playbackUnansweredAfterMs);
    expect(page.textContent).toContain("The server has not answered yet.");
    late.land([200, directDecision({ url: "/api/v1/bytes/media/direct/late" })]);
    await passMs(500);
    expect(page.querySelector("video")?.getAttribute("src")).toContain("/late");
    expect(page.textContent).not.toContain("The server has not answered yet.");
    expect(buttonWithText(page, "Try again")).toBeUndefined();
    expect(playbackCauses(heard)).toEqual(["playPage"]);
  });

  it("ignores the answer given up at Try again as it lands late, and plays the one asked again", async () => {
    const heard: Heard[] = [];
    const [late, again] = [new HeldAnswer(), new HeldAnswer()];
    const services = servedBy(
      { "POST /playback": [late, again], ...playing("t"), ...playing("late") },
      heard,
    );
    mounted = await mountOnFakedTimers(services);
    const page = mounted.container;
    await passMs(playbackUnansweredAfterMs);
    const clicking = click(buttonWithText(page, "Try again"));
    await passMs(500);
    await clicking;
    expect(playbackCauses(heard)).toEqual(["playPage", "playPage"]);
    late.land([200, lateDecision]);
    await passMs(500);
    expect(page.querySelector("video")).toBeNull();
    expect(page.textContent).toContain("Loading");
    again.land([200, directDecision({ url: "/api/v1/bytes/media/direct/again" })]);
    await passMs(500);
    expect(page.querySelector("video")?.getAttribute("src")).toContain("/again");
    expect(playbackCauses(heard)).toEqual(["playPage", "playPage"]);
    // Nothing of the late answer's playback is told the server as the page's: it never played.
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /playback/late/report");
  });

  it("lets go of the playback given up at Try again as its answer lands late, as left", async () => {
    const heard: Heard[] = [];
    const late = new HeldAnswer();
    const services = servedBy(
      { "POST /playback": [late, unanswered], ...playing("t"), ...playing("late") },
      heard,
    );
    mounted = await mountOnFakedTimers(services);
    await passMs(playbackUnansweredAfterMs);
    const clicking = click(buttonWithText(mounted.container, "Try again"));
    await passMs(500);
    await clicking;
    late.land([200, lateDecision]);
    await passMs(500);
    const leave = heard.find((each) => each.methodAndPath === "DELETE /playback/late");
    expect(leave?.query).toBe("?reason=left");
  });

  it("lets go of the playback asked for as the page was left, as its answer lands late", async () => {
    const heard: Heard[] = [];
    const late = new HeldAnswer();
    const services = servedBy({ "POST /playback": [late], ...playing("late") }, heard);
    const page = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    page.unmount();
    late.land([200, lateDecision]);
    await settleUntil(() => heard.some((each) => each.methodAndPath === "DELETE /playback/late"));
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /playback/late/report");
  });

  it("offers Try again for a start that failed, and asks again at it", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "POST /playback": [refusal(500, "internal"), unanswered] }, heard);
    mounted = await mount(withServices(<Play fileId={2} start={resumes} />, services));
    const page = mounted.container;
    await settleUntil(() => buttonWithText(page, "Try again") !== undefined);
    await click(buttonWithText(page, "Try again"));
    await settleUntil(() => playbackCauses(heard).length === 2);
    expect(page.textContent).toContain("Loading");
  });
});
