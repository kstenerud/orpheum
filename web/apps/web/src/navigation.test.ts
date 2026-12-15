// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { createNavigation, type Navigation } from "./navigation.ts";
import { resumes, routeHref, type Route } from "./router.ts";
import { fakePlace, steppingLater, testOrigin, type FakePlace } from "./test-services.tsx";

describe("a page that moved (D538 §11)", () => {
  it("opens Network at Remote access's old address, which it replaces with its own", () => {
    const place = fakePlace("/remote-access?from=welcome");
    const navigation = createNavigation(place, false);
    expect(navigation.route()).toEqual({ screen: "network" });
    expect(place.addresses).toEqual(["/network?from=welcome"]);
  });
});

describe("navigation's Up (D367 §7)", () => {
  const isSeries = (route: Route): boolean =>
    route.screen === "series-page" && route.collectionId === 5;

  it("keeps the addresses of this app's entries behind each one it adds, the nearest last", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "series-page", collectionId: 5 });
    navigation.replace({ screen: "series-page", collectionId: 5, season: 2 });
    navigation.go({ screen: "title", itemId: 12 });
    expect(navigation.behind()).toEqual([
      { screen: "home" },
      { screen: "series-page", collectionId: 5, season: 2 },
    ]);
    // A reload reads them from the entry's state, as the browser keeps it.
    expect(createNavigation(place, false).behind()).toHaveLength(2);
  });

  it("goes back to the nearest parent behind, however far, so Back after it never comes down", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "series-page", collectionId: 5 });
    navigation.go({ screen: "title", itemId: 12 });
    navigation.go({ screen: "play", fileId: 30, start: resumes });
    navigation.up({ screen: "series-page", collectionId: 5, season: 2 }, isSeries);
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5 });
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
    navigation.back();
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  it("puts the parent in place of the page where none is behind, adding no entry", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "play", fileId: 30, start: resumes });
    navigation.up({ screen: "series-page", collectionId: 5, season: 2 }, isSeries);
    expect(place.addresses).toEqual(["/", "/series/5?season=2"]);
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
    navigation.back();
    expect(navigation.route()).toEqual({ screen: "home" });
  });
});

describe("createNavigation", () => {
  it("reads the address, moves to a route and hears the back button", () => {
    const place = fakePlace("/titles/4");
    const navigation = createNavigation(place);
    const heard: string[] = [];
    navigation.subscribe(() => heard.push(navigation.route().screen));
    expect(navigation.route()).toEqual({ screen: "title", itemId: 4 });
    navigation.go({ screen: "browse", query: "metro" });
    expect(place.location.search).toBe("?query=metro");
    place.back("/browse?library=2");
    expect(heard).toEqual(["browse", "browse"]);
  });

  it("reads the origin and fragment, and replaces the current address in the history", () => {
    const place = fakePlace("/register#abc_DEF-123");
    const navigation = createNavigation(place);
    expect(navigation.origin()).toBe(testOrigin);
    expect(navigation.fragment()).toBe("abc_DEF-123");
    navigation.replace({ screen: "browse", library: 1 });
    expect(place.addresses).toEqual(["/browse?library=1"]);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(navigation.fragment()).toBe("");
  });
});

describe("navigation's back", () => {
  it("goes back to the entry before when it is this app's, and up in place when none is", () => {
    const place = fakePlace("/titles/12");
    const navigation = createNavigation(place);
    navigation.back({ screen: "series-page", collectionId: 5, season: 2 });
    expect(place.addresses).toEqual(["/series/5?season=2"]);
    navigation.go({ screen: "title", itemId: 13 });
    navigation.back({ screen: "browse", library: 1 });
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5, season: 2 });
    // Up again never returns to the page it went up from.
    navigation.back({ screen: "series-page", collectionId: 5 });
    navigation.back({ screen: "browse", library: 2 });
    expect(navigation.route()).toEqual({ screen: "browse", library: 2 });
  });

  it("knows an entry this app wrote after the page is loaded again", () => {
    const place = fakePlace("/browse?library=1");
    createNavigation(place).go({ screen: "title", itemId: 10 });
    const reloaded = createNavigation(place);
    reloaded.back({ screen: "browse", library: 2 });
    expect(reloaded.route()).toEqual({ screen: "browse", library: 1 });
  });
});

