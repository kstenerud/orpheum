// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  cleanPath,
  matchingNames,
  middleShortened,
  placeText,
  readTyped,
  shownName,
  spelledAlike,
  typedFolder,
  type HostFolders,
  type PathReading,
} from "./file-picker-path.ts";

// file-picker.md §3.3 and §8, by tables (§11): every row with one machine and with several, a machine
// named z, one name the beginning of another, and folders whose names hold a colon, a space, a
// hyphen or end in a space.

const nas: HostFolders = {
  name: "nas",
  isAnswering: true,
  roots: [{ path: "/tank/media" }, { path: "/tank/media-old" }],
};
const nas2: HostFolders = { name: "nas2", isAnswering: true, roots: [{ path: "/srv/films" }] };
const z: HostFolders = {
  name: "z",
  isAnswering: true,
  roots: [{ path: "/films" }, { path: "/tank/media" }],
};
const attic: HostFolders = { name: "attic", isAnswering: false, roots: [{ path: "/attic" }] };

const one = [nas];
const several = [nas, nas2, z, attic];

const open = (hostName: string, path: string): PathReading => ({
  kind: "open",
  place: { hostName, path },
});
const allNames = ["attic", "nas", "nas2", "z"];

describe("placeText", () => {
  it("writes a folder as scp does among several machines, so it can be typed back", () => {
    expect(placeText("nas", "/tank/media", false)).toBe("nas:/tank/media");
    expect(readTyped(placeText("nas2", "/srv/films", false), several, undefined)).toEqual(
      open("nas2", "/srv/films"),
    );
  });

  it("writes the path alone with one machine", () => {
    expect(placeText("nas", "/tank/media", true)).toBe("/tank/media");
  });
});

describe("cleanPath", () => {
  it.each([
    ["/tank//media/", "/tank/media"],
    ["/tank/./media", "/tank/media"],
    ["/tank/media/../media-old", "/tank/media-old"],
    ["/../..", "/"],
    ["/tank/two words/", "/tank/two words"],
    ["/tank/old /", "/tank/old "],
    ["/tank/a:b", "/tank/a:b"],
  ])("cleans %j to %j", (typed, clean) => {
    expect(cleanPath(typed)).toBe(clean);
  });
});

