// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  accountRows,
  currentPlace,
  favoritesRoom,
  hasLibrariesPlace,
  isListedByAdmin,
  isAdminScreen,
  navigationForm,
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
  readonly needsAttention: boolean;
  readonly roomForFavorites?: number;
}

/** A form's places as words, for an admin or not, with something needing attention or not. */
function words(form: NavigationForm, order: LibraryOrder, drawn: Drawn): string {
  return navigationPlaces(form, drawn, { order, roomForFavorites: drawn.roomForFavorites ?? 5 })
    .map(word)
    .join(", ");
}

const viewer = { isAdmin: false, needsAttention: false };
const admin = { isAdmin: true, needsAttention: false };
const adminWarned = { isAdmin: true, needsAttention: true };

/** Seven libraries, the first six of them favorites. */
const seven: LibraryOrder = { libraryIds: [4, 2, 9, 1, 7, 3, 8], favoriteCount: 6 };
const three: LibraryOrder = { libraryIds: [4, 2, 9], favoriteCount: 1 };
const four: LibraryOrder = { libraryIds: [4, 2, 9, 1], favoriteCount: 3 };
const none: LibraryOrder = { libraryIds: [], favoriteCount: 0 };

describe("the navigation's form", () => {
  it("is a television's whatever the width, tabs at a phone's width, else the rail", () => {
    expect(navigationForm({ isTelevision: true, isPhoneWidth: false })).toBe("television");
    expect(navigationForm({ isTelevision: true, isPhoneWidth: true })).toBe("television");
    expect(navigationForm({ isTelevision: false, isPhoneWidth: true })).toBe("tabs");
    expect(navigationForm({ isTelevision: false, isPhoneWidth: false })).toBe("rail");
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

  it("have Admin for an admin, then Manage, and Attention before it only while something needs it", () => {
    expect(words("rail", three, admin)).toBe("home, library 4, libraries, admin, manage");
    expect(words("rail", three, adminWarned)).toBe(
      "home, library 4, libraries, attention, admin, manage",
    );
    expect(words("rail", three, { isAdmin: false, needsAttention: true })).toBe(
      "home, library 4, libraries, manage",
    );
  });

  it("are Home, Libraries and Manage with no favorite and with no library", () => {
    expect(words("rail", { libraryIds: [4, 2], favoriteCount: 0 }, viewer)).toBe(
      "home, libraries, manage",
    );
    expect(words("rail", none, viewer)).toBe("home, libraries, manage");
  });
});

describe("the places of a television's rail", () => {
  it("are Home, the favorites that fit, Libraries and Manage, with no admin's place", () => {
    expect(words("television", seven, { ...adminWarned, roomForFavorites: 3 })).toBe(
      "home, library 4, library 2, library 9, libraries, manage",
    );
    expect(words("television", seven, { ...viewer, roomForFavorites: 3 })).toBe(
      "home, library 4, library 2, library 9, libraries, manage",
    );
  });
});

describe("a phone's tabs", () => {
  it("are every library, favorite or not, while there are three at most, with no Libraries tab", () => {
    expect(words("tabs", three, viewer)).toBe("home, library 4, library 2, library 9");
    expect(hasLibrariesPlace("tabs", three)).toBe(false);
    expect(words("tabs", none, viewer)).toBe("home");
  });

  it("are the first two favorites and Libraries once there are four libraries", () => {
    expect(words("tabs", four, viewer)).toBe("home, library 4, library 2, libraries");
    expect(hasLibrariesPlace("tabs", four)).toBe(true);
    expect(words("tabs", seven, viewer)).toBe("home, library 4, library 2, libraries");
  });

  it("are fewer favorites, then Libraries, for one with four libraries and under two favorites", () => {
    expect(words("tabs", { libraryIds: [4, 2, 9, 1], favoriteCount: 1 }, viewer)).toBe(
      "home, library 4, libraries",
    );
    expect(words("tabs", { libraryIds: [4, 2, 9, 1], favoriteCount: 0 }, viewer)).toBe(
      "home, libraries",
    );
  });

  it("take no count of a rail's room, and hold no admin's place nor Manage: the drawer does", () => {
    expect(words("tabs", three, { ...adminWarned, roomForFavorites: 0 })).toBe(
      "home, library 4, library 2, library 9",
    );
  });
});

describe("the account's rows", () => {
  const person = {
    isAdmin: false,
    showsDeveloperPages: false,
    canSwitchHousehold: false,
    isSignedIn: true,
  };

  it("are Account, This device, About and Report a problem, and on a phone's drawer Sign out (D725 §2)", () => {
    expect(accountRows("rail", person)).toEqual([
      "account",
      "thisDevice",
      "about",
      "reportProblem",
    ]);
    expect(accountRows("tabs", person)).toEqual([...accountRows("rail", person), "signOut"]);
  });

  it("have Switch household before Sign out for one who can", () => {
    expect(accountRows("tabs", { ...person, canSwitchHousehold: true })).toEqual([
      "account",
      "thisDevice",
      "about",
      "reportProblem",
      "switchHousehold",
      "signOut",
    ]);
  });

  it("offer no report of a problem where no one is signed in, whom the server refuses (D524 §2)", () => {
    expect(accountRows("tabs", { ...person, isSignedIn: false })).toEqual([
      "account",
      "thisDevice",
      "about",
      "signOut",
    ]);
  });

  it("have the UI gallery for a developer who does not administer, and not for an admin", () => {
    expect(accountRows("rail", { ...person, showsDeveloperPages: true })).toContain("uiGallery");
    expect(
      accountRows("rail", { ...person, showsDeveloperPages: true, isAdmin: true }),
    ).not.toContain("uiGallery");
    expect(accountRows("rail", { ...person, isAdmin: true })).not.toContain("uiGallery");
  });

  it("are This device and Account on a television, whoever it is", () => {
    expect(
      accountRows("television", {
        isAdmin: true,
        showsDeveloperPages: true,
        canSwitchHousehold: true,
        isSignedIn: true,
      }),
    ).toEqual(["thisDevice", "account"]);
  });

  it("leave Switch household, as Sign out, to Switch user or sign out on the rail (D726 §2)", () => {
    const rows = accountRows("rail", { ...person, canSwitchHousehold: true });
    expect(rows).not.toContain("switchHousehold");
    expect(rows).not.toContain("signOut");
  });
});

describe("the place the person is at", () => {
  const rail = navigationPlaces("rail", adminWarned, { order: seven, roomForFavorites: 2 });
  const viewersRail = navigationPlaces("rail", viewer, { order: seven, roomForFavorites: 2 });
  const tabsOfThree = navigationPlaces("tabs", viewer, { order: three, roomForFavorites: 0 });

  it("is Home at Home", () => {
    expect(word(currentPlace(rail, { screen: "home" }))).toBe("home");
  });

  it("is a library's own place in a library shown, and Libraries in one that is not", () => {
    expect(word(currentPlace(rail, { screen: "browse", library: 2 }))).toBe("library 2");
    expect(word(currentPlace(rail, { screen: "browse", library: 9 }))).toBe("libraries");
    expect(word(currentPlace(rail, { screen: "browse", library: 8 }))).toBe("libraries");
    expect(word(currentPlace(rail, { screen: "browse" }))).toBe("libraries");
  });

  it("is a library's own tab on a phone with three, and none in a library the order does not hold", () => {
    expect(word(currentPlace(tabsOfThree, { screen: "browse", library: 9 }))).toBe("library 9");
    expect(word(currentPlace(tabsOfThree, { screen: "browse", library: 77 }))).toBe("none");
  });

  it("is Admin at each of the admin's pages, and Attention at what needs attention", () => {
    for (const route of [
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
    expect(word(currentPlace(rail, { screen: "needs-attention" }))).toBe("attention");
  });

  it("is Manage at the person's own pages, Manage's own address among them, and at the UI gallery for one without Admin", () => {
    for (const route of [
      { screen: "manage" },
      { screen: "account" },
      { screen: "this-device" },
      { screen: "sound-timing" },
      { screen: "about" },
      { screen: "ui-gallery" },
    ] as const) {
      expect(word(currentPlace(viewersRail, route)), route.screen).toBe("manage");
    }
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
          navigationPlaces("rail", adminWarned, {
            order: seven,
            roomForFavorites: 2,
          }),
          { screen: "admin" },
        ),
      ),
    ).toBe("admin");
  });

  it("are named by its list where each is a page of its own, never a page beneath one or Admin itself", () => {
    expect(isListedByAdmin({ screen: "system" })).toBe(true);
    expect(isListedByAdmin({ screen: "ui-gallery" })).toBe(true);
    expect(isListedByAdmin({ screen: "settings" })).toBe(true);
    expect(isListedByAdmin({ screen: "settings", page: "keys" })).toBe(false);
    expect(isListedByAdmin({ screen: "library", libraryId: 1 })).toBe(false);
    expect(isListedByAdmin({ screen: "admin" })).toBe(false);
  });
});
