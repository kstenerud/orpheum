// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { BackgroundChangesContext, type Ask, type Poller } from "./polling.ts";
import { PosterCard } from "./poster-card.tsx";
import { Poster, Still, WideArt } from "./poster.tsx";
import { mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetMembership, keepMembership } from "./together-storage.ts";
import { artAskedAtOnce, posterTileSizes } from "./art-shown.ts";

/** Draws tree on a page someone is signed in to. */
function mountSignedIn(tree: ReactNode): Promise<Mounted> {
  return mount(withServices(tree, servedBy({}, [], "token")));
}

describe("a poster that did not load, on a page that may no longer see it (D818 §2, §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  /** A poster that failed to load, on a page signed in to nothing, as poll schedules its asks. */
  async function failedSignedOut(poll: ReturnType<typeof handPoller>): Promise<void> {
    mounted = await mount(
      withServices(
        <BackgroundChangesContext value={poll.poller}>
          <Poster sourceSha256="ef56" />
        </BackgroundChangesContext>,
        servedBy({}, []),
      ),
    );
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
  }

  // Staging's log, 2026-12-14: one page asked for one poster every 30 seconds for over two hours,
  // each refused, the page holding nothing the server knew.
  it("asks nothing again on a page with neither a sign-in nor a membership", async () => {
    const poll = handPoller();
    await failedSignedOut(poll);
    expect(mounted?.container.querySelector(".poster--blank")).not.toBeNull();
    expect(poll.started()).toBe(0);
  });

  it("asks again for a guest by link's poster while their membership lasts, and stops as it ends", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const poll = handPoller();
    await failedSignedOut(poll);
    expect(poll.started()).toBe(1);
    act(() => {
      forgetMembership(browserStorage(), "viewer");
    });
    expect(poll.stopped()).toBe(1);
  });

  it("asks again by an image alone, never by a fetch reading the answer's status", async () => {
    keepMembership(browserStorage(), "viewer", { sessionId: 8, credential: "guest-credential" });
    const probes = stubImages();
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const poll = handPoller();
    await failedSignedOut(poll);
    act(() => {
      poll.ask(() => undefined);
    });
    expect(probes.map((probe) => probe.src)).toEqual([
      "/api/v1/bytes/art/ef56/portrait-m.webp?again=1",
    ]);
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("a film or series with no poster but a still (the owner, 2026-10-27; D362 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows the still in the top of the poster's blank, the blank's mark and its name below it", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256={undefined} stillSha256="5711" />);
    const blank = mounted.container.querySelector(".poster--blank.poster--with-still");
    const still = blank?.querySelector("img.poster__still");
    expect(still?.getAttribute("src")).toBe("/api/v1/bytes/art/5711/landscape-s.webp");
    expect(blank?.firstElementChild).toBe(still);
    expect(blank?.querySelector(".poster__clapperboard")).not.toBeNull();
    expect(blank?.querySelector(".poster__caption")?.textContent).toBe("No poster");
  });

  it("shows the poster alone once it has one", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256="ab12" stillSha256="5711" />);
    const images = mounted.container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("src")).toBe("/api/v1/bytes/art/ab12/portrait-m.webp");
    expect(mounted.container.querySelector(".poster--blank")).toBeNull();
  });

  it("shows the plain blank where it has no still either", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256={undefined} />);
    expect(
      mounted.container.querySelector(".poster--blank:not(.poster--with-still)"),
    ).not.toBeNull();
    expect(mounted.container.querySelector("img")).toBeNull();
  });
});

