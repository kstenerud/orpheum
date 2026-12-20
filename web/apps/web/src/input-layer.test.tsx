// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, useLayoutEffect, useState, useSyncExternalStore, type JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EndOfList } from "./end-of-list.tsx";
import { arrivalMark, arrivalOnceDrawn } from "./focus-navigation.ts";
import { commandEventName } from "./input-commands.ts";
import { useBackTarget, useCommands, useMediaSeeks } from "./input-told.ts";
import { Link } from "./link.tsx";
import { StatusNote } from "./status-note.tsx";
import type { Route } from "./router.ts";
import { useRoute } from "./services.ts";
import { mount, settleUntil, type Mounted, keyEvent } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";

/** Tells the input layer where the page's Back goes up to, as a page with an Up does (play-up.tsx). */
function BackUpTo(props: { readonly up: Route }): null {
  useBackTarget(props.up);
  return null;
}

/** Two screens: a list of two films, and a film's page with its own Back up to the list. */
function TwoScreens(): JSX.Element {
  const route = useRoute();
  if (route.screen === "title") {
    return (
      <main>
        <BackUpTo up={{ screen: "browse", library: 1 }} />
        <p>{`film ${String(route.itemId)}`}</p>
      </main>
    );
  }
  return (
    <main>
      <Link to={{ screen: "title", itemId: 1 }}>Metropolis</Link>
      <Link to={{ screen: "title", itemId: 2 }}>Nosferatu</Link>
    </main>
  );
}

/** What the list of Attention draws: whether its line is there, and whether it still loads. */
const attentionShown = {
  isLineThere: true,
  isLoading: false,
  listeners: new Set<() => void>(),
  set(change: { readonly isLineThere?: boolean; readonly isLoading?: boolean }): void {
    act(() => {
      this.isLineThere = change.isLineThere ?? this.isLineThere;
      this.isLoading = change.isLoading ?? this.isLoading;
      for (const listener of this.listeners) {
        listener();
      }
    });
  },
};

/** Draws again whenever attentionShown changes. */
function useAttentionShown(): string {
  return useSyncExternalStore(
    (listener) => {
      attentionShown.listeners.add(listener);
      return () => attentionShown.listeners.delete(listener);
    },
    () => `${String(attentionShown.isLineThere)} ${String(attentionShown.isLoading)}`,
  );
}

/**
 * A page of lines, as Needs attention is: its arrival first, a line that a visit to the film it
 * leads to can take away, and a loading note while it reads; and a film's page with its own Back.
 */
function AttentionScreens(): JSX.Element {
  const route = useRoute();
  useAttentionShown();
  if (route.screen === "title") {
    return (
      <main>
        <BackUpTo up={{ screen: "browse", library: 1 }} />
      </main>
    );
  }
  return (
    <main>
      <div {...arrivalMark}>
        <Link to={{ screen: "jobs" }}>Jobs</Link>
      </div>
      {attentionShown.isLoading ? <StatusNote told={{ kind: "loading", text: "Loading" }} /> : null}
      {attentionShown.isLineThere && !attentionShown.isLoading ? (
        <Link to={{ screen: "title", itemId: 1 }}>3 files failed</Link>
      ) : null}
    </main>
  );
}

/** Lets frames pass, each a look of a watch on the page as it draws. */
async function framesPass(count: number): Promise<void> {
  for (let frame = 0; frame < count; frame += 1) {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
  }
}

/** Presses key on what has focus, as a remote's press reaches the page. */
function press(key: string, keyCode = 0): KeyboardEvent {
  const event = keyEvent("keydown", { key, keyCode, bubbles: true, cancelable: true });
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(event);
  });
  return event;
}

