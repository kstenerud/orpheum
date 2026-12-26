// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// The bar of a Watch Together guest, signed in or by link (D766, D787 §6; P17, P18).

import "./i18n.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { act, useMemo, type JSX, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { NowPlayingPlace } from "./now-playing.tsx";
import { LinkGuestContext } from "./play-guest.ts";
import { resumes } from "./router.ts";
import { isSessionPanelOpen } from "./session-panel-open.ts";
import { buttonNamed, buttonWithText, click, settleUntil, type Mounted } from "./test-dom.tsx";
import {
  asked,
  barIn,
  guestsWelcome,
  namedFilm,
  placeBar,
  type PlacedBar,
} from "./test-now-playing.tsx";
import { keepMembership } from "./together-storage.ts";
import { useKeptVideo } from "./together-tap.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

/** The bar of guest 3 in session 8, kept by this browser, welcomed as welcome says. */
async function asAGuest(
  answers: Parameters<typeof placeBar>[1] = {},
  welcome: Record<string, unknown> = guestsWelcome,
): Promise<PlacedBar> {
  keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
  const placed = await placeBar(theBar, answers);
  mounted = placed.mounted;
  await placed.sockets.session.accept();
  await placed.sockets.session.say(welcome);
  await settleUntil(() => wayBack() !== null);
  return placed;
}

/**
 * The bar of a guest by link in session 8, inside the page that holds them (GuestsWayIn), whose end
 * goes to onOver; welcomed.
 */
async function asALinkGuest(
  onOver: (reason: TogetherEndReason) => void,
  answers: Parameters<typeof placeBar>[1] = {},
): Promise<PlacedBar> {
  function LinkGuestsPage(props: { readonly children: ReactNode }): JSX.Element {
    const kept = useKeptVideo();
    const linkGuest = useMemo(
      () => ({ kept, hasJoinedHere: false, onOver, actionSeqAsCame: (seq: number) => seq }),
      [kept],
    );
    return <LinkGuestContext value={linkGuest}>{props.children}</LinkGuestContext>;
  }
  keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
  const placed = await placeBar(<LinkGuestsPage>{theBar}</LinkGuestsPage>, answers);
  mounted = placed.mounted;
  await placed.sockets.session.accept();
  await placed.sockets.session.say(guestsWelcome);
  await settleUntil(() => wayBack() !== null);
  return placed;
}

/** The bar as the frame draws it on a rail, no film of this device in it. */
const theBar = (
  <>
    <CastsKeptOnEveryPage />
    <NowPlayingPlace form="rail" hasFilm={false} />
  </>
);

const within = (): HTMLElement => barIn(mounted);

/**
 * The film row's ‹, a guest's way back wherever they are: they are held on the Play page of the
 * group's film, and have no × (P16, D787 §7).
 */
const wayBack = (): HTMLElement | null => within().querySelector(".now-playing__film-row button");

/** What the bar's one pill says (D766 §3). */
const pill = (): HTMLElement | null =>
  within().querySelector<HTMLElement>('.session-chip[aria-label^="Playing and watching: "]');

/** The dialog open on the page, failing where none is. */
async function openDialog(): Promise<HTMLDialogElement> {
  await settleUntil(() => document.querySelector("dialog[open]") !== null);
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
  if (dialog === null) {
    throw new Error("no dialog opened");
  }
  return dialog;
}

/** Takes the page to the Play page of the group's film, file 4, and presses the bar's ‹. */
async function pressTheWayBack(placed: PlacedBar): Promise<HTMLDialogElement> {
  act(() => {
    placed.services.navigation.go({ screen: "play", fileId: 4, start: resumes });
  });
  await settleUntil(() => wayBack() !== null);
  expect(within().querySelector(".now-playing__film-row a")).toBeNull();
  await click(wayBack() ?? undefined);
  return await openDialog();
}

