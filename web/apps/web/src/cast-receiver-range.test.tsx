// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OwnFileTracks } from "./player-tracks.tsx";
import { newSoundPanel, SoundPanelContext } from "./sound-panel.ts";
import { mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { directDecision } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

const noAsk = { audio: () => undefined, boost: () => undefined, raise: () => undefined };

describe("a receiver's dynamic range, worked by its cast's remote (D598 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** The film's tracks over its own file under panel, asking again by onKept where given. */
  async function tracksOn(
    panel: ReturnType<typeof newSoundPanel>,
    heard: Heard[],
    onKept: (() => void) | undefined,
  ): Promise<void> {
    const plain = directDecision();
    const decision = directDecision({
      preferences: { ...plain.preferences, soundRangeMode: "light" },
    });
    mounted = await mount(
      withServices(
        <SoundPanelContext value={panel}>
          <OwnFileTracks
            fileId={2}
            decision={decision}
            videoRef={createRef<HTMLVideoElement>()}
            askAgain={noAsk}
            onSoundRangeModeKept={onKept}
          >
            {null}
          </OwnFileTracks>
        </SoundPanelContext>,
        servedBy(
          { "PUT /me/preferences": [204, undefined], "GET /files/2/waits": [200, {}] },
          heard,
        ),
      ),
    );
  }

  it("tells the remote the device's range, and keeps the range the remote chooses as the device's own, asking for the film again", async () => {
    const heard: Heard[] = [];
    const panel = newSoundPanel();
    const askedAgain = vi.fn();
    await tracksOn(panel, heard, askedAgain);
    expect(panel.read()?.soundRangeMode).toBe("light");
    await act(async () => {
      panel.choose({ kind: "soundRangeMode", range: "night" });
      await Promise.resolve();
    });
    await settleUntil(() => askedAgain.mock.calls.length > 0);
    expect(heard).toContainEqual({
      methodAndPath: "PUT /me/preferences",
      body: { soundRangeMode: "night" },
    });
    expect(askedAgain).toHaveBeenCalledTimes(1);
    expect(panel.read()?.soundRangeMode).toBe("night");
  });

  it("says no range where the page offers none", async () => {
    const panel = newSoundPanel();
    await tracksOn(panel, [], undefined);
    expect(panel.read()?.soundRangeMode).toBeUndefined();
  });
});
