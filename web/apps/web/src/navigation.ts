// SPDX-License-Identifier: MPL-2.0

import { isOnTelevision as isThisATelevision } from "./input-mode.ts";
import { movedPath, parseRoute, routeHref, routeOfHref, type Route } from "./router.ts";
import { noteStartEntered } from "./start-marks.ts";

/** What navigation reads and writes: the browser's location and history, or a test's. */
export interface Place {
  readonly location: {
    readonly origin: string;
    readonly pathname: string;
    readonly search: string;
    readonly hash: string;
    /** Leaves this document for url, as following a link does. */
    assign(url: string): void;
  };
  readonly history: {
    /** What the current entry was pushed or replaced with; null for one this app did not write. */
    readonly state: unknown;
    back(): void;
    /** Moves delta entries through the history, back where negative: Up to a parent behind. */
    go(delta: number): void;
    pushState(data: unknown, unused: string, url: string): void;
    replaceState(data: unknown, unused: string, url: string): void;
  };
  addEventListener(type: "popstate", listener: () => void): void;
}

/**
 * The address bar, the one place that reads and writes it: the current route, moving to another
 * or putting one in the current one's place, leaving the app for another site's page, the
 * address's origin, query and fragment, and telling listeners when the route changes.
 */
export interface Navigation {
  readonly route: () => Route;
  readonly go: (route: Route) => void;
  /** Moves to route in place of the current address, which leaves the history. */
  readonly replace: (route: Route) => void;
  /**
   * Back: the history's entry before when it is this app's, else up in place of the current
   * address, so a page opened from outside (a bookmark, a reload of an address typed in) still
   * has somewhere to go back to, and going up twice never returns to where it started. With no up,
   * as a remote's Back on a page with no Back of its own, nothing where the entry before is not
   * this app's. Whether it went anywhere.
   */
  readonly back: (up?: Route) => boolean;
  /**
   * Up (D367 §7): back to the nearest of this app's entries behind whose route isParent says is the
   * page's parent, however many steps back, so the entries Up passed over leave the back history;
   * else parent in place of the current address. Never adds an entry, so Back after Up never
   * returns down the way Up came.
   */
  readonly up: (parent: Route, isParent: (route: Route) => boolean) => void;
  /** The routes of this app's entries behind the current one, the nearest last: what Up can find. */
  readonly behind: () => readonly Route[];
  /** Where this app is served from ("https://media.example"), for a link to it. */
  readonly origin: () => string;
  /** What follows # in the address, without the #, or "" when nothing does. */
  readonly fragment: () => string;
  /** What follows ? in the address, without the ?, or "" when nothing does. */
  readonly query: () => string;
  /**
   * Leaves this app for url, another site's page, once no held entry is in the history
   * (whenNoneHeld), whose later step back would cancel the leaving: the System page's Connect, to
   * the discovery's account page that links the server (D527 §2.1).
   */
  readonly leave: (url: string) => void;
  /**
   * Leaves this app for what the browser showed before it: one step back past every entry of this
   * app's, once no held entry is in the history. Nothing where the app's first entry is the tab's
   * first, there being nothing to step to: a television's "Leave Orpheum?" (D722 §11).
   */
  readonly leaveApp: () => void;
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Tells listener just before go leaves the current entry, while what the page shows is still
   * there, so it can note on the entry what Back should find again; returns the stopping.
   */
  readonly beforeLeaving: (listener: () => void) => () => void;
  /** Keeps note with the current history entry, for when Back returns to it (focus-memory.ts). */
  readonly noteOnEntry: (note: unknown) => void;
  /** What was noted on the current history entry; undefined where nothing was. */
  readonly entryNote: () => unknown;
  /**
   * The address of the page the current entry's was opened from by Up in that page's place, the
   * page up not being behind to go back to; undefined for an entry opened any other way. The page
   * shown is new to the person, and what they left is in it: its focus starts there.
   */
  readonly leftGoingUp: () => string | undefined;
  /**
   * Whether the step listeners are being told of is replace's: the page shown was put in the place
   * of the one left, whose controls go with it. False once they are told, and for every other step.
   */
  readonly isReplacing: () => boolean;
  /**
   * Keeps with the current history entry the page shown in its place when the browser's Back or
   * Forward returns to it (D383 §1): a Play page's title's page, so a film never starts by Back.
   */
  readonly noteInPlace: (route: Route) => void;
  /** The page noted to be shown in the current entry's place (noteInPlace); undefined for none. */
  readonly notedInPlace: () => Route | undefined;
  /**
   * Tells listener when the browser's own Back reached the base laid under a page this app opened
   * on, where the page's Back goes up from; returns the stopping. With no listener, home.
   */
  readonly onBase: (listener: () => void) => () => void;
  /**
   * Tells listener when the person stepped through the history, by the browser's own Back or Forward
   * or the page's Back, to a page's own entry; returns the stopping. Never a step the app makes itself
   * (a dialog's close stepping off the entry it held, a go waiting on that, Up's way back), nor a Back
   * that only closed what was open over the page: a cast's receiver took the step closing its Use
   * question for the person's Back, and gave its control back at once (D384).
   */
  readonly onPersonsStep: (listener: () => void) => () => void;
  /**
   * Lays an entry of the same address over the current one for something open over the page, a
   * dialog or a drop-down's list, so the browser's own Back closes it before leaving the page: a Fire
   * TV's remote Back in Silk is a step of the history, never a key the page hears (idiosyncrasies.md;
   * the owner, 2026-10-28). The browser's Back off the entry tells onBack. Returns the hold's
   * release, which takes the entry away again, where Back has not, without moving the page. A go, a
   * replace or an Up while one is held takes the held entries away first, so the history is left as
   * it would be with nothing open, and no held entry is ever behind a page (`below`, D367 §7).
   */
  readonly holdBack: (onBack: () => void) => () => void;
  /**
   * Runs action once no held entry is in the history, letting every hold go and stepping back off
   * their entries first, as go does: for what leaves the document, as a sign-out's link to the
   * discovery, which a held entry's later step back would cancel (the owner's Fire TV and Chrome,
   * 2026-11-02, stuck on "Signed out. Taking you to sign in…").
   */
  readonly whenNoneHeld: (action: () => void) => void;
}

