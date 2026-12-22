// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * A title's people and a credited person's page (search-by-more §4.4): a film's and a series' page
 * show their cast in order, each one's part under their name, then their directors and writers, each
 * leading to their page, which lists their titles, each leading to its own.
 */

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { CreditedPerson, initialsOf, type Credits } from "./credits.tsx";
import { SeriesView, type SeriesDetail } from "./series.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  unanswered,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TitleView, type TitleDetail } from "./title.tsx";

const credits: Credits = {
  cast: [
    { personId: 41, name: "Ada Wexcombe", character: "Teodor Vane" },
    { personId: 42, name: "Oren de Talisk", character: "Silas Marrow" },
    { personId: 43, name: "Ivo Brannick" },
  ],
  directors: [{ personId: 50, name: "Mira Holloway-Pent", pictureRef: "/holloway.jpg" }],
  writers: [{ personId: 50, name: "Mira Holloway-Pent" }],
};

const uncredited: TitleDetail = {
  id: 10,
  kind: "film",
  name: "Metropolis",
  identificationState: "identified",
  art: {},
  versions: null,
  extras: null,
};

const metropolis: TitleDetail = { ...uncredited, credits };

const longRun: SeriesDetail = {
  id: 6,
  kind: "series",
  name: "Long Run",
  art: {},
  seasons: [{ seasonNumber: 1, episodeCount: 1 }],
  credits: {
    cast: [{ personId: 44, name: "Ann Lead", character: "The Lead" }],
    directors: null,
    writers: null,
  },
};

/** The names a page's people links show, in order, with where each leads. */
function creditsIn(container: ParentNode): string[] {
  return [...container.querySelectorAll("a.credit")].map(
    (link) =>
      `${link.querySelector(".credit__name")?.textContent ?? ""}|${link.querySelector(".credit__character")?.textContent ?? ""}|${link.getAttribute("href") ?? ""}`,
  );
}

/** Markup parsed into a document fragment, to query. */
function parsed(markup: string): ParentNode {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return template.content;
}

describe("a title's people", () => {
  it("shows a film's cast in billing order, each part under the name, and All cast and crew its directors and writers too, each leading to their page (R70)", async () => {
    const page = parsed(renderToStaticMarkup(withServices(<TitleView title={metropolis} />)));
    const cast = [
      "Ada Wexcombe|Teodor Vane|/people/41",
      "Oren de Talisk|Silas Marrow|/people/42",
      "Ivo Brannick||/people/43",
    ];
    expect(creditsIn(page)).toEqual(cast);
    expect([...page.querySelectorAll(".credits h2")].map((heading) => heading.textContent)).toEqual(
      ["Cast"],
    );
    const shown = await mount(withServices(<TitleView title={metropolis} />));
    await click(buttonWithText(shown.container, "All cast and crew"));
    const all = shown.container.querySelector(".modal-dialog");
    expect(creditsIn(all ?? document)).toEqual([
      ...cast,
      "Mira Holloway-Pent||/people/50",
      "Mira Holloway-Pent||/people/50",
    ]);
    expect(
      [...(all?.querySelectorAll(".credits h2") ?? [])].map((heading) => heading.textContent),
    ).toEqual(["Cast", "Directed by", "Written by"]);
    shown.unmount();
    // No picture is served yet: initials hold the face's place, and no image is asked for.
    expect(page.querySelector(".credit .person-face")?.textContent).toBe("AW");
    expect(page.querySelector(".credits img")).toBeNull();
  });

  it("shows a title's cast's first eight on its page, and all of it under All cast and crew (R70)", async () => {
    const crowded: TitleDetail = {
      ...uncredited,
      credits: {
        cast: Array.from({ length: 10 }, (_, index) => ({
          personId: index + 1,
          name: `Actor ${String(index + 1)}`,
        })),
        directors: null,
        writers: null,
      },
    };
    const shown = await mount(withServices(<TitleView title={crowded} />));
    expect(creditsIn(shown.container)).toHaveLength(8);
    expect(creditsIn(shown.container).at(-1)).toBe("Actor 8||/people/8");
    await click(buttonWithText(shown.container, "All cast and crew"));
    expect(creditsIn(shown.container.querySelector(".modal-dialog") ?? document)).toHaveLength(10);
    shown.unmount();
    const few = await mount(
      withServices(
        <TitleView
          title={{
            ...crowded,
            credits: {
              cast: crowded.credits?.cast?.slice(0, 8) ?? [],
              directors: null,
              writers: null,
            },
          }}
        />,
      ),
    );
    expect(creditsIn(few.container)).toHaveLength(8);
    expect(buttonWithText(few.container, "All cast and crew")).toBeUndefined();
    few.unmount();
  });

  it("folds a title's cast under Cast until its summary is pressed, so the d-pad passes it in one step (D791)", async () => {
    const shown = await mount(withServices(<TitleView title={metropolis} />));
    const fold = shown.container.querySelector("details.credits");
    expect(fold?.hasAttribute("open")).toBe(false);
    const summary = fold?.querySelector(":scope > summary");
    expect(summary?.textContent).toBe("Cast");
    expect(fold?.querySelectorAll("a.credit")).toHaveLength(3);
    await click(summary);
    expect(fold?.hasAttribute("open")).toBe(true);
    shown.unmount();
  });

  it("shows nothing of people for a title that credits no one", () => {
    const page = parsed(renderToStaticMarkup(withServices(<TitleView title={uncredited} />)));
    expect(page.querySelector(".credits")).toBeNull();
  });

  it("shows a series' cast on its page, leaving out the groups it has none in", () => {
    const page = parsed(renderToStaticMarkup(withServices(<SeriesView series={longRun} />)));
    expect(creditsIn(page)).toEqual(["Ann Lead|The Lead|/people/44"]);
    expect([...page.querySelectorAll(".credits h2")].map((heading) => heading.textContent)).toEqual(
      ["Cast"],
    );
  });

  it("folds a series' people under Cast as a title's are, until its summary is pressed (D796)", async () => {
    const shown = await mount(withServices(<SeriesView series={longRun} />));
    const fold = shown.container.querySelector("details.credits");
    expect(fold?.hasAttribute("open")).toBe(false);
    const summary = fold?.querySelector(":scope > summary");
    expect(summary?.textContent).toBe("Cast");
    await click(summary);
    expect(fold?.hasAttribute("open")).toBe(true);
    shown.unmount();
  });

  it("makes initials of a name's first and last words", () => {
    expect(initialsOf("Oren de Talisk")).toBe("OT");
    expect(initialsOf("Corvanne")).toBe("C");
    expect(initialsOf("  ")).toBe("");
  });
});

