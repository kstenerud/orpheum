// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it, vi } from "vitest";

import { IsGuestContext } from "./guest-page.ts";
import { click, failOnUnexpectedRequests, mount, servedBy, type Heard } from "./test-dom.tsx";
import { SubtitlesChosen } from "./test-player-menus.tsx";
import { withServices } from "./test-services.tsx";
import type { FilePreferences, SubtitleTrack } from "./subtitle-choice.ts";

/** How many JASSUB renderers the page has made, and how many it has destroyed. */
const jassub = vi.hoisted(() => ({ made: 0, destroyed: 0 }));

// The styled renderer, a worker and WebAssembly happy-dom has not: a stand-in that counts.
vi.mock("jassub", () => ({
  default: class {
    timeOffset = 0;
    constructor() {
      jassub.made += 1;
    }
    resize(): Promise<void> {
      return Promise.resolve();
    }
    destroy(): Promise<void> {
      jassub.destroyed += 1;
      return Promise.resolve();
    }
  },
}));

/** The page's own <track> text track, which a test drawing a track replaces. */
const pagesTrack = Object.getOwnPropertyDescriptor(HTMLTrackElement.prototype, "track");

/** A browser's text track, as happy-dom gives a <track> none, so the page can draw its caption. */
function withTextTrack(): void {
  const track = Object.assign(new EventTarget(), { mode: "disabled", cues: [], activeCues: null });
  Object.defineProperty(HTMLTrackElement.prototype, "track", {
    configurable: true,
    get: () => track,
  });
}

/** A Fire TV's browser: a television's (input-mode.ts). */
const fireTv =
  "Mozilla/5.0 (Linux; Android 9; AFTMM Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/112.3.1 like Chrome/112.0.5615.213 Safari/537.36";

afterEach(() => {
  vi.restoreAllMocks();
  jassub.made = 0;
  jassub.destroyed = 0;
  if (pagesTrack !== undefined) {
    Object.defineProperty(HTMLTrackElement.prototype, "track", pagesTrack);
  }
  failOnUnexpectedRequests();
});

/** A video in the page, which the subtitles are drawn beside. */
function videoOnPage(): { current: HTMLVideoElement } {
  const video = document.createElement("video");
  document.body.append(video);
  return { current: video };
}

/** Whether the page's own caption is drawn, rather than JASSUB's. */
function isPageCaptionDrawn(): boolean {
  return document.querySelector(".film-player__caption") !== null;
}

/** The track's ASS, whose styling matters: Automatic draws it with JASSUB. */
const styledAss = "[Script Info]";

const english: SubtitleTrack = {
  streamId: 5,
  language: "en",
  isDefault: false,
  isForced: false,
  isHearingImpaired: false,
  assUrl: "/api/v1/bytes/media/sub/t/5.ass",
  vttUrl: "/api/v1/bytes/media/sub/t/5.vtt",
};

/** A file's preferences: the track chosen, and the style in effect the server says, if any. */
function preferencesWith(
  subtitleChoice: FilePreferences["subtitleChoice"],
  subtitleStyle?: FilePreferences["subtitleStyle"],
): FilePreferences {
  return {
    subtitleOffsetMs: 0,
    isDialogueBoostOn: false,
    isLevellingOn: true,
    isAutoplayOn: true,
    soundRange: "full",
    ...(subtitleChoice === undefined ? {} : { subtitleChoice }),
    ...(subtitleStyle === undefined ? {} : { subtitleStyle }),
  };
}

/** The chooser buttons under the film, by what they show now. */
function choosers(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".subtitles .route-chooser__button")].map(
    (button) => button.textContent,
  );
}

/** Opens the chooser at index under the film and presses the choice named label. */
async function chooseIn(container: HTMLElement, index: number, label: string): Promise<void> {
  await click(container.querySelectorAll(".subtitles [aria-haspopup]")[index] ?? null);
  const choice = [...document.querySelectorAll('dialog .list-box [role="button"]')].find(
    (each) => each.textContent === label,
  );
  await click(choice ?? null);
}

const served = { "PUT /files/2/preferences": [204, undefined] } as const;

