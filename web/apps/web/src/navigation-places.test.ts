// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { layoutOf } from "./layout-decision.ts";

import {
  accountRows,
  currentPlace,
  favoritesRoom,
  isListedByAdmin,
  isOwnScreen,
  isAdminScreen,
  navigationFormOf,
  navigationPlaces,
  shownLibraryIds,
  type LibraryOrder,
  type NavigationForm,
  type NavigationPlace,
} from "./navigation-places.ts";

/** A place as a word: a library's with its id. */
function word(place: NavigationPlace | undefined): string {
  if (place === undefined) {
    return "none";
  }
  return place.kind === "library" ? `library ${String(place.libraryId)}` : place.kind;
}

/** Who a test draws for, and the favorites its rail has room for: five where it does not say. */
interface Drawn {
  readonly isAdmin: boolean;
  readonly isBrowsingMasked?: boolean;
  readonly roomForFavorites?: number;
}

/** A form's places as words, for an admin or not. */
function words(form: NavigationForm, order: LibraryOrder, drawn: Drawn): string {
  return navigationPlaces(form, drawn, { order, roomForFavorites: drawn.roomForFavorites ?? 5 })
    .map(word)
    .join(", ");
}

const viewer = { isAdmin: false };
const admin = { isAdmin: true };

/** Seven libraries, the first six of them favorites. */
const seven: LibraryOrder = { libraryIds: [4, 2, 9, 1, 7, 3, 8], favoriteCount: 6 };
const three: LibraryOrder = { libraryIds: [4, 2, 9], favoriteCount: 1 };
const four: LibraryOrder = { libraryIds: [4, 2, 9, 1], favoriteCount: 3 };
const none: LibraryOrder = { libraryIds: [], favoriteCount: 0 };

/** The navigation's form for a device that is or is not a television, at a phone's width or wider. */
function formFor(device: {
  readonly isTelevision: boolean;
  readonly isPhoneWidth: boolean;
}): string {
  const layout = layoutOf({
    kind: device.isTelevision ? "television" : "computer",
    input: device.isTelevision ? "remote" : "mouse",
    isUpright: false,
    isNarrow: device.isPhoneWidth,
    isShort: false,
  });
  return navigationFormOf[layout.form];
}

describe("the navigation's form", () => {
  it("is a television's whatever the width, tabs at a phone's width, else the rail", () => {
    expect(formFor({ isTelevision: true, isPhoneWidth: false })).toBe("television");
    expect(formFor({ isTelevision: true, isPhoneWidth: true })).toBe("television");
    expect(formFor({ isTelevision: false, isPhoneWidth: true })).toBe("tabs");
    expect(formFor({ isTelevision: false, isPhoneWidth: false })).toBe("rail");
  });
});

describe("the favorites a rail has room for", () => {
  it("are as many whole items as the room holds, five at most, none in no room", () => {
    expect(favoritesRoom(0, 56)).toBe(0);
    expect(favoritesRoom(55, 56)).toBe(0);
    expect(favoritesRoom(56, 56)).toBe(1);
    expect(favoritesRoom(167, 56)).toBe(2);
    expect(favoritesRoom(280, 56)).toBe(5);
    expect(favoritesRoom(2000, 56)).toBe(5);
    expect(favoritesRoom(-40, 56)).toBe(0);
    expect(favoritesRoom(300, 0)).toBe(0);
    expect(favoritesRoom(Number.NaN, 56)).toBe(0);
  });
});

describe("the places of a rail", () => {
  it("are Home, the favorites that fit, Libraries and Manage for one who does not administer", () => {
    expect(words("rail", seven, viewer)).toBe(
      "home, library 4, library 2, library 9, library 1, library 7, libraries, manage",
    );
  });

  it("show five favorites at most, however much room there is, and fewer in less", () => {
    expect(shownLibraryIds("rail", seven, 40)).toEqual([4, 2, 9, 1, 7]);
    expect(shownLibraryIds("rail", seven, 2)).toEqual([4, 2]);
    expect(shownLibraryIds("rail", seven, 0)).toEqual([]);
    expect(shownLibraryIds("rail", seven, -1)).toEqual([]);
  });

  it("show no library below the line, whatever the room", () => {
    expect(shownLibraryIds("rail", three, 5)).toEqual([4]);
    expect(words("rail", three, viewer)).toBe("home, library 4, libraries, manage");
  });

  it("have Admin for an admin, then Manage, and no place of their own for what needs attention (the owner, 2026-12-16)", () => {
    expect(words("rail", three, admin)).toBe("home, library 4, libraries, admin, manage");
    expect(words("rail", three, viewer)).toBe("home, library 4, libraries, manage");
  });

  it("are Home, Libraries and Manage with no favorite and with no library", () => {
    expect(words("rail", { libraryIds: [4, 2], favoriteCount: 0 }, viewer)).toBe(
      "home, libraries, manage",
    );
    expect(words("rail", none, viewer)).toBe("home, libraries, manage");
  });
});