/**
 * How many of this app's entries are in the history before the current one, as the entry's state
 * keeps it: 0 for an entry this app did not write, as the first one a tab opens on.
 */
function depthOf(state: unknown): number {
  if (typeof state !== "object" || state === null || !("appDepth" in state)) {
    return 0;
  }
  const { appDepth } = state;
  return typeof appDepth === "number" && Number.isInteger(appDepth) && appDepth > 0 ? appDepth : 0;
}

/**
 * The addresses of this app's entries behind an entry, the nearest last, as its state keeps them:
 * written at each go, so Up can find a parent behind it however it was reached (D367 §7).
 */
function belowOf(state: unknown): readonly string[] {
  if (typeof state !== "object" || state === null || !("below" in state)) {
    return [];
  }
  const { below } = state;
  return Array.isArray(below) && below.every((each) => typeof each === "string") ? below : [];
}

/**
 * How many addresses behind an entry its state keeps: more than a person climbs back through, few
 * enough that each entry's state stays small. A justified constant.
 */
const belowKept = 50;

/** The page an entry's state says is shown in its place, as noteInPlace kept it; undefined for none. */
function inPlaceOf(state: unknown): Route | undefined {
  if (typeof state !== "object" || state === null || !("inPlace" in state)) {
    return undefined;
  }
  const { inPlace } = state;
  return typeof inPlace === "string" ? routeOfHref(inPlace) : undefined;
}

/**
 * What the browser's Back or Forward shows on arriving at an entry of route, in its place (D383 §1):
 * a Play page never plays by it, its title's page shown instead, as the page noted it, else home,
 * where nothing was noted (a page whose playback never answered, or an entry from an older client);
 * undefined for any other page, shown as it is. A film starts only by a deliberate act: Play, a cast,
 * Up next, rejoining Watch Together, or a reload of the Play page the person is on.
 */
