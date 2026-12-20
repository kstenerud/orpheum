// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { i18n } from "./i18n.ts";

import { act, createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { soundOffsetKeptAfterMs } from "./device-sound-offset-keeping.ts";
import { forgetSoundOffsetSetInThisTab, SoundOffsetControl } from "./sound-delay.tsx";
import { deviceTimingText } from "./sound-offset-input.tsx";
import { newSoundPanel, SoundPanelContext } from "./sound-panel.ts";
import {
  buttonNamed,
  enter,
  fire,
  mount,
  refusal,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  forgetSoundOffsetSetInThisTab();
  vi.useRealTimers();
});

/**
 * The test's clock from now on: no time passes but as the test advances it, so however slow the
 * machine, a press is never kept before the test lets the wait after it pass.
 */
function holdTheClock(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}

/** Presses the control's button named name, its number input's arrow, on the test's held clock. */
function press(name: string): void {
  const button = mounted === undefined ? undefined : buttonNamed(mounted.container, name);
  if (button === undefined) {
    throw new Error(`no button ${name}`);
  }
  act(() => {
    button.click();
  });
}

/** Lets byMs pass on the held clock, and what it sends be answered. */
async function letPass(byMs: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(byMs);
  });
}

describe("this device's sound timing (the owner's TCL TV, 2026-10-24)", () => {
  it("starts as the playback gives it, and keeps each step pressed on the device", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] }, heard);
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={550} />, services),
    );
    holdTheClock();
    expect(mounted.container.textContent).toContain("Sound on this device: 550 ms later");
    press("Sound 50 ms later");
    expect(mounted.container.textContent).toContain("Sound on this device: 600 ms later");
    await letPass(soundOffsetKeptAfterMs);
    expect(heard).toEqual([{ methodAndPath: "PUT /me/devices/5", body: { soundOffsetMs: 600 } }]);
  });

  it("keeps a number typed into its field on the device, held at the longest the player plays (the owner, 2026-11-22)", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] }, heard);
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={0} />, services),
    );
    const field = mounted.container.querySelector("input");
    expect(field?.getAttribute("aria-label")).toBe(
      "Sound on this device, in ms: more is later, less is earlier",
    );
    await enter(field, "-1200");
    holdTheClock();
    act(() => {
      field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(mounted.container.textContent).toContain("Sound on this device: 1200 ms earlier");
    await letPass(soundOffsetKeptAfterMs);
    expect(heard).toEqual([{ methodAndPath: "PUT /me/devices/5", body: { soundOffsetMs: -1200 } }]);
    act(() => {
      Reflect.set(HTMLInputElement.prototype, "value", "9000", field);
      field?.dispatchEvent(new Event("input", { bubbles: true }));
      field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(mounted.container.textContent).toContain("Sound on this device: 2000 ms later");
  });

  it("keeps a run of presses as one write, of where it ended (the audit of 2026-10-25, W9)", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] }, heard);
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={0} />, services),
    );
    holdTheClock();
    press("Sound 50 ms later");
    press("Sound 50 ms later");
    press("Sound 50 ms later");
    await letPass(soundOffsetKeptAfterMs - 1);
    // A press within the wait starts it again.
    press("Sound 50 ms earlier");
    await letPass(soundOffsetKeptAfterMs - 1);
    expect(heard).toEqual([]);
    await letPass(1);
    expect(heard).toEqual([{ methodAndPath: "PUT /me/devices/5", body: { soundOffsetMs: 100 } }]);
  });

  it("keeps a press still waiting as the control goes", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] }, heard);
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={0} />, services),
    );
    holdTheClock();
    press("Sound 50 ms earlier");
    mounted.unmount();
    mounted = undefined;
    // No time passes: the wait after the press never ends, and the press is kept all the same.
    await letPass(0);
    expect(heard).toEqual([{ methodAndPath: "PUT /me/devices/5", body: { soundOffsetMs: -50 } }]);
  });

  it("says, and reports, a timing the device could not keep", async () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const services = servedBy({
      "PUT /me/devices/5": [refusal(503, "migrating"), [204, undefined]],
    });
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={0} />, services),
    );
    holdTheClock();
    press("Sound 50 ms later");
    await letPass(soundOffsetKeptAfterMs);
    expect(mounted.container.textContent).toContain("This device could not keep its sound timing");
    expect(reported).toHaveBeenCalled();
    // The next press kept, it no longer says so.
    press("Sound 50 ms later");
    await letPass(soundOffsetKeptAfterMs);
    expect(mounted.container.textContent).not.toContain("could not keep");
  });

  it("starts at what this tab last set, which a playback asked for earlier did not hear of (2026-10-24)", async () => {
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] });
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={50} />, services),
    );
    const less = buttonNamed(mounted.container, "Sound 50 ms earlier");
    await fire(less ?? null, new MouseEvent("click", { bubbles: true }));
    mounted.unmount();
    // The next film's decision was asked for before the change, and still says 50.
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={createRef()} initialMs={50} />, services),
    );
    expect(mounted.container.textContent).toContain(
      "Sound on this device: in step with the picture",
    );
  });

  it("goes earlier as well as later, and says a film playing its own file cannot play its sound earlier", async () => {
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] });
    services.session.signIn("token", { deviceId: 5 });
    const videoRef = createRef<HTMLVideoElement>();
    (videoRef as { current: HTMLVideoElement | null }).current = document.createElement("video");
    mounted = await mount(
      withInputLayer(<SoundOffsetControl videoRef={videoRef} initialMs={0} />, services),
    );
    const earlier = buttonNamed(mounted.container, "Sound 50 ms earlier");
    await fire(earlier ?? null, new MouseEvent("click", { bubbles: true }));
    expect(mounted.container.textContent).toContain("Sound on this device: 50 ms earlier");
    // No chunked playback plays this video: its sound cannot be moved earlier, and the page says so.
    expect(mounted.container.textContent).toContain("whose sound cannot be played earlier here");
  });

  it("shows and applies the one value in every control drawn, the hidden one and the ⁝ menu's (D407 §8)", async () => {
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] });
    services.session.signIn("token", { deviceId: 5 });
    mounted = await mount(
      withInputLayer(
        <>
          <SoundOffsetControl videoRef={createRef()} initialMs={0} />
          <SoundOffsetControl videoRef={createRef()} initialMs={0} />
        </>,
        services,
      ),
    );
    holdTheClock();
    const [first] = mounted.container.querySelectorAll<HTMLElement>(":is(button, [role=button])");
    act(() => {
      first?.click();
    });
    const shown = [...mounted.container.querySelectorAll(".play__sound-delay output")].map(
      (each) => each.textContent,
    );
    expect(shown).toEqual([
      "Sound on this device: 50 ms earlier",
      "Sound on this device: 50 ms earlier",
    ]);
    await letPass(soundOffsetKeptAfterMs);
  });

  it("is offered to a Watch Together viewer with no device, kept by its tab alone", async () => {
    // The owner, 2026-11-06: "Put a control in watch together ... so that I can adjust the sound
    // timing": a guest's tab has no device of its own to keep it on.
    const heard: Heard[] = [];
    mounted = await mount(
      withInputLayer(
        <SoundOffsetControl videoRef={createRef()} initialMs={0} />,
        servedBy({}, heard),
      ),
    );
    holdTheClock();
    expect(mounted.container.textContent).toContain("Sound on this device: in step");
    press("Sound 50 ms earlier");
    expect(mounted.container.textContent).toContain("Sound on this device: 50 ms earlier");
    await letPass(soundOffsetKeptAfterMs);
    expect(heard).toEqual([]);
  });

  it("tells a cast's remote how it stands, and moves as the remote chooses, kept on the device (the owner, 2026-11-06)", async () => {
    // "Put a control in ... cast so that I can adjust the sound timing", from the phone that casts.
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /me/devices/5": [204, undefined] }, heard);
    services.session.signIn("token", { deviceId: 5 });
    const panel = newSoundPanel();
    mounted = await mount(
      withInputLayer(
        <SoundPanelContext value={panel}>
          <SoundOffsetControl videoRef={createRef()} initialMs={0} />
          <SoundOffsetControl videoRef={createRef()} initialMs={0} isInAList />
        </SoundPanelContext>,
        services,
      ),
    );
    holdTheClock();
    expect(panel.read()?.soundOffsetMs).toBe(0);
    act(() => {
      panel.choose({ kind: "soundOffset", ms: -200 });
    });
    expect(panel.read()?.soundOffsetMs).toBe(-200);
    const shown = [...mounted.container.querySelectorAll("output")].map((each) => each.textContent);
    expect(shown).toEqual([
      "Sound on this device: 200 ms earlier",
      "Sound plays 200 ms earlier on this device",
    ]);
    await letPass(soundOffsetKeptAfterMs);
    expect(heard).toEqual([{ methodAndPath: "PUT /me/devices/5", body: { soundOffsetMs: -200 } }]);
  });

  it("says a device's timing in step at 0, on this device or on that device, not as 0 ms earlier", () => {
    const t = i18n.t.bind(i18n);
    expect(deviceTimingText(t, 0, "thisDevice")).toBe(
      "Sound plays in step with the picture on this device",
    );
    expect(deviceTimingText(t, 0, "thatDevice")).toBe(
      "Sound plays in step with the picture on that device",
    );
    expect(deviceTimingText(t, -150, "thatDevice")).toBe(
      "Sound plays 150 ms earlier on that device",
    );
    expect(deviceTimingText(t, 150, "thisDevice")).toBe("Sound plays 150 ms later on this device");
  });
});
