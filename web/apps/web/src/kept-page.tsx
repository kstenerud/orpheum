// SPDX-License-Identifier: MPL-2.0

/**
 * The page a film is played from, kept under its Play page (D637): drawn again from nothing on the
 * way back, Home's rows took 1.7–2.8 s on a Fire TV stick (about 20 ms a card). Kept hidden in an
 * Activity, the page runs none of its effects while Play shows, and runs them again, its reads
 * among them, as it shows again.
 */
import {
  Activity,
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from "react";

import type { Route } from "./router.ts";
import { LaterScreen, ScreenCodeCatch } from "./screen-load.tsx";
import { useServices } from "./services.tsx";

/**
 * The screens kept under Play. A series' page is not: it opens on the season of the episode last
 * reached, which it reads as it opens (D367 §9), and an episode played from it may have moved that
 * on. Nor is any screen of an account, of Watch Together or of a cast, which keep their own
 * connections and steps.
 */
const keptScreens: ReadonlySet<Route["screen"]> = new Set<Route["screen"]>([
  "home",
  "films",
  "series",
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
export function useKeptPage(route: Route): Route | undefined {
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

/**
 * Puts the window back where the page left it as the page shows again: Play opened at the top of
 * the window (input-layer.tsx), and the page, hidden, kept no height to hold it. Noted as anything
 * leaves the page, while what it shows is still there; a new page's starts with nothing noted, as
 * its key is new.
 *
 * Put back in the first frame the page shows in, not in the commit that shows it: a scroll asks the
 * browser where everything is, and asked in the commit it laid the whole page out at once, inside
 * the commit, before the page's effects had run (650 ms on a Fire TV stick, D637); in the frame, the
 * scroll's layout is the one the frame makes anyway, with all the commit changed. A frame's callbacks
 * run before it is drawn, so no frame shows the page at its top. Asked for in a layout effect, which
 * runs in the commit's own task, the frame is the very next one; a passive effect may run after it.
 */
function KeptScroll(): null {
  const { navigation } = useServices();
  // Where the window was as the page was left; undefined until it is, and once put back.
  const leftAtRef = useRef<number | undefined>(undefined);
  useEffect(
    () =>
      navigation.beforeLeaving(() => {
        leftAtRef.current = window.scrollY;
      }),
    [navigation],
  );
  useLayoutEffect(() => {
    const top = leftAtRef.current;
    leftAtRef.current = undefined;
    if (top === undefined) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top, left: 0 });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, []);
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
 * note unmounted the kept page, and Back drew it from nothing.
 */
export function WithKeptPage(props: {
  readonly route: Route;
  readonly screenOf: ScreenOf;
}): JSX.Element {
  const { route, screenOf } = props;
  const page = useKeptPage(route);
  const isPlaying = route.screen === "play";
  return (
    <LaterScreen resetKey={keyOf(route)}>
      {isPlaying ? (
        <ScreenCodeCatch resetKey={keyOf(route)}>{screenOf(route)}</ScreenCodeCatch>
      ) : null}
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