describe("readTyped among several machines", () => {
  it.each<[string, string | undefined, PathReading]>([
    // nas:/tank/media opens it; the machine's capitals don't matter.
    ["nas:/tank/media", undefined, open("nas", "/tank/media")],
    ["NAS:/tank/media", "z", open("nas", "/tank/media")],
    // One name the beginning of another.
    ["nas2:/srv/films", undefined, open("nas2", "/srv/films")],
    // A machine named z is a machine, not a drive letter.
    ["z:/films", undefined, open("z", "/films")],
    ["Z:/films", "nas", open("z", "/films")],
    // nas: gives that machine's folders.
    ["nas:", undefined, { kind: "machine", hostName: "nas" }],
    ["z:", "nas", { kind: "machine", hostName: "z" }],
    // /path: on the open machine.
    ["/tank/media/two words", "nas", open("nas", "/tank/media/two words")],
    // Several have it at the top, or another beside the open one: which is asked.
    [
      "/tank/media",
      undefined,
      {
        kind: "which",
        places: [
          { hostName: "nas", path: "/tank/media" },
          { hostName: "z", path: "/tank/media" },
        ],
      },
    ],
    // Only another has it: that one is offered, not opened.
    ["/srv/films/a", "nas", { kind: "offer", place: { hostName: "nas2", path: "/srv/films/a" } }],
    // At the top, one machine has it: opened.
    ["/srv/films", undefined, open("nas2", "/srv/films")],
    // nas:films: the path starts with /.
    ["nas:films", undefined, { kind: "refused", refusal: { kind: "needsSlash", hostName: "nas" } }],
    ["films", "nas", { kind: "refused", refusal: { kind: "needsSlash", hostName: undefined } }],
    // An unknown machine, or one not answering: which, and the machines there are.
    [
      "cellar:/tank",
      undefined,
      { kind: "refused", refusal: { kind: "unknownMachine", name: "cellar", hostNames: allNames } },
    ],
    [
      "attic:/attic",
      undefined,
      {
        kind: "refused",
        refusal: { kind: "notAnswering", hostName: "attic", hostNames: allNames },
      },
    ],
    [
      "/attic/films",
      undefined,
      {
        kind: "refused",
        refusal: { kind: "notAnswering", hostName: "attic", hostNames: allNames },
      },
    ],
    // Spaces, quotes, doubled or trailing slashes: cleaned; a name's own spaces stay.
    ["  nas: /tank//media/  ", undefined, open("nas", "/tank/media")],
    ['"/tank/media/two words/"', "nas", open("nas", "/tank/media/two words")],
    ["'/tank/media/old '", "nas", open("nas", "/tank/media/old ")],
    ["/tank/media/old /", "nas", open("nas", "/tank/media/old ")],
    // A colon or a hyphen in a folder's name.
    ["nas:/tank/media/a:b", undefined, open("nas", "/tank/media/a:b")],
    ["/tank/media/a:b", "nas", open("nas", "/tank/media/a:b")],
    ["/tank/media-old/x-y", "nas", open("nas", "/tank/media-old/x-y")],
    // .. and . resolved first, then held to the machine's folders.
    ["nas:/tank/media/../media-old/.", undefined, open("nas", "/tank/media-old")],
    [
      "nas:/tank/media/../../etc",
      undefined,
      {
        kind: "refused",
        refusal: {
          kind: "outside",
          path: "/etc",
          gives: [{ hostName: "nas", roots: ["/tank/media", "/tank/media-old"] }],
        },
      },
    ],
    // One name the beginning of another is not inside it.
    [
      "nas:/tank/med",
      undefined,
      {
        kind: "refused",
        refusal: {
          kind: "outside",
          path: "/tank/med",
          gives: [{ hostName: "nas", roots: ["/tank/media", "/tank/media-old"] }],
        },
      },
    ],
    // Another computer's path for a share.
    [
      "\\\\nas\\media",
      "nas2",
      {
        kind: "refused",
        refusal: { kind: "otherComputer", gives: [{ hostName: "nas2", roots: ["/srv/films"] }] },
      },
    ],
    [
      "Q:\\films",
      "nas2",
      {
        kind: "refused",
        refusal: { kind: "otherComputer", gives: [{ hostName: "nas2", roots: ["/srv/films"] }] },
      },
    ],
    [
      "smb://nas/media",
      "nas2",
      {
        kind: "refused",
        refusal: { kind: "otherComputer", gives: [{ hostName: "nas2", roots: ["/srv/films"] }] },
      },
    ],
    // Outside what any answering machine gives, at the top: says so, and what each gives.
    [
      "/home",
      undefined,
      {
        kind: "refused",
        refusal: {
          kind: "outside",
          path: "/home",
          gives: [
            { hostName: "nas", roots: ["/tank/media", "/tank/media-old"] },
            { hostName: "nas2", roots: ["/srv/films"] },
            { hostName: "z", roots: ["/films", "/tank/media"] },
          ],
        },
      },
    ],
    // Nothing typed.
    ["   ", "nas", { kind: "nothing" }],
  ])("reads %j at %s", (typed, openHostName, reading) => {
    expect(readTyped(typed, several, openHostName)).toEqual(reading);
  });
});

describe("readTyped with one machine", () => {
  it.each<[string, PathReading]>([
    ["/tank/media", open("nas", "/tank/media")],
    ["nas:/tank/media", open("nas", "/tank/media")],
    ["nas:", { kind: "machine", hostName: "nas" }],
    ["films", { kind: "refused", refusal: { kind: "needsSlash", hostName: undefined } }],
    [
      "z:/films",
      {
        kind: "refused",
        refusal: {
          kind: "otherComputer",
          gives: [{ hostName: "nas", roots: ["/tank/media", "/tank/media-old"] }],
        },
      },
    ],
    [
      "cellar:/tank",
      { kind: "refused", refusal: { kind: "unknownMachine", name: "cellar", hostNames: ["nas"] } },
    ],
    [
      "/srv",
      {
        kind: "refused",
        refusal: {
          kind: "outside",
          path: "/srv",
          gives: [{ hostName: "nas", roots: ["/tank/media", "/tank/media-old"] }],
        },
      },
    ],
  ])("reads %j", (typed, reading) => {
    // With one machine, a path is read on it wherever the picker is.
    expect(readTyped(typed, one, undefined)).toEqual(reading);
  });

  it("refuses a machine that is not answering", () => {
    const away = { ...nas, isAnswering: false };
    expect(readTyped("/tank/media", [away], undefined)).toEqual({
      kind: "refused",
      refusal: { kind: "notAnswering", hostName: "nas", hostNames: ["nas"] },
    });
  });
});