function shownInPlaceOf(route: Route, state: unknown): Route | undefined {
  return route.screen === "play" ? (inPlaceOf(state) ?? { screen: "home" }) : undefined;
}

/**
 * Whether this page was loaded by the browser's Back or Forward: a step to an entry whose page was
 * unloaded since, as by a reload, which no popstate tells (the owner's Fire TV, 2026-10-30).
 */
function isLoadedByHistory(): boolean {
  const entries: readonly unknown[] =
    typeof performance.getEntriesByType === "function"
      ? performance.getEntriesByType("navigation")
      : [];
  const [entry] = entries;
  return (
    typeof entry === "object" && entry !== null && "type" in entry && entry.type === "back_forward"
  );
}

/** What an entry's state noted with it, as noteOnEntry kept it; undefined for none. */
function noteOf(state: unknown): unknown {
  return typeof state === "object" && state !== null && "note" in state ? state.note : undefined;
}

/**
 * Navigation over a place: a pushed or replaced route and the back button all tell every listener,
 * with entries held over the page while something open over it takes Back first (holdBack). A page
 * the browser's Back or Forward arrives at, by a popstate or, isLoadedByBack, by loading it, shows
 * what shownInPlaceOf puts in its place (D383 §1).
 */
export function createNavigation(
  place: Place,
  isOnTelevision: boolean = isThisATelevision(),
  isLoadedByBack: boolean = isLoadedByHistory(),
): Navigation {
  if (isLoadedByBack) {
    showInPlace(place);
  }
  const held = new HeldEntries(place);
  const pages = createPageNavigation(held.place, isOnTelevision);
  return {
    ...pages,
    go: (route) => {
      held.whenNoneLaid(() => {
        pages.go(route);
      });
    },
    replace: (route) => {
      held.whenNoneLaid(() => {
        pages.replace(route);
      });
    },
    up: (parent, isParent) => {
      held.whenNoneLaid(() => {
        pages.up(parent, isParent);
      });
    },
    back: (up) => held.stepsOffOne() || pages.back(up),
    holdBack: held.hold,
    whenNoneHeld: (action) => {
      held.whenNoneLaid(action);
    },
    leave: (url) => {
      held.whenNoneLaid(() => {
        place.location.assign(url);
      });
    },
    leaveApp: () => {
      held.whenNoneLaid(() => {
        place.history.go(-(depthOf(place.history.state) + 1));
      });
    },
    onPersonsStep: held.onPersonsStep,
  };
}

/** What navigates among the pages' own entries: Navigation but for what the held entries do. */
type PageNavigation = Omit<
  Navigation,
  "holdBack" | "whenNoneHeld" | "onPersonsStep" | "leave" | "leaveApp"
>;

/**
 * An address a page had before it moved (router.ts's moves: /remote-access, D538 §11; /films and
 * /series, D722) replaced, in the same entry, by the page's own, the query along where the move
 * keeps it, and the hash: the page opens as it would at its own.
 */
function showMovedAtItsPlace(place: Place): void {
  const { pathname, search, hash } = place.location;
  const moved = movedPath(pathname, search);
  if (moved !== undefined) {
    place.history.replaceState(place.history.state, "", moved + hash);
  }
}

/**
 * Whether a route's change from before to after enters a Play page, or another film's: a start's
 * way to its page begins there (start-marks.ts).
 */
export function entersPlay(before: Route, after: Route): boolean {
  return after.screen === "play" && (before.screen !== "play" || before.fileId !== after.fileId);
}

/**
 * The route after, noting a start's way to its Play page as beginning when after enters one
 * (entersPlay); or, with no route before, a page loaded at it, at the page's own start.
 */
function notingWayToPlay(before: Route | undefined, after: Route): Route {
  if (before === undefined ? after.screen === "play" : entersPlay(before, after)) {
    noteStartEntered(before === undefined ? 0 : performance.now());
  }
  return after;
}

