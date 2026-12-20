// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// The film's own window (D764): dressed as the page, the slot's nodes moved in, and back in their
// slot as it goes, which it reads as the way back to the tab only where the opener came forward just
// before.

import { afterEach, expect, it, vi } from "vitest";

import {
  BACK_TO_TAB_WITHIN_MS,
  documentPictureInPictureOf,
  openFilmWindow,
  placedInItsSlot,
  type DocumentPictureInPicture,
} from "./film-window.ts";

/** A Document picture-in-picture window: a document of its own, its pagehide, its closes. */
function aWindow(): Window & { closes: number } {
  const shown = Object.assign(new EventTarget(), {
    document: document.implementation.createHTMLDocument(""),
    closes: 0,
    close: () => {
      shown.closes += 1;
    },
  });
  return shown as unknown as Window & { closes: number };
}

const shown = aWindow();
const api: DocumentPictureInPicture = { requestWindow: async () => await Promise.resolve(shown) };

/** A slot in the page holding a video and the caption beside it. */
function aSlot(): { readonly slot: HTMLElement; readonly video: HTMLVideoElement } {
  const slot = document.createElement("div");
  const video = document.createElement("video");
  const caption = document.createElement("div");
  caption.className = "film-player__caption";
  slot.append(video, caption);
  document.body.append(slot);
  return { slot, video };
}

/** The opener's clock, set by the test. */
let clock = 1000;

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
  shown.document.head.replaceChildren();
  shown.document.body.replaceChildren();
  shown.closes = 0;
  vi.restoreAllMocks();
});

function onTheClock(): void {
  vi.spyOn(window.performance, "now").mockImplementation(() => clock);
}

it("is found only where the browser has its requestWindow", () => {
  expect(documentPictureInPictureOf({} as Window)).toBeUndefined();
  expect(documentPictureInPictureOf({ documentPictureInPicture: {} } as unknown as Window)).toBe(
    undefined,
  );
  expect(documentPictureInPictureOf({ documentPictureInPicture: api } as unknown as Window)).toBe(
    api,
  );
});

it("is dressed in the page's stylesheets and its root's attributes, the slot's nodes in a stage", async () => {
  const style = document.createElement("style");
  style.textContent = ".film-player__video { color: red; }";
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "/assets/index.css";
  document.head.append(style, link);
  document.documentElement.setAttribute("data-input", "pointer");
  const { slot, video } = aSlot();
  await openFilmWindow(api, window, { video, slot });
  const page = shown.document;
  expect(page.documentElement.getAttribute("data-input")).toBe("pointer");
  expect(page.head.querySelector("style")?.textContent).toBe(style.textContent);
  expect(page.head.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe(
    "/assets/index.css",
  );
  expect(page.body.className).toBe("film-window");
  const stage = page.body.querySelector(".film-player__stage--window");
  expect([stage?.firstElementChild, stage?.childElementCount, slot.childElementCount]).toEqual([
    video,
    2,
    0,
  ]);
});

it("reads as the way back to the tab where the opener came forward just before it went", async () => {
  onTheClock();
  const { slot, video } = aSlot();
  const opened = await openFilmWindow(api, window, { video, slot });
  clock = 2000;
  window.dispatchEvent(new Event("focus"));
  clock = 2000 + BACK_TO_TAB_WITHIN_MS;
  shown.dispatchEvent(new Event("pagehide"));
  // Back in the slot as it goes, before anything answers it.
  expect([slot.firstElementChild, slot.childElementCount]).toEqual([video, 2]);
  expect(await opened.gone).toBe("toTheTab");
});

it("reads as closed where the opener came forward longer before, or not at all", async () => {
  onTheClock();
  const { slot, video } = aSlot();
  const opened = await openFilmWindow(api, window, { video, slot });
  clock = 2000;
  window.dispatchEvent(new Event("focus"));
  clock = 2001 + BACK_TO_TAB_WITHIN_MS;
  shown.dispatchEvent(new Event("pagehide"));
  expect(await opened.gone).toBe("closed");
  expect(slot.childElementCount).toBe(2);
});

it("takes back only what is still in it, and nothing to a slot gone with its page", async () => {
  const { slot, video } = aSlot();
  const opened = await openFilmWindow(api, window, { video, slot });
  const elsewhere = document.createElement("div");
  document.body.append(elsewhere);
  elsewhere.append(video);
  slot.remove();
  shown.dispatchEvent(new Event("pagehide"));
  expect(await opened.gone).toBe("closed");
  expect([video.parentElement, slot.childElementCount]).toEqual([elsewhere, 0]);
  expect(shown.document.querySelector(".film-player__stage--window")?.childElementCount).toBe(0);
});

it("closed by the page, puts the film back first and closes once", async () => {
  const { slot, video } = aSlot();
  const opened = await openFilmWindow(api, window, { video, slot });
  opened.close();
  expect(slot.firstElementChild).toBe(video);
  opened.close();
  shown.dispatchEvent(new Event("pagehide"));
  expect([shown.closes, await opened.gone]).toEqual([1, "closed"]);
});

it("opened before its film is placed, takes the slot's nodes as the page places it, and gives them back there", async () => {
  const video = document.createElement("video");
  const opened = await openFilmWindow(api, window, { video });
  const stage = shown.document.querySelector(".film-player__stage--window");
  expect(stage?.childElementCount).toBe(0);
  const { slot } = aSlot();
  slot.replaceChildren(video, ...slot.querySelectorAll(".film-player__caption"));
  placedInItsSlot(video, slot);
  expect([stage?.firstElementChild, stage?.childElementCount, slot.childElementCount]).toEqual([
    video,
    2,
    0,
  ]);
  opened.close();
  expect([slot.firstElementChild, slot.childElementCount]).toEqual([video, 2]);
});