describe("the places of a television's rail", () => {
  it("are a rail's: Home, the favorites that fit, Libraries, Admin for an admin, and Manage", () => {
    expect(words("television", seven, { ...admin, roomForFavorites: 3 })).toBe(
      "home, library 4, library 2, library 9, libraries, admin, manage",
    );
    expect(words("television", seven, { ...viewer, roomForFavorites: 3 })).toBe(
      "home, library 4, library 2, library 9, libraries, manage",
    );
  });
});

describe("a phone's tabs (D755 §1)", () => {
  it("are Home, Libraries and You, however many libraries and favorites the person has", () => {
    for (const order of [none, three, four, seven]) {
      expect(words("tabs", order, viewer)).toBe("home, libraries, manage");
    }
  });

  it("hold no Server for an admin, You's list holding it (R81)", () => {
    expect(words("tabs", seven, { ...admin, roomForFavorites: 5 })).toBe("home, libraries, manage");
  });
});

describe("the places of one whose rights lack browsing, a Watch Together guest's (D871 §12)", () => {
  it("lead to no library on any form, the core refusing each, and keep Admin and Manage", () => {
    const guest = { ...viewer, isBrowsingMasked: true };
    expect(words("rail", seven, guest)).toBe("manage");
    expect(words("television", seven, guest)).toBe("manage");
    expect(words("tabs", seven, guest)).toBe("manage");
    expect(words("rail", seven, { ...admin, isBrowsingMasked: true })).toBe("admin, manage");
  });
});

describe("the account's rows", () => {
  const person = {
    isAdmin: false,
    isShowingDeveloperPages: false,
    isSignedIn: true,
  };

  it("are Account, Devices, This device, Library order, Report a problem and Sign out, a rail's and a television's alike (R82, D838 K1)", () => {
    const ofRail = [
      "account",
      "devices",
      "thisDevice",
      "libraryOrdering",
      "reportProblem",
      "signOut",
    ];
    expect(accountRows("rail", person)).toEqual(ofRail);
    expect(accountRows("television", person)).toEqual(ofRail);
    expect(accountRows("rail", { ...person, isShowingDeveloperPages: true })).toEqual([
      "account",
      "devices",
      "thisDevice",
      "libraryOrdering",
      "uiGallery",
      "reportProblem",
      "signOut",
    ]);
  });

  it("are on a phone Server first for an admin (R81) and About before Sign out, a phone having no panel's wordmark", () => {
    expect(accountRows("tabs", { ...person, isAdmin: true })).toEqual([
      "server",
      "account",
      "devices",
      "thisDevice",
      "libraryOrdering",
      "reportProblem",
      "about",
      "signOut",
    ]);
    expect(accountRows("tabs", person)).not.toContain("server");
    expect(accountRows("rail", { ...person, isAdmin: true })).not.toContain("server");
    expect(accountRows("rail", person)).not.toContain("about");
  });

  it("offer no report of a problem where no one is signed in, whom the server refuses (D524 §2)", () => {
    expect(accountRows("rail", { ...person, isSignedIn: false })).not.toContain("reportProblem");
    expect(accountRows("rail", { ...person, isSignedIn: false })).not.toContain("signOut");
  });

  it("offer no Library order where browsing is masked, its page reading the libraries (D871 §12)", () => {
    expect(accountRows("rail", { ...person, isBrowsingMasked: true })).toEqual([
      "account",
      "devices",
      "thisDevice",
      "reportProblem",
      "signOut",
    ]);
  });

  it("have the UI gallery for a developer who does not administer, and not for an admin", () => {
    expect(accountRows("rail", { ...person, isShowingDeveloperPages: true })).toContain(
      "uiGallery",
    );
    expect(
      accountRows("rail", { ...person, isShowingDeveloperPages: true, isAdmin: true }),
    ).not.toContain("uiGallery");
    expect(accountRows("rail", { ...person, isAdmin: true })).not.toContain("uiGallery");
  });
});

