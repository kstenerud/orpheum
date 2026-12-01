// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { PlayView } from "./play.tsx";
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
        <PlayView
          fileId={2}
          decision={directDecision({ playbackId: 31 })}
          onDecideAgain={() => undefined}
        />,
        servedBy(
          {
            "GET /files/2/waits": [200, {}],
            "GET /files/2/availability": [200, {}],
            "GET /files/2/up-next": [200, {}],
            "GET /files/2/trickplay": [404, {}],
            "POST /playback/t/report": [200, {}],
            "DELETE /playback/t": [204, null],
            "POST /problem-reports": [201, { id: 1 }],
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
});