/** Navigation among the pages' own entries, over a place whose held entries are kept apart. */
function createPageNavigation(place: Place, isOnTelevision: boolean): PageNavigation {
  const readRoute = (): Route => parseRoute(place.location.pathname, place.location.search);
  showMovedAtItsPlace(place);
  let current = notingWayToPlay(undefined, readRoute());
  let depth = isOnTelevision ? layBase(place, current) : depthOf(place.history.state);
  const listeners = new Set<() => void>();
  const leavingListeners = new Set<() => void>();
  const baseListeners = new Set<() => void>();
  const rereadRoute = (): void => {
    current = notingWayToPlay(current, readRoute());
    depth = depthOf(place.history.state);
    for (const listener of listeners) {
      listener();
    }
    if (isBase(place.history.state)) {
      upFromBase(place, baseListeners, rereadRoute);
    }
  };
  // Whether the step under way is Up's own, never shown in place as a Back or Forward is (D383 §1).
  let isGoingUp = false;
  const replacing = replaceFlagged();
  place.addEventListener("popstate", () => {
    showInPlaceAtReturn(place, current, isGoingUp);
    isGoingUp = false;
    rereadRoute();
  });
  return {
    route: () => current,
    go: (route) => {
      for (const listener of leavingListeners) {
        listener();
      }
      const below = [...belowOf(place.history.state), routeHref(current)].slice(-belowKept);
      place.history.pushState({ appDepth: depth + 1, below }, "", routeHref(route));
      rereadRoute();
    },
    ...replacing.readings((route) => {
      replaceKeepingBelow(place, depth, route);
      rereadRoute();
    }),
    up: (parent, isParent) => {
      isGoingUp = true; // a test's history steps at once, telling popstate before goBackTo returns
      if (!goBackTo(place, isParent)) {
        isGoingUp = false;
        replaceGoingUp(place, depth, parent);
        rereadRoute();
      }
    },
    back: (up) => {
      const went = backOrUp(place, depth, up);
      if (went === "up") {
        rereadRoute();
      }
      return went !== "nowhere";
    },
    subscribe: adderTo(listeners),
    beforeLeaving: adderTo(leavingListeners),
    onBase: adderTo(baseListeners),
    ...readingsOf(place),
  };
}

/**
 * Navigation's replace and its isReplacing: the flag is up only while replace runs, so the
 * listeners it tells can ask whether the step is a replace.
 */
function replaceFlagged(): {
  readonly readings: (
    replace: (route: Route) => void,
  ) => Pick<Navigation, "replace" | "isReplacing">;
} {
  let isUp = false;
  return {
    readings: (replace) => ({
      replace: (route) => {
        isUp = true;
        try {
          replace(route);
        } finally {
          isUp = false;
        }
      },
      isReplacing: () => isUp,
    }),
  };
}

/** What navigation reads of the place, and keeps with its current entry, beside the route. */
function readingsOf(
  place: Place,
): Pick<
  Navigation,
  | "behind"
  | "origin"
  | "fragment"
  | "query"
  | "noteOnEntry"
  | "entryNote"
  | "leftGoingUp"
  | "noteInPlace"
  | "notedInPlace"