describe("a poster's or a still's image that does not load (the owner, Fire TV, 2026-10-25)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
  });

  it("shows the poster's named blank, not a broken image", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256="ab12" />);
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(mounted.container.querySelector("img")).toBeNull();
    expect(mounted.container.querySelector(".poster--blank")).not.toBeNull();
  });

  it("shows a still's blank of its size, not a broken image", async () => {
    mounted = await mountSignedIn(<Still sourceSha256="cd34" className="series__still" />);
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(mounted.container.querySelector("img")).toBeNull();
    expect(mounted.container.querySelector("span.series__still")).not.toBeNull();
  });

  it("shows nothing for a title page's backdrop not made yet, and shows it once made", async () => {
    // The title page's banner showed as a broken image (the owner, 2026-10-26).
    const probes = stubImages();
    const poll = handPoller();
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        <WideArt sourceSha256="aa11" size="landscape-l" className="title__backdrop" />
      </BackgroundChangesContext>,
    );
    expect(mounted.container.querySelector("img")?.getAttribute("src")).toBe(
      "/api/v1/bytes/art/aa11/landscape-l.webp",
    );
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(mounted.container.innerHTML).toBe("");
    act(() => {
      poll.ask(() => undefined);
    });
    await act(async () => {
      probes.at(-1)?.answer(true);
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("img.title__backdrop")?.getAttribute("src")).toBe(
      "/api/v1/bytes/art/aa11/landscape-l.webp?again=1",
    );
  });

  it("asks for an image that did not load again, and shows it once it loads", async () => {
    // Art made after the page was drawn kept its blank until a reload (the owner, 2026-10-25).
    const probes = stubImages();
    const poll = handPoller();
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        <Poster sourceSha256="ef56" />
      </BackgroundChangesContext>,
    );
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    expect(poll.started()).toBe(1);
    const outcomes: string[] = [];
    act(() => {
      poll.ask((outcome) => outcomes.push(outcome));
    });
    expect(probes.at(-1)?.src).toBe("/api/v1/bytes/art/ef56/portrait-m.webp?again=1");
    await act(async () => {
      probes.at(-1)?.answer(false);
      await Promise.resolve();
    });
    // Still not made: the blank stays, and the poll is told so, to back off.
    expect(mounted.container.querySelector("img")).toBeNull();
    expect(outcomes).toEqual(["unchanged"]);
    act(() => {
      poll.ask((outcome) => outcomes.push(outcome));
    });
    await act(async () => {
      probes.at(-1)?.answer(true);
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("img")?.getAttribute("src")).toBe(
      "/api/v1/bytes/art/ef56/portrait-m.webp?again=2",
    );
    expect(outcomes).toEqual(["unchanged", "changed"]);
    expect(poll.stopped()).toBe(1);
  });

  it("asks for a still that did not load again, and stops asking when it leaves the page", async () => {
    const probes = stubImages();
    const poll = handPoller();
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        <Still sourceSha256="ab90" className="series__still" />
      </BackgroundChangesContext>,
    );
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    act(() => {
      poll.ask(() => undefined);
    });
    expect(probes.at(-1)?.src).toBe("/api/v1/bytes/art/ab90/landscape-s.webp?again=1");
    mounted.unmount();
    mounted = undefined;
    expect(poll.stopped()).toBe(1);
  });

  // The API audit, 2026-12-30: a library page of 100 posters blank while its node was down ran 100
  // loops, each asking at its own wait (D891 §3).
  it("asks for every image that did not load by one loop, an image shown twice once", async () => {
    const probes = stubImages();
    const poll = handPoller();
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        <Poster sourceSha256="ef56" />
        <Poster sourceSha256="ef56" />
        <Poster sourceSha256="ab12" />
      </BackgroundChangesContext>,
    );
    act(() => {
      for (const image of mounted?.container.querySelectorAll("img") ?? []) {
        image.dispatchEvent(new Event("error"));
      }
    });
    expect(poll.started()).toBe(1);
    const outcomes: string[] = [];
    act(() => {
      poll.ask((outcome) => outcomes.push(outcome));
    });
    expect(probes.map((probe) => probe.src).sort()).toEqual([
      "/api/v1/bytes/art/ab12/portrait-m.webp?again=1",
      "/api/v1/bytes/art/ef56/portrait-m.webp?again=1",
    ]);
    await act(async () => {
      probes.find((probe) => probe.src.includes("ef56"))?.answer(true);
      probes.find((probe) => probe.src.includes("ab12"))?.answer(false);
      await Promise.resolve();
    });
    expect(
      [...mounted.container.querySelectorAll("img")].map((image) => image.getAttribute("src")),
    ).toEqual([
      "/api/v1/bytes/art/ef56/portrait-m.webp?again=1",
      "/api/v1/bytes/art/ef56/portrait-m.webp?again=1",
    ]);
    expect(outcomes).toEqual(["changed"]);
    expect(poll.stopped()).toBe(0);
    act(() => {
      poll.ask(() => undefined);
    });
    expect(probes.at(-1)?.src).toBe("/api/v1/bytes/art/ab12/portrait-m.webp?again=2");
    await act(async () => {
      probes.at(-1)?.answer(true);
      await Promise.resolve();
    });
    expect(poll.started()).toBe(1);
    expect(poll.stopped()).toBe(1);
  });

  it("asks at once for no more than a few images, those asked longest ago first", async () => {
    const probes = stubImages();
    const poll = handPoller();
    const shas = Array.from({ length: artAskedAtOnce + 2 }, (_, at) => `c${String(at)}`);
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        {shas.map((sha) => (
          <Poster key={sha} sourceSha256={sha} />
        ))}
      </BackgroundChangesContext>,
    );
    act(() => {
      for (const image of mounted?.container.querySelectorAll("img") ?? []) {
        image.dispatchEvent(new Event("error"));
      }
    });
    act(() => {
      poll.ask(() => undefined);
    });
    expect(probes).toHaveLength(artAskedAtOnce);
    await act(async () => {
      for (const probe of probes) {
        probe.answer(false);
      }
      await Promise.resolve();
    });
    act(() => {
      poll.ask(() => undefined);
    });
    expect(probes.slice(artAskedAtOnce, artAskedAtOnce + 2).map((probe) => probe.src)).toEqual(
      shas.slice(artAskedAtOnce).map((sha) => `/api/v1/bytes/art/${sha}/portrait-m.webp?again=2`),
    );
  });
});