describe("navigation's notes on history entries", () => {
  it("goes nowhere back with no up where the entry before is not this app's, as a remote's Back on a page with no Back of its own", () => {
    const place = fakePlace("/browse?library=1");
    const navigation = createNavigation(place);
    expect(navigation.back()).toBe(false);
    expect(place.addresses).toEqual(["/browse?library=1"]);
    navigation.go({ screen: "browse", query: "" });
    expect(navigation.back()).toBe(true);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
  });

  it("keeps a note with the entry left, written just before go leaves it, and reads it back on returning", () => {
    const place = fakePlace("/browse?library=1");
    const navigation = createNavigation(place);
    navigation.beforeLeaving(() => {
      navigation.noteOnEntry({ href: `/left-from${place.location.pathname}`, ordinal: 0 });
    });
    navigation.go({ screen: "title", itemId: 4 });
    expect(navigation.entryNote()).toBeUndefined();
    navigation.back();
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(navigation.entryNote()).toEqual({ href: "/left-from/browse", ordinal: 0 });
    // The note rides beside what the entry already kept: it is still this app's.
    expect(navigation.back({ screen: "browse", library: 2 })).toBe(true);
    expect(navigation.route()).toEqual({ screen: "browse", library: 2 });
  });
});

describe("a Play page the browser's Back or Forward returns to (D383 §1)", () => {
  /** Home, then film 30's Play page noting its title 12, then film 31's noting 13, then home. */
  function watchedTwo(): { readonly place: FakePlace; readonly navigation: Navigation } {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false, false);
    navigation.go({ screen: "play", fileId: 30, start: resumes });
    navigation.noteInPlace({ screen: "title", itemId: 12 });
    navigation.go({ screen: "play", fileId: 31, start: resumes });
    navigation.noteInPlace({ screen: "title", itemId: 13 });
    navigation.go({ screen: "home" });
    return { place, navigation };
  }

  it("shows the title's page it noted in its place, by Back and by Forward, never the film", () => {
    const { place, navigation } = watchedTwo();
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "title", itemId: 13 });
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "title", itemId: 12 });
    expect(place.addresses).toEqual(["/", "/titles/12", "/titles/13", "/"]);
    // Back from the title's page that took its place goes on to what was before it.
    expect(navigation.back()).toBe(true);
    expect(navigation.route()).toEqual({ screen: "home" });
    place.history.go(1);
    expect(navigation.route()).toEqual({ screen: "title", itemId: 12 });
  });

  it("goes home in its place where it noted no title, as a playback that never answered", () => {
    const place = fakePlace("/titles/4");
    const navigation = createNavigation(place, false, false);
    navigation.go({ screen: "play", fileId: 30, start: resumes });
    navigation.go({ screen: "title", itemId: 5 });
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "home" });
    expect(navigation.behind()).toEqual([{ screen: "title", itemId: 4 }]);
  });

  it("is the Play page itself where Up goes back to it, the app's own step, as a stopped cast's return", () => {
    const { place, navigation } = watchedTwo();
    navigation.up({ screen: "home" }, (route) => route.screen === "play" && route.fileId === 31);
    expect(navigation.route()).toEqual({ screen: "play", fileId: 31, start: resumes });
    // The person's Back after it still never plays the film before.
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "title", itemId: 12 });
  });

  it("stays the Play page as Back closes something open over it, the page's own entry stepped back to", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false, false);
    navigation.go({ screen: "play", fileId: 30, start: resumes });
    const closed: string[] = [];
    navigation.holdBack(() => closed.push("menu"));
    place.history.back();
    expect(closed).toEqual(["menu"]);
    expect(navigation.route()).toEqual({ screen: "play", fileId: 30, start: resumes });
  });

  it("shows the title in its place where the page was loaded by Back, but plays on at a reload", () => {
    // The entry as the browser keeps it across the page unloaded, as by a reload, and loaded again.
    const shownOnLoad = fakePlace("/");
    shownOnLoad.history.pushState({ appDepth: 1, inPlace: "/titles/13" }, "", "/play/31");
    const loadedByBack = createNavigation(shownOnLoad, false, true);
    expect(loadedByBack.route()).toEqual({ screen: "title", itemId: 13 });
    const reloaded = fakePlace("/");
    reloaded.history.pushState({ appDepth: 1, inPlace: "/titles/13" }, "", "/play/31");
    expect(createNavigation(reloaded, false, false).route()).toEqual({
      screen: "play",
      fileId: 31,
      start: resumes,
    });
  });
});