> {
  return {
    behind: () => belowOf(place.history.state).map(routeOfHref),
    origin: () => place.location.origin,
    fragment: () => place.location.hash.replace(/^#/u, ""),
    query: () => place.location.search.replace(/^\?/u, ""),
    noteOnEntry: (note) => {
      noteOn(place, note);
    },
    entryNote: () => noteOf(place.history.state),
    leftGoingUp: () => leftGoingUpOf(place.history.state),
    noteInPlace: (route) => {
      keepOnEntry(place, { inPlace: routeHref(route) });
    },
    notedInPlace: () => inPlaceOf(place.history.state),
  };
}

/**
 * How many held entries (holdBack) the current entry is above the page's own, as its state keeps it:
 * 0 for a page's own entry.
 */
function heldDepthOf(state: unknown): number {
  if (typeof state !== "object" || state === null || !("heldDepth" in state)) {
    return 0;
  }
  const { heldDepth } = state;
  return typeof heldDepth === "number" && Number.isInteger(heldDepth) && heldDepth > 0
    ? heldDepth
    : 0;
}

/**
 * The entries held over the page's own (Navigation's holdBack), one for each hold, oldest lowest,
 * each a copy of the page's entry marked with its height: what is behind it and what was noted on it
 * kept, so Up and focus read the page's. The app's own steps off them are a history's step like
 * Back's, told by popstate once taken (at once in a test, a little later in a browser); a step
 * under way is waited out before the next, and what waits on it runs at its end. It hears the
 * place's popstate first, and tells the pages' navigation after.
 */
class HeldEntries {
  /** The place as the pages' navigation sees it: its popstate told after the held entries'. */
  readonly place: Place;
  readonly #place: Place;
  readonly #holds: { readonly onBack: () => void }[] = [];
  /** What runs once the step under way ends with no held entry left. */
  readonly #waiting: (() => void)[] = [];
  /** Whether a step of the app's own is under way, its popstate still to come. */
  #isStepping = false;
  /** Whether a step the pages' navigation took itself is under way (Up's), its popstate to come. */
  #isPagesStepping = false;
  /** The pages' navigation's popstate listener, which rereads the route. */
  #rereadRoute: () => void = () => undefined;
  /** Those told of the person's own steps (Navigation's onPersonsStep). */
  readonly #personsStepListeners = new Set<() => void>();

  constructor(place: Place) {
    this.#place = place;
    this.place = {
      location: place.location,
      history: this.#pagesHistory(place.history),
      addEventListener: (_type, listener) => {
        this.#rereadRoute = listener;
      },
    };
    place.addEventListener("popstate", () => {
      this.#heardPopstate();
    });
    // A page opened again on a held entry, as by a reload while a dialog was open, steps off it.
    this.#keepLaid();
  }

  /** Navigation's onPersonsStep: tells listener of each of the person's own steps. */
  readonly onPersonsStep = adderTo(this.#personsStepListeners);

  /**
   * The history as the pages' navigation works it: the place's, but a move through it by go is the
   * pages' own step (Up's way back), never the person's.
   */
  #pagesHistory(history: Place["history"]): Place["history"] {
    return {
      get state(): unknown {
        return history.state;
      },
      back: () => {
        history.back();
      },
      go: (delta) => {
        this.#isPagesStepping = true; // a test's history steps at once, telling popstate within go
        history.go(delta);
      },
      pushState: (data, unused, url) => {
        history.pushState(data, unused, url);
      },
      replaceState: (data, unused, url) => {
        history.replaceState(data, unused, url);
      },
    };
  }

  /** Lays an entry for a new hold; returns its release. */
  readonly hold = (onBack: () => void): (() => void) => {
    const hold = { onBack };
    this.#holds.push(hold);
    this.#keepLaid();
    return () => {
      const at = this.#holds.indexOf(hold);
      if (at >= 0) {
        this.#holds.splice(at, 1);
        this.#keepLaid();
      }
    };
  };

  /**
   * Lets every hold go and runs action once no held entry is in the history, stepping back off them
   * first: the page is moving on, and what was open over it is not laid again over the next.
   */
  whenNoneLaid(action: () => void): void {
    this.#holds.length = 0;
    if (!this.#isStepping && this.#laid() === 0) {
      action();
      return;
    }
    this.#waiting.push(action);
    if (!this.#isStepping) {
      this.#stepBack(this.#laid());
    }
  }

  /** Steps back off the top held entry, as the browser's Back does, where one is; whether it did. */
  stepsOffOne(): boolean {
    if (this.#isStepping) {
      return true;
    }
    if (this.#laid() === 0) {
      return false;
    }
    this.#place.history.back();
    return true;
  }

  /** How many held entries are over the page's own where the history stands. */
  #laid(): number {
    return heldDepthOf(this.#place.history.state);
  }

  /** Steps back steps entries, a step of the app's own. */
  #stepBack(steps: number): void {
    this.#isStepping = true;
    this.#place.history.go(-steps);
  }

  /** Lays as many held entries as there are holds, or, while a step is under way, nothing until it ends. */
  #keepLaid(): void {
    if (this.#isStepping) {
      return;
    }
    if (this.#laid() > this.#holds.length) {
      this.#stepBack(this.#laid() - this.#holds.length);
      return;
    }
    const { history, location } = this.#place;
    for (let height = this.#laid() + 1; height <= this.#holds.length; height += 1) {
      const state: unknown = history.state;
      const page = typeof state === "object" && state !== null ? state : {};
      const address = location.pathname + location.search + location.hash;
      history.pushState({ ...page, heldDepth: height }, "", address);
    }
  }

  /**
   * A popstate: the end of a step of the app's own, or the browser's Back or Forward, which closes
   * each hold whose entry it stepped off. Rereads the route, tells the person's own step (neither
   * the app's, the pages' Up nor a Back that closed a hold), runs what waited, lays what is held.
   */
  #heardPopstate(): void {
    const isPagesStep = this.#isPagesStepping;
    this.#isPagesStepping = false;
    let isPersons = false;
    if (this.#isStepping) {
      this.#isStepping = false;
      if (this.#waiting.length > 0 && this.#laid() > 0) {
        this.#stepBack(this.#laid());
        return;
      }
    } else {
      const closed = this.#closeHoldsSteppedOff();
      if (closed === undefined) {
        return;
      }
      isPersons = closed === 0 && !isPagesStep;
    }
    this.#rereadRoute();
    if (isPersons) {
      tellEach(this.#personsStepListeners);
    }
    tellEach(this.#waiting.splice(0));
    this.#keepLaid();
  }

  /**
   * Closes each hold whose entry the browser's Back or Forward stepped off; how many it closed, or
   * undefined where it steps straight back off an entry Forward reached that nothing holds.
   */
  #closeHoldsSteppedOff(): number | undefined {
    const closing = this.#holds.splice(this.#laid()).reverse();
    for (const closed of closing) {
      closed.onBack();
    }
    // Forward onto an entry left ahead by a list closed, which nothing holds: straight back off it.
    if (this.#laid() > this.#holds.length) {
      this.#stepBack(this.#laid() - this.#holds.length);
      return undefined;
    }
    return closing.length;
  }
}

