// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { resumes } from "./router.ts";
import { useAttentionCount } from "./attention-count.ts";
import type { AttentionItem, AttentionPageKey } from "./attention-pages.ts";
import { hostedDetailsKey } from "./hosted-details.ts";
import { heldAnswer } from "./use-resource.ts";
import { LiveProvider } from "./live.tsx";
import { Overview } from "./overview.tsx";
import { NowPlayingPlace, SessionPanel } from "./now-playing.tsx";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { isSessionPanelOpen } from "./session-panel-open.ts";
import { CastsKeptOnEveryPage } from "./cast-start-sign.tsx";
import { areStartDialogsLoaded } from "./start-dialog-code.tsx";
import {
  fire,
  mount,
  servedBy,
  settleUntil,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

const nothingWrong = {
  rootCount: 0,
  diskCount: 0,
  waitingRootCount: 0,
  unreadCount: 0,
  matchCount: 0,
  seriesReadWrongly: [],
  seriesReadWronglyCount: 0,
  filmsWithoutSound: [],
  filmsWithoutSoundCount: 0,
  unknownFailureAlertCount: 0,
  copyRefusedAtMs: 0,
  copyRefusedFrom: "",
  rekeyEquivocatedAtMs: 0,
  stoodAsideAtMs: 0,
};
const somethingWrong = { ...nothingWrong, waitingRootCount: 1, unreadCount: 2 };

/** What Overview's At a glance reads beside the list (K13): a server with no disk, backup or job. */
const glance: Answers = {
  "GET /system": [
    200,
    {
      server: {
        build: {
          name: "v0.4.0",
          version: "v0.4.0",
          commit: "0f6c5cc1",
          hasUncommittedChanges: false,
        },
        host: { platform: "linux/amd64", kernel: "6.12.107" },
        goVersion: "go1.26.1",
        startedAtMs: 1_790_000_000_000,
        isMultipathTcpOn: false,
      },
      findings: [],
      nodes: [],
    },
  ],
  "GET /backups": [200, { directory: "/srv/orpheum/backups", backups: [] }],
  "GET /jobs": [200, { jobs: [] }],
};

/** How many things need the admin, as the navigation's Attention counts them (D722 §8). */
function Counted(): JSX.Element {
  return <output>{useAttentionCount(true)}</output>;
}

/** The count Counted shows. */
function countIn(container: Element): string | undefined {
  return container.querySelector("output")?.textContent;
}
/** A page's line of what needs the admin that says the text given. */
function lineSaying(container: Element, text: string): Element | undefined {
  return [...container.querySelectorAll("li")].find((each) => each.textContent.includes(text));
}

/** A link's words and where it leads. */
function linkOf(link: Element | null): readonly (string | null | undefined)[] {
  return [link?.textContent, link?.getAttribute("href")];
}

/**
 * The server's pages of what needs the admin (D538 §12): each page named with its items, as the
 * server lists them, the rest with none.
 */
function pagesOf(
  given: Readonly<Partial<Record<AttentionPageKey, readonly AttentionItem[]>>>,
): object {
  return Object.fromEntries(
    Object.entries(given).map(([page, items]) => [
      page,
      { isProblem: items.some((item) => item.isProblem), itemCount: items.length, items },
    ]),
  );
}
const hostedSession = {
  sessionId: 7,
  links: [],
  members: [{ id: 1, name: "Karl", isHost: true, devices: [] }],
};

// The starts of a cast and of Watch Together left the old banner's tray for a title's page and the player, and
// what is on for the bar along the bottom (D722 §6, §7; now-playing.test.tsx, title-starts.test.tsx).
it("shows no sign of Cast or of Watch Together, to one who may host or not, a cast or a session on or not (D722 §6)", async () => {
  mounted = await mount(withServices(<CastsKeptOnEveryPage />, servedBy({})));
  expect(mounted.container.querySelectorAll(":is(a, button, [role=button])")).toHaveLength(0);
  mounted.unmount();
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 7, credential: "host-credential" }),
  );
  mounted = await mount(
    withServices(<CastsKeptOnEveryPage />, servedBy({ "GET /together/7": [200, hostedSession] })),
  );
  expect(mounted.container.querySelectorAll(":is(a, button, [role=button])")).toHaveLength(0);
});