describe("a poster tile's image, at the size it is drawn (web architecture audit, 2026-11-10)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    vi.unstubAllGlobals();
  });

  it("offers the small and the middle size for the tile's width, decoded off the main thread", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256="ab12" isTile />);
    const image = mounted.container.querySelector("img.poster");
    expect(image?.getAttribute("srcset")).toBe(
      "/api/v1/bytes/art/ab12/portrait-s.webp 240w, /api/v1/bytes/art/ab12/portrait-m.webp 480w",
    );
    expect(image?.getAttribute("sizes")).toBe(
      "(min-width: 1200px) 10.5rem, (min-width: 600px) 8.5rem, 6.75rem",
    );
    expect(image?.getAttribute("src")).toBe("/api/v1/bytes/art/ab12/portrait-m.webp");
    expect(image?.getAttribute("decoding")).toBe("async");
  });

  it("is a card's: a poster card's tile is drawn at a tile's size", async () => {
    mounted = await mount(
      withServices(
        <ul>
          <PosterCard to={{ screen: "home" }} posterSha256="ab12" name="A film" />
        </ul>,
        servedBy({}, []),
      ),
    );
    expect(mounted.container.querySelector("img.poster")?.getAttribute("sizes")).toBe(
      posterTileSizes(),
    );
  });

  // The owner, 2026-12-13: a device showing four posters a row draws each far wider than the least
  // width; the browser is told the width drawn, so it asks for the picture that fills it.
  it("tells the browser the device's poster width, so few posters a row get the larger picture", async () => {
    document.documentElement.style.setProperty("--poster-width", "350px");
    try {
      mounted = await mountSignedIn(<Poster sourceSha256="ab12" isTile />);
      expect(mounted.container.querySelector("img.poster")?.getAttribute("sizes")).toBe("350px");
    } finally {
      document.documentElement.style.removeProperty("--poster-width");
    }
  });

  it("offers a title page's poster in the middle size alone", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256="ab12" />);
    expect(mounted.container.querySelector("img.poster")?.hasAttribute("srcset")).toBe(false);
  });

  it("asks for each size again, by a new address, once a tile's image that did not load is made", async () => {
    const probes = stubImages();
    const poll = handPoller();
    mounted = await mountSignedIn(
      <BackgroundChangesContext value={poll.poller}>
        <Poster sourceSha256="ef56" isTile />
      </BackgroundChangesContext>,
    );
    act(() => {
      mounted?.container.querySelector("img")?.dispatchEvent(new Event("error"));
    });
    act(() => {
      poll.ask(() => undefined);
    });
    await act(async () => {
      probes.at(-1)?.answer(true);
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("img")?.getAttribute("srcset")).toBe(
      "/api/v1/bytes/art/ef56/portrait-s.webp?again=1 240w, " +
        "/api/v1/bytes/art/ef56/portrait-m.webp?again=1 480w",
    );
  });

  it("shows a clock until its image loads, then the image alone, the same image kept", async () => {
    mounted = await mountSignedIn(<Poster sourceSha256="ab12" isTile />);
    const image = mounted.container.querySelector("img.poster");
    expect(mounted.container.querySelector(".poster-waiting .poster__clock")).not.toBeNull();
    act(() => {
      image?.dispatchEvent(new Event("load"));
    });
    // The faded clock is its own layer, painted over the image: it goes (the owner, 2026-11-11).
    expect(mounted.container.querySelector(".poster-waiting")).toBeNull();
    expect(mounted.container.querySelector("img.poster")).toBe(image);
  });

  it("decodes a still and wide art off the main thread", async () => {
    mounted = await mountSignedIn(
      <>
        <Still sourceSha256="ab90" className="series__still" />
        <WideArt sourceSha256="aa11" size="landscape-l" className="title__backdrop" />
      </>,
    );
    const images = [...mounted.container.querySelectorAll("img")];
    expect(images.map((image) => image.getAttribute("decoding"))).toEqual(["async", "async"]);
  });
});

/** A stand-in for the browser's Image, each one made kept to be answered by the test. */
interface Probe {
  readonly src: string;
  readonly answer: (isLoaded: boolean) => void;
}

function stubImages(): Probe[] {
  const probes: Probe[] = [];
  class StandInImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(url: string) {
      if (url === "") {
        return;
      }
      probes.push({
        src: url,
        answer: (isLoaded) => {
          (isLoaded ? this.onload : this.onerror)?.();
        },
      });
    }
  }
  vi.stubGlobal("Image", StandInImage);
  return probes;
}

/** A poller the test asks by hand, counting its starts and stops. */
function handPoller(): {
  readonly poller: Poller;
  readonly ask: (answered: Parameters<Ask>[0]) => void;
  readonly started: () => number;
  readonly stopped: () => number;
} {
  let current: Ask | undefined;
  let starts = 0;
  let stops = 0;
  return {
    poller: {
      start: (ask) => {
        current = ask;
        starts += 1;
        return () => {
          stops += 1;
        };
      },
    },
    ask: (answered) => {
      current?.(answered);
    },
    started: () => starts,
    stopped: () => stops,
  };
}