/**
 * Back: the entry before where depth says one of this app's is, which popstate then tells; else up
 * in the current entry's place; else, with no up, nowhere.
 */
function backOrUp(place: Place, depth: number, up: Route | undefined): "back" | "up" | "nowhere" {
  if (depth > 0) {
    place.history.back();
    return "back";
  }
  if (up === undefined) {
    return "nowhere";
  }
  replaceGoingUp(place, 0, up);
  return "up";
}

/** Puts route in the current entry's place, which keeps its depth and what is behind it. */
function replaceKeepingBelow(place: Place, depth: number, route: Route): void {
  const below = belowOf(place.history.state);
  place.history.replaceState({ appDepth: depth, below }, "", routeHref(route));
}

/**
 * Puts up in the current entry's place as replaceKeepingBelow does, keeping with it the address of
 * the page left (Navigation's leftGoingUp).
 */
function replaceGoingUp(place: Place, depth: number, up: Route): void {
  const below = belowOf(place.history.state);
  const leftGoingUp = currentHref(place);
  place.history.replaceState({ appDepth: depth, below, leftGoingUp }, "", routeHref(up));
}

/** The address an entry's state says Up left for it (replaceGoingUp); undefined for none. */
function leftGoingUpOf(state: unknown): string | undefined {
  const left: unknown =
    typeof state === "object" && state !== null ? Reflect.get(state, "leftGoingUp") : undefined;
  return typeof left === "string" ? left : undefined;
}

/** Keeps note with the current entry, beside what its state holds already. */
function noteOn(place: Place, note: unknown): void {
  keepOnEntry(place, { note });
}

