// SPDX-License-Identifier: MPL-2.0
// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { cafVideoOf } from "./caf-video.ts";

afterEach(() => {
  vi.useRealTimers();
});

/** A video our player has a film on, at 300 s. */
function videoWithAFilm(): HTMLVideoElement {
  const video = document.createElement("video");
  video.src = "blob:https://receiver.test/film";
  video.currentTime = 300;
  return video;
}

describe("the video CAF's media session is given", () => {
  it("keeps CAF's loading off the film, telling CAF alone it is loaded", () => {
    vi.useFakeTimers();
    const video = videoWithAFilm();
    const ownHeard: string[] = [];
    video.addEventListener("loadedmetadata", () => ownHeard.push("loadedmetadata"));
    const caf = cafVideoOf(video);
    const cafHeard: string[] = [];
    for (const type of ["loadedmetadata", "canplay"]) {
      caf.element.addEventListener(type, () => cafHeard.push(type));
    }
    caf.element.src = "https://elsewhere.test/film.mp4";
    caf.element.load();
    caf.element.removeAttribute("src");
    vi.runAllTimers();
    expect(video.src).toBe("blob:https://receiver.test/film");
    expect(cafHeard).toEqual(["loadedmetadata", "canplay"]);
    expect(ownHeard).toEqual([]);
  });

  it("keeps CAF's seek while it loads off the video, and lets its remote's seek on after", () => {
    const video = videoWithAFilm();
    const caf = cafVideoOf(video);
    caf.loads();
    caf.element.currentTime = 0;
    expect(video.currentTime).toBe(300);
    caf.loaded();
    caf.element.currentTime = 330;
    expect(video.currentTime).toBe(330);
  });

  it("works the video itself as CAF pauses it and reads it", () => {
    const video = videoWithAFilm();
    const pause = vi.spyOn(video, "pause");
    const caf = cafVideoOf(video);
    caf.element.pause();
    expect(pause).toHaveBeenCalledOnce();
    expect(caf.element.currentTime).toBe(300);
  });

  it("hears the video's own events at CAF's listeners", () => {
    const video = videoWithAFilm();
    const caf = cafVideoOf(video);
    const cafHeard: string[] = [];
    const listener = (): void => {
      cafHeard.push("pause");
    };
    caf.element.addEventListener("pause", listener);
    video.dispatchEvent(new Event("pause"));
    caf.element.removeEventListener("pause", listener);
    video.dispatchEvent(new Event("pause"));
    expect(cafHeard).toEqual(["pause"]);
  });
});
