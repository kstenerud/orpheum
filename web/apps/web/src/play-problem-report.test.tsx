// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Play } from "./play.tsx";
import { resumes } from "./router.ts";
import { createPathMoves } from "./services.ts";
import { playbackPlayingHere } from "./playing-here.ts";
import {
  bodyField,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { choosing } from "./test-player-menus.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

const answers = {
  "GET /files/2/waits": [200, {}],
  "GET /files/2/availability": [200, {}],
  "GET /files/2/up-next": [200, {}],
  "GET /files/2/trickplay": [404, {}],
  "POST /playback/t/report": [200, {}],
  "DELETE /playback/t": [204, null],
  "POST /problem-reports": [201, { id: 1 }],
} as const;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

// A vague report could not be found in the log: the page held no name for its playback but the
// token, which is never sent (the owner, 2026-12-01).
describe("a problem reported from the Play page's ⁝", () => {
  it("names the playback by the number the start answer gave, as the core's log lines do", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy(
          {
            "POST /playback": [200, directDecision({ playbackId: 31 })],
            ...answers,
          },
          heard,
        ),
      ),
    );
    await fire(
      mounted.container.querySelector('[aria-haspopup][aria-label="Settings"]'),
      new MouseEvent("click", { bubbles: true }),
    );
    await choosing(mounted, "Report a problem");
    const dialog = mounted.container.querySelector('dialog[aria-label="Report a problem"]');
    await enter(dialog?.querySelector("textarea"), "the sound went away");
    await click(buttonWithText(mounted.container, "Send"));
    const sent = heard.find((each) => each.methodAndPath === "POST /problem-reports");
    expect(sent).toBeDefined();
    expect(bodyField(sent!, "playback")).toMatchObject({ fileId: 2, playbackId: 31 });
  });

  it("says the route the page's media take, as the loader tells it when the report is sent (D761 §6)", async () => {
    const heard: Heard[] = [];
    const served = servedBy(
      { "POST /playback": [200, directDecision({ playbackId: 31 })], ...answers },
      heard,
    );
    const route = async (): Promise<"paidRelay"> => await Promise.resolve("paidRelay");
    mounted = await mount(
      withServices(<Play fileId={2} start={resumes} />, {
        ...served,
        pathMoves: { ...createPathMoves(), route },
      }),
    );
    await fire(
      mounted.container.querySelector('[aria-haspopup][aria-label="Settings"]'),
      new MouseEvent("click", { bubbles: true }),
    );
    await choosing(mounted, "Report a problem");
    const dialog = mounted.container.querySelector('dialog[aria-label="Report a problem"]');
    await enter(dialog?.querySelector("textarea"), "it waits");
    await click(buttonWithText(mounted.container, "Send"));
    const sent = heard.find((each) => each.methodAndPath === "POST /problem-reports");
    expect(bodyField(sent!, "playback")).toMatchObject({ fileId: 2, route: "paidRelay" });
  });

  // The Pixel's walk, 2026-12-11: Settings → Report a problem opened no dialog. Its close left the
  // menus holding it open, so a later choice of it changed nothing.
  it("closes as it is cancelled, and opens again as it is chosen again", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy({ "POST /playback": [200, directDecision({ playbackId: 31 })], ...answers }, []),
      ),
    );
    const reportDialog = (): Element | null =>
      mounted!.container.querySelector('dialog[aria-label="Report a problem"]');
    const settings = mounted.container.querySelector('[aria-haspopup][aria-label="Settings"]');
    await fire(settings, new MouseEvent("click", { bubbles: true }));
    await choosing(mounted, "Report a problem");
    expect(reportDialog()).not.toBeNull();
    await click(buttonWithText(reportDialog() as HTMLElement, "Cancel"));
    expect(reportDialog()).toBeNull();
    await fire(settings, new MouseEvent("click", { bubbles: true }));
    await choosing(mounted, "Report a problem");
    expect(reportDialog()).not.toBeNull();
  });
});

// A report made from elsewhere on the page, its ⚙ or the problem button, names the playback the
// page plays (D524, the owner, 2026-12-01).
describe("the Play page's playback", () => {
  it("is noted as the one playing here while the page is shown, and no longer after", async () => {
    mounted = await mount(
      withServices(
        <Play fileId={2} start={resumes} />,
        servedBy(
          {
            "POST /playback": [200, directDecision({ playbackId: 31 })],
            ...answers,
          },
          [],
        ),
      ),
    );
    expect(playbackPlayingHere()).toBe(31);
    mounted.unmount();
    mounted = undefined;
    expect(playbackPlayingHere()).toBe(undefined);
  });
});
