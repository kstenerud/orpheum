// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { matchedPlaces, rankOf, readSearchText, withNewFinds } from "./file-picker-search.ts";

const at = (hostName: string, path: string) => ({ hostName, path });

describe("the file picker's search (file-picker.md §6)", () => {
  it("finds a path whose last name the text ends inside, and nothing inside it", () => {
    expect(rankOf("/tank/media/video", "edia/vid")).toBe(2);
    expect(rankOf("/tank/media/video/Arkon", "edia/vid")).toBeUndefined();
    expect(rankOf("/tank/media", "media")).toBe(0);
    expect(rankOf("/tank/media", "tank")).toBeUndefined();
  });

  it("matches without minding capitals or accents, reading \\ as /", () => {
    const search = readSearchText("ÉDIA\\VID", []);
    expect(search).toEqual({ text: "edia/vid" });
    expect(rankOf("/tank/Média/Vidéo", search?.text ?? "")).toBe(2);
  });

  it("reads a leading / as a name's start, and drops a trailing one", () => {
    expect(readSearchText("/vid/", [])).toEqual({ text: "/vid" });
    expect(rankOf("/tank/video", "/vid")).toBe(1);
    expect(rankOf("/tank/dvd-video", "/vid")).toBeUndefined();
  });

  it("keeps to a machine its name and a colon name, and lists nothing for fewer than two letters", () => {
    expect(readSearchText("NAS:vid", ["nas", "loft"])).toEqual({ text: "vid", hostName: "nas" });
    expect(readSearchText("attic:vid", ["nas"])).toEqual({ text: "attic:vid" });
    expect(readSearchText("v", [])).toBeUndefined();
    expect(readSearchText("/v/", [])).toBeUndefined();
    expect(readSearchText("nas:v", ["nas"])).toBeUndefined();
    const found = [at("nas", "/tank/video"), at("loft", "/video")];
    const search = readSearchText("nas:vid", ["nas", "loft"]);
    expect(search && matchedPlaces(found, search)).toEqual([at("nas", "/tank/video")]);
  });

  it("orders an exact ending first, then whole names, then the shortest, then natural order", () => {
    const found = [
      at("nas", "/old films x"),
      at("nas", "/xfilmsy"),
      at("nas", "/a/films 10"),
      at("nas", "/c/films 2"),
      at("nas", "/a/films 2"),
      at("nas", "/films 2"),
      at("nas", "/a/b/c/films"),
    ];
    expect(matchedPlaces(found, { text: "films" })).toEqual([
      at("nas", "/a/b/c/films"),
      at("nas", "/films 2"),
      at("nas", "/a/films 2"),
      at("nas", "/c/films 2"),
      at("nas", "/a/films 10"),
      at("nas", "/xfilmsy"),
      at("nas", "/old films x"),
    ]);
  });

  it("puts new finds below what is drawn, never moving a drawn row", () => {
    const drawn = [at("nas", "/a/films extra"), at("nas", "/films")];
    const matched = [at("nas", "/films"), at("loft", "/films"), at("nas", "/a/films extra")];
    expect(withNewFinds(drawn, matched)).toEqual([...drawn, at("loft", "/films")]);
  });
});
