// SPDX-License-Identifier: MPL-2.0

/**
 * The page a film is played from, kept under its Play page (D637): drawn again from nothing on the
 * way back, Home's rows took 1.7–2.8 s on a Fire TV stick (about 20 ms a card). Kept hidden in an
 * Activity, the page runs none of its effects while Play shows, and runs them again, its reads
 * among them, as it shows again.
 */
import "./kept-page.css";

import { Activity, memo, useState, type JSX, type ReactNode } from "react";

import { useKeepsTheScroll } from "./kept-scroll.ts";
import { usePlayerKept } from "./picture-in-picture-kept.ts";
import type { Route } from "./router.ts";
import { LaterScreen, ScreenCodeCatch } from "./screen-load.tsx";
import { ServicesContext } from "./services.ts";

/**
 * The screens kept under Play. A series' page is not: it opens on the season of the episode last
 * reached, which it reads as it opens (D367 §9), and an episode played from it may have moved that
 * on. Nor is any screen of an account, of Watch Together or of a cast, which keep their own
 * connections and steps.
 */
const keptScreens: ReadonlySet<Route["screen"]> = new Set<Route["screen"]>([
  "home",
  "title",
  "browse",
  "person",
]);

/** A route told apart from another by what it says, not by which object says it. */
function keyOf(route: Route | undefined): string {
  return route === undefined ? "" : JSON.stringify(route);
}

/**
 * The page under route: the route itself where it is not Play, and under Play the last page shown
 * before it that is kept (keptScreens), or none where Play was opened on or came from a page not
 * kept.
 */
function useKeptPage(route: Route): Route | undefined {
  const [kept, setKept] = useState<Route | undefined>(undefined);
  if (route.screen === "play") {
    return kept;
  }
  const now = keptScreens.has(route.screen) ? route : undefined;
  if (keyOf(now) !== keyOf(kept)) {
    // Kept from this render to the next: React's way to keep what an earlier render showed.
    setKept(now);
  }
  return route;
}

/** Puts the window back where the page left it as the page shows again (useKeepsTheScroll). */
function KeptScroll(): null {
  useKeepsTheScroll();
  return null;
}

/** How a route's screen is drawn: one function for as long as what it draws by is the same. */
type ScreenOf = (route: Route) => ReactNode;

/**
 * The kept page's screen, drawn again only for another page or another way to draw it: Back gives
 * the page the route it was opened at as a new object, and a new element of its screen would draw
 * every row of Home again, if not from nothing. What changed while it was hidden its reads draw.
 */
const KeptScreen = memo(
  function KeptScreen(props: { readonly page: Route; readonly screenOf: ScreenOf }): ReactNode {
    return props.screenOf(props.page);
  },
  (before, now) => keyOf(before.page) === keyOf(now.page) && before.screenOf === now.screenOf,
);

/**
 * A screen, with the page kept under it while it is Play (useKeptPage). Play's slot comes first, so
 * the page's place in the tree, and so the page itself, stays as Play comes and goes; and so the
 * document's first heading is Play's, not the hidden page's. Both slots sit in the one LaterScreen
 * every route has had, so a Play page whose code or reads are not in yet waits with the page it
 * replaces still mounted, hidden, and the two change in one commit: in a LaterScreen of its own, new
 * to the tree, Play showed its loading at once and the page went before it came, and a signed-in
 * guest's session connection with it, opened again by Play (GuestSessionHolder). Play's code that
 * did not load says so in Play's slot alone (ScreenCodeCatch): in the shared LaterScreen's place the
 * note unmounted the kept page, and Back drew it from nothing. A film its ← put in picture-in-picture
 * keeps its Play page in that slot, hidden, inert and unseen but rendered, under the page the ← went
 * to (usePlayerKept, R41), so the film plays on in its window and its player shows again as it was.
 */
export function WithKeptPage(props: {
  readonly route: Route;
  readonly screenOf: ScreenOf;
}): JSX.Element {
  const { route, screenOf } = props;
  const page = useKeptPage(route);
  const { player, isAway, playersServices } = usePlayerKept(route);
  const isPlaying = route.screen === "play";
  return (
    <LaterScreen resetKey={keyOf(route)}>
      {player === undefined ? null : (
        <div
          className={isAway ? "kept-player kept-player--away" : "kept-player"}
          inert={isAway}
          aria-hidden={isAway ? true : undefined}
        >
          <ServicesContext value={playersServices}>
            <ScreenCodeCatch resetKey={keyOf(player)}>{screenOf(player)}</ScreenCodeCatch>
          </ServicesContext>
        </div>
      )}
      {page === undefined ? null : (
        <Activity mode={isPlaying ? "hidden" : "visible"}>
          <LaterScreen resetKey={keyOf(page)}>
            <KeptScreen page={page} screenOf={screenOf} />
            <KeptScroll key={keyOf(page)} />
          </LaterScreen>
        </Activity>
      )}
    </LaterScreen>
  );
}
