// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import {
  addedGainDb,
  measuredLevel,
  soundLevelOf,
  useMeasuredLevel,
  type SoundLevel,
} from "./level-gain.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The gain levelling adds to a sound, measured as the film's tracks measure it (D754 §2: always on). */
function Levelling(props: {
  readonly fileId: number;
  readonly level: SoundLevel;
  readonly audioTrackIndex?: number;
}): JSX.Element {
  const level = useMeasuredLevel(props.fileId, props.level, props.audioTrackIndex);
  return <p>{`added ${String(addedGainDb(level))} dB`}</p>;
}

const arkon: SoundLevel = { levelling: { isMeasured: true, gainDb: 12.7 }, carriedGainDb: 0 };

describe("levelling a film's loudness (D226)", () => {
  it("adds the gain after the volume, and takes out what a copy already carries", () => {
    expect(addedGainDb(arkon)).toBe(12.7);
    const prepared = { ...arkon, carriedGainDb: 12.7 };
    expect(addedGainDb(prepared)).toBe(0);
    const unmeasured = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };
    expect(addedGainDb(unmeasured)).toBe(0);
  });

  it("levels the original by its main track, which carries no gain of its own", () => {
    expect(soundLevelOf({ levelling: { isMeasured: true, gainDb: -4.2 } })).toEqual({
      levelling: { isMeasured: true, gainDb: -4.2 },
      carriedGainDb: 0,
    });
  });

  it("takes up a level measured as the film plays, for the track playing, and only for a sound not levelled", () => {
    const unmeasured = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };
    const levellings = [
      { isMeasured: true, gainDb: -4.2 },
      { isMeasured: true, gainDb: 3.1 },
    ];
    expect(measuredLevel(unmeasured, levellings, 1)).toEqual({
      levelling: { isMeasured: true, gainDb: 3.1 },
      carriedGainDb: 0,
    });
    expect(measuredLevel(unmeasured, undefined, 1)).toEqual(unmeasured);
    expect(measuredLevel(unmeasured, [{ isMeasured: false, gainDb: 0 }], 0)).toEqual(unmeasured);
    expect(measuredLevel(unmeasured, levellings, undefined)).toEqual(unmeasured);
    expect(measuredLevel(arkon, levellings, 0)).toEqual(arkon);
    const carried = { levelling: { isMeasured: true, gainDb: 2 }, carriedGainDb: 2 };
    expect(measuredLevel(carried, levellings, 0)).toEqual(carried);
  });

  it("levels a film measured while it plays without its playing again (VQ50)", async () => {
    const unmeasured = { levelling: { isMeasured: false, gainDb: 0 }, carriedGainDb: 0 };
    const services = servedBy({
      "GET /files/1/waits": [200, { levellings: [{ isMeasured: true, gainDb: -4.2 }] }],
    });
    mounted = await mount(
      withServices(<Levelling fileId={1} level={unmeasured} audioTrackIndex={0} />, services),
    );
    const said = "added -4.2 dB";
    await settleUntil(() => mounted?.container.textContent.includes(said) === true);
    expect(mounted.container.textContent).toContain(said);
  });
});
