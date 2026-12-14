// SPDX-License-Identifier: MPL-2.0

import "./home.css";

import { Cluster } from "./layout.tsx";
import { use, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { EntryPoster, type BrowseKind } from "./browse.tsx";
import { topLineAttribute } from "./focus-engine.ts";
import { ContinueWatching } from "./continue-watching.tsx";
import { useHomeRead, type HomeRows } from "./home-read.ts";
import { useRememberedRowsShown, type HomeRowKind } from "./home-rows-shown.ts";
import { PosterClock } from "./icons.tsx";
import { useLibrariesReached } from "./libraries-reached.ts";
import { MagnificationButton } from "./magnification-setting.tsx";
import { Link } from "./link.tsx";
import { useBackgroundChangesPoller } from "./polling.ts";
import { PosterRow } from "./poster-row.tsx";
import type { Route } from "./router.ts";
import { StatusNote } from "./status-note.tsx";
import type { Resource } from "./use-resource.ts";
import { useWarmsPlay } from "./warm-play.ts";
import type { Entry } from "./items-pages.ts";
import { IsAdminContext } from "./is-admin.ts";

/**
 * Home (the owner, 2026-10-25: "an actual home page", which "should list half-finished stuff and also
 * newly added things. We'll also add more things later"): Continue Watching, then Next Up
 * (plans/b1.md §A), then the newest films and the newest series, each a row of posters. A row with nothing in it is not shown; with no library
 * at all, it says so (NoLibrariesYet). Every row comes in one read of GET /home, which one poll keeps
 * (D476, principles §30). Once it has settled it warms the Play page's code under a loader
 * (warm-play.ts).
 */
export function Home(): JSX.Element {
  const { t } = useTranslation();
  const [home, readHomeAgain] = useHomeRead({
    poller: useBackgroundChangesPoller(),
  });
  const rowsShownBefore = useRememberedRowsShown(home);
  useWarmsPlay();
  return (
    <section className="home" aria-labelledby="home-heading">
      <div className="home__bar" data-focus-container="" {...{ [topLineAttribute]: "" }}>
        <Cluster space="4" justify="space-between">
          <h1 id="home-heading" className="home__heading">
            {t("home.heading")}
          </h1>
          <MagnificationButton />
        </Cluster>
      </div>
      <NoLibrariesYet />
      {home.state === "loading" && rowsShownBefore.length > 0 ? (
        rowsShownBefore.map((kind) => <WaitingRow key={kind} kind={kind} />)
      ) : (
        <>
          <ContinueWatching kind="continueWatching" home={home} reload={readHomeAgain} />
          <ContinueWatching kind="nextUp" home={home} reload={readHomeAgain} />
          <NewestRow kind="film" home={home} />
          <NewestRow kind="series" home={home} />
        </>
      )}
    </section>
  );
}

/** How many waiting posters a row this device showed before draws until Home's read answers. */
const waitingPostersPerRow = 6;

/**
 * A row this device showed when Home last drew, while Home's read has not answered: its heading as
 * it will be, and waiting posters in its posters' place (useRememberedRowsShown). Busy, and nothing
 * in it to focus, until the answer replaces it.
 */
function WaitingRow(props: { readonly kind: HomeRowKind }): JSX.Element {
  const { t } = useTranslation();
  const { kind } = props;
  const isPlayRow = kind === "continueWatching" || kind === "nextUp";
  return (
    <section className={isPlayRow ? "continue-watching" : "home__row"} aria-busy="true">
      {isPlayRow ? <h2>{t(`${kind}.heading`)}</h2> : <NewestHeading kind={kind} />}
      <PosterRow>
        {Array.from({ length: waitingPostersPerRow }, (_, index) => (
          <li key={index} className="poster-card">
            <span className="poster-card__art">
              <span className="poster-waiting" aria-hidden="true">
                <PosterClock />
              </span>
            </span>
          </li>
        ))}
      </PosterRow>
    </section>
  );
}

/** A newest row's heading, and its See all (newestListRoute); headingId, where it names its row. */
function NewestHeading(props: {
  readonly kind: BrowseKind;
  readonly headingId?: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { kind } = props;
  return (
    <div className="home__row-heading">
      <h2 id={props.headingId}>{t(kind === "film" ? "home.newestFilms" : "home.newestSeries")}</h2>
      <Link
        to={newestListRoute(kind)}
        label={t(kind === "film" ? "home.seeAllFilms" : "home.seeAllSeries")}
      >
        {t("home.seeAll")}
      </Link>
    </div>
  );
}

/**
 * Where the person reaches no library, what to do: an admin, who sees every library, is led to make
 * one; anyone else is told to ask (staging's Home before its libraries were made was blank, 2026-11-01).
 */
function NoLibrariesYet(): JSX.Element | null {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const libraries = useLibrariesReached();
  if (libraries.state !== "loaded" || libraries.value.length > 0) {
    return null;
  }
  if (!isAdmin) {
    return <StatusNote told={{ kind: "empty", text: t("browse.noLibrariesAtAll") }} />;
  }
  return (
    <StatusNote
      told={{
        kind: "empty",
        text: t("home.noLibrariesAdmin"),
        next: { label: t("home.makeLibrary"), to: { screen: "new-library" } },
      }}
    />
  );
}

/**
 * The newest films or series, newest first, as Home's read (home) has them from the libraries the
 * person keeps on Home (D366 §5): a row of posters, each leading to its page.
 */
function NewestRow(props: {
  readonly kind: BrowseKind;
  readonly home: Resource<HomeRows>;
}): JSX.Element | null {
  const { kind, home } = props;
  if (home.state !== "loaded") {
    return null;
  }
  const entries = (kind === "film" ? home.value.newestFilms : home.value.newestSeries) ?? [];
  if (entries.length === 0) {
    return null;
  }
  const headingId = `home-newest-${kind}`;
  return (
    <section className="home__row" aria-labelledby={headingId}>
      <NewestHeading kind={kind} headingId={headingId} />
      <PosterRow isArrival headingId={headingId}>
        {entries.map((entry: Entry) => (
          <EntryPoster key={entry.id} kind={kind} entry={entry} />
        ))}
      </PosterRow>
    </section>
  );
}

/**
 * Where a newest row's See all leads (the owner, 2026-11-04): Films or Series sorted by date added,
 * which runs newest first, the row's own order, past the row's last.
 */
function newestListRoute(kind: BrowseKind): Route {
  return { screen: kind === "film" ? "films" : "series", sort: "added" };
}
