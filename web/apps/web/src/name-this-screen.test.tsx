// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { LiveProvider } from "./live.tsx";
import { NameThisScreen } from "./name-this-screen-code.tsx";
import {
  bodyField,
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";

/** A device of the person's, as GET /me/devices lists it. */
function device(id: number, name: string, isNameChosen: boolean): Record<string, unknown> {
  return {
    id,
    name,
    platform: "web",
    addedAtMs: 0,
    lastUsedAtMs: 0,
    isSignedIn: true,
    isByCode: false,
    isThisDevice: id === 1,
    soundOffsetMs: 0,
    isNameChosen,
  };
}

/** The cast this phone sends to device 2, as the live connection says it (D364 §6). */
function sendingToDevice2(change: { isAccepted?: boolean; isGuestReceiver?: boolean } = {}) {
  return {
    castId: 9,
    receiverDeviceId: 2,
    receiverName: "Chrome on Linux",
    fileId: 4,
    itemName: "A film",
    durationMs: 0,
    isAccepted: true,
    isGuestReceiver: false,
    ...change,
  };
}

const dialogHeading = "Name this screen";

// D773 §4, R22: asked once on the sender as a cast is taken by a screen whose name its person never chose.
describe("Name this screen", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** The phone signed in, device 2 listed as isNameChosen says, the cast to it told as sending is. */
  async function castTold(
    heard: Heard[],
    isNameChosen: boolean,
    sending: ReturnType<typeof sendingToDevice2>,
  ): Promise<ReturnType<typeof liveAndSession>> {
    const services = servedBy(
      {
        "GET /me/devices": [
          200,
          { devices: [device(1, "Phone", true), device(2, "Chrome on Linux", isNameChosen)] },
        ],
        "PUT /me/devices/2": [204, undefined],
      },
      heard,
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <NameThisScreen />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.live.say({ type: "sending", sending });
    await settleAnswers();
    return sockets;
  }

  function dialog(): HTMLDialogElement | null {
    return document.querySelector("dialog");
  }

  async function shown(): Promise<HTMLDialogElement> {
    await settleUntil(() => dialog()?.textContent.includes(dialogHeading) === true);
    return dialog()!;
  }

  it("asks, its name filled in, as a cast is taken by a screen whose name its person never chose, and Save names it", async () => {
    const heard: Heard[] = [];
    await castTold(heard, false, sendingToDevice2());
    const asked = await shown();
    const field = asked.querySelector("input");
    expect(field?.value).toBe("Chrome on Linux");
    await enter(field, "  Lounge TV ");
    await submit(asked.querySelector("form"));
    const renames = heard.filter((each) => each.methodAndPath === "PUT /me/devices/2");
    expect(renames.map((each) => bodyField(each, "name"))).toEqual(["Lounge TV"]);
    expect(dialog()?.textContent ?? "").not.toContain(dialogHeading);
  });

  it("keeps the name the screen has at Skip, its person's choice from then, so it is not asked again", async () => {
    const heard: Heard[] = [];
    await castTold(heard, false, sendingToDevice2());
    const asked = await shown();
    await click(buttonWithText(asked, "Skip"));
    const renames = heard.filter((each) => each.methodAndPath === "PUT /me/devices/2");
    expect(renames.map((each) => bodyField(each, "name"))).toEqual(["Chrome on Linux"]);
    expect(dialog()?.textContent ?? "").not.toContain(dialogHeading);
  });

  it("does not ask of a screen whose name its person chose", async () => {
    const heard: Heard[] = [];
    await castTold(heard, true, sendingToDevice2());
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(true);
    expect(dialog()).toBeNull();
  });

  it("does not ask before the screen takes the cast, nor of a Chromecast, which names itself", async () => {
    const heard: Heard[] = [];
    await castTold(heard, false, sendingToDevice2({ isAccepted: false }));
    expect(dialog()).toBeNull();
    mounted?.unmount();
    await castTold(heard, false, sendingToDevice2({ isGuestReceiver: true }));
    expect(dialog()).toBeNull();
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(false);
  });

  it("does not ask on a television, with no keyboard to type a name on", async () => {
    const agent = vi
      .spyOn(Navigator.prototype, "userAgent", "get")
      .mockReturnValue(
        "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0 Safari/537.36",
      );
    try {
      const heard: Heard[] = [];
      await castTold(heard, false, sendingToDevice2());
      expect(dialog()).toBeNull();
      expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(false);
    } finally {
      agent.mockRestore();
    }
  });
});
