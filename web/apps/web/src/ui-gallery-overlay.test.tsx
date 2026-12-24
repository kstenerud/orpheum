// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { fire, mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { UiGallery } from "./ui-gallery.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The gallery's full-screen overlay, the player's own (player-overlay.tsx). */
function galleryOverlay(): HTMLElement {
  const overlay = mounted?.container.querySelector<HTMLElement>(
    '.ui-gallery__film .player-overlay[data-shown="full"]',
  );
  if (overlay === null || overlay === undefined) {
    throw new Error("no overlay in the gallery");
  }
  return overlay;
}

/** The names of the pop-up a button of the overlay opens: its entries, as a list box shows them. */
async function popUpOf(name: string): Promise<string[]> {
  const opener = [...galleryOverlay().querySelectorAll('button, [role="button"]')].find(
    (button) => button.getAttribute("aria-label") === name,
  );
  if (opener === undefined) {
    throw new Error(`no button ${name}`);
  }
  const wasOpen = new Set(galleryOverlay().querySelectorAll("dialog[open]"));
  await fire(opener, new MouseEvent("click", { bubbles: true }));
  const opened = [...galleryOverlay().querySelectorAll("dialog[open]")].filter(
    (dialog) => !wasOpen.has(dialog),
  );
  return opened.flatMap((dialog) =>
    [...dialog.querySelectorAll(".list-box li")].map((place) => place.textContent),
  );
}

/**
 * The places an open pop-up's submenu lists once opened from its entry whose text starts with name:
 * the shown places alone, not the entry that holds them (D490).
 */
async function submenuOf(name: string): Promise<string[]> {
  const entry = [...galleryOverlay().querySelectorAll("dialog[open] .list-box li")].find(
    (place) => place.textContent.startsWith(name) && place.querySelector("li") === null,
  );
  if (entry === undefined) {
    throw new Error(`no submenu ${name}`);
  }
  await fire(
    entry.querySelector('[role="button"], button') ?? entry,
    new MouseEvent("click", { bubbles: true }),
  );
  return [...galleryOverlay().querySelectorAll("dialog[open] .list-box li")]
    .filter((place) => !place.hasAttribute("hidden") && place.querySelector("li") === null)
    .map((place) => place.textContent);
}

// The UI review's "the gallery's pop-ups per widget and its real player rows" (the UI revamp's
// first wave, item 10).
it("shows the player's real overlay rows over a film, each of whose menus opens its own pop-up", async () => {
  mounted = await mount(withServices(<UiGallery />));
  const overlay = galleryOverlay();
  expect(overlay.querySelector('input[type="range"].timeline__range')).not.toBeNull();
  const names = [...overlay.querySelectorAll('button, [role="button"]')].map((button) =>
    button.getAttribute("aria-label"),
  );
  // R61: 💬 Audio & subtitles holds the sound tracks and the subtitles, each choice named in it.
  expect(names).toEqual(expect.arrayContaining(["Audio & subtitles", "Settings"]));
  expect((await popUpOf("Audio & subtitles")).join(" | ")).toContain("Sound track: English");
  expect(await submenuOf("Subtitles: Off")).toEqual(["‹Subtitles", "Off", "English", "French"]);
});

it("opens 🔊's sliders in its session: the film's, then the one Voices ↔ Film slider, no person's own (D440 §2, D768 §5)", async () => {
  mounted = await mount(withServices(<UiGallery />));
  await popUpOf("Sound");
  const ranges = [...galleryOverlay().querySelectorAll("dialog[open] input[type=range]")];
  expect(ranges.map((range) => range.getAttribute("aria-label"))).toEqual([
    "Volume",
    "Voices ↔ Film",
  ]);
  expect(galleryOverlay().querySelector("dialog[open] .volume-row__letters")).toBeNull();
});

it("opens What it is for in a pop-up with nothing to press, its default named (the owner, 2026-11-23, revamp question 16; 2026-11-28)", async () => {
  mounted = await mount(withServices(<UiGallery />));
  // The short page's drawing: Advanced settings, drawn beneath it, holds the same setting again (D836).
  const settings = mounted.container.querySelector(
    '[aria-labelledby="gallery-settings"] .ui-gallery__notes',
  );
  const infoButtons = [
    ...(settings?.querySelectorAll(
      '[role="button"][aria-label="What Watched once past (%) is for"]',
    ) ?? []),
  ];
  expect(infoButtons).toHaveLength(1);
  const footOf = async (opener: Element | undefined): Promise<string[]> => {
    if (opener === undefined) {
      throw new Error("no info button");
    }
    await fire(opener, new MouseEvent("click", { bubbles: true }));
    const dialog = settings?.querySelector("dialog[open]");
    const foot = [...(dialog?.querySelectorAll('button, [role="button"]') ?? [])].map((button) =>
      button.textContent.trim(),
    );
    expect(dialog?.textContent).toContain("finishedAfterPercent");
    expect(dialog?.textContent).toContain("The default is 90");
    await fire(opener, new MouseEvent("click", { bubbles: true }));
    return foot;
  };
  // The help button's pop-up, as every ⓘ opens (the owner, 2026-11-28): nothing in it to press.
  expect(await footOf(infoButtons[0])).toEqual([]);
});