/** Keeps fields with the current entry's state, beside what it holds already. */
function keepOnEntry(place: Place, fields: Readonly<Record<string, unknown>>): void {
  const state: unknown = place.history.state;
  const kept = typeof state === "object" && state !== null ? state : {};
  const { pathname, search, hash } = place.location;
  place.history.replaceState({ ...kept, ...fields }, "", pathname + search + hash);
}

/**
 * Shows in place what the browser's Back or Forward shows on arriving at the current entry (D383 §1),
 * where the step that left the page of route left is a return: not the page's own entry stepped back
 * to, off one held over it; not Up's own step (isGoingUp), as to the page a cast took the tab over
 * from; not to a base, which is gone up from (upFromBase).
 */
function showInPlaceAtReturn(place: Place, left: Route, isGoingUp: boolean): void {
  if (!isGoingUp && routeHref(left) !== currentHref(place) && !isBase(place.history.state)) {
    showInPlace(place);
  }
}

/** The current entry's route's address, without what follows its #. */
function currentHref(place: Place): string {
  return routeHref(parseRoute(place.location.pathname, place.location.search));
}

/**
 * Puts in the current entry's place the page shownInPlaceOf says for it, where it says one: the
 * browser's Back or Forward arrived at it (D383 §1).
 */
function showInPlace(place: Place): void {
  const state: unknown = place.history.state;
  const shown = shownInPlaceOf(parseRoute(place.location.pathname, place.location.search), state);
  if (shown !== undefined) {
    replaceKeepingBelow(place, depthOf(state), shown);
  }
}

/**
 * Goes back to the nearest of this app's entries behind whose route isIt says, however many steps
 * back; whether one was. The browser tells the move by popstate, which reads the route again.
 */
function goBackTo(place: Place, isIt: (route: Route) => boolean): boolean {
  const below = belowOf(place.history.state);
  const at = below.findLastIndex((href) => isIt(routeOfHref(href)));
  if (at < 0) {
    return false;
  }
  place.history.go(at - below.length);
  return true;
}

/** What adds a listener to listeners, and returns its removal. */
function adderTo(listeners: Set<() => void>): (listener: () => void) => () => void {
  return (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
}

/** Calls each of calls, in order. */
function tellEach(calls: Iterable<() => void>): void {
  for (const call of calls) {
    call();
  }
}

/**
 * Lays a base under a page this app opened on with nothing of its own before it (a reload, an
 * address typed in, a bookmark), on a television, so the browser's own Back, which is its remote's
 * (Silk's), has an entry of this app's to step to and does not leave the app: the owner's Fire TV,
 * reloaded on the player, offered to close Silk at Back (2026-10-25). Elsewhere a Back that leaves
 * the app is the browser's to give. The base is the same address marked so, without what follows
 * its #, which may be a secret no history keeps (D218 §1); Back goes up from it (onBase). Home
 * needs none, a Back there leaving the app as it should. Returns the current entry's depth.
 */
function layBase(place: Place, current: Route): number {
  const state: unknown = place.history.state;
  if (state !== null || current.screen === "home") {
    return depthOf(state);
  }
  const { pathname, search, hash } = place.location;
  place.history.replaceState({ appDepth: 0, isBase: true }, "", pathname + search);
  place.history.pushState({ appDepth: 1 }, "", pathname + search + hash);
  return 1;
}

/** Whether a history entry's state is a base layBase laid. */
function isBase(state: unknown): boolean {
  return typeof state === "object" && state !== null && "isBase" in state && state.isBase === true;
}

/** Back reached a base: its listeners go up from it, or, with none, home takes its place. */
function upFromBase(
  place: Place,
  baseListeners: ReadonlySet<() => void>,
  reread: () => void,
): void {
  if (baseListeners.size > 0) {
    for (const listener of baseListeners) {
      listener();
    }
    return;
  }
  place.history.replaceState({ appDepth: 0 }, "", routeHref({ screen: "home" }));
  reread();
}
