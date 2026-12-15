// SPDX-License-Identifier: MPL-2.0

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
    /**
     * Whether the browser puts the window back where the current entry was left when a step
     * reaches it: the entry's own, which one pushed over it starts with.
     */
    scrollRestoration: "auto" | "manual";
  };
  addEventListener(type: "popstate", listener: () => void): void;
}

/** What adds a listener to listeners, and returns its removal. */
export function adderTo(listeners: Set<() => void>): (listener: () => void) => () => void {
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
 *
 * A hold laid again just after the person's Back stepped off its entry goes forward onto that
 * entry, still ahead in the history, and pushes none: Chromium has its Back button skip an entry
 * whose page pushed another with no press since a Back (idiosyncrasies.md, "Chromium's Back skips
 * an entry that pushed"), so a television's second Back would leave the app.
 *
 * While a held entry lies over the page's own, neither has the browser put the window back where it
 * was as the entry was left (scrollRestoration): the page has been scrolled since, a television's
 * top-level page holding one from its arrival, and a step among them would take the window back to
 * where the hold was laid (the stick's Silk, 2026-12-15: Left from a library's sixth row opened the
 * panel with the page at its top, the poster left out of sight).
 */
export class HeldEntries {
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
  /** How many held entries the person's Back stepped off are still ahead of the page's own. */
  #ahead = 0;
  /** The held entry a step forward of the app's own is on its way to: what it is to carry. */
  #arriving: { readonly state: object; readonly address: string } | undefined;
  /** The pages' navigation's popstate listener, which rereads the route. */
  #rereadRoute: () => void = () => undefined;
  /** Those told of the person's own steps (Navigation's onPersonsStep). */
  readonly #personsStepListeners = new Set<() => void>();

  constructor(place: Place) {
    this.#place = place;
    this.place = {
      location: place.location,
      history: this.#pagesHistory(),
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
  readonly onPersonsStep: (listener: () => void) => () => void = adderTo(
    this.#personsStepListeners,
  );

  /**
   * The history as the pages' navigation works it: the place's, but a move through it by go is the
   * pages' own step (Up's way back), never the person's.
   */
  #pagesHistory(): Place["history"] {
    const { history } = this.#place;
    return {
      get state(): unknown {
        return history.state;
      },
      back: () => {
        history.back();
      },
      go: (delta) => {
        this.#isPagesStepping = true; // a test's history steps at once, telling popstate within go
        this.#ahead = 0;
        history.go(delta);
      },
      pushState: (data, unused, url) => {
        this.#ahead = 0;
        history.pushState(data, unused, url);
      },
      replaceState: (data, unused, url) => {
        history.replaceState(data, unused, url);
      },
      get scrollRestoration(): "auto" | "manual" {
        return history.scrollRestoration;
      },
      set scrollRestoration(to: "auto" | "manual") {
        history.scrollRestoration = to;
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
      this.#restoreWhereNothingIsHeld();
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

  /**
   * Has the browser put the window back where the entry the history stands on was left only where
   * nothing is held over it: the page's own entry under a hold, and each held entry, which starts
   * as the one it is pushed over, are left where they are. The page's own is given back to the
   * browser before the app moves on from it, for the Back that returns to it from another page.
   */
  #restoreWhereNothingIsHeld(): void {
    const { history } = this.#place;
    const restoring = this.#holds.length > 0 || this.#laid() > 0 ? "manual" : "auto";
    if (history.scrollRestoration !== restoring) {
      history.scrollRestoration = restoring;
    }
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
    this.#restoreWhereNothingIsHeld();
    for (let height = this.#laid() + 1; height <= this.#holds.length; height += 1) {
      const state: unknown = history.state;
      const page = typeof state === "object" && state !== null ? state : {};
      const address = location.pathname + location.search + location.hash;
      const held = { ...page, heldDepth: height };
      if (this.#ahead > 0) {
        this.#ahead -= 1;
        this.#arriving = { state: held, address };
        this.#isStepping = true;
        history.go(1);
        return;
      }
      history.pushState(held, "", address);
    }
  }

  /**
   * The end of a step forward onto a held entry left ahead: gives the entry what the page's own
   * carries now. Whether it arrived; where the entry ahead was another, steps back off it, and the
   * hold is laid by a push after.
   */
  #arrived(arriving: { readonly state: object; readonly address: string }): boolean {
    const { history, location } = this.#place;
    const address = location.pathname + location.search + location.hash;
    if (address !== arriving.address || this.#laid() !== heldDepthOf(arriving.state)) {
      this.#ahead = 0;
      this.#stepBack(1);
      return false;
    }
    history.replaceState(arriving.state, "", address);
    return true;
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
      const arriving = this.#arriving;
      this.#arriving = undefined;
      if (arriving !== undefined && !this.#arrived(arriving)) {
        return;
      }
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
    this.#restoreWhereNothingIsHeld();
    tellEach(this.#waiting.splice(0));
    this.#keepLaid();
  }

  /**
   * Closes each hold whose entry the browser's Back or Forward stepped off; how many it closed, or
   * undefined where it steps straight back off an entry Forward reached that nothing holds.
   */
  #closeHoldsSteppedOff(): number | undefined {
    const closing = this.#holds.splice(this.#laid()).reverse();
    this.#ahead = closing.length;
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