describe("the input layer in the app", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    vi.restoreAllMocks();
    mounted?.unmount();
    mounted = undefined;
  });

  it("gives focus back to the link a page was left by when Back returns to it", async () => {
    const services = testServices("token", "/browse?library=1");
    mounted = await mount(withInputLayer(<TwoScreens />, services));
    const nosferatu = [...mounted.container.querySelectorAll("a")].find(
      (link) => link.textContent === "Nosferatu",
    );
    act(() => {
      nosferatu?.focus();
      nosferatu?.click();
    });
    expect(mounted.container.textContent).toContain("film 2");
    expect(press("Escape", 27).defaultPrevented).toBe(true);
    await settleUntil(() => document.activeElement?.textContent === "Nosferatu");
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
  });

  // The owner, 2026-11-30: Needs attention's line of files that failed is gone once the list it
  // leads to is looked at, and Back to the page left focus on nothing.
  it("gives focus to the page's arrival when Back returns to a page that no longer draws what had it", async () => {
    attentionShown.set({ isLineThere: true, isLoading: false });
    const services = testServices("token", "/browse?library=1");
    mounted = await mount(withInputLayer(<AttentionScreens />, services));
    const line = [...mounted.container.querySelectorAll("a")].find(
      (link) => link.textContent === "3 files failed",
    );
    act(() => {
      line?.focus();
      line?.click();
    });
    expect(services.navigation.route()).toEqual({ screen: "title", itemId: 1 });
    attentionShown.set({ isLineThere: false });
    press("Escape", 27);
    await settleUntil(() => document.activeElement?.textContent === "Jobs");
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
  });

  it("waits for the page to draw what it will before giving its arrival what had focus's place", async () => {
    attentionShown.set({ isLineThere: true, isLoading: false });
    const services = testServices("token", "/browse?library=1");
    mounted = await mount(withInputLayer(<AttentionScreens />, services));
    const line = [...mounted.container.querySelectorAll("a")].find(
      (link) => link.textContent === "3 files failed",
    );
    act(() => {
      line?.focus();
      line?.click();
    });
    attentionShown.set({ isLoading: true });
    press("Escape", 27);
    // Its arrival is drawn, but the page still reads: the line may yet come, and focus waits for it.
    await framesPass(4);
    expect(mounted.container.textContent).toContain("Jobs");
    expect(document.activeElement).toBe(document.body);
    attentionShown.set({ isLoading: false });
    await settleUntil(() => document.activeElement?.textContent === "3 files failed");
  });

  // The owner's Fire TV, 2026-10-29: a series chosen far down the Series list opened scrolled to
  // its last episodes, the window keeping the list's scroll.
  it("opens a page a link leads to at its top, leaving the scroll to Back and to a view's replace", async () => {
    const scrolledTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const services = testServices("token", "/browse?library=1");
    mounted = await mount(withInputLayer(<TwoScreens />, services));
    const nosferatu = [...mounted.container.querySelectorAll("a")].find(
      (link) => link.textContent === "Nosferatu",
    );
    act(() => {
      nosferatu?.focus();
      nosferatu?.click();
    });
    expect(mounted.container.textContent).toContain("film 2");
    expect(scrolledTo).toHaveBeenCalledTimes(1);
    expect(scrolledTo).toHaveBeenCalledWith({ top: 0, left: 0 });
    act(() => {
      services.navigation.replace({ screen: "title", itemId: 3 });
    });
    press("Escape", 27);
    await settleUntil(() => document.activeElement?.textContent === "Nosferatu");
    expect(scrolledTo).toHaveBeenCalledTimes(1);
  });

  it("goes up where the page's own Back does, from a page opened from outside the app", async () => {
    const services = testServices("token", "/titles/5");
    mounted = await mount(withInputLayer(<TwoScreens />, services));
    expect(mounted.container.textContent).toContain("film 5");
    press("Unidentified", 461);
    await settleUntil(() => mounted?.container.textContent.includes("Nosferatu") === true);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    // Up from the list, with nowhere before it, goes nowhere and leaves the key to the browser.
    expect(press("Escape", 27).defaultPrevented).toBe(false);
  });

  // The owner's Fire TV, 2026-11-28: a film opened from Home, then its "‹ Films", showed the list
  // with focus on nothing, the list never having been left by a link to give focus back to.
  it("starts focus on the tile of the film just left where its Up opens the list in its place", async () => {
    const scrolledTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    const services = testServices("token", "/");
    mounted = await mount(withInputLayer(<TwoScreens />, services));
    act(() => {
      services.navigation.go({ screen: "title", itemId: 2 });
    });
    expect(mounted.container.textContent).toContain("film 2");
    scrolledTo.mockClear();
    act(() => {
      services.navigation.up(
        { screen: "browse", library: 1 },
        (route) => route.screen === "browse",
      );
    });
    await settleUntil(() => document.activeElement?.textContent === "Nosferatu");
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(scrolledTo).toHaveBeenCalledWith({ top: 0, left: 0 });
  });

  it("starts focus on the film just left where a remote's Back goes up with nothing behind", async () => {
    const services = testServices("token", "/titles/2");
    mounted = await mount(withInputLayer(<TwoScreens />, services));
    press("Unidentified", 461);
    await settleUntil(() => document.activeElement?.textContent === "Nosferatu");
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 1 });
  });
});

