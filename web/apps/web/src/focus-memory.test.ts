// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterEach, describe, expect, it } from "vitest";

import {
  asFocusNote,
  createContainerMemory,
  elementOfNote,
  noteOf,
  restoreWhenDrawn,
  watchWhileDrawn,
} from "./focus-memory.ts";

/** A row of two links and two buttons both named Hide, marked as a focus container. */
function row(): HTMLElement {
  const container = document.createElement("ul");
  container.dataset["focusContainer"] = "";
  for (const href of ["/titles/1", "/titles/2"]) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = href;
    container.append(link);
  }
  for (let index = 0; index < 2; index += 1) {
    const button = document.createElement("button");
    button.textContent = "Hide";
    container.append(button);
  }
  document.body.append(container);
  return container;
}

/** Lets a MutationObserver's records be delivered. */
async function observed(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe("focus memory", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("notes a link by its address and anything else by its name and which of the so-named it is", () => {
    const container = row();
    const [, second, , secondHide] = [...container.children] as HTMLElement[];
    if (second === undefined || secondHide === undefined) {
      throw new Error("the row is not drawn");
    }
    expect(noteOf(second, document.body)).toEqual({ href: "/titles/2", ordinal: 0 });
    expect(noteOf(secondHide, document.body)).toEqual({ name: "Hide", ordinal: 1 });
    expect(elementOfNote({ name: "Hide", ordinal: 1 }, document.body)).toBe(secondHide);
    expect(elementOfNote({ href: "/titles/9", ordinal: 0 }, document.body)).toBeUndefined();
  });

  it("reads back only a note it could have written", () => {
    expect(asFocusNote({ href: "/titles/2", ordinal: 0 })).toEqual({
      href: "/titles/2",
      ordinal: 0,
    });
    expect(asFocusNote({ name: "Hide", ordinal: 1 })).toEqual({ name: "Hide", ordinal: 1 });
    expect(asFocusNote({ name: "Hide", ordinal: -1 })).toBeUndefined();
    expect(asFocusNote({ ordinal: 0 })).toBeUndefined();
    expect(asFocusNote("Hide")).toBeUndefined();
    expect(asFocusNote(undefined)).toBeUndefined();
  });

  it("remembers the last element focused in each container around it, while it is still there", () => {
    const outer = document.createElement("main");
    outer.dataset["focusMemory"] = "";
    document.body.append(outer);
    const container = row();
    outer.append(container);
    const memory = createContainerMemory(() => true);
    const second = container.children[1];
    if (second === undefined) {
      throw new Error("the row is not drawn");
    }
    memory.noteFocused(second);
    expect(memory.rememberedIn(container)).toBe(second);
    expect(memory.rememberedIn(outer)).toBe(second);
    second.remove();
    expect(memory.rememberedIn(container)).toBeUndefined();
  });

  it("gives focus to the noted element once the page draws it, as a list read again does", async () => {
    const focused: HTMLElement[] = [];
    const stop = restoreWhenDrawn({ href: "/titles/2", ordinal: 0 }, document.body, (element) => {
      focused.push(element);
    });
    try {
      expect(focused).toEqual([]);
      const container = row();
      await observed();
      expect(focused).toEqual([container.children[1]]);
    } finally {
      stop();
    }
  });

  it("gives focus to the page's own element when the first look found the page left's of the same address", async () => {
    const focused: HTMLElement[] = [];
    const left = row();
    const stop = restoreWhenDrawn({ href: "/titles/2", ordinal: 0 }, document.body, (element) => {
      focused.push(element);
    });
    try {
      expect(focused).toEqual([left.children[1]]);
      left.remove();
      const shown = row();
      await observed();
      expect(focused).toEqual([left.children[1], shown.children[1]]);
    } finally {
      stop();
    }
  });

  it("gives up waiting once the person moves focus anywhere first", async () => {
    const focused: HTMLElement[] = [];
    restoreWhenDrawn({ href: "/titles/2", ordinal: 0 }, document.body, (element) => {
      focused.push(element);
    });
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    elsewhere.focus();
    row();
    await observed();
    expect(focused).toEqual([]);
  });

  // A window given the keyboard back fires focusin again on what had focus all along: Firefox in
  // CI, its test's frame behind another as a page opened, left focus on nothing (2026-11-28).
  it("keeps waiting when a focusin comes on what already had focus, or on the body", async () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const focused: HTMLElement[] = [];
    const stop = restoreWhenDrawn({ href: "/titles/2", ordinal: 0 }, document.body, (element) => {
      focused.push(element);
    });
    try {
      before.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      document.body.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
      const container = row();
      await observed();
      expect(focused).toEqual([container.children[1]]);
    } finally {
      stop();
    }
  });

  // A page's tiles come in many changes a frame, and each look reads every control's box: on a TV's
  // slow CPU a look at each change filled the frames as the page drew.
  it("looks once a frame however many changes the page's tree took in it", async () => {
    let looks = 0;
    const stop = watchWhileDrawn(document.body, () => {
      looks += 1;
      return false;
    });
    try {
      for (let tile = 0; tile < 20; tile += 1) {
        document.body.append(document.createElement("a"));
        await Promise.resolve();
      }
      await observed();
      await observed();
      expect(looks).toBe(3); // as the watch began, in the frame after the changes, and once more
    } finally {
      stop();
    }
  });

  // The top bar's places are drawn inert until the shell's first read (app-shell.tsx): the Home mark
  // the app opens on is in the tree already, and only its inert going away lets it take focus.
  it("looks again when what in the tree is inert changes, with no element added", async () => {
    const bar = document.createElement("nav");
    bar.inert = true;
    const home = document.createElement("a");
    home.href = "/";
    bar.append(home);
    document.body.append(bar);
    const focused: HTMLElement[] = [];
    const stop = watchWhileDrawn(document.body, (give) => {
      if (bar.inert) {
        return false;
      }
      give(home, (element) => {
        focused.push(element);
      });
      return true;
    });
    try {
      await observed();
      expect(focused).toEqual([]);
      bar.inert = false;
      await observed();
      expect(focused).toEqual([home]);
    } finally {
      stop();
    }
  });

  // React holds a page whose part still loads under `display: none !important`, its cards already in
  // the tree, and shows it by removing the style alone: a loaded machine opened Films with focus on
  // nothing (the release's CI run, 2026-12-08).
  it("looks again when an element's own style changes, with no element added", async () => {
    const page = document.createElement("section");
    page.style.setProperty("display", "none", "important");
    const card = document.createElement("a");
    card.href = "/titles/1";
    page.append(card);
    document.body.append(page);
    const focused: HTMLElement[] = [];
    const stop = watchWhileDrawn(document.body, (give) => {
      if (page.style.display === "none") {
        return false;
      }
      give(card, (element) => {
        focused.push(element);
      });
      return true;
    });
    try {
      await observed();
      expect(focused).toEqual([]);
      page.style.removeProperty("display");
      await observed();
      expect(focused).toEqual([card]);
    } finally {
      stop();
    }
  });

  // The first arrow from the Home mark the app opens on, which nothing lies left of, moved focus
  // nowhere, and the page's next look took it to a poster (the gate's Firefox run, 2026-12-08).
  it("stops looking once a key is pressed, where the press moves focus or not", async () => {
    let looks = 0;
    watchWhileDrawn(document.body, () => {
      looks += 1;
      return false;
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    document.body.append(document.createElement("a"));
    await observed();
    await observed();
    expect(looks).toBe(1); // as the watch began, and never after the press
  });

  it("keeps looking through a held key's repeats, the press that opened the page still down", async () => {
    let looks = 0;
    const stop = watchWhileDrawn(document.body, () => {
      looks += 1;
      return false;
    });
    try {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true }),
      );
      document.body.append(document.createElement("a"));
      await observed();
      await observed();
      expect(looks).toBe(3);
    } finally {
      stop();
    }
  });

  // A card in an item drawn only near the view (content-visibility: auto) has no box in the frame
  // it is added in, and nothing changes the tree after: a loaded machine opened Films with focus on
  // nothing (the release's CI run, 2026-12-08).
  it("looks once more in the frame after the one a change is seen in", async () => {
    const card = document.createElement("a");
    card.href = "/titles/1";
    const focused: HTMLElement[] = [];
    let looksSinceAdded = 0;
    const stop = watchWhileDrawn(document.body, (give) => {
      if (!card.isConnected) {
        return false;
      }
      looksSinceAdded += 1;
      if (looksSinceAdded < 2) {
        return false; // the frame the card was added in: no box yet
      }
      give(card, (element) => {
        focused.push(element);
      });
      return true;
    });
    try {
      document.body.append(card);
      await observed();
      await observed();
      expect(focused).toEqual([card]);
    } finally {
      stop();
    }
  });
});
