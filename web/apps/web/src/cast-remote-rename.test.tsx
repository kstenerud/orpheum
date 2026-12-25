// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { ComponentProps, JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "./app.tsx";
import { CasteePlay } from "./play-castee.tsx";
import { IsGuestContext } from "./play-guest.ts";
import { castingRemote, openedMenu, receiverSays, sending } from "./test-castee.tsx";
import {
  bodyField,
  buttonWithText,
  enter,
  click,
  settleAnswers,
  settleUntil,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { onTheGroupsFilm } from "./test-group-guest.tsx";

/** A device of the person's, as GET /me/devices lists it. */
function device(id: number, name: string): Record<string, unknown> {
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
  };
}

/** The person's devices: this phone, and the Fire TV the cast is sent to (device 2). */
const myDevices = {
  "GET /me/devices": [200, { devices: [device(1, "Phone"), device(2, "Fire TV")] }],
  "PUT /me/devices/2": [204, undefined],
} as const;

const entryWords = "Rename this screen…";

/** The receiver's playback as it reports it: ⚙ is drawn once it says how it plays. */
const playback = { delivery: "converted", qualityKbps: 2000, linkKbps: 12_000 };

/** The remote of the cast told as sent, ⚙ open once the receiver says how it plays. */
async function settingsOpened(
  heard: Heard[],
  shown: {
    readonly sent?: Record<string, unknown>;
    readonly remote?: typeof CasteePlay;
    readonly devices?: readonly Record<string, unknown>[];
  } = {},
): Promise<Mounted> {
  const answers =
    shown.devices === undefined
      ? myDevices
      : { ...myDevices, "GET /me/devices": [200, { devices: shown.devices }] as const };
  const drawn = await castingRemote(answers, heard, {
    remote: shown.remote ?? CasteePlay,
    onPlayHere: vi.fn(),
    sent: shown.sent ?? sending,
  });
  await receiverSays(drawn.sockets.session, playback);
  await openedMenu(drawn.mounted.container, "Settings");
  await settleUntil(() => buttonWithText(drawn.mounted.container, "For testers") !== undefined);
  await settleAnswers();
  return drawn.mounted;
}

/** The remote as a guest's page draws it (IsGuestContext). */
function GuestsRemote(props: ComponentProps<typeof CasteePlay>): JSX.Element {
  return (
    <IsGuestContext value>
      <CasteePlay {...props} />
    </IsGuestContext>
  );
}

function dialog(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog[aria-label="Rename this screen"]');
}

const renamesOf = (heard: readonly Heard[]): unknown[] =>
  heard
    .filter((each) => each.methodAndPath === "PUT /me/devices/2")
    .map((each) => bodyField(each, "name"));

// D817 §1: a screen of the person's own is renamed from its cast's ⚙.
describe("Rename this screen on the cast's remote", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
  });

  it("is offered in ⚙ for a screen of the person's own, its name filled in, and Save renames it as Your devices does", async () => {
    const heard: Heard[] = [];
    mounted = await settingsOpened(heard);
    const page = mounted.container;
    await settleUntil(() => buttonWithText(page, entryWords) !== undefined);
    await click(buttonWithText(page, entryWords));
    await settleUntil(() => dialog() !== null);
    const field = dialog()?.querySelector("input");
    expect(field?.value).toBe("Fire TV");
    await enter(field, "  Lounge TV ");
    await submit(dialog()?.querySelector("form"));
    await settleUntil(() => dialog() === null);
    expect(renamesOf(heard)).toEqual(["Lounge TV"]);
  });

  it("is not offered for a Chromecast, which keeps its own name", async () => {
    const heard: Heard[] = [];
    mounted = await settingsOpened(heard, { sent: { ...sending, isGuestReceiver: true } });
    expect(buttonWithText(mounted.container, entryWords)).toBeUndefined();
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(false);
  });

  it("is not offered for a screen not among the person's own devices", async () => {
    const heard: Heard[] = [];
    mounted = await settingsOpened(heard, { devices: [device(1, "Phone")] });
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(true);
    expect(buttonWithText(mounted.container, entryWords)).toBeUndefined();
  });

  it("is not offered on a guest's remote", async () => {
    const heard: Heard[] = [];
    mounted = await settingsOpened(heard, { remote: GuestsRemote });
    expect(buttonWithText(mounted.container, entryWords)).toBeUndefined();
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(false);
  });
});

// D817 §2: D773 §4's question as a cast starts is gone.
describe("a cast taken by a screen of the person's own", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("asks for no name as it starts", async () => {
    const { sockets, heard, mounted } = await onTheGroupsFilm(<App />, {
      ...myDevices,
      "GET /files/5/trickplay": [404, {}],
      "GET /me/casts": [200, { casts: [] }],
      "GET /files/5/up-next": [200, {}],
    });
    await sockets.live.say({
      type: "sending",
      sending: { ...sending, fileId: 5, isAccepted: true, isGuestReceiver: false },
    });
    await settleUntil(() => document.querySelector(".castee-play") !== null);
    await settleAnswers();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(heard.some((each) => each.methodAndPath === "GET /me/devices")).toBe(false);
    mounted.unmount();
  });
});