// The bar's pill over the film in full screen (D753, D772 §4) takes the place of Cast's sign: it opens
// the session sheet at Playing on (D752 §4, D766 §B9), its heading taking the focus, the overlay held
// shown while it is open, the page staying where it is as it closes.
it("has the pill over the film open the session sheet at Playing on, the page staying where it is", async () => {
  const server = fakeTogetherServer();
  const services = {
    ...servedBy({ "GET /me/devices": [200, { devices: [] }] }, [], "token"),
    openTogetherSocket: server.openSocket,
  };
  services.navigation.go({ screen: "play", fileId: 9, start: resumes });
  mounted = await mount(
    withServices(
      <LiveProvider>
        <div className="player-overlay">
          <NowPlayingPill isCompact />
        </div>
        <SessionPanel />
      </LiveProvider>,
      services,
    ),
  );
  await server.accept();
  await server.say({ type: "sending" });
  const button = mounted.container.querySelector<HTMLElement>(
    '.player-overlay .session-chip[aria-label^="Playing and watching: "]',
  );
  expect(button).not.toBeNull();
  await act(async () => {
    button?.click();
    await Promise.resolve();
  });
  await settleUntil(() => document.querySelector("dialog[open].modal-dialog--sheet") !== null);
  const dialog = document.querySelector<HTMLDialogElement>("dialog[open].modal-dialog--sheet");
  if (dialog === null) {
    throw new Error("no sheet opened");
  }
  // Not signed in as a person, the sheet's first choice is this device, on the Play page playing
  // here (cast-dialog.tsx's PlayingOn).
  await settleUntil(() => dialog.textContent.includes("Playing here now"));
  expect(isSessionPanelOpen()).toBe(true);
  expect(document.activeElement?.textContent).toBe("Playing on");
  await fire(dialog, new Event("cancel", { cancelable: true }));
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(isSessionPanelOpen()).toBe(false);
  expect(services.navigation.route()).toEqual({ screen: "play", fileId: 9, start: resumes });
});

// The owner, 2026-11-03 (plans/toolkit.md item 10): a first press of Cast or Watch Together showed
// "Loading…" in place of the sign, and the dialog some time later. The starts are on a title's page
// now (D722 §7, title-starts.tsx); every page with navigation still loads their code ahead.
it("loads the code of the dialogs that start a cast and Watch Together ahead once the page has shown, so a first press of a start opens it at once", async () => {
  const server = fakeTogetherServer();
  const services = {
    ...servedBy({ "GET /me/devices": [200, { devices: [] }] }, [], "token"),
    openTogetherSocket: server.openSocket,
  };
  mounted = await mount(
    withServices(
      <LiveProvider>
        <CastsKeptOnEveryPage />
      </LiveProvider>,
      services,
    ),
  );
  expect(areStartDialogsLoaded()).toBe(false); // not part of what the first page loads
  await server.accept();
  await settleUntil(areStartDialogsLoaded); // no press: loaded once the page has shown
});

it("forgets, at each test's mount, the hosted details an earlier test's bar fetched, as a new tab would", async () => {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 17, credential: "host-credential" }),
  );
  mounted = await mount(
    withServices(
      <NowPlayingPlace form="rail" hasFilm={false} />,
      servedBy({ "GET /together/17": [200, { ...hostedSession, sessionId: 17 }] }),
    ),
  );
  expect(heldAnswer(hostedDetailsKey(17))).toBeDefined();
  mounted.unmount();
  window.sessionStorage.clear();
  mounted = await mount(withServices(<p>{"next test"}</p>));
  expect(heldAnswer(hostedDetailsKey(17))).toBeUndefined();
});