describe("a Watch Together guest's bar (D766)", () => {
  it("opens the session sheet by a guest's pill, on a role that may not host: Leave, and no Invite", async () => {
    const { sockets } = await asAGuest();
    // A group that names no film, as a server's that cannot read it.
    expect(within().querySelector(".player-back__title")?.textContent).toBe("A film");
    expect(pill()?.getAttribute("aria-label")).toBe(
      "Playing and watching: On This device · Together",
    );
    await click(pill() ?? undefined);
    const panel = await openDialog();
    expect(panel.getAttribute("aria-label")).toBe("Playing on and watching with");
    // The panel's own hold on the session, welcomed as the bar's was.
    await sockets.session.accept();
    await sockets.session.say(guestsWelcome);
    expect(buttonWithText(panel, "Invite someone")).toBeUndefined();
    expect(buttonWithText(panel, "Leave")).toBeDefined();
    expect(isSessionPanelOpen()).toBe(true);
  });

  // The revamp's final measurement (2026-12-20): a guest by link, who reads no title, saw "A film"
  // and no poster.
  it("names a guest's film and shows its poster as the group names them, reading no title (D762)", async () => {
    const poster = "a1".repeat(32);
    const { heard } = await asAGuest(
      {},
      { ...guestsWelcome, group: { ...namedFilm, itemId: 2, posterSha256: poster } },
    );
    expect(within().querySelector(".player-back__title")?.textContent).toBe("Metropolis");
    expect(within().querySelector("img")?.getAttribute("src")).toContain(poster);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /items/2");
  });

  // The owner, 2026-12-26: a film with no poster showed the No poster card with nothing in it.
  it("shows a guest's film with no poster by the still the group names, in the No poster card, as Home does", async () => {
    const still = "b2".repeat(32);
    await asAGuest(
      {},
      { ...guestsWelcome, group: { ...namedFilm, itemId: 2, stillSha256: still } },
    );
    await settleUntil(() => within().querySelector(".poster--with-still .poster__still") !== null);
    expect(
      within().querySelector(".poster--with-still .poster__still")?.getAttribute("src"),
    ).toContain(still);
  });

  it("has no × on a guest's bar, off the Play page or on it, nor a link elsewhere: their ‹ alone leaves, asked first (P16, D787 §7)", async () => {
    const placed = await asAGuest({ "POST /together/leave": [204, null] });
    expect(buttonNamed(within(), "Close")).toBeUndefined();
    expect(within().querySelector(".now-playing__open")).toBeNull();
    act(() => {
      placed.services.navigation.go({ screen: "play", fileId: 4, start: resumes });
    });
    await settleUntil(() => wayBack() !== null);
    expect(buttonNamed(within(), "Close")).toBeUndefined();
    expect(asked(placed.heard, "POST /together/leave")).toBe(false);
  });

  it("asks a guest before their ‹ on the Play page leaves, and leaves only by the question's Leave, as the pop-up's does (P17, P18)", async () => {
    const placed = await asAGuest({ "POST /together/leave": [204, null] });
    const question = await pressTheWayBack(placed);
    expect(question.textContent).toContain("Leave Watch Together?");
    expect(asked(placed.heard, "POST /together/leave")).toBe(false);
    await click(buttonWithText(question, "Leave"));
    await settleUntil(() => asked(placed.heard, "POST /together/leave"));
    expect(asked(placed.heard, "DELETE /together/8")).toBe(false);
    await settleUntil(() => window.localStorage.getItem("orpheum.together.viewer") === null);
  });

  it("ends a guest by link's session by their ‹ where their page's Leave ends it, only by the question's Leave (P17, P18)", async () => {
    const onOver = vi.fn<(reason: TogetherEndReason) => void>();
    const placed = await asALinkGuest(onOver, { "POST /together/leave": [204, null] });
    const question = await pressTheWayBack(placed);
    expect(onOver).not.toHaveBeenCalled();
    expect(asked(placed.heard, "POST /together/leave")).toBe(false);
    await click(buttonWithText(question, "Leave"));
    await settleUntil(() => onOver.mock.calls.length > 0);
    expect(onOver).toHaveBeenCalledWith("left");
    expect(asked(placed.heard, "POST /together/leave")).toBe(true);
  });

  // D818 §1: a guest by link's page whose own connection was not open as the session ended kept its
  // membership, and asked for its poster, refused, for hours; the bar's connection heard the end and
  // acted on it only for a signed-in guest.
  it("ends a guest by link's page as the bar's own connection hears the session end, to the page saying it ended (D774 §4, D818 §1)", async () => {
    const onOver = vi.fn<(reason: TogetherEndReason) => void>();
    const placed = await asALinkGuest(onOver);
    expect(onOver).not.toHaveBeenCalled();
    await placed.sockets.session.say({ type: "ended", reason: "hostEnded" });
    await settleUntil(() => onOver.mock.calls.length > 0);
    expect(onOver).toHaveBeenCalledWith("hostEnded");
  });
});