/**
 * Controls shown by a press of their button, each command heard named with what showed as it was
 * heard, and Back offered as the shown controls are drawn, before anything after the drawing runs: a
 * Fire TV's Back as soon after the press as it can come.
 */
function ShownControls(props: { readonly heard: string[] }): JSX.Element {
  const [shown, setShown] = useState("hidden");
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setShown("full");
        }}
      >
        {shown}
      </button>
      <ControlsHearing shown={shown} heard={props.heard} />
      <BackOnceShown shown={shown} />
    </>
  );
}

/** Hears the commands, noting each with what showed as it was heard. */
function ControlsHearing(props: { readonly shown: string; readonly heard: string[] }): null {
  useCommands(
    "document",
    (detail) => {
      props.heard.push(`${detail.command} while ${props.shown}`);
    },
    { isCapture: true },
  );
  return null;
}

/** Offers Back as the controls are drawn shown, in the drawing's own layout effects. */
function BackOnceShown(props: { readonly shown: string }): null {
  useLayoutEffect(() => {
    if (props.shown === "full") {
      const detail = { command: "back", source: "key" };
      document.body.dispatchEvent(
        new CustomEvent(commandEventName, { bubbles: true, cancelable: true, detail }),
      );
    }
  }, [props.shown]);
  return null;
}

/** Offers the media controls' seeks as a player does, noting how each command heard is held. */
function MediaSeeksHeard(props: { readonly holds: (string | undefined)[] }): null {
  useMediaSeeks();
  useCommands("document", (detail) => {
    props.holds.push(detail.hold);
  });
  return null;
}

// What Back's fallback waits for: a page that has drawn what it will (focus-navigation.ts).
describe("a page's arrival once it has drawn what it will", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** A page with its arrival drawn, and what still loads beside it. */
  async function pageWith(stillLoading: JSX.Element | null): Promise<HTMLElement | undefined> {
    mounted = await mount(
      <main>
        <button type="button" {...arrivalMark}>
          arrival
        </button>
        {stillLoading}
      </main>,
    );
    const arrival = arrivalOnceDrawn();
    mounted.unmount();
    mounted = undefined;
    return arrival;
  }

  it("is none while a loading note, a busy part or a list's next page is drawn, and the arrival after", async () => {
    expect(await pageWith(<StatusNote told={{ kind: "loading", text: "Loading" }} />)).toBe(
      undefined,
    );
    expect(await pageWith(<EndOfList isLoadingMore onMore={() => undefined} />)).toBe(undefined);
    expect(await pageWith(<section aria-busy="true" />)).toBe(undefined);
    expect(
      (await pageWith(<EndOfList isLoadingMore={false} onMore={() => undefined} />))?.textContent,
    ).toBe("arrival");
  });
});

describe("a component's commands", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // A Fire TV's Back just after Up showed the player's controls left the film, heard by the handler
  // of the controls still hidden (the overlay's browser test, 2026-11-05).
  it("hears a command offered as soon as the page is drawn by the handler that drew it", async () => {
    const heard: string[] = [];
    mounted = await mount(<ShownControls heard={heard} />);
    act(() => {
      mounted?.container.querySelector("button")?.click();
    });
    expect(mounted.container.textContent).toBe("full");
    expect(heard).toEqual(["back while full"]);
  });

  // The owner's Fire TV, 2026-12-09: a held rewind's repeats reached the player as presses, the
  // layer's run having dropped how each was held on its way to the keys' own dispatch.
  it("passes on how a media control's seek is held, its repeat continuing the hold", async () => {
    const handlers = new Map<string, () => void>();
    Object.defineProperty(navigator, "mediaSession", {
      configurable: true,
      value: {
        setActionHandler: (action: string, handler: (() => void) | null) => {
          if (handler !== null) {
            handlers.set(action, handler);
          }
        },
      },
    });
    const holds: (string | undefined)[] = [];
    try {
      mounted = await mount(withInputLayer(<MediaSeeksHeard holds={holds} />, testServices()));
      act(() => {
        handlers.get("seekforward")?.();
        handlers.get("seekforward")?.();
      });
    } finally {
      Reflect.deleteProperty(navigator, "mediaSession");
    }
    expect(holds).toEqual(["start", "continue"]);
  });
});