it("counts for an admin what needs them, each thing of a server before the pages, and none where nothing does (D722 §8)", async () => {
  mounted = await mount(
    withServices(<Counted />, servedBy({ "GET /needs-attention": [200, somethingWrong] })),
  );
  expect(countIn(mounted.container)).toBe("3");
  expect(mounted.container.querySelector("a")).toBeNull();
  mounted.unmount();
  mounted = await mount(
    withServices(<Counted />, servedBy({ "GET /needs-attention": [200, nothingWrong] })),
  );
  expect(countIn(mounted.container)).toBe("0");
});

it("lists what needs the admin in one flat list, the problems first and marked, each line leading to its place and naming no path (D538 §12, K11, K15)", async () => {
  const counts = {
    ...nothingWrong,
    pages: pagesOf({
      diagnostics: [{ kind: "workFailing", isProblem: true, count: 4, windowHours: 24 }],
      librarySetup: [
        {
          kind: "folderWaiting",
          isProblem: true,
          count: 2,
          libraryId: 3,
          libraryName: "Films",
          rootPath: "/media/films",
        },
      ],
      titlesToCheck: [{ kind: "needsMatch", isProblem: false, count: 1 }],
    }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, counts] })),
  );
  const { container } = mounted;
  expect(container.querySelector(".page__job")?.textContent).toBe(
    "What needs you, and where to fix it.",
  );
  // One list, no section to a page, no "Go to" (K11): the problems, marked, then the notice.
  const lines = [...container.querySelectorAll(".attention-list > li")];
  expect(lines.map((each) => each.querySelector(".warning-icon") !== null)).toEqual([
    true,
    true,
    false,
  ]);
  expect(container.textContent).not.toContain("Go to");
  const waiting = lineSaying(container, "waits for you");
  // The folder by its own name, never its path (K15).
  expect(linkOf(waiting?.querySelector("a") ?? null)).toEqual([
    "Films: the scan of films waits for you before removing 2 files.",
    "/libraries/3",
  ]);
  expect(lines[2]?.textContent).toContain("choose its match");
  expect(linkOf(lines[2]?.querySelector("a") ?? null)[1]).toBe("/identify");
  const failing = lineSaying(container, "4 jobs failed in the last 24 hours.");
  expect(linkOf(failing?.querySelector("a") ?? null)[1]).toBe("/jobs?state=failed");
});

it("says nothing needs the admin while no page has anything of a kind it knows (D432 §2)", async () => {
  // A kind a newer server sends, which this app's types do not name.
  const newer = {
    diagnostics: { isProblem: true, itemCount: 1, items: [{ kind: "newerKind", isProblem: true }] },
  };
  for (const pages of [pagesOf({}), newer]) {
    mounted = await mount(
      withServices(
        <Overview />,
        servedBy({ ...glance, "GET /needs-attention": [200, { ...nothingWrong, pages }] }),
      ),
    );
    expect(mounted.container.textContent).toContain("Nothing needs you.");
    expect(mounted.container.querySelector(".attention-list")).toBeNull();
    mounted.unmount();
    mounted = undefined;
  }
});

it("counts what needs the admin from the pages where the server says them, a waiting update among them, whatever its counts say (D538 §12, D722 §8)", async () => {
  const signOf = async (counts: object): Promise<string | undefined> => {
    mounted = await mount(
      withServices(<Counted />, servedBy({ "GET /needs-attention": [200, counts] })),
    );
    const found = countIn(mounted.container);
    mounted.unmount();
    mounted = undefined;
    return found;
  };
  expect(
    await signOf({
      ...nothingWrong,
      pages: pagesOf({
        update: [{ kind: "updateAvailable", isProblem: false, version: "v0.4.0" }],
      }),
    }),
  ).toBe("1");
  expect(await signOf({ ...somethingWrong, pages: pagesOf({}) })).toBe("0");
});

