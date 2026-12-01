// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiProblem, sendFailuresTo, subtitleTrackLabel, type FailureFacts } from "@orpheum/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  keepOffset,
  keepSubtitleChoice,
  startingTrackKey,
  formatOffsetSeconds,
  reportSubtitleFailure,
  Subtitles,
  type SubtitleTrack,
} from "./subtitles.tsx";
import { click, failOnUnexpectedRequests, mount, servedBy, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

// Most of this file never mounts, so it owns the check unmount() would otherwise do for it (finding 2,
// test-architecture-2026-10-26.md; test-dom.tsx's servedBy doc).
afterEach(failOnUnexpectedRequests);

function track(overrides: Partial<SubtitleTrack>): SubtitleTrack {
  return {
    streamId: 5,
    language: "en",
    isDefault: false,
    isForced: false,
    isHearingImpaired: false,
    assUrl: "/api/v1/bytes/media/sub/t/5.ass",
    vttUrl: "/api/v1/bytes/media/sub/t/5.vtt",
    ...overrides,
  };
}

const words = {
  unknownLanguage: "Unknown language",
  forced: "forced",
  hearingImpaired: "SDH",
  fetched: "downloaded, unverified",
};

describe("subtitles", () => {
  it("names a track by its language in the viewer's language, its title and its kind", () => {
    expect(subtitleTrackLabel(track({}), "en", words)).toBe("English");
    expect(subtitleTrackLabel(track({ language: "de" }), "de", words)).toBe("Deutsch");
    expect(
      subtitleTrackLabel(
        track({ containerTitle: "Signs", isForced: true, isHearingImpaired: true }),
        "en",
        words,
      ),
    ).toBe("English · Signs · forced · SDH");
    expect(subtitleTrackLabel(track({ language: "" }), "en", words)).toBe("Unknown language");
    expect(
      subtitleTrackLabel(
        track({ streamId: 0, fetchedSubtitleId: 3, releaseName: "Film.2002.1080p" }),
        "en",
        words,
      ),
    ).toBe("English · Film.2002.1080p · downloaded, unverified");
  });

  it("shows an offset as signed seconds", () => {
    expect(formatOffsetSeconds(0, "en")).toBe("0.0");
    expect(formatOffsetSeconds(300, "en")).toBe("+0.3");
    expect(formatOffsetSeconds(-1500, "en")).toBe("-1.5");
    expect(formatOffsetSeconds(1500, "de")).toBe("+1,5");
  });

  // The chooser, not a native select, which a television's browser cannot work (the 2026-10-27
  // widget audit; plans/toolkit.md step 6).
  it("offers Off and each track, and starts at the offset the person kept", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <Subtitles
          fileId={2}
          tracks={[track({}), track({ streamId: 7, language: "fr" })]}
          preferences={{
            subtitleOffsetMs: -1500,
            isDialogueBoostOn: false,
            isLevellingOn: true,
            isAutoplayOn: true,
            soundRange: "full",
            subtitleChoice: { streamId: 7 },
          }}
          videoRef={createRef()}
        />,
        servedBy({ "PUT /files/2/preferences": [204, undefined] }, heard),
      ),
    );
    try {
      expect(mounted.container.querySelector("select")).toBeNull();
      await click(mounted.container.querySelector(".subtitles [aria-haspopup]"));
      const choices = [...mounted.container.querySelectorAll('dialog .list-box [role="button"]')];
      expect(choices.map((choice) => choice.textContent)).toEqual(["Off", "English", "French"]);
      expect(choices[2]?.getAttribute("aria-current")).toBe("true");
      expect(document.activeElement).toBe(choices[2]);
      expect(mounted.container.querySelector<HTMLInputElement>(".stepper__field")?.value).toBe(
        "−1.5",
      );
      expect(mounted.container.textContent).toContain("Subtitles show 1.5 s earlier");
      await click(choices[1]);
      expect(heard.map((request) => request.body)).toEqual([{ subtitleChoice: { streamId: 5 } }]);
      expect(mounted.container.querySelector(".route-chooser__button")?.textContent).toBe(
        "English",
      );
    } finally {
      mounted.unmount();
    }
  });

  it("shows nothing for a file without subtitles", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <Subtitles
          fileId={2}
          tracks={[]}
          preferences={{
            subtitleOffsetMs: 0,
            isDialogueBoostOn: false,
            isLevellingOn: true,
            isAutoplayOn: true,
            soundRange: "full",
          }}
          videoRef={createRef()}
        />,
      ),
    );
    expect(markup).toBe("");
  });

  it("keeps the offset for the file", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy({ "PUT /files/2/preferences": [204, undefined] }, heard);
    await keepOffset(api, 2, 250);
    expect(heard).toEqual([
      { methodAndPath: "PUT /files/2/preferences", body: { subtitleOffsetMs: 250 } },
    ]);
  });

  it("starts with the file's choice only when it names one of the file's tracks", () => {
    const tracks = [track({}), track({ streamId: 7, language: "fr" })];
    expect(
      startingTrackKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { streamId: 7 },
        },
        tracks,
      ),
    ).toBe("s7");
    expect(
      startingTrackKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { fetchedSubtitleId: 3 },
        },
        [...tracks, track({ streamId: 0, fetchedSubtitleId: 3 })],
      ),
    ).toBe("f3");
    expect(
      startingTrackKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { isOff: true },
        },
        tracks,
      ),
    ).toBeUndefined();
    expect(
      startingTrackKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
          subtitleChoice: { streamId: 99 },
        },
        tracks,
      ),
    ).toBeUndefined();
    expect(
      startingTrackKey(
        {
          subtitleOffsetMs: 0,
          isDialogueBoostOn: false,
          isLevellingOn: true,
          isAutoplayOn: true,
          soundRange: "full",
        },
        tracks,
      ),
    ).toBeUndefined();
  });

  // A "subtitles didn't show" said nothing of which file or track, or why (the logging drill,
  // 2026-12-01).
  it("tells the core's log a track that failed, with its file, its key and the refusal's code", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sent: (FailureFacts | undefined)[] = [];
    sendFailuresTo((_text, _level, facts) => sent.push(facts));
    try {
      reportSubtitleFailure(new ApiProblem({ code: "prepareFailed", message: "no" }), 17, "s5");
      expect(sent[0]).toMatchObject({
        fileId: 17,
        whatFailed: "subtitle track s5",
        problemCode: "prepareFailed",
      });
      expect(sent[0]?.code).toBeUndefined();
    } finally {
      sendFailuresTo(() => undefined);
      vi.restoreAllMocks();
    }
  });

  it("keeps a choice of a track, or of off", async () => {
    const heard: Heard[] = [];
    const { api } = servedBy({ "PUT /files/2/preferences": [204, undefined] }, heard);
    await keepSubtitleChoice(api, 2, "s5");
    await keepSubtitleChoice(api, 2, "f3");
    await keepSubtitleChoice(api, 2, undefined);
    expect(heard.map((request) => request.body)).toEqual([
      { subtitleChoice: { streamId: 5 } },
      { subtitleChoice: { fetchedSubtitleId: 3 } },
      { subtitleChoice: { isOff: true } },
    ]);
  });
});
