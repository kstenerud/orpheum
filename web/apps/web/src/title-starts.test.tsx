// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { TogetherSnapshot } from "@orpheum/sdk";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { sending } from "./test-castee.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  enter,
  fire,
  mount,
  servedBy,
  settleUntil,
  submit,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { TitleStarts } from "./title-starts.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { feedSession } from "./session-store.ts";
import { keepMembership } from "./together-storage.ts";

/** The session a start makes, as POST /together and GET /together/7 answer it. */
const hosted = {
  sessionId: 7,
  links: [],
  members: [{ id: 2, name: "owner", isHost: true, devices: [] }],
  fileId: 0,
};

describe("the starts on a title's page (D722 §7, D740 §1)", () => {
  let mounted: Mounted | undefined;
  let detach: (() => void) | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    detach?.();
    detach = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  /** A title's starts on a page whose live connection has opened, for one who may host or not. */
  async function starts(
    how: { readonly canStart?: boolean; readonly resumeMs?: number } = {},
  ): Promise<ReturnType<typeof fakeTogetherServer>> {
    const server = fakeTogetherServer();
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [] }],
        "GET /me/together": [200, { sessions: [] }],
        "POST /together": [
          201,
          { sessionId: 7, membershipCredential: "host-credential", isNew: true, details: hosted },
        ],
        "GET /together/7": [200, hosted],
        "POST /together/7/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      [],
      "token",
    );
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CanStartTogetherContext value={how.canStart ?? true}>
            <TitleStarts fileId={4} itemId={2} resumeMs={how.resumeMs ?? 0} />
          </CanStartTogetherContext>
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    // What this device casts: nothing, so the picker lists its devices.
    await server.say({ type: "sending" });
    return server;
  }

  /**
   * The row's starts in their order: the Play button's left part by its words, its right part by its
   * name, then the second start by its words.
   */
  const words = (): string[] =>
    [
      ...(mounted?.container.querySelectorAll(
        ":scope > .play-button > a, :scope > .play-button > button, :scope > a",
      ) ?? []),
    ].map((each) => each.getAttribute("aria-label") ?? each.textContent.trim());

  /** The Play button's left part. */
  const play = (): HTMLAnchorElement | null =>
    mounted?.container.querySelector<HTMLAnchorElement>(".play-button > a") ?? null;

  const openDialog = (): HTMLDialogElement | null =>
    document.querySelector<HTMLDialogElement>("dialog[open]");

  /** Opens the picker by the Play button's right part, named as it is while it plays here. */
  async function openThePicker(name = "Play on this device. Change"): Promise<void> {
    await click(buttonNamed(mounted?.container ?? document.body, name));
    await settleUntil(
      () =>
        buttonWithText(openDialog() ?? document.body, "This devicePlays here, in this window✓") !==
        undefined,
    );
  }

  it("offers Play on this device, and nothing else, while nothing is cast or hosted", async () => {
    await starts();
    expect(words()).toEqual(["Play", "Play on this device. Change"]);
    expect(play()?.getAttribute("href")).toBe("/play/4?item=2");
  });

  it("says Resume at the point, with Start over, where its person stopped partway", async () => {
    await starts({ resumeMs: 61_000 });
    expect(words()).toEqual(["Resume at 1:01", "Play on this device. Change", "Start over"]);
  });

  it("says Open remote on Play and the cast's device as where it goes, while a receiver has taken a cast of it", async () => {
    const server = await starts({ resumeMs: 61_000 });
    await server.say({ type: "sending", sending });
    await settleUntil(() => words()[0] !== "Resume at 1:01");
    expect(words()).toEqual(["Open remote", "Play on Fire TV. Change", "Start over"]);
  });

  it("plays its own film on the cast's device, not its remote, saying Play on it, while another film is cast (R31)", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending: { ...sending, fileId: 8 } });
    await settleUntil(() => words()[1] === "Play on Fire TV. Change");
    expect(words()[0]).toBe("Play on Fire TV");
    expect(play()?.getAttribute("href")).toBe("/play/4?item=2");
  });

  it("says Play for everyone, from the start, and Resume at the point beside it, while this tab hosts a session", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts({ resumeMs: 61_000 });
    expect(words()).toEqual([
      "Play for everyone",
      "Play on this device · together. Change",
      "Resume at 1:01",
    ]);
    expect(play()?.getAttribute("href")).toBe("/play/4?item=2&at=0");
  });

  /**
   * The store fed, for the hosted session's membership, a roster of its host, this tab's person, and
   * others, as its connection would say it once they have joined.
   */
  function joined(
    others: readonly { readonly id: number; readonly name: string; readonly device?: string }[],
  ): void {
    const snapshot = {
      status: "connected",
      memberId: 2,
      isHost: true,
      roster: [
        { id: 2, name: "owner", joinOrder: 0, isHost: true, devices: [] },
        ...others.map((other, at) => ({ ...other, joinOrder: at + 1, isHost: false, devices: [] })),
      ],
    } as unknown as TogetherSnapshot;
    act(() => {
      detach = feedSession("host-credential", {
        subscribe: () => () => undefined,
        snapshot: () => snapshot,
      });
    });
  }

  it("names who watches with its person, in the order they joined, once someone has joined the hosted session", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts();
    expect(words()[1]).toBe("Play on this device · together. Change");
    joined([
      { id: 5, name: "Ana" },
      { id: 3, name: "Ben" },
    ]);
    await settleUntil(() => words()[1] !== "Play on this device · together. Change");
    expect(words()).toEqual([
      "Play for everyone",
      "Play on this device · with Ana and Ben. Change",
    ]);
  });

  it("tells a shared name apart by the device each joined on, as every place in a session does", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts();
    joined([
      { id: 3, name: "Ana", device: "Chrome on Android" },
      { id: 4, name: "ana", device: "Safari on iPhone" },
    ]);
    await settleUntil(() => words()[1] !== "Play on this device · together. Change");
    expect(words()[1]).toBe(
      "Play on this device · with Ana (Chrome on Android) and ana (Safari on iPhone). Change",
    );
  });

  it("says Open remote and Start over for everyone while a hosted session is cast", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const server = await starts();
    await server.say({ type: "sending", sending });
    await settleUntil(() => words()[0] === "Open remote");
    expect(words()).toEqual([
      "Open remote",
      "Play on Fire TV · together. Change",
      "Start over for everyone",
    ]);
  });

  it("opens the picker by where Play goes: this device, current, and Watch together, whose dialog takes its place", async () => {
    await starts();
    await openThePicker();
    const together = buttonWithText(
      openDialog() ?? document.body,
      "Watch togetherInvite someone, then play as usual",
    );
    expect(together?.getAttribute("aria-pressed")).toBe("false");
    await click(together);
    // With no session on, Watch Together opens on its invite (D740's slice 5).
    await settleUntil(
      () =>
        openDialog()?.querySelector(".watch-together__invite > h3")?.textContent ===
        "Invite someone to watch with you",
    );
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
  });

  it("offers no Watch together in the picker to one who may not host", async () => {
    await starts({ canStart: false });
    await openThePicker();
    expect(openDialog()?.textContent).not.toContain("Watch together");
  });

  // VQ498 step 2 (the owner, 2026-12-19): while a cast is on, Watch together is not offered.
  it("offers no Watch together while a cast is on, its row nor its picker", async () => {
    const server = await starts();
    await server.say({ type: "sending", sending });
    await settleUntil(() => words()[0] === "Open remote");
    expect(mounted?.container.textContent).not.toContain("Watch together");
    await click(buttonNamed(mounted?.container ?? document.body, "Play on Fire TV. Change"));
    await settleUntil(() => openDialog() !== null);
    expect(openDialog()?.textContent).not.toContain("Watch together");
  });

  /** Closes the dialog open, as Escape does. */
  async function closeTheDialog(): Promise<void> {
    await fire(openDialog(), new Event("cancel", { cancelable: true }));
    await settleUntil(() => openDialog() === null);
  }

  it("closes the picker by this device, every Play still playing here", async () => {
    await starts();
    await openThePicker();
    await click(
      buttonWithText(openDialog() ?? document.body, "This devicePlays here, in this window✓"),
    );
    await settleUntil(() => openDialog() === null);
    expect(words()).toEqual(["Play", "Play on this device. Change"]);
  });

  it("opens its picker, Play on, as a pop-up grown out of the where, and on a phone as a sheet (D740 §1)", async () => {
    await starts();
    await openThePicker();
    expect(openDialog()?.getAttribute("aria-label")).toBe("Play on");
    expect(openDialog()?.classList.contains("modal-dialog--grown")).toBe(true);
    await closeTheDialog();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(max-width: 599px)",
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    mounted?.unmount();
    await starts();
    await openThePicker();
    expect(openDialog()?.getAttribute("aria-label")).toBe("Play on");
    expect(openDialog()?.classList.contains("modal-dialog--grown")).toBe(false);
  });

  it("keeps the picker open over a cast asked of a device, Play saying it once it is taken", async () => {
    const server = await starts();
    await openThePicker();
    await server.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    expect(openDialog()?.getAttribute("aria-label")).toBe("Play on");
    expect(words()[0]).toBe("Play");
    await closeTheDialog();
    await server.say({ type: "sending", sending });
    await settleUntil(() => words()[0] === "Open remote");
    expect(words()).toEqual(["Open remote", "Play on Fire TV. Change"]);
  });

  it("closes Watch Together's dialog by Done on a session started in it, Play saying it is for everyone", async () => {
    await starts();
    await openThePicker();
    await click(
      buttonWithText(
        openDialog() ?? document.body,
        "Watch togetherInvite someone, then play as usual",
      ),
    );
    // With no session on, the invite opens at once, and Make link starts the session (D740's slice 5).
    await settleUntil(() => (openDialog()?.querySelector("form input") ?? null) !== null);
    await enter(openDialog()?.querySelector("form input"), "Grandma");
    await submit(openDialog()?.querySelector("form"));
    await settleUntil(() => words()[0] === "Play for everyone");
    expect(openDialog()?.querySelector(".watch-together__invite > h3")?.textContent).toBe(
      "The link for Grandma",
    );
    // Done closes Watch Together's dialog, the session left on (the owner, 2026-12-17).
    await click(buttonWithText(openDialog() ?? document.body, "Done"));
    expect(openDialog()).toBeNull();
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("host-credential");
    expect(words()).toEqual(["Play for everyone", "Play on this device · together. Change"]);
  });
});