it("reads what needs the admin once for the navigation's count and the page of it together (D478)", async () => {
  const heard: Heard[] = [];
  const counts = {
    ...somethingWrong,
    pages: pagesOf({
      librarySetup: [
        { kind: "unread", isProblem: true, count: 2, libraryId: 3, libraryName: "Films" },
      ],
    }),
  };
  mounted = await mount(
    withServices(
      <>
        <Counted />
        <Overview />
      </>,
      servedBy({ ...glance, "GET /needs-attention": [200, counts] }, heard),
    ),
  );
  expect(mounted.container.textContent).toContain("Films: 2 files or folders could not be read.");
  expect(countIn(mounted.container)).toBe("1");
  expect(heard.filter((each) => each.methodAndPath === "GET /needs-attention")).toHaveLength(1);
});

it("tells an admin of a series whose episodes were likely read wrongly, by name, leading to it, and once (D306 §6, D831 §8)", async () => {
  const readWrongly = {
    ...nothingWrong,
    seriesReadWrongly: [{ seriesId: 606, name: "Greywolf", unplacedCount: 24 }],
    seriesReadWronglyCount: 1,
    pages: pagesOf({ titlesToCheck: [{ kind: "seriesReadWrongly", isProblem: true, count: 1 }] }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, readWrongly] })),
  );
  expect(mounted.container.textContent).not.toContain(
    "1 series may have had its file names read wrongly.",
  );
  expect(mounted.container.querySelector('a[href="/series/606"]')?.textContent).toBe("Greywolf");
  expect(mounted.container.textContent).toContain(": 24 of its episodes have no number");
});

it("tells an admin of a film whose video has no sound, by name, leading to it, and once (the owner, 2026-11-02; D831 §8)", async () => {
  const silent = {
    ...nothingWrong,
    filmsWithoutSound: [{ itemId: 880, name: "Mister 517" }],
    filmsWithoutSoundCount: 1,
    pages: pagesOf({ titlesToCheck: [{ kind: "filmsWithoutSound", isProblem: true, count: 1 }] }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, silent] })),
  );
  expect(mounted.container.textContent).not.toContain(
    "1 film has no sound track, so it plays in silence.",
  );
  expect(mounted.container.querySelector('a[href="/titles/880"]')?.textContent).toBe("Mister 517");
  expect(mounted.container.textContent).toContain(": its video has no sound track");
});

it("counts for an admin failures of unknown cause piling up, with nothing else to say (D517 §2)", async () => {
  const piling = { ...nothingWrong, unknownFailureAlertCount: 1 };
  mounted = await mount(
    withServices(<Counted />, servedBy({ "GET /needs-attention": [200, piling] })),
  );
  expect(countIn(mounted.container)).toBe("1");
});

it("tells an admin of a library whose rescan gave up, leading to the library (the owner, 2026-11-13)", async () => {
  const gaveUp = {
    ...nothingWrong,
    rescansGivenUp: [{ libraryId: 3, name: "Films", givenUpAtMs: 9000 }],
    pages: pagesOf({
      librarySetup: [{ kind: "rescanGaveUp", isProblem: true, libraryId: 3, libraryName: "Films" }],
    }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, gaveUp] })),
  );
  expect(mounted.container.querySelector('li a[href="/libraries/3"]')?.textContent).toBe(
    "Films: its rescan gave up, because the library changed every time it was read.",
  );
  expect(mounted.container.textContent).not.toContain("Nothing needs your attention.");
});

