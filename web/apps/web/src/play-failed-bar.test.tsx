// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// A film that fails to start reaches the bar, its way back the bar's (D787 §5).

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { OpenedAsContext } from "./around-file.ts";
import { emptyDeviceFilm, readDeviceFilm } from "./device-film.ts";
import { Play } from "./play.tsx";
import { usePlayWayBack } from "./play-way-back.ts";
import { resumes } from "./router.ts";
import { mount, refusal, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  emptyDeviceFilm();
});

/** Says whether the bar would have the Play page's way back for file 2, and the page its poster opens. */
function WayBackProbe(): JSX.Element {
  const wayBack = usePlayWayBack(2);
  return (
    <output
      data-way-back={wayBack === undefined ? "none" : "held"}
      data-info={JSON.stringify(wayBack?.info ?? null)}
    />
  );
}

describe("a film that fails to start (D787 §5)", () => {
  it("goes in the bar as the title it was opened as, with the bar's way back", async () => {
    const services = servedBy({
      "POST /playback": refusal(500, "internal"),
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
    const probe = mounted.container.querySelector("output");
    expect(probe?.dataset["wayBack"]).toBe("held");
    // Its poster opens the title's page, the title's read not yet held as the page opened (D789).
    expect(JSON.parse(probe?.dataset["info"] ?? "null")).toEqual({ screen: "title", itemId: 10 });
  });
});
