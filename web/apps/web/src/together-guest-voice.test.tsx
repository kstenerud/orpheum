// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import type { SessionState } from "./session-store.ts";
import { click, enter, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { GuestsSessionPanel } from "./together-guest-panel.tsx";
import type { VoiceInUse } from "./use-voice.ts";
import { filmVolume } from "./film-volume.ts";
import { setVoicesBalance, voicesBalance } from "./voices-balance.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  setVoicesBalance(0.5);
});

/** Ada's session as Grace, her guest, has it, Kim there too. */
const session = {
  host: { memberId: 1, name: "Ada", isHost: true, isYou: false, joinOrder: 0 },
  people: [
    { memberId: 1, name: "Ada", isHost: true, isYou: false, joinOrder: 0 },
    { memberId: 2, name: "Grace", isHost: false, isYou: true, joinOrder: 1 },
    { memberId: 3, name: "Kim", isHost: false, isYou: false, joinOrder: 2 },
  ],
} as unknown as SessionState;

/** The session's voice, Kim's own volume set at 2, each gain set noted in set. */
function voiceNoting(set: [number, number][]): VoiceInUse {
  return {
    credential: "guest-credential",
    voice: {
      setPartnerGain: (memberId: number, gain: number) => {
        set.push([memberId, gain]);
      },
    },
    snapshot: { status: "off", isHearing: false, partners: [], partnerGains: { 3: 2 } },
    tap: { isWaiting: false, play: () => undefined },
  } as unknown as VoiceInUse;
}

function drawn(voice: VoiceInUse | undefined): Promise<Mounted> {
  return mount(
    withServices(
      <GuestsSessionPanel session={session} fileId={0} voice={voice} leave={null} />,
      servedBy({}),
    ),
  );
}

describe("the session's panel as a guest has it (D768)", () => {
  it("puts the Voices ↔ Film slider in Your sound, which moves the voices and never the film (D768 §1, §2)", async () => {
    mounted = await drawn(voiceNoting([]));
    const slider = mounted.container.querySelector<HTMLInputElement>(
      '.voices-balance input[aria-label="Voices ↔ Film"]',
    );
    expect(slider).not.toBeNull();
    // Voices at the left end: 30 along from it is 0.7 toward the Voices.
    await enter(slider, "30");
    expect(voicesBalance()).toBeCloseTo(0.7);
    expect(filmVolume()).toBe(1);
  });

  it("opens Adjust volume, with Reset, from another person's ⋮, and gives no ⋮ to the guest's own row (D768 §4)", async () => {
    const set: [number, number][] = [];
    mounted = await drawn(voiceNoting(set));
    expect(mounted.container.querySelector('[aria-label="Options for Grace"]')).toBeNull();
    await click(document.querySelector('[role="button"][aria-label="Options for Kim"]'));
    const adjust = document.querySelector('dialog section[aria-label="Adjust volume"]');
    const range = adjust?.querySelector<HTMLInputElement>('input[aria-label="Kim\'s voice"]');
    expect([range?.value, range?.max]).toEqual(["200", "400"]);
    const reset = [...(adjust?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent === "Reset",
    );
    await click(reset);
    expect(set).toEqual([[3, 1]]);
  });

  it("draws no ⋮ and no slider while the session's voice is off", async () => {
    mounted = await drawn(undefined);
    expect(mounted.container.querySelector('[aria-label="Options for Kim"]')).toBeNull();
    expect(mounted.container.querySelector(".voices-balance")).toBeNull();
  });
});
