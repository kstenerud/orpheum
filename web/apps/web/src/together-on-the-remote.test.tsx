// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { SessionVoiceContext } from "./session-voice.ts";
import "./i18n.ts";

import type { TogetherVoice, VoiceSnapshot } from "@orpheum/sdk/together-voice";
import type { JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { buttonWithText, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TogetherBehindTheRemote } from "./together-on-the-remote.tsx";
import type { VoiceInUse } from "./use-voice.ts";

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
        <TogetherBehindTheRemote />
      </SessionVoiceContext>
    </section>
  );
}

it("offers the voices' tap on the remote's page where they wait for one, and in no panel (D752 §4)", async () => {
  mounted = await mount(withServices(<Remote voice={voiceNoting([], true)} />, hosting()));
  const tap = buttonWithText(document.body, "Tap to hear everyone's voices");
  expect(tap).toBeDefined();
  expect(tap?.closest(".together-panel")).toBeNull();
});