describe("typedFolder", () => {
  it.each<[string, string | undefined, ReturnType<typeof typedFolder>]>([
    // The last whole folder's listing is asked, and what follows its / matched against it.
    [
      "nas:/tank/media/Fi",
      undefined,
      { kind: "list", place: { hostName: "nas", path: "/tank/media" }, partial: "Fi" },
    ],
    [
      "/tank/media/two words/",
      "nas",
      { kind: "list", place: { hostName: "nas", path: "/tank/media/two words" }, partial: "" },
    ],
    [
      "/tank/media/a:b/c",
      "nas",
      { kind: "list", place: { hostName: "nas", path: "/tank/media/a:b" }, partial: "c" },
    ],
    // Above the folders a machine gives: the names on the way to them.
    ["nas:/tank/me", undefined, { kind: "names", names: ["media", "media-old"], partial: "me" }],
    ["z:/", undefined, { kind: "names", names: ["films", "tank"], partial: "" }],
    // No machine, no path begun, or a machine not answering: nothing.
    ["/tank/", undefined, { kind: "none" }],
    ["nas:", undefined, { kind: "none" }],
    ["attic:/attic/", undefined, { kind: "none" }],
  ])("suggests from %j at %s", (typed, openHostName, folder) => {
    expect(typedFolder(typed, several, openHostName)).toEqual(folder);
  });

  it("suggests on the one machine there is from the top", () => {
    expect(typedFolder("/tank/media/", one, undefined)).toEqual({
      kind: "list",
      place: { hostName: "nas", path: "/tank/media" },
      partial: "",
    });
  });
});

describe("matchingNames", () => {
  it("keeps the names that begin with what is typed, capitals and accents not mattering", () => {
    expect(matchingNames("cafe", ["Café 2", "cafe 10", "Cafeteria", "Other"])).toEqual([
      "Café 2",
      "cafe 10",
      "Cafeteria",
    ]);
  });

  it("keeps every name when nothing is typed", () => {
    expect(matchingNames("", ["b", "a"])).toEqual(["a", "b"]);
  });
});

describe("spelledAlike", () => {
  it("finds a name spelled the same but for capitals or accents", () => {
    expect(spelledAlike("cafe", ["Other", "Café"])).toBe("Café");
  });

  it("finds none where only the name itself is spelled so", () => {
    expect(spelledAlike("Café", ["Café", "Other"])).toBeUndefined();
  });
});

describe("shownName", () => {
  it.each([
    ["a plain name, unchanged", "Old photos", "Old photos"],
    ["a name with spaces at its ends, unchanged", " name ", " name "],
    ["a newline as its control picture", "one\ntwo", "one␊two"],
    ["a tab as its control picture", "a\tb", "a␉b"],
    ["NUL as its control picture", "a\u0000b", "a␀b"],
    ["escape as its control picture", "a\u001bb", "a␛b"],
    ["delete as its control picture", "a\u007fb", "a␡b"],
    ["a C1 control as the replacement character", "a\u0085b", "a�b"],
    ["every control in a name", "\n\r", "␊␍"],
    ["letters outside ASCII, unchanged", "Café 日本", "Café 日本"],
  ])("shows %s", (_what, name, shown) => {
    expect(shownName(name)).toBe(shown);
  });
});

describe("middleShortened", () => {
  it.each([
    { what: "a text that fits, unchanged", text: "nas:/tank", most: 40, shortened: "nas:/tank" },
    { what: "a text exactly the length, unchanged", text: "abcdef", most: 6, shortened: "abcdef" },
    { what: "one too long, cut in the middle", text: "abcdefg", most: 6, shortened: "abc…fg" },
    {
      what: "a long path, its start and end kept",
      text: "nas:/tank/media/films/older",
      most: 12,
      shortened: "nas:/t…older",
    },
    { what: "an odd room, the head the longer", text: "abcdefghij", most: 5, shortened: "ab…ij" },
    { what: "room for two, the head and the ellipsis", text: "abcdef", most: 2, shortened: "a…" },
    {
      what: "letters beyond the basic plane counted whole",
      text: "😀😀😀😀😀😀",
      most: 4,
      shortened: "😀😀…😀",
    },
  ])("gives $what", ({ text, most, shortened }) => {
    expect(middleShortened(text, most)).toBe(shortened);
    expect(Array.from(middleShortened(text, most)).length).toBeLessThanOrEqual(most);
  });
});