describe("a credited person's page", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows their name and their titles in the server's order, newest first, each leading to its page with what they did", async () => {
    mounted = await mount(
      withServices(
        <CreditedPerson id={50} />,
        servedBy({
          "GET /people/50": [200, { id: 50, name: "Mira Holloway-Pent" }],
          "GET /items": [
            200,
            {
              items: [
                {
                  id: 7,
                  kind: "series",
                  name: "Brass Arena",
                  year: 2020,
                  libraryId: 1,
                  identificationState: "identified",
                  credit: { jobs: ["writer"] },
                },
                {
                  id: 10,
                  kind: "film",
                  name: "Metropolis",
                  year: 1927,
                  libraryId: 1,
                  identificationState: "identified",
                  credit: { jobs: ["director", "cast"], character: "A guard" },
                },
              ],
            },
          ],
        }),
      ),
    );
    const { container } = mounted;
    expect(container.querySelector("h1")?.textContent).toBe("Mira Holloway-Pent");
    expect(
      [...container.querySelectorAll(".credited-person__title")].map(
        (link) => `${link.getAttribute("href") ?? ""} ${link.textContent}`,
      ),
    ).toEqual(["/series/7 Brass Arena2020Writer", "/titles/10 Metropolis1927Director, as A guard"]);
  });

  it("asks for their titles as it asks for their name, neither waiting on the other (D477 §4)", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <CreditedPerson id={50} />,
        servedBy({ "GET /people/50": [unanswered], "GET /items": [200, { items: [] }] }, heard),
      ),
    );
    await settleUntil(() => heard.some((each) => each.methodAndPath === "GET /items"));
    expect(heard.map((each) => each.methodAndPath)).toEqual(["GET /people/50", "GET /items"]);
  });

  // The owner, 2026-11-14: a person's page said "The server could not accept that", as its list by
  // release date named no kind, so every kind, and an other video has no release date.
  it("asks for their titles by release date of the kinds that have one", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <CreditedPerson id={50} />,
        servedBy({ "GET /people/50": [unanswered], "GET /items": [200, { items: [] }] }, heard),
      ),
    );
    await settleUntil(() => heard.some((each) => each.methodAndPath === "GET /items"));
    const asked = new URLSearchParams(
      heard.find((each) => each.methodAndPath === "GET /items")?.query,
    );
    expect(asked.get("sort")).toBe("released");
    expect(
      asked
        .getAll("kind")
        .flatMap((kinds) => kinds.split(","))
        .sort(),
    ).toEqual(["film", "series"]);
  });
});
