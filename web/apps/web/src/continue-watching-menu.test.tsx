// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/** A Continue Watching card's "…": Go to title, then Hide (D755 §3). */

import "./i18n.ts";

import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { ContinueWatchingView, type ContinueWatchingRow } from "./continue-watching.tsx";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

const nothing = (): void => undefined;

const metropolis: ContinueWatchingRow = {
  id: 10,
  kind: "movie",
  name: "Metropolis",
  fileId: 3,
  positionMs: 500_000,
  durationMs: 1_000_000,
  fileName: "Metropolis (1927) - 720p.mkv",
};

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe("Continue Watching's card menu", () => {
  it("leads by Go to title, before Hide, to the title's page, the card itself playing it", async () => {
    const services = testServices(undefined, "/");
    mounted = await mount(
      withServices(
        <ContinueWatchingView
          kind="continueWatching"
          rows={[metropolis]}
          hiddenName={undefined}
          onHide={nothing}
          onUndo={nothing}
        />,
        services,
      ),
    );
    act(() => {
      mounted?.container.querySelector<HTMLElement>(".poster-card__more")?.click();
    });
    const choices = [...document.querySelectorAll<HTMLElement>("dialog [role='button']")];
    expect(choices.map((each) => each.textContent)).toEqual(["Go to title", "Hide"]);
    act(() => {
      choices[0]?.click();
    });
    expect(services.navigation.route()).toEqual({ screen: "title", itemId: 10 });
  });
});
