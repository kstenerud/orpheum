// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { PosterGrid, watchedPercentOf } from "./browse.tsx";
import { LibraryBrowse } from "./library-browse.tsx";
import { IsAdminContext } from "./is-admin.ts";
import { itemRoute } from "./router.ts";
import type { Page } from "./use-pages.ts";
import { mount, refusal, servedBy, settleUntil, type Answer, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { Entry } from "./items-pages.ts";

/**
 * The poster grid a list's page draws a page read so far in (D722: a library's page, the one list),
 * the entries not yet read each a poster still to come.
 */
function renderBrowseView(
  loaded: { readonly state: "loaded"; readonly value: Page<Entry> },
  isLoadingMore = false,
  isAdmin = false,
): string {
  const { items, total } = loaded.value;
  return renderToStaticMarkup(
    withServices(
      <IsAdminContext value={isAdmin}>
        <PosterGrid
          kind="film"
          entries={items}
          isLoadingMore={isLoadingMore}
          toCome={total === undefined ? 0 : total - items.length}
        />
      </IsAdminContext>,
    ),
  );
}

/** A films library's page, its list answered by items, once it has settled on what it shows. */
async function libraryPageAnswering(items: Answer): Promise<Mounted> {
  const films = { id: 1, name: "Films", kind: "film", metadataSource: "tmdb", isWritable: true };
  const services = servedBy({
    "GET /libraries": [200, { libraries: [films] }],
    "GET /items": items,
  });
  const mounted = await mount(
    withServices(
      <LibraryBrowse library={1} view={undefined} folder={undefined} sort={undefined} query="" />,
      services,
    ),
  );
  await settleUntil(
    () => mounted.container.querySelector(".browse__empty, .status-note, [role=alert]") !== null,
  );
  return mounted;
}

describe("browse", () => {
  it("shows each entry's poster, name and year, leading to its page", () => {
    const markup = renderBrowseView({
      state: "loaded",
      value: {
        nextCursor: "cursor",
        items: [
          {
            id: 10,
            name: "Metropolis",
            kind: "film",
            year: 1995,
            identificationState: "identified",
            addedAtMs: 1,
            posterSha256: "ab12",
          },
          {
            id: 11,
            name: "Untitled",
            kind: "film",
            identificationState: "unidentified",
            addedAtMs: 2,
          },
        ],
      },
    });
    expect(markup).toContain('href="/titles/10"');
    expect(markup).toContain('src="/api/v1/bytes/art/ab12/portrait-m.webp"');
    expect(markup).toContain(
      '<span class="poster-card__name">Metropolis</span><span class="poster-card__detail">1995</span>',
    );
    expect(markup).toContain("No poster");
    expect(markup).not.toContain("Show more");
    expect(markup).not.toContain("This may be identified incorrectly");
  });

  it("shows a film's still in its poster's place while it has no poster (D362 §2)", () => {
    const markup = renderBrowseView({
      state: "loaded",
      value: {
        nextCursor: "",
        items: [
          {
            id: 12,
            name: "Home Reel",
            kind: "film",
            identificationState: "unidentified",
            addedAtMs: 1,
            noPosterStillSha256: "5711",
          },
        ],
      },
    });
    expect(markup).toContain(
      '<img class="poster__still" src="/api/v1/bytes/art/5711/landscape-s.webp"',
    );
    expect(markup).toContain("No poster");
  });

  it("shows an other video with no poster its picture alone, and one with none the 16:9 No poster card (D496, D497)", () => {
    const markup = renderBrowseView({
      state: "loaded",
      value: {
        nextCursor: "",
        items: [
          {
            id: 13,
            name: "Beach day",
            kind: "other",
            identificationState: "identified",
            addedAtMs: 1,
            landscapeSha256: "77aa",
          },
          {
            id: 14,
            name: "Clip 14",
            kind: "other",
            identificationState: "identified",
            addedAtMs: 2,
          },
        ],
      },
    });
    expect(markup).toContain(
      '<img class="poster-card__tile" src="/api/v1/bytes/art/77aa/landscape-s.webp"',
    );
    // Only clip 14, with no picture yet, shows the No poster card, in its 16:9 shape (D497).
    expect(markup.match(/No poster/g)).toHaveLength(1);
    expect(markup.match(/poster--blank/g)).toHaveLength(1);
    expect(markup).toContain('<span class="poster poster--blank poster--wide');
  });

  it("puts an uncertain match's cue in an admin's poster tray, under a warning's, and none in a viewer's (D301 §4, R70)", () => {
    const loaded: { readonly state: "loaded"; readonly value: Page<Entry> } = {
      state: "loaded",
      value: {
        nextCursor: "",
        items: [
          {
            id: 12,
            name: "Alcazar",
            kind: "film",
            year: 1992,
            identificationState: "identified",
            isGuessed: true,
            addedAtMs: 1,
            unavailable: { reason: "nodeAway", nodeName: "devnas" },
          },
        ],
      },
    };
    const markup = renderBrowseView(loaded, false, true);
    const tray = markup.slice(markup.indexOf('poster-card__cues"'));
    expect(tray.indexOf("This cannot be played now")).toBeGreaterThan(0);
    expect(tray.indexOf("This may be identified incorrectly")).toBeGreaterThan(
      tray.indexOf("This cannot be played now"),
    );
    expect(renderBrowseView(loaded)).not.toContain("This may be identified incorrectly");
  });

  it("marks its grid as growing down while its next page loads, so Down stays in it", () => {
    const loaded: { readonly state: "loaded"; readonly value: Page<Entry> } = {
      state: "loaded",
      value: {
        nextCursor: "cursor",
        items: [
          {
            id: 10,
            name: "Metropolis",
            kind: "film",
            identificationState: "identified",
            addedAtMs: 1,
          },
        ],
      },
    };
    expect(renderBrowseView(loaded, true)).toContain('data-focus-grows="down"');
    expect(renderBrowseView(loaded)).not.toContain("data-focus-grows");
  });
});

// A library's page, the one list since Films and Series went (D722), says what its list's state is.
describe("a library's page's list", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("says what an empty list means, and a failure's cause", async () => {
    mounted = await libraryPageAnswering([200, { items: [] }]);
    expect(mounted.container.textContent).toContain("Once a library is scanned");
    expect(mounted.container.querySelector(".end-of-list")).toBeNull();
    mounted.unmount();
    mounted = await libraryPageAnswering(refusal(503, "migrating"));
    expect(mounted.container.textContent).toContain(
      "The server is starting up, or updating. It will answer in a moment.",
    );
    expect(itemRoute("series", 4)).toEqual({ screen: "series-page", collectionId: 4 });
  });

  it("says a server down behind its proxy is not answering, and that the list asks again by itself", async () => {
    mounted = await libraryPageAnswering(refusal(502, "notAnswering"));
    const shown = mounted.container.textContent;
    expect(shown).toContain("The server is not answering: it may be restarting");
    expect(shown).toContain("This page tries again by itself.");
    expect(shown).not.toContain("Something went wrong");
  });
});