describe("a base under a page a television opened on (the owner's Fire TV, 2026-10-25)", () => {
  it("lays one, so the remote's Back steps to it and not out of the browser, then goes up", () => {
    const place = fakePlace("/play/7");
    const navigation = createNavigation(place, true);
    const went: string[] = [];
    navigation.onBase(() => {
      went.push("up");
      navigation.replace({ screen: "title", itemId: 3 });
    });
    place.history.back();
    expect(went).toEqual(["up"]);
    expect(navigation.route()).toEqual({ screen: "title", itemId: 3 });
  });

  it("goes home from the base when no page says where its Back goes", () => {
    const place = fakePlace("/play/7");
    const navigation = createNavigation(place, true);
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  it("keeps no secret after the # in the base (D218 §1), and lays none under home", () => {
    const place = fakePlace("/register#abc_DEF-123");
    createNavigation(place, true);
    expect(place.addresses).toEqual(["/register", "/register#abc_DEF-123"]);
    const home = fakePlace("/");
    createNavigation(home, true);
    expect(home.addresses).toEqual(["/"]);
  });
});

// The owner's Fire TV, 2026-10-28: Silk's remote Back is the history's, never a key, so a list open
// over the page closed only by leaving the page.
describe("an entry held over the page while something is open over it", () => {
  const isSeries = (route: Route): boolean =>
    route.screen === "series-page" && route.collectionId === 5;

  it("is the same address, which the browser's Back steps off, telling the hold, the page staying", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    let closed = 0;
    navigation.holdBack(() => {
      closed += 1;
    });
    expect(place.addresses).toEqual(["/", "/browse?library=1", "/browse?library=1"]);
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
    place.history.back();
    expect(closed).toBe(1);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    place.history.back();
    expect(closed).toBe(1);
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  it("is taken away again when released, the page not moving, and stepped straight back off by Forward", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    const heard: string[] = [];
    navigation.subscribe(() => heard.push(routeHref(navigation.route())));
    let closed = 0;
    const release = navigation.holdBack(() => {
      closed += 1;
    });
    release();
    expect(closed).toBe(0);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(navigation.back()).toBe(true);
    expect(navigation.route()).toEqual({ screen: "home" });
    place.history.go(1);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    place.history.go(1);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(heard.every((href) => href === "/browse?library=1" || href === "/")).toBe(true);
  });

  it("is stepped off by the page's own Back first, as a remote's Back key goes", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    let closed = 0;
    navigation.holdBack(() => {
      closed += 1;
    });
    expect(navigation.back()).toBe(true);
    expect(closed).toBe(1);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
  });

  it("is gone before a go, whose entry is then the only one added, where the browser's steps come later", () => {
    const later = steppingLater(fakePlace("/"));
    const navigation = createNavigation(later.place, false);
    navigation.go({ screen: "series-page", collectionId: 5 });
    navigation.holdBack(() => undefined);
    navigation.go({ screen: "title", itemId: 12 });
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5 });
    later.settle();
    expect(navigation.route()).toEqual({ screen: "title", itemId: 12 });
    expect(navigation.behind()).toEqual([
      { screen: "home" },
      { screen: "series-page", collectionId: 5 },
    ]);
    navigation.back();
    later.settle();
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5 });
  });

  it("is gone before a replace, which then puts the view in the page's own place", () => {
    const later = steppingLater(fakePlace("/"));
    const navigation = createNavigation(later.place, false);
    navigation.go({ screen: "series-page", collectionId: 5 });
    navigation.holdBack(() => undefined);
    navigation.replace({ screen: "series-page", collectionId: 5, season: 2 });
    later.settle();
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5, season: 2 });
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
    navigation.back();
    later.settle();
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  it("is never a page Up finds behind (D367 §7)", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "series-page", collectionId: 5 });
    navigation.go({ screen: "title", itemId: 12 });
    navigation.holdBack(() => undefined);
    expect(navigation.behind()).toEqual([
      { screen: "home" },
      { screen: "series-page", collectionId: 5 },
    ]);
    navigation.up({ screen: "series-page", collectionId: 5 }, isSeries);
    expect(navigation.route()).toEqual({ screen: "series-page", collectionId: 5 });
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
  });

  // The stick's Silk, 2026-12-15: a television's second Back left the app, the panel's entry
  // pushed again after the first having made the page's own one Chromium's Back button skips.
  it("is gone forward onto, never pushed again, when held again after the browser's Back stepped off it", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    const closed: string[] = [];
    navigation.holdBack(() => {
      closed.push("first");
    });
    let pushes = 0;
    const pushState = place.history.pushState.bind(place.history);
    place.history.pushState = (data, unused, url) => {
      pushes += 1;
      pushState(data, unused, url);
    };
    place.history.back();
    expect(closed).toEqual(["first"]);
    navigation.noteOnEntry("noted after the Back");
    navigation.holdBack(() => {
      closed.push("second");
    });
    expect(pushes).toBe(0);
    expect(place.addresses).toEqual(["/", "/browse?library=1", "/browse?library=1"]);
    // The entry gone onto carries what the page's own does now, and is held as one pushed is.
    expect(navigation.entryNote()).toBe("noted after the Back");
    expect(navigation.behind()).toEqual([{ screen: "home" }]);
    place.history.back();
    expect(closed).toEqual(["first", "second"]);
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    place.history.back();
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  it("is pushed after all where the entry ahead is no held one, the person having stepped back two", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    navigation.holdBack(() => undefined);
    place.history.go(-2);
    expect(navigation.route()).toEqual({ screen: "home" });
    let closed = 0;
    navigation.holdBack(() => {
      closed += 1;
    });
    expect(navigation.route()).toEqual({ screen: "home" });
    expect(place.addresses).toEqual(["/", "/"]);
    place.history.back();
    expect(closed).toBe(1);
    expect(navigation.route()).toEqual({ screen: "home" });
  });

  // The stick's Silk, 2026-12-15: Left from a library's sixth row opened the panel with the page at
  // its top, the browser having put the window back where the page's entry was left as the hold
  // was laid.
  it("has the browser put the window back on neither it nor the page's own, and on the page's own again once the app moves on", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    expect(place.restorations).toEqual(["auto", "auto"]);
    navigation.holdBack(() => undefined);
    expect(place.restorations).toEqual(["auto", "manual", "manual"]);
    // The browser's Back closes the hold, and another is laid by a step forward: neither moves it.
    place.history.back();
    navigation.holdBack(() => undefined);
    expect(place.restorations).toEqual(["auto", "manual", "manual"]);
    navigation.go({ screen: "title", itemId: 7 });
    expect(place.addresses).toEqual(["/", "/browse?library=1", "/titles/7"]);
    expect(place.restorations).toEqual(["auto", "auto", "auto"]);
    // A hold let go where the page stays is the browser's to put back again too.
    const letGo = navigation.holdBack(() => undefined);
    letGo();
    expect(place.restorations.slice(0, 3)).toEqual(["auto", "auto", "auto"]);
  });

  it("is stepped off when the page is opened again on it, as by a reload with a list open", () => {
    const place = fakePlace("/");
    createNavigation(place, false).go({ screen: "browse", library: 1 });
    createNavigation(place, false).holdBack(() => undefined);
    const reloaded = createNavigation(place, false);
    expect(reloaded.route()).toEqual({ screen: "browse", library: 1 });
    expect(reloaded.back()).toBe(true);
    expect(reloaded.route()).toEqual({ screen: "home" });
  });
});

