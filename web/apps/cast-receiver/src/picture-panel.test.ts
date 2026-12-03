// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { ReceiverPicturePanel, shiftedVtt, type PictureDecision } from "./picture-panel.ts";

const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nHello\n\n01:02.000 --> 01:03.000\nThere\n";

/** A film with a track of its file's (stream 4) and one fetched (9), the person's choice as given. */
function twoSubtitles(preferences: object): PictureDecision {
  const flags = { isDefault: false, isForced: false, isHearingImpaired: false };
  return {
    subtitles: [
      { assUrl: "/s/4.ass", vttUrl: "/s/4.vtt", language: "en", streamId: 4, ...flags },
      {
        assUrl: "/s/9.ass",
        vttUrl: "/s/9.vtt",
        language: "fr",
        releaseName: "Web",
        fetchedSubtitleId: 9,
        ...flags,
      },
    ],
    preferences,
  } as unknown as PictureDecision;
}

/** A panel on a video, with what it read, and the text of each track it drew. */
function panelOn(decision: PictureDecision, tooEarly = 0) {
  let early = tooEarly;
  const read: string[] = [];
  const drawn: Promise<string>[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    drawn.push((blob as Blob).text());
    return `blob:${String(drawn.length)}`;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const video = document.createElement("video");
  // In a box, as on the receiver's page: the caption is drawn beside the video in it.
  document.createElement("div").append(video);
  const panel = new ReceiverPicturePanel(
    decision,
    { video, note: () => undefined },
    {
      fetch: (request) => {
        read.push(`${new URL(request.url).pathname} ${request.headers.get("Authorization") ?? ""}`);
        if (early > 0) {
          early -= 1;
          return Promise.resolve(
            new Response(null, { status: 425, headers: { "Retry-After": "1" } }),
          );
        }
        return Promise.resolve(new Response(vtt));
      },
      authorization: "Bearer token",
      language: "en",
    },
  );
  return { panel, video, read, drawn };
}

describe("a Chromecast's subtitles, as its cast's remote works them", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("offers the core's tracks, keyed as the Play page keys them, and no original", () => {
    const { panel } = panelOn(twoSubtitles({}));
    expect(panel.read()).toEqual({
      subtitles: [
        { key: "s4", label: "English" },
        { key: "f9", label: "French · Web · downloaded, unverified" },
      ],
      canPlayOriginal: false,
    });
  });

  it("names a track as the player's menu does: forced, for the deaf, and a language unknown", () => {
    const flags = { isDefault: false, isForced: true, isHearingImpaired: true };
    const { panel } = panelOn({
      subtitles: [
        { assUrl: "/s/4.ass", vttUrl: "/s/4.vtt", language: "en", streamId: 4, ...flags },
        { assUrl: "/s/5.ass", vttUrl: "/s/5.vtt", language: "", streamId: 5, ...flags },
      ],
    });
    expect(panel.read()).toMatchObject({
      subtitles: [
        { key: "s4", label: "English · forced · for the deaf and hard of hearing" },
        { key: "s5", label: "Unknown language · forced · for the deaf and hard of hearing" },
      ],
    });
  });

  it("shows the person's choice of the file at their timing, read signed in", async () => {
    const { panel, video, read, drawn } = panelOn(
      twoSubtitles({ subtitleChoice: { fetchedSubtitleId: 9 }, subtitleOffsetMs: 500 }),
    );
    expect(panel.read()).toMatchObject({ subtitleKey: "f9", subtitleOffsetMs: 500 });
    await vi.waitFor(() => {
      expect(video.querySelector("track")?.kind).toBe("subtitles");
    });
    expect(read).toEqual(["/s/9.vtt Bearer token"]);
    expect(await drawn[0]).toContain("00:00:01.500 --> 00:00:03.000");
  });

  it("waits for a track still being extracted, as a moved-on cast's next episode's is", async () => {
    vi.useFakeTimers();
    try {
      const { video, read, drawn } = panelOn(
        twoSubtitles({ subtitleChoice: { fetchedSubtitleId: 9 } }),
        2,
      );
      await vi.advanceTimersByTimeAsync(5000);
      expect(read).toHaveLength(3);
      expect(video.querySelector("track")?.kind).toBe("subtitles");
      expect(await drawn[0]).toContain("Hello");
    } finally {
      vi.useRealTimers();
    }
  });

  it("draws the track's cues itself, low on the picture, the browser showing none (D612)", async () => {
    // The browser's text track, one object as a browser's is, one cue active.
    const textTrack = Object.assign(new EventTarget(), {
      mode: "disabled",
      activeCues: [{ getCueAsHTML: () => document.createTextNode("Over here") }],
    });
    vi.spyOn(HTMLTrackElement.prototype, "track", "get").mockReturnValue(
      textTrack as unknown as TextTrack,
    );
    const { video } = panelOn(twoSubtitles({ subtitleChoice: { fetchedSubtitleId: 9 } }));
    Object.defineProperties(video, {
      clientWidth: { value: 1920 },
      clientHeight: { value: 1080 },
      videoWidth: { value: 1920 },
      videoHeight: { value: 1080 },
    });
    await vi.waitFor(() => {
      expect(textTrack.mode).toBe("hidden");
    });
    const caption = video.parentElement?.querySelector<HTMLElement>(".receiver__caption");
    expect(caption?.textContent).toBe("Over here");
    // Not a default track, which a browser may show by itself whatever mode the receiver gave it.
    expect(video.querySelector("track")?.default).toBe(false);
    video.dispatchEvent(new Event("resize"));
    // Its bottom edge 3% of the picture above the picture's bottom: a line lower than the browser's.
    expect(caption?.style.top).toBe("1047.6px");
  });

  it("takes its caption off with the track", async () => {
    const { panel, video } = panelOn(twoSubtitles({ subtitleChoice: { fetchedSubtitleId: 9 } }));
    await vi.waitFor(() => {
      expect(video.parentElement?.querySelector(".receiver__caption")).not.toBeNull();
    });
    panel.choose({ kind: "subtitles", key: undefined });
    expect(video.parentElement?.querySelector(".receiver__caption")).toBeNull();
  });

  it("shows, retimes and takes off a track as the remote chooses, keeping nothing itself", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({}));
    const { panel, video, drawn } = panelOn(twoSubtitles({}));
    expect(video.querySelector("track")).toBeNull();
    panel.choose({ kind: "subtitles", key: "s4" });
    await vi.waitFor(() => {
      expect(video.querySelectorAll("track")).toHaveLength(1);
    });
    panel.choose({ kind: "subtitleOffset", ms: -1500 });
    expect(video.querySelectorAll("track")).toHaveLength(1);
    expect(await drawn[1]).toContain("00:00:00.000 --> 00:00:01.000");
    panel.choose({ kind: "subtitles", key: undefined });
    expect(video.querySelector("track")).toBeNull();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    // A guest receiver, refused the person's routes (D465 §2): its sender keeps the choices.
    expect(fetched).not.toHaveBeenCalled();
  });

  it("says nothing to choose for a film with no tracks, as from an older core", () => {
    expect(panelOn({}).panel.read()).toBeUndefined();
  });
});

describe("a WebVTT track moved in time", () => {
  it("moves every cue, hours or none, never before the film's start", () => {
    expect(shiftedVtt(vtt, 1000)).toContain("00:00:02.000 --> 00:00:03.500");
    expect(shiftedVtt(vtt, 1000)).toContain("00:01:03.000 --> 00:01:04.000");
    expect(shiftedVtt(vtt, -5000)).toContain("00:00:00.000 --> 00:00:00.000");
    expect(shiftedVtt(vtt, 0)).toBe(vtt);
  });
});
