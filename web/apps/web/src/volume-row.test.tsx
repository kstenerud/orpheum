// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { SessionVoiceContext } from "./session-voice.ts";
import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { act, createRef } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { commandEventName } from "./input-commands.ts";
import type { PlayerSound } from "./playback-target.ts";
import { PlayerMenus } from "./player-menus.tsx";
import { fire, mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { personColourOf } from "./person-chip.tsx";
import { feedSession, noteOthersTalking } from "./session-store.ts";
import type { VoiceInUse } from "./use-voice.ts";
import { SessionTalk } from "./together-voice.tsx";

let mounted: Mounted | undefined;
let detach: (() => void) | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  detach?.();
  detach = undefined;
  noteOthersTalking(voiceCredential, undefined);
});

/**
 * The store fed, for the test's voice's membership, a roster where Kim joined before Dan: their
 * join orders, not their member ids, give their colours (D740 §2).
 */
function rosterHeard(): void {
  const snapshot = {
    status: "connected",
    memberId: 1,
    isHost: true,
    roster: [
      { id: 1, name: "Ann", joinOrder: 0, isHost: true, devices: [] },
      { id: 2, name: "Dan", joinOrder: 4, isHost: false, devices: [] },
      { id: 3, name: "Kim", joinOrder: 1, isHost: false, devices: [] },
    ],
  } as unknown as TogetherSnapshot;
  detach = feedSession(voiceCredential, {
    subscribe: () => () => undefined,
    snapshot: () => snapshot,
  });
}

const voiceCredential = "volume-row-test";

/** A session's voice as a test holds it: two others, Dan and Kim, each gain set noted in set. */
function voiceNoting(set: [number, number][]): VoiceInUse {
  const snapshot = {
    status: "off",
    partners: [
      { memberId: 2, name: "Dan" },
      { memberId: 3, name: "Kim" },
      { memberId: 3, name: "Kim" }, // Kim's second device: one slider for her
    ],
    partnerGains: { 3: 2 },
  } as unknown as VoiceSnapshot;
  const voice = {
    setPartnerGain: (memberId: number, gain: number) => {
      set.push([memberId, gain]);
    },
  } as unknown as TogetherVoice;
  return {
    credential: voiceCredential,
    voice,
    snapshot,
    tap: { isWaiting: false, play: () => undefined },
  };
}

function soundNoting(set: (number | boolean)[]): PlayerSound {
  return {
    volume: 0.4,
    isMuted: false,
    canSetVolume: true,
    setVolume: (volume) => {
      set.push(volume);
    },
    setMuted: (isMuted) => {
      set.push(isMuted);
    },
  };
}