describe("the place the person is at", () => {
  const rail = navigationPlaces("rail", admin, { order: seven, roomForFavorites: 2 });
  const viewersRail = navigationPlaces("rail", viewer, { order: seven, roomForFavorites: 2 });
  const tabs = navigationPlaces("tabs", admin, { order: three, roomForFavorites: 0 });

  it("is Home at Home", () => {
    expect(word(currentPlace(rail, { screen: "home" }))).toBe("home");
  });

  it("is a library's own place in a library shown, and Libraries in one that is not", () => {
    expect(word(currentPlace(rail, { screen: "browse", library: 2 }))).toBe("library 2");
    expect(word(currentPlace(rail, { screen: "browse", library: 9 }))).toBe("libraries");
    expect(word(currentPlace(rail, { screen: "browse", library: 8 }))).toBe("libraries");
    expect(word(currentPlace(rail, { screen: "browse" }))).toBe("libraries");
  });

  it("is Libraries in any library on a phone, and You at Server's pages and Devices there (R81)", () => {
    expect(word(currentPlace(tabs, { screen: "browse", library: 9 }))).toBe("libraries");
    expect(word(currentPlace(tabs, { screen: "overview" }))).toBe("manage");
    expect(word(currentPlace(tabs, { screen: "devices" }))).toBe("manage");
    expect(word(currentPlace(rail, { screen: "devices" }))).toBe("manage");
  });

  it("is Admin at each of the admin's pages, what needs attention among them (the owner, 2026-12-16)", () => {
    for (const route of [
      { screen: "overview" },
      { screen: "identify" },
      { screen: "libraries" },
      { screen: "library", libraryId: 4 },
      { screen: "new-library" },
      { screen: "files", libraryId: 4 },
      { screen: "users" },
      { screen: "user", userId: 2 },
      { screen: "settings" },
      { screen: "jobs" },
      { screen: "failed-files" },
      { screen: "system" },
      { screen: "network" },
      { screen: "update" },
      { screen: "ui-gallery" },
    ] as const) {
      expect(word(currentPlace(rail, route)), route.screen).toBe("admin");
    }
  });

  it("is Manage at the person's own pages, Manage's own address among them, and at the UI gallery for one without Admin", () => {
    for (const route of [
      { screen: "manage" },
      { screen: "account" },
      { screen: "this-device" },
      { screen: "sound-timing" },
      { screen: "calibrate-display" },
      { screen: "ui-gallery" },
    ] as const) {
      expect(word(currentPlace(viewersRail, route)), route.screen).toBe("manage");
    }
    // About is a page of its own (the owner, 2026-12-16): no list beside it, and at no place.
    expect(isOwnScreen("about", false)).toBe(false);
    expect(word(currentPlace(viewersRail, { screen: "about" }))).toBe("none");
  });

  it("is none at a title's page, a person's and a page not found", () => {
    expect(word(currentPlace(rail, { screen: "title", itemId: 1 }))).toBe("none");
    expect(word(currentPlace(rail, { screen: "person", personId: 1 }))).toBe("none");
    expect(word(currentPlace(rail, { screen: "not-found" }))).toBe("none");
  });
});

describe("Admin's pages (D722 §9, D725 §1)", () => {
  it("are an admin's, Admin's own address among them, and the UI gallery for whoever has Admin", () => {
    for (const screen of ["admin", "identify", "library", "user", "settings", "update"] as const) {
      expect(isAdminScreen(screen, false), screen).toBe(true);
    }
    expect(isAdminScreen("ui-gallery", true)).toBe(true);
    expect(isAdminScreen("ui-gallery", false)).toBe(false);
    expect(isAdminScreen("about", true)).toBe(false);
    expect(isAdminScreen("manage", true)).toBe(false);
    expect(
      word(
        currentPlace(
          navigationPlaces("rail", admin, {
            order: seven,
            roomForFavorites: 2,
          }),
          { screen: "admin" },
        ),
      ),
    ).toBe("admin");
  });

  it("are named by its list where each is a page of its own, never a page beneath one or Admin itself", () => {
    expect(isListedByAdmin({ screen: "diagnostics" })).toBe(true);
    expect(isListedByAdmin({ screen: "overview" })).toBe(true);
    // This machine and Activity are beneath Diagnostics (K60).
    expect(isListedByAdmin({ screen: "system" })).toBe(false);
    expect(isListedByAdmin({ screen: "jobs" })).toBe(false);
    expect(isListedByAdmin({ screen: "ui-gallery" })).toBe(true);
    expect(isListedByAdmin({ screen: "settings" })).toBe(true);
    expect(isListedByAdmin({ screen: "settings", page: "advanced" })).toBe(false);
    expect(isListedByAdmin({ screen: "library", libraryId: 1 })).toBe(false);
    expect(isListedByAdmin({ screen: "admin" })).toBe(false);
  });
});
