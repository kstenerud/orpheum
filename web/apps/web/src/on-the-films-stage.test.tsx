// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { OnTheFilmsStage } from "./together-over-the-film.tsx";

describe("a note drawn on the film's stage", () => {
  let mounted: Mounted | undefined;
  const stage = document.createElement("div");
  stage.className = "film-player__stage";
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    stage.remove();
  });

  it("moves onto the stage a kept video is placed in after the note drew", async () => {
    const video = document.createElement("video");
    mounted = await mount(
      <OnTheFilmsStage video={video}>
        <p className="note">Sound on</p>
      </OnTheFilmsStage>,
    );
    // No stage yet: the note stands in its own place.
    expect(mounted.container.querySelector(".note")).not.toBeNull();
    stage.append(video);
    document.body.append(stage);
    await settleUntil(() => stage.querySelector(".note") !== null);
    expect(mounted.container.querySelector(".note")).toBeNull();
  });
});