// The owner, 2026-11-11: a poster still to come is a faded clock that does not move.
describe("a poster still to come", () => {
  const metropolis: Entry = {
    id: 10,
    name: "Metropolis",
    kind: "film",
    identificationState: "identified",
    addedAtMs: 1,
    posterSha256: "ab12",
  };

  it("is a clock behind a tile's image, which is drawn over it", () => {
    const markup = renderBrowseView({
      state: "loaded",
      value: { items: [metropolis], nextCursor: "" },
    });
    expect(markup).toMatch(
      /<span class="poster-waiting" aria-hidden="true"><svg class="icon poster__clock"[^]*?<\/svg><\/span><img class="poster"/u,
    );
  });

  it("is a clock on a blank whose entry has not been read", () => {
    const markup = renderBrowseView({
      state: "loaded",
      value: { items: [metropolis], nextCursor: "c1", total: 2 },
    });
    expect(markup).toMatch(
      /class="poster-card poster-card--to-come"[^]*?<span class="poster-waiting" aria-hidden="true"><svg class="icon poster__clock"/u,
    );
  });
});

describe("a title that cannot be played now (D241 §3)", () => {
  it("stays in the list, marked, with why named to an admin alone (R70)", () => {
    const loaded: { readonly state: "loaded"; readonly value: Page<Entry> } = {
      state: "loaded",
      value: {
        nextCursor: "",
        items: [
          {
            id: 10,
            name: "Metropolis",
            kind: "film",
            identificationState: "identified",
            addedAtMs: 1,
            unavailable: { reason: "diskMissing", nodeName: "devnas", path: "/media/usb" },
          },
        ],
      },
    };
    const markup = renderBrowseView(loaded, false, true);
    expect(markup).toContain("Metropolis");
    expect(markup).toContain("Cannot be played now");
    expect(markup).toContain("what was mounted at /media/usb on devnas is missing");
    expect(markup).toContain("poster-card__link--dimmed");
    const forViewer = renderBrowseView(loaded);
    expect(forViewer).toContain("Cannot be played now");
    expect(forViewer).not.toContain("devnas");
    expect(forViewer).not.toContain("/media/usb");
  });
});

describe("how far in a poster's film or series is watched (the owner, 2026-10-25)", () => {
  const base: Entry = {
    id: 1,
    name: "A",
    kind: "film",
    identificationState: "identified",
    addedAtMs: 1,
  };

  it("is a film's partway file's percent, and a series' episodes finished of those it has", () => {
    expect(watchedPercentOf({ ...base, watchedPercent: 40 })).toBe(40);
    expect(
      watchedPercentOf({ ...base, kind: "series", episodeCount: 8, finishedEpisodeCount: 2 }),
    ).toBe(25);
  });

  it("is nothing for one not begun, or a series with no episodes", () => {
    expect(watchedPercentOf(base)).toBeUndefined();
    expect(
      watchedPercentOf({ ...base, kind: "series", episodeCount: 0, finishedEpisodeCount: 0 }),
    ).toBeUndefined();
  });
});
