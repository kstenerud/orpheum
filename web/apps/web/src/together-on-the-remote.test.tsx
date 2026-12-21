// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { SessionVoiceContext } from "./session-voice.ts";
import "./i18n.ts";

import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import { act, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { buttonWithText, enter, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TogetherOnTheRemote } from "./together-on-the-remote.tsx";
import type { VoiceInUse } from "./use-voice.ts";
import { setVoicesBalance, voicesBalance, voicesGainAt } from "./voices-balance.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** The session's voice as a test holds it: Dan and Kim heard, each gain set noted in set. */
function voiceNoting(set: [number, number][], isWaiting = false): VoiceInUse {
  const snapshot = {
    status: "off",
    isConnected: true,
    isHearing: true,
    partners: [
      { memberId: 2, name: "Dan", state: "connected" },
      { memberId: 3, name: "Kim", state: "connected" },
    ],
    partnerGains: {},
  } as unknown as VoiceSnapshot;
  const voice = {
    setPartnerGain: (memberId: number, gain: number) => {
      set.push([memberId, gain]);
    },
  } as unknown as TogetherVoice;
  return { credential: "remote-test", voice, snapshot, tap: { isWaiting, play: () => undefined } };
}

/** The session this tab hosts, as the server tells it. */
const hostedSession = {
  sessionId: 3,
  links: [],
  members: [
    { id: 1, name: "Karl", isHost: true, devices: [] },
    { id: 2, name: "Dan", devices: [] },
  ],
};

/** This tab hosting session 3, its details served. */
function hosting(): ReturnType<typeof servedBy> {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
  return servedBy({ "GET /together/3": [200, hostedSession] }, [], "token");
}

function Remote(props: { readonly voice: VoiceInUse | undefined }): JSX.Element {
  return (
    <section className="cast-remote">
      <SessionVoiceContext value={props.voice}>
        <TogetherOnTheRemote />
      </SessionVoiceContext>
    </section>
  );
}

it("shows the one Voices ↔ Film slider on the remote, which sets how loud every voice plays here and no one's own (D440 §5, D768 §5)", async () => {
  const set: [number, number][] = [];
  mounted = await mount(withServices(<Remote voice={voiceNoting(set)} />, hosting()));
  const row = document.querySelector(".cast-remote .volume-row");
  if (row === null) {
    throw new Error("no slider row on the remote");
  }
  const [balance, ...others] = row.querySelectorAll<HTMLInputElement>("input[type=range]");
  if (balance === undefined) {
    throw new Error("no Voices ↔ Film slider");
  }
  expect(others).toEqual([]);
  expect(balance.getAttribute("aria-label")).toBe("Voices ↔ Film");
  expect(row.querySelector('[aria-label="Dan\'s voice"]')).toBeNull();
  // Part of the page, not a pop-up's one control: it takes the browser's focus.
  expect(balance.tabIndex).not.toBe(-1);
  act(() => {
    balance.focus();
  });
  expect(document.activeElement).toBe(balance);
  // Upright, Voices at its top: up toward Voices, to the loudest.
  await enter(balance, "100");
  expect(voicesGainAt(voicesBalance())).toBe(4);
  expect(set).toEqual([]);
  setVoicesBalance(0.5);
});

it("offers the voices' tap on the remote's page where they wait for one, and in no panel (D752 §4)", async () => {
  mounted = await mount(withServices(<Remote voice={voiceNoting([], true)} />, hosting()));
  const tap = buttonWithText(document.body, "Tap to hear everyone's voices");
  expect(tap).toBeDefined();
  expect(tap?.closest(".together-panel")).toBeNull();
});