it("names up to five titles of a kind, and above five says only how many (D831 §8)", async () => {
  const films = (count: number): readonly { itemId: number; name: string }[] =>
    Array.from({ length: count }, (_, index) => ({ itemId: 880 + index, name: "Mister 517" }));
  const withFilms = (count: number): object => ({
    ...nothingWrong,
    filmsWithoutSound: films(count),
    filmsWithoutSoundCount: count,
    pages: pagesOf({ titlesToCheck: [{ kind: "filmsWithoutSound", isProblem: true, count }] }),
  });
  mounted = await mount(
    withServices(
      <Overview />,
      servedBy({ ...glance, "GET /needs-attention": [200, withFilms(5)] }),
    ),
  );
  expect(mounted.container.querySelectorAll('a[href^="/titles/"]')).toHaveLength(5);
  expect(mounted.container.textContent).not.toContain("films have no sound track");
  mounted.unmount();
  mounted = await mount(
    withServices(
      <Overview />,
      servedBy({ ...glance, "GET /needs-attention": [200, withFilms(6)] }),
    ),
  );
  expect(mounted.container.querySelectorAll('a[href^="/titles/"]')).toHaveLength(0);
  expect(mounted.container.textContent).toContain(
    "6 films have no sound track, so they play in silence.",
  );
  expect(mounted.container.textContent).not.toContain("And ");
  mounted.unmount();
  // A server before the pages is counted from its counts.
  const countedOnly = { ...nothingWrong, filmsWithoutSoundCount: 1 };
  mounted = await mount(
    withServices(<Counted />, servedBy({ "GET /needs-attention": [200, countedOnly] })),
  );
  expect(countIn(mounted.container)).toBe("1");
});

it("tells an admin of a newer version, leading to Update", async () => {
  const newer = {
    ...nothingWrong,
    pages: pagesOf({ update: [{ kind: "updateAvailable", isProblem: false, version: "v0.4.0" }] }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, newer] })),
  );
  const line = mounted.container.querySelector('li a[href="/update"]');
  expect(line?.textContent).toBe("v0.4.0 is available.");
  expect(line?.closest("li")?.querySelector(".warning-icon")).toBeNull();
  expect(mounted.container.textContent).not.toContain("Nothing needs your attention.");
});

it("tells the serving copy's admin that a copy of the server was refused, from where, leading to Network (D437 §4)", async () => {
  const refused = {
    ...nothingWrong,
    copyRefusedAtMs: 1_790_000_000_000,
    copyRefusedFrom: "203.0.113.9",
    pages: pagesOf({
      network: [
        {
          kind: "copyRefused",
          isProblem: true,
          name: "203.0.113.9",
          problemBeganAtMs: 1_790_000_000_000,
        },
      ],
    }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, refused] })),
  );
  const line = mounted.container.querySelector('li a[href="/network"]');
  expect(line?.textContent).toContain("A copy of this server tried to start from 203.0.113.9 at");
  expect(line?.textContent).toContain("and was refused.");
});

it("tells a refused copy's admin that another copy serves, leading to Network to ask again (D437 §3, §4)", async () => {
  const stoodAside = {
    ...nothingWrong,
    stoodAsideAtMs: 1_790_000_000_000,
    pages: pagesOf({
      network: [{ kind: "stoodAside", isProblem: true, problemBeganAtMs: 1_790_000_000_000 }],
    }),
  };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, stoodAside] })),
  );
  const line = mounted.container.querySelector('li a[href="/network"]');
  expect(line?.textContent).toContain("Another copy of this server serves.");
  expect(line?.textContent).toContain(
    "Asking again takes over only once the other copy has stopped.",
  );
});

it("tells an admin the key was changed by a copy of an old one, counting it, leading to Network (D618 §3)", async () => {
  const found = { ...nothingWrong, rekeyEquivocatedAtMs: 1_790_000_000_000 };
  mounted = await mount(
    withServices(<Counted />, servedBy({ "GET /needs-attention": [200, found] })),
  );
  expect(countIn(mounted.container)).toBe("1");
  mounted.unmount();
  const network: AttentionItem[] = [
    { kind: "rekeyEquivocated", isProblem: true, problemBeganAtMs: 1_790_000_000_000 },
  ];
  const listed = { ...found, pages: pagesOf({ network }) };
  mounted = await mount(
    withServices(<Overview />, servedBy({ ...glance, "GET /needs-attention": [200, listed] })),
  );
  const line = mounted.container.querySelector('li a[href="/network"]');
  expect(line?.textContent).toBe(
    "This server's key was changed twice from the same old key. One of the changes was not made here: the old key may have been copied.",
  );
  expect(line?.closest("li")?.querySelector(".warning-icon")).not.toBeNull();
});