// Staging, 2026-10-30: a cast's receiver gave its control back 16 ms after Use, the step that closed
// the Use question heard as the person's Back (D384).
describe("the person's own steps through the history", () => {
  it("are told, never the app's own step off a held entry, a go waiting on it, or Up's", () => {
    const later = steppingLater(fakePlace("/"));
    const navigation = createNavigation(later.place, false);
    navigation.go({ screen: "browse", library: 1 });
    navigation.go({ screen: "title", itemId: 12 });
    let steps = 0;
    navigation.onPersonsStep(() => {
      steps += 1;
    });
    navigation.holdBack(() => undefined)();
    navigation.go({ screen: "play", fileId: 3, start: resumes });
    later.settle();
    navigation.up({ screen: "browse", library: 1 }, (route) => route.screen === "browse");
    later.settle();
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(steps).toBe(0);
    navigation.back();
    later.settle();
    expect(navigation.route()).toEqual({ screen: "home" });
    expect(steps).toBe(1);
  });

  it("keeps with a page Up opened in another's place the address of the page left, and with no other", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "title", itemId: 12 });
    expect(navigation.leftGoingUp()).toBeUndefined();
    navigation.up({ screen: "browse", library: 1 }, (route) => route.screen === "browse");
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(navigation.leftGoingUp()).toBe("/titles/12");
    navigation.go({ screen: "title", itemId: 13 });
    navigation.up({ screen: "browse", library: 1 }, (route) => route.screen === "browse");
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    expect(navigation.leftGoingUp()).toBe("/titles/12");
  });

  it("are not told for a Back that only closed what was open over the page", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    let steps = 0;
    const stop = navigation.onPersonsStep(() => {
      steps += 1;
    });
    navigation.holdBack(() => undefined);
    place.history.back();
    expect(steps).toBe(0);
    place.history.back();
    expect(steps).toBe(1);
    stop();
    place.history.go(1);
    expect(steps).toBe(1);
  });
});

describe("leaving the app (D722 §11)", () => {
  /** A place whose tab showed another site's page before this app's first entry. */
  const openedFromElsewhere = (): ReturnType<typeof fakePlace> => {
    const place = fakePlace("/elsewhere");
    place.history.pushState(null, "", "/");
    return place;
  };

  it("steps back past every entry of the app's, to what the browser showed before", () => {
    const place = openedFromElsewhere();
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    navigation.go({ screen: "title", itemId: 12 });
    navigation.leaveApp();
    expect(place.location.pathname).toBe("/elsewhere");
  });

  it("lets go of what is open over the page first, whose entry is none of the app's pages", () => {
    const place = openedFromElsewhere();
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    navigation.holdBack(() => undefined);
    navigation.leaveApp();
    expect(place.location.pathname).toBe("/elsewhere");
  });

  it("stays where the app's first entry is the tab's first", () => {
    const place = fakePlace("/");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "browse", library: 1 });
    navigation.leaveApp();
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
  });
});
