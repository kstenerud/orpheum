// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { linkLookEveryMs } from "@orpheum/sdk/together-link";
import { act, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mount } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeDevices, membership, voiceServices, welcome } from "./test-voice.ts";
import { useVoice } from "./use-voice.ts";
import { useUnheard } from "./voice-unheard.ts";

/** A person's voice, as a page has it, and whom it cannot hear, by member id. */
function VoiceAndUnheard(): JSX.Element {
  useVoice(membership, undefined);
  const unheard = useUnheard(membership.credential);
  return <output>{[...unheard].join(",")}</output>;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("whom a page's voice cannot hear (D867 §12)", () => {
  it("is read from the voice at each look at the link and kept for the status pop-ups", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const devices = fakeDevices();
    const { services, server } = voiceServices(devices);
    const mounted = await mount(withServices(<VoiceAndUnheard />, services));
    await server.accept();
    // Karl's panel says its voice sends, and its call carries nothing to this device.
    await server.say({
      ...welcome,
      roster: welcome.roster.map((member) => ({
        ...member,
        devices: member.devices.map((device) =>
          device.id === 4 ? { ...device, isSendingVoice: true } : device,
        ),
      })),
    });
    const call = devices.calls[0]!;
    Object.assign(call, { measure: () => Promise.resolve({ packetsReceived: 7, packetsLost: 0 }) });
    act(() => {
      call.setup.events.onState("connected");
    });
    // The first look reads the count it starts from; the second finds it unmoved.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * linkLookEveryMs);
    });
    expect(mounted.container.querySelector("output")?.textContent).toBe("1");
    mounted.unmount();
  });
});