describe("the subtitle style (D616, D658)", () => {
  it("starts as the server says, and is kept for the film or series, apart from the track", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <SubtitlesChosen
          fileId={2}
          tracks={[english]}
          preferences={preferencesWith({ streamId: 5 }, "simple")}
          videoRef={{ current: null }}
        />,
        servedBy(served, heard),
      ),
    );
    try {
      expect(choosers(mounted.container)).toEqual(["English", "Simple"]);
      await click(mounted.container.querySelectorAll(".subtitles [aria-haspopup]")[1] ?? null);
      const styles = [...document.querySelectorAll('dialog .list-box [role="button"]')];
      expect(styles.map((each) => each.textContent)).toEqual(["Automatic", "Simple", "Full"]);
      expect(styles[1]?.getAttribute("aria-current")).toBe("true");
      await click(styles[2] ?? null);
      expect(choosers(mounted.container)).toEqual(["English", "Full"]);
      await chooseIn(mounted.container, 1, "Automatic");
      await chooseIn(mounted.container, 0, "Off");
      await chooseIn(mounted.container, 0, "English");
      expect(choosers(mounted.container)).toEqual(["English", "Automatic"]);
      expect(heard.map((request) => request.body)).toEqual([
        { subtitleStyle: "full" },
        { subtitleStyle: "automatic" },
        { subtitleChoice: { isOff: true } },
        { subtitleChoice: { streamId: 5 } },
      ]);
    } finally {
      mounted.unmount();
    }
  });

  it("is not offered while the subtitles are off", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <SubtitlesChosen
          fileId={2}
          tracks={[english]}
          preferences={preferencesWith({ streamId: 5 }, "full")}
          videoRef={{ current: null }}
        />,
        servedBy(served, heard),
      ),
    );
    try {
      await chooseIn(mounted.container, 0, "Off");
      expect(choosers(mounted.container)).toEqual(["Off"]);
      expect(heard.map((request) => request.body)).toEqual([{ subtitleChoice: { isOff: true } }]);
    } finally {
      mounted.unmount();
    }
  });

  it("draws the chosen track in its style, and again when the style changes", async () => {
    withTextTrack();
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <SubtitlesChosen
          fileId={2}
          tracks={[english]}
          preferences={preferencesWith({ streamId: 5 }, "simple")}
          videoRef={videoOnPage()}
        />,
        servedBy({ ...served, "GET /bytes/media/sub/t/5.ass": [200, styledAss] }, heard),
      ),
    );
    try {
      // Simple: the page's own caption, however much the styling matters.
      await vi.waitFor(() => {
        expect(isPageCaptionDrawn()).toBe(true);
      });
      expect(jassub.made).toBe(0);
      await chooseIn(mounted.container, 1, "Full");
      await vi.waitFor(() => {
        expect(jassub.made).toBe(1);
      });
      expect(isPageCaptionDrawn()).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it("is Simple on a television where none is chosen, so JASSUB never runs there", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTv);
    withTextTrack();
    const mounted = await mount(
      withServices(
        <SubtitlesChosen
          fileId={2}
          tracks={[english]}
          preferences={preferencesWith({ streamId: 5 })}
          videoRef={videoOnPage()}
        />,
        servedBy({ "GET /bytes/media/sub/t/5.ass": [200, styledAss] }),
      ),
    );
    try {
      expect(choosers(mounted.container)).toEqual(["English", "Simple"]);
      await vi.waitFor(() => {
        expect(isPageCaptionDrawn()).toBe(true);
      });
      expect(jassub.made).toBe(0);
    } finally {
      mounted.unmount();
    }
  });

  it("is Automatic on a television when chosen, the person's own word over the default", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(fireTv);
    withTextTrack();
    const mounted = await mount(
      withServices(
        <SubtitlesChosen
          fileId={2}
          tracks={[english]}
          preferences={preferencesWith({ streamId: 5 }, "automatic")}
          videoRef={videoOnPage()}
        />,
        servedBy({ "GET /bytes/media/sub/t/5.ass": [200, styledAss] }),
      ),
    );
    try {
      expect(choosers(mounted.container)).toEqual(["English", "Automatic"]);
      await vi.waitFor(() => {
        expect(jassub.made).toBe(1);
      });
    } finally {
      mounted.unmount();
    }
  });

  it("is a Watch Together guest's own: drawn as chosen, kept nowhere", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <IsGuestContext value>
          <SubtitlesChosen
            fileId={2}
            tracks={[english]}
            preferences={preferencesWith({ streamId: 5 })}
            videoRef={videoOnPage()}
          />
        </IsGuestContext>,
        servedBy({ "GET /bytes/media/sub/t/5.ass": [200, styledAss] }, heard),
      ),
    );
    try {
      withTextTrack();
      // Automatic: a track whose styling matters is JASSUB's.
      await vi.waitFor(() => {
        expect(jassub.made).toBe(1);
      });
      await chooseIn(mounted.container, 1, "Simple");
      await vi.waitFor(() => {
        expect(isPageCaptionDrawn()).toBe(true);
      });
      expect(jassub.destroyed).toBe(1);
      expect(heard.filter((request) => request.methodAndPath.startsWith("PUT"))).toEqual([]);
    } finally {
      mounted.unmount();
    }
  });
});