/** A command offered at target, as the input layer offers one; whether something took it. */
function offered(target: Element | null, command: string): boolean {
  const event = new CustomEvent(commandEventName, {
    detail: { command, source: "key" },
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target?.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

/** 🔈 drawn and opened, in voice's session or alone. */
async function openedRow(
  sound: PlayerSound,
  voice: VoiceInUse | undefined,
  told: boolean[] = [],
): Promise<Mounted> {
  const on = await mount(
    withServices(
      <SessionVoiceContext value={voice}>
        <PlayerMenus
          videoRef={createRef()}
          shown={["sound"]}
          sound={sound}
          onOpenChange={(isOpen) => told.push(isOpen)}
        />
      </SessionVoiceContext>,
    ),
  );
  mounted = on;
  const opener = on.container.querySelector("[aria-haspopup][aria-label='Volume']");
  await fire(opener, new MouseEvent("click", { bubbles: true }));
  return on;
}

function sliders(on: Mounted): HTMLElement[] {
  return [...on.container.querySelectorAll<HTMLElement>("dialog [data-volume-slider]")];
}

describe("🔈's row of sliders (D440 §2)", () => {
  it("draws the film's slider alone outside a session", async () => {
    const on = await openedRow(soundNoting([]), undefined);
    expect(sliders(on)).toHaveLength(1);
    expect(on.container.querySelectorAll("dialog input[type=range]")).toHaveLength(1);
    // Alone, nothing to tell it from: no mark (the owner, 2026-11-23).
    expect(on.container.querySelector("dialog .volume-row__film .volume-row__mark")).toBeNull();
  });

  it("marks the film's slider as the film's where the row holds people's too", async () => {
    const on = await openedRow(soundNoting([]), voiceNoting([]));
    const mark = on.container.querySelector("dialog .volume-row__film .volume-row__mark");
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute("title")).toBe("The film's volume");
  });

  it("draws the film's, then one per other person, with their letters and the colour of their join order", async () => {
    const on = await openedRow(soundNoting([]), voiceNoting([]));
    // Heard once mounted: a mount starts the store afresh.
    await act(async () => {
      rosterHeard();
      await Promise.resolve();
    });
    const row = sliders(on);
    expect(row).toHaveLength(3);
    expect(row[0]?.classList.contains("volume-row__film")).toBe(true);
    expect(
      row.slice(1).map((slider) => slider.querySelector(".volume-row__letters")?.textContent),
    ).toEqual(["D", "K"]);
    expect(row.slice(1).map((slider) => slider.dataset["colour"])).toEqual([
      String(personColourOf(4)),
      String(personColourOf(1)),
    ]);
    expect(
      row
        .slice(1)
        .map((slider) => slider.querySelector<HTMLElement>(".person-chip")?.dataset["colour"]),
    ).toEqual([String(personColourOf(4)), String(personColourOf(1))]);
    const kims = row[2]?.querySelector<HTMLInputElement>("input[type=range]");
    expect(kims?.getAttribute("aria-label")).toBe("Kim's voice");
    expect(kims?.tabIndex).toBe(-1);
  });

  it("rings the chip of another this tab hears talking, and only theirs (D742 §1)", async () => {
    const on = await openedRow(soundNoting([]), voiceNoting([]));
    await act(async () => {
      rosterHeard();
      noteOthersTalking(voiceCredential, [3]);
      await Promise.resolve();
    });
    const chips = sliders(on)
      .slice(1)
      .map((slider) => slider.querySelector<HTMLElement>(".person-chip"));
    expect(chips.map((chip) => chip?.hasAttribute("data-talking"))).toEqual([false, true]);
  });

  it("moves along the row at Left and Right, Up and Down stepping the focused slider, closing past its end", async () => {
    const filmSet: (number | boolean)[] = [];
    const gainSet: [number, number][] = [];
    const told: boolean[] = [];
    const on = await openedRow(soundNoting(filmSet), voiceNoting(gainSet), told);
    const mute = on.container.querySelector("dialog :is(button, [role=button])[aria-label='Mute']");
    expect(offered(mute, "up")).toBe(true);
    expect(filmSet).toEqual([0.45]);

    expect(offered(mute, "right")).toBe(true);
    expect(sliders(on)[1]?.hasAttribute("data-focused")).toBe(true);
    expect(sliders(on)[1]?.querySelector(".volume-row__name")?.textContent).toBe("Dan");
    expect(offered(mute, "up")).toBe(true);
    expect(offered(mute, "right")).toBe(true);
    expect(sliders(on)[2]?.querySelector(".volume-row__name")?.textContent).toBe("Kim");
    expect(sliders(on)[1]?.querySelector(".volume-row__name")?.textContent).toBe("");
    expect(offered(mute, "down")).toBe(true);
    // Dan from 1 a step up, Kim from 2 a step down, each a step of the film's over the voice's span.
    expect(gainSet).toEqual([
      [2, 1.2],
      [3, 1.8],
    ]);
    expect(filmSet).toEqual([0.45]);

    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(offered(mute, "right")).toBe(true);
    expect(on.container.querySelector("dialog")).toBeNull();
    expect(told.at(-1)).toBe(false);
  });

  it("closes at Left from the film's slider, as a pop-up of one control does", async () => {
    const on = await openedRow(soundNoting([]), voiceNoting([]));
    const mute = on.container.querySelector("dialog :is(button, [role=button])[aria-label='Mute']");
    expect(offered(mute, "left")).toBe(true);
    expect(on.container.querySelector("dialog")).toBeNull();
  });

  it("shows the phone's buttons' word in the film's slider's place where the page cannot set it", async () => {
    const sound = { ...soundNoting([]), canSetVolume: false };
    const on = await openedRow(sound, voiceNoting([]));
    expect(sliders(on)[0]?.querySelector(".film-volume__buttons")).not.toBeNull();
    expect(sliders(on)[1]?.querySelector("input[type=range]")).not.toBeNull();
  });
});

describe("Talk among the overlay's buttons (D440 §3)", () => {
  async function drawnTalk(voice: VoiceInUse | undefined): Promise<Mounted> {
    mounted = await mount(
      withServices(
        <SessionVoiceContext value={voice}>
          <PlayerMenus videoRef={createRef()} shown={[]} onOpenChange={() => undefined} />
        </SessionVoiceContext>,
      ),
    );
    return mounted;
  }

  function withMicrophone(isListed: boolean): () => void {
    const kind = isListed ? "audioinput" : "audiooutput";
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { enumerateDevices: () => Promise.resolve([{ kind }]) },
    });
    return () => {
      Reflect.deleteProperty(navigator, "mediaDevices");
    };
  }

  it("shows in a session on a device with a microphone", async () => {
    const restore = withMicrophone(true);
    try {
      const on = await drawnTalk(voiceNoting([]));
      await act(async () => {
        await Promise.resolve();
      });
      expect(on.container.querySelector(".together-voice__talk--over-video")).not.toBeNull();
    } finally {
      restore();
    }
  });

  // D740 board 22: the film's group opens with Talk, then 🔈 with the film and each voice.
  it("stands first in the film's group, before 🔈", async () => {
    const restore = withMicrophone(true);
    try {
      mounted = await mount(
        withServices(
          <SessionVoiceContext value={voiceNoting([])}>
            <PlayerMenus
              videoRef={createRef()}
              shown={["sound"]}
              sound={soundNoting([])}
              onOpenChange={() => undefined}
            />
          </SessionVoiceContext>,
        ),
      );
      await act(async () => {
        await Promise.resolve();
      });
      const talk = mounted.container.querySelector(".together-voice__talk--over-video");
      const volume = mounted.container.querySelector('[aria-label="Volume"]');
      expect(talk).not.toBeNull();
      expect(volume).not.toBeNull();
      expect(
        talk === null || volume === null
          ? 0
          : talk.compareDocumentPosition(volume) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
    } finally {
      restore();
    }
  });

  // The owner, 2026-12-20: in the now-playing bar the circle is too big; the icon alone, an outline
  // radiating from it while talking (together-voice.css).
  it("is a bare icon in the now-playing bar, not the round button", async () => {
    const restore = withMicrophone(true);
    try {
      mounted = await mount(
        withServices(
          <SessionVoiceContext value={voiceNoting([])}>
            <SessionTalk isOverVideo={false} isBare />
          </SessionVoiceContext>,
        ),
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(mounted.container.querySelector(".together-voice__talk--bare")).not.toBeNull();
    } finally {
      restore();
    }
  });

  // The owner, 2026-12-20: radiating in the microphone's shape, "a gradient falling off", not a circle.
  it("radiates a glow in the microphone's shape from the bar's bare icon while talking, and none while not", async () => {
    const restore = withMicrophone(true);
    try {
      const talking = (status: string): VoiceInUse => {
        const voice = voiceNoting([]);
        const snapshot = { ...voice.snapshot, status } as unknown as VoiceSnapshot;
        return { ...voice, snapshot };
      };
      mounted = await mount(
        withServices(
          <SessionVoiceContext value={talking("on")}>
            <SessionTalk isOverVideo={false} isBare />
          </SessionVoiceContext>,
        ),
      );
      await act(async () => {
        await Promise.resolve();
      });
      const echo = mounted.container.querySelector(
        ".together-voice__talk--bare .together-voice__echo",
      );
      expect(echo?.querySelector("svg")).not.toBeNull();
      mounted.unmount();
      mounted = await mount(
        withServices(
          <SessionVoiceContext value={talking("off")}>
            <SessionTalk isOverVideo={false} isBare />
          </SessionVoiceContext>,
        ),
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(mounted.container.querySelector(".together-voice__talk--bare")).not.toBeNull();
      expect(mounted.container.querySelector(".together-voice__echo")).toBeNull();
    } finally {
      restore();
    }
  });

  it("does not show without a microphone, nor outside a session", async () => {
    const restore = withMicrophone(false);
    try {
      let on = await drawnTalk(voiceNoting([]));
      await act(async () => {
        await Promise.resolve();
      });
      expect(on.container.querySelector(".together-voice__talk")).toBeNull();
      on.unmount();
      on = await drawnTalk(undefined);
      expect(on.container.querySelector(".together-voice__talk")).toBeNull();
    } finally {
      restore();
    }
  });
});
