// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  fromTheStart,
  movedPath,
  parseRoute,
  resumes,
  routeHref,
  startAt,
  startAtOrResume,
  startPositionMsOf,
  systemCheckSlug,
  type PlayStart,
  type Route,
} from "./router.ts";

describe("parseRoute and routeHref", () => {
  it("read back every route they write", () => {
    const routes: Route[] = [
      {
        screen: "browse",
        library: 3,
        sort: "released",
        order: "ascending",
        query: "glass runner & co",
      },
      { screen: "browse", library: 4, sort: "added", query: "tide" },
      { screen: "browse", library: 3, genre: 18, decade: 1980, isUnwatchedOnly: true },
      { screen: "browse", library: 4, query: "tide", genre: 3 },
      { screen: "title", itemId: 12 },
      { screen: "series-page", collectionId: 7 },
      { screen: "series-page", collectionId: 7, season: 2 },
      { screen: "series-page", collectionId: 7, season: 0 },
      { screen: "play", fileId: 9, start: resumes },
      { screen: "play", fileId: 9, start: startAt(982_680) },
      { screen: "play", fileId: 9, start: startAt(982_680), shouldPlayHere: true },
      { screen: "play", fileId: 9, shouldPlayHere: true, start: resumes },
      { screen: "play", fileId: 9, start: startAt(982_680), shouldPlayHere: true, isPaused: true },
      { screen: "play", fileId: 9, itemId: 31, start: resumes },
      { screen: "play", fileId: 9, itemId: 31, start: fromTheStart },
      { screen: "browse" },
      { screen: "browse", library: 3 },
      { screen: "browse", library: 3, sort: "recorded" },
      { screen: "browse", library: 3, sort: "released", order: "ascending" },
      { screen: "browse", library: 3, sort: "name", order: "descending" },
      { screen: "browse", library: 3, view: "folders" },
      { screen: "browse", library: 3, view: "folders", folder: "2024/Summer" },
      { screen: "browse", query: "glass runner & co" },
      { screen: "identify" },
      { screen: "network" },
      { screen: "admin" },
      { screen: "manage" },
      { screen: "libraries" },
      { screen: "library", libraryId: 3 },
      { screen: "new-library" },
      { screen: "files", libraryId: 3 },
      { screen: "user", userId: 5 },
      { screen: "person", personId: 41 },
      { screen: "about" },
      { screen: "devices" },
      { screen: "privacy" },
      { screen: "welcome" },
      { screen: "welcome", step: "discovery" },
      { screen: "this-device" },
      { screen: "settings" },
      { screen: "settings", setting: "tmdbApiKey" },
      { screen: "settings", page: "advanced" },
      { screen: "settings", page: "advanced", setting: "shouldMapPorts" },
      { screen: "register" },
      { screen: "together" },
      { screen: "watch-together" },
      { screen: "casting" },
      { screen: "cast-ready" },
      { screen: "sound-timing" },
      { screen: "calibrate-display" },
    ];
    for (const route of routes) {
      const url = new URL(routeHref(route), "http://orpheum.test");
      expect(parseRoute(url.pathname, url.search)).toEqual(route);
    }
  });

  it("gives Settings' two pages their addresses, landing on a setting where one is named (D836)", () => {
    expect(routeHref({ screen: "settings", setting: "tmdbApiKey" })).toBe(
      "/settings?setting=tmdbApiKey",
    );
    expect(routeHref({ screen: "settings", page: "advanced", setting: "chunkHoldSeconds" })).toBe(
      "/settings/advanced?setting=chunkHoldSeconds",
    );
    expect(parseRoute("/settings/advanced/", "?setting=")).toEqual({
      screen: "settings",
      page: "advanced",
    });
    expect(parseRoute("/settings/elsewhere", "")).toEqual({ screen: "not-found" });
  });

  it("gives Checks an address for each of doctor's checks, by its slug (ruling K3, D831, K62)", () => {
    expect(systemCheckSlug("Hardware encoding on node local")).toBe(
      "hardware-encoding-on-node-local",
    );
    expect(systemCheckSlug(" disk: /srv ")).toBe("disk-srv");
    const route = { screen: "diagnostics", page: "checks", check: "disk-srv" } as const;
    expect(routeHref(route)).toBe("/diagnostics/checks?check=disk-srv");
    expect(parseRoute("/diagnostics/checks", "?check=disk-srv")).toEqual(route);
    expect(parseRoute("/diagnostics/checks", "?check=")).toEqual({
      screen: "diagnostics",
      page: "checks",
    });
  });

  it("opens Overview, Diagnostics and each of its pages at their own addresses (K11, K60)", () => {
    expect(parseRoute("/overview", "")).toEqual({ screen: "overview" });
    expect(parseRoute("/diagnostics/", "")).toEqual({ screen: "diagnostics" });
    for (const page of [
      "checks",
      "problem-reports",
      "unexplained-failures",
      "resource-use",
      "debug-tools",
    ] as const) {
      expect(parseRoute(`/diagnostics/${page}`, "")).toEqual({ screen: "diagnostics", page });
      expect(routeHref({ screen: "diagnostics", page })).toBe(`/diagnostics/${page}`);
    }
    expect(parseRoute("/diagnostics/elsewhere", "")).toEqual({ screen: "not-found" });
  });

  it("moves the old addresses to the pages that took their place (the plan's slice 6b)", () => {
    expect(parseRoute("/needs-attention", "")).toEqual({ screen: "overview" });
    expect(parseRoute("/developer", "")).toEqual({ screen: "diagnostics", page: "debug-tools" });
    expect(parseRoute("/system", "?check=disk-srv")).toEqual({
      screen: "diagnostics",
      page: "checks",
      check: "disk-srv",
    });
    // The Compose files point at the System page: it still answers, as This machine (K64).
    expect(parseRoute("/system", "")).toEqual({ screen: "system" });
  });

  it("gives This machine an address for one machine's facts (K64)", () => {
    const route = { screen: "system", node: "local" } as const;
    expect(routeHref(route)).toBe("/system?node=local");
    expect(parseRoute("/system", "?node=local")).toEqual(route);
  });

  it("gives Updates and backups' Backups part an address of its own (K11)", () => {
    const route = { screen: "update", part: "backups" } as const;
    expect(routeHref(route)).toBe("/update?part=backups");
    expect(parseRoute("/update", "?part=backups")).toEqual(route);
    expect(parseRoute("/update/", "?part=other")).toEqual({ screen: "update" });
    expect(routeHref({ screen: "update" })).toBe("/update");
  });

  it("leads a section's old page to Advanced settings and the keys' to the short page, keeping the setting (D836)", () => {
    expect(movedPath("/settings/slow-links", "?setting=chunkHoldSeconds")).toBe(
      "/settings/advanced?setting=chunkHoldSeconds",
    );
    expect(parseRoute("/settings/remote-access/", "")).toEqual({
      screen: "settings",
      page: "advanced",
    });
    expect(parseRoute("/settings/keys", "?setting=tmdbApiKey")).toEqual({
      screen: "settings",
      setting: "tmdbApiKey",
    });
  });

  it("routes a link's one letter in either case, as an upper-case QR opens it (D776 §1, §3)", () => {
    for (const pathname of ["/r", "/R", "/s", "/S/"]) {
      expect(parseRoute(pathname, "")).toEqual({ screen: "register" });
    }
    for (const pathname of ["/t", "/T", "/together"]) {
      expect(parseRoute(pathname, "")).toEqual({ screen: "together" });
    }
    expect(routeHref({ screen: "register" })).toBe("/r");
    for (const pathname of ["/register", "/rs", "/x"]) {
      expect(parseRoute(pathname, "")).toEqual({ screen: "not-found" });
    }
  });

  it("names nothing it does not know, and never guesses an id", () => {
    for (const pathname of [
      "/titles/abc",
      "/titles/0",
      "/titles/12/extra",
      "/nowhere",
      "/welcome/posters",
      "/libraries/1/other",
      "/libraries/0",
      "/libraries/newer",
    ]) {
      expect(parseRoute(pathname, "")).toEqual({ screen: "not-found" });
    }
    expect(parseRoute("/", "")).toEqual({ screen: "home" });
    for (const chips of [
      "?genre=0",
      "?genre=drama",
      "?decade=1985",
      "?decade=80",
      "?unwatched=yes",
    ]) {
      expect(parseRoute("/browse", chips)).toEqual({ screen: "browse" });
    }
    for (const at of ["?at=-5", "?at=1.5", "?at=soon", "?at=", "?item=0", "?item=-3", "?item=x"]) {
      expect(parseRoute("/play/9", at)).toEqual({ screen: "play", fileId: 9, start: resumes });
    }
  });

  // D722: every library together is gone, so a library named "all", or not a library's id, names
  // none, and the page then opens the person's first library.
  it("reads a library named all, or by no id, as none named", () => {
    for (const search of ["?library=all", "?library=", "?library=0", "?library=x", ""]) {
      expect(parseRoute("/browse", search)).toEqual({ screen: "browse" });
    }
    expect(parseRoute("/browse", "?library=all&sort=added")).toEqual({
      screen: "browse",
      sort: "added",
    });
    expect(parseRoute("/browse", "?library=3")).toEqual({ screen: "browse", library: 3 });
  });

  // D722: Films and Series are gone; an address of either, a bookmark or a link from before, opens
  // Home, what it asked for dropped, as no list of one library is what it was.
  it("moves Films and Series to Home, their query dropped", () => {
    for (const pathname of ["/films", "/films/", "/series", "/series/"]) {
      expect(movedPath(pathname, "?sort=added&genre=18")).toBe("/");
      expect(parseRoute(pathname, "?sort=added&genre=18")).toEqual({ screen: "home" });
    }
    expect(movedPath("/remote-access", "?x=1")).toBe("/network?x=1");
    expect(movedPath("/series/7", "")).toBeUndefined();
    expect(parseRoute("/series/7", "")).toEqual({ screen: "series-page", collectionId: 7 });
    expect(movedPath("/browse", "?library=3")).toBeUndefined();
  });

  // D838 K1, K70: a loader's code lands on Devices, its query kept, as the loader still sends
  // /account?code= (answer 8.1); Account without one stays; Switch user or sign out is Account now.
  it("moves a loader's code from Account to Devices, and Switch user to Account", () => {
    expect(movedPath("/account", "?code=AB12&key=k")).toBe("/devices?code=AB12&key=k");
    expect(movedPath("/account", "")).toBeUndefined();
    expect(movedPath("/account", "?x=1")).toBeUndefined();
    expect(movedPath("/switch-user", "?x=1")).toBe("/account");
    expect(parseRoute("/switch-user", "")).toEqual({ screen: "account" });
  });

  // The device lab went (D555 §12): its addresses name nothing; its sound timing test stayed, a page
  // of This device's (the owner, 2026-11-25).
  it("reaches the sound timing test under This device, and the lab's old addresses name nothing", () => {
    expect(parseRoute("/this-device/sound-timing", "")).toEqual({ screen: "sound-timing" });
    expect(parseRoute("/this-device/sound-timing/", "")).toEqual({ screen: "sound-timing" });
    expect(parseRoute("/lab", "")).toEqual({ screen: "not-found" });
    expect(routeHref({ screen: "calibrate-display" })).toBe("/this-device/calibrate-display");
    expect(routeHref({ screen: "local-check-trial" })).toBe("/this-device/local-check-trial");
    expect(parseRoute("/this-device/local-check-trial", "")).toEqual({
      screen: "local-check-trial",
    });
    expect(parseRoute("/this-device/calibrate-display/", "")).toEqual({
      screen: "calibrate-display",
    });
    expect(parseRoute("/lab/sound", "")).toEqual({ screen: "not-found" });
    expect(parseRoute("/lab/extend/player", "")).toEqual({ screen: "not-found" });
  });

  it("gives the admin's pages /admin and the person's own /manage (D725 §1)", () => {
    expect(parseRoute("/admin", "")).toEqual({ screen: "admin" });
    expect(routeHref({ screen: "admin" })).toBe("/admin");
    expect(parseRoute("/manage", "")).toEqual({ screen: "manage" });
    expect(routeHref({ screen: "manage" })).toBe("/manage");
  });
});

describe("a Play page's start (PlayStart)", () => {
  it("resolves each cause to the position it asks for", () => {
    const cases: readonly (readonly [string, PlayStart, number | undefined])[] = [
      ["where the person left it: the server's answer", resumes, undefined],
      ["from the start", fromTheStart, 0],
      ["at a place given", startAt(982_680), 982_680],
      ["at a place known", startAtOrResume(61_000), 61_000],
      ["no place known: where the person left it", startAtOrResume(undefined), undefined],
    ];
    for (const [cause, start, positionMs] of cases) {
      expect(startPositionMsOf(start), cause).toBe(positionMs);
    }
  });

  it("says a start at 0:00 the one way, so an address reads it back as written", () => {
    expect(startAt(0)).toEqual(fromTheStart);
    expect(startAtOrResume(0)).toEqual(fromTheStart);
    expect(parseRoute("/play/9", "?at=0")).toEqual({
      screen: "play",
      fileId: 9,
      start: fromTheStart,
    });
    expect(routeHref({ screen: "play", fileId: 9, start: startAt(61_000.4) })).toBe(
      "/play/9?at=61000",
    );
  });
});
