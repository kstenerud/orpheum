// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A title's genres on its page (b2.md Phase A): a film's, a series' and an episode's page show them
 * among its facts, in the order the server sends, each opening the title's library filtered by it as
 * the list pop-up's own genre chip does (D722); an episode's are its series' (D797); a title with
 * none shows no line.
 */

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { routeHref } from "./router.ts";
import { SeriesView, type SeriesDetail } from "./series.tsx";
import { click, mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";
import { TitleView, type TitleDetail } from "./title.tsx";

const crimeThenDrama = [
  { id: 80, name: "Crime" },
  { id: 18, name: "Drama" },
];

/** A film the server sends no genres for. */
const ungenredFilm: TitleDetail = {
  id: 10,
  kind: "film",
  name: "Metropolis",
  year: 1927,
  runtimeMs: 170 * 60_000,
  identificationState: "identified",
  art: {},
  versions: null,
  extras: null,
  libraries: [{ id: 3, name: "Films" }],
};

const metropolis: TitleDetail = { ...ungenredFilm, genres: crimeThenDrama };

/** A series the server sends no genres for. */
const ungenredSeries: SeriesDetail = {
  id: 20,
  kind: "series",
  name: "Glass Tide",
  year: 2019,
  art: {},
  seasons: [{ seasonNumber: 1, episodeCount: 1 }],
  libraries: [{ id: 4, name: "Shows" }],
};

const glassTide: SeriesDetail = { ...ungenredSeries, genres: crimeThenDrama };

/** Each genre link a page's facts show, its words and where it leads, in order. */
function genresIn(container: ParentNode): string[] {
  return [...container.querySelectorAll(".title-head__facts .title-head__genres a")].map(
    (link) => `${link.textContent}|${link.getAttribute("href") ?? ""}`,
  );
}

describe("a title's genres", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows a film's genres in the server's order, and one opens its library filtered by it", async () => {
    const services = testServices(undefined, "/titles/10");
    mounted = await mount(withServices(<TitleView title={metropolis} />, services));
    expect(genresIn(mounted.container)).toEqual([
      `Crime|${routeHref({ screen: "browse", library: 3, genre: 80 })}`,
      `Drama|${routeHref({ screen: "browse", library: 3, genre: 18 })}`,
    ]);
    expect(mounted.container.querySelector(".title-head__genres")?.textContent).toBe(
      "Crime, Drama",
    );
    // On the facts' line after its year (D795): "1927 Crime, Drama".
    const facts = mounted.container.querySelector(".title-head__facts");
    expect(facts?.firstElementChild?.textContent).toBe("1927");
    expect(facts?.lastElementChild?.className).toBe("title-head__genres");
    await click(mounted.container.querySelectorAll(".title-head__genres a")[1]);
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 3, genre: 18 });
  });

  it("shows a series' genres in the server's order, and one opens its library filtered by it", async () => {
    const services = testServices(undefined, "/series/20");
    mounted = await mount(withServices(<SeriesView series={glassTide} />, services));
    expect(genresIn(mounted.container)).toEqual([
      `Crime|${routeHref({ screen: "browse", library: 4, genre: 80 })}`,
      `Drama|${routeHref({ screen: "browse", library: 4, genre: 18 })}`,
    ]);
    await click(mounted.container.querySelector(".title-head__genres a"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 4, genre: 80 });
  });

  it("shows no genre line, nor a separator, for a film or a series with none", async () => {
    const films = [
      ungenredFilm,
      { ...ungenredFilm, genres: null },
      { ...ungenredFilm, genres: [] },
    ];
    const series = [
      ungenredSeries,
      { ...ungenredSeries, genres: null },
      { ...ungenredSeries, genres: [] },
    ];
    for (const [index, film] of films.entries()) {
      mounted = await mount(withServices(<TitleView title={film} />));
      expect(mounted.container.querySelector(".title-head__genres")).toBeNull();
      expect(mounted.container.querySelector(".title-head__facts")?.textContent).toBe("1927");
      mounted.unmount();
      mounted = await mount(withServices(<SeriesView series={series[index] ?? ungenredSeries} />));
      expect(mounted.container.querySelector(".title-head__genres")).toBeNull();
      expect(mounted.container.querySelector(".title-head__facts")?.textContent).toBe("2019");
      mounted.unmount();
      mounted = undefined;
    }
  });

  it("shows an episode's genres, its series', in the server's order, as a film's (D797)", async () => {
    const episode: TitleDetail = {
      ...metropolis,
      kind: "episode",
      name: "Pilot",
      episode: { seriesId: 20, seriesName: "Glass Tide", seasonNumber: 1, episodeNumber: 1 },
    };
    const services = testServices(undefined, "/titles/10");
    mounted = await mount(withServices(<TitleView title={episode} />, services));
    expect(mounted.container.querySelector("h1")?.textContent).toBe("Pilot");
    expect(genresIn(mounted.container)).toEqual([
      `Crime|${routeHref({ screen: "browse", library: 3, genre: 80 })}`,
      `Drama|${routeHref({ screen: "browse", library: 3, genre: 18 })}`,
    ]);
    await click(mounted.container.querySelector(".title-head__genres a"));
    expect(services.navigation.route()).toEqual({ screen: "browse", library: 3, genre: 80 });
  });
});
