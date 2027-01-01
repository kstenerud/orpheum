// SPDX-License-Identifier: MPL-2.0

import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import { beforeAll, describe, expect, it } from "vitest";

import { pageWeights, pagesHolding, type WeighedChunk } from "./chunk-modules.ts";
import { chainTo, loadedAtStart, sources } from "./test-imports.ts";

describe("what the home page loads before it draws (the audit of 2026-10-25, W1)", () => {
  it("is no player, hls.js with it, and no device lab but whether it is offered: their screens load them", () => {
    const loadedBy = loadedAtStart();
    // The client's own reading of its files is complete: it reached the shell and Home.
    expect(loadedBy.has("./app-shell.tsx")).toBe(true);
    expect(loadedBy.has("./home.tsx")).toBe(true);
    const unwanted = [...loadedBy.keys()].filter(
      (path) => path === "@orpheum/player" || path === "hls.js",
    );
    expect(unwanted.map((path) => chainTo(loadedBy, path))).toEqual([]);
  });
});

describe("what the first page loads before it draws (the efficiency audit of 2026-10-28, finding 10)", () => {
  it("is no admin's or System screen, nor the lab's or the gallery's words: they load with their screens", () => {
    const loadedBy = loadedAtStart();
    expect(loadedBy.has("./later-screens.tsx")).toBe(true);
    const later = [
      "./identify.tsx",
      "./jobs.tsx",
      "./system.tsx",
      "./update-page.tsx",
      "./overview.tsx",
      "./diagnostics.tsx",
      "./users.tsx",
      "./user.tsx",
      "./libraries.tsx",
      "./library-manage.tsx",
      "./create-library.tsx",
      "./files.tsx",
      "./settings.tsx",
      "./locales/en-lab.ts",
      "./locales/en-system.ts",
      "./locales/en-libraries.ts",
      "./locales/en-people.ts",
      "./locales/en-gallery.ts",
      // The owner, 2026-11-13: the settings pages' words load with them.
      "./locales/en-settings.ts",
      "./locales/en-setting-labels.ts",
      // The owner, 2026-11-13: each area's words load with its screens.
      "./locales/en-credits.ts",
      "./locales/en-devices.ts",
      "./locales/en-play.ts",
      "./locales/en-cast.ts",
      // The architecture audit of 2026-11-10, Startup 3: no start draws these first.
      "./about.tsx",
      "./account.tsx",
      "./credits.tsx",
      "./library-browse.tsx",
      "./old-addresses.tsx",
      "./register.tsx",
      "./sign-in.tsx",
      "./this-device.tsx",
    ];
    expect(
      later.filter((path) => loadedBy.has(path)).map((path) => chainTo(loadedBy, path)),
    ).toEqual([]);
  });
});

describe("what the shell's entry and the update's check load (the architecture audit of 2026-11-10, Startup 5)", () => {
  it("is no discovery's start and no SDK: a discovery's page's meta is read by discovery-page.ts alone", () => {
    const reached = ["./main.tsx", "./app-update.ts", "./client-reaches.ts"].flatMap((entry) => {
      const loadedBy = loadedAtStart(entry);
      const sdkModules = [...loadedBy.keys()].filter((path) => path.startsWith("@orpheum/sdk/"));
      return ["./discovery-start.ts", ...(entry === "./client-reaches.ts" ? [] : sdkModules)]
        .filter((path) => loadedBy.has(path))
        .map((path) => chainTo(loadedBy, path));
    });
    expect(loadedAtStart("./main.tsx").has("./discovery-page.ts")).toBe(true);
    expect(reached).toEqual([]);
  });
});

describe("what the client loads before it draws (the architecture audit of 2026-11-10, Startup 6)", () => {
  it("is no WebRTC path: a tab that asked for it loads it in the asking's branch", () => {
    const loadedBy = loadedAtStart();
    expect(loadedBy.has("./transport-wanted.ts")).toBe(true);
    expect(
      loadedBy.has("./transport-choice.ts") ? chainTo(loadedBy, "./transport-choice.ts") : "",
    ).toBe("");
    expect(sources["./client-start.ts"]).toContain('import("./transport-choice.ts")');
  });
});

// The test-regime audit of 2026-10-31 (R4): test-dom.tsx imported later-screens.tsx for its reset,
// which made every test that mounts anything "related" to every screen, half the suite rerun by
// revert-red for one changed screen. A helper reaches a screen's code only as the test itself does
// (test-walk.tsx mounts the app, so it does).
describe("what the tests' shared helpers load", () => {
  it("is no module of lazily loaded screens: a test that mounts a screen imports it itself", () => {
    const helpers = Object.keys(sources).filter(
      (path) => /^\.\/test-[^/]+\.tsx?$/u.test(path) && path !== "./test-walk.tsx",
    );
    expect(helpers).toContain("./test-dom.tsx");
    const reached = helpers.flatMap((helper) => {
      const loadedBy = loadedAtStart(helper);
      return ["./later-screens.tsx", "./start-dialog-code.tsx", "./now-playing-code.tsx"]
        .filter((path) => loadedBy.has(path))
        .map((path) => chainTo(loadedBy, path));
    });
    expect(reached).toEqual([]);
  });
});

// The web client's architecture audit of 2026-11-10, Playback 2: a film's page and a series' page
// imported the player's entry for what they read of the sound, and Up next's and the play state's
// code for a type and a list, so each waited on hls.js, 584 KB, before it drew. They read the sound
// from the player's heard-volume.ts, through the player's entry without hls.js, and the player
// loads as Play nears (warm-play.ts, watching.ts).
const heardVolume: Record<string, string> = import.meta.glob(
  "../../../packages/player/src/heard-volume.ts",
  { query: "?raw", import: "default", eager: true },
);

// So do the asks for a playback's first chunks, made as its start is answered, before the player's
// code has loaded (D627): start-asks.ts and the body reader it reads by.
const startAsks: Record<string, string> = import.meta.glob(
  ["../../../packages/player/src/start-asks.ts", "../../../packages/player/src/response-body.ts"],
  { query: "?raw", import: "default", eager: true },
);

/** The names a source imports at load from the player's entry without hls.js, types left out. */
function playerNamesOf(source: string): string[] {
  const imports = source.matchAll(
    /^import\s+\{([^}]*)\}\s+from\s+"@orpheum\/player\/without-hls";/gmsu,
  );
  return [...imports].flatMap((each) =>
    (each[1] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name !== "" && !name.startsWith("type ")),
  );
}

// Each test below holds start-asks.ts to the same as heard-volume.ts (D627).
describe("what a film's and a series' page load before they draw", () => {
  const heardVolumeSource = Object.values(heardVolume)[0] ?? "";

  it("is of the player only what its heard-volume.ts holds, which imports nothing", () => {
    expect(heardVolumeSource).toContain("export function isWebAudioLate(");
    expect(heardVolumeSource).not.toMatch(/^import\s/mu);
    const asksSources = Object.values(startAsks);
    expect(asksSources).toHaveLength(2);
    const asksImports = asksSources.flatMap((source) =>
      [...source.matchAll(/^import\s[^;]*from\s+"([^"]+)";/gmsu)].map((each) => each[1]),
    );
    expect(asksImports.toSorted()).toEqual([
      "./response-body.ts",
      "@orpheum/sdk/ready",
      "@orpheum/sdk/switchable-fetch",
    ]);
    const early = [heardVolumeSource, ...asksSources].join("\n");
    // Each page's walk reaches what it reads at load, so a walk that stopped short cannot pass: a
    // film's page warms its film (film-warm-up.ts, watching.ts); a series' page reads its series.
    const reachedAtLoad: readonly (readonly [string, string])[] = [
      ["./title.tsx", "./watching.ts"],
      ["./series.tsx", "./series-read.ts"],
    ];
    for (const [entry, reached] of reachedAtLoad) {
      const loadedBy = loadedAtStart(entry);
      expect(loadedBy.has(reached)).toBe(true);
      expect(loadedBy.has("@orpheum/player") ? chainTo(loadedBy, "@orpheum/player") : "").toBe("");
      const outside = [...loadedBy.keys()]
        .filter((path) => path.startsWith("./"))
        .flatMap((path) =>
          playerNamesOf(sources[path] ?? "")
            .filter((name) => !early.includes(`export function ${name}(`))
            .map((name) => `${name}: ${chainTo(loadedBy, path)}`),
        );
      expect(outside).toEqual([]);
      const playing = ["./up-next.tsx", "./play-state-video-events.ts", "./moving-down.ts"];
      expect(
        playing.filter((path) => loadedBy.has(path)).map((path) => chainTo(loadedBy, path)),
      ).toEqual([]);
    }
  });

  it("finds no hls.js in what either loads as built", async () => {
    const pages = await builtPagesHoldingHls();
    expect(pages).toContain("apps/web/src/play.tsx");
    expect(pages.filter((page) => /\/(title|series|watching)\.tsx?$/u.test(page))).toEqual([]);
  });
});

/** Whether a module of a build is hls.js's. */
function isHls(moduleId: string): boolean {
  return moduleId.includes("/node_modules/hls.js/");
}

/** The client as built for production (vite.config.ts), written nowhere. */
interface BuiltClient {
  /** Its files by name. */
  readonly files: Record<string, WeighedChunk | { readonly type: "asset" }>;
  /** The app's own modules an entry or an `import()` loads: its pages and lazily loaded screens. */
  readonly pages: readonly string[];
}

/** Builds the client as `make build` does, holding its output and its pages in memory. */
async function buildClient(): Promise<BuiltClient> {
  const { build } = await import("vite");
  const app = fileURLToPath(new URL("..", import.meta.url));
  const pages = new Set<string>();
  // As `make build` builds it: under vitest NODE_ENV is "test", which Vite would build React's
  // development half for, a quarter heavier than what a person fetches.
  const result = await asProduction(() =>
    build({
      root: app,
      configFile: `${app}/vite.config.ts`,
      logLevel: "silent",
      build: { write: false },
      plugins: [
        {
          name: "orpheum-pages",
          buildEnd() {
            for (const id of this.getModuleIds()) {
              const info = this.getModuleInfo(id);
              for (const page of [
                ...(info?.isEntry === true ? [id] : []),
                ...(info?.dynamicallyImportedIds ?? []),
              ]) {
                pages.add(page);
              }
            }
          },
        },
      ],
    }),
  );
  const outputs = Array.isArray(result) ? result : [result];
  const files = outputs.flatMap((each) => ("output" in each ? each.output : []));
  return {
    files: Object.fromEntries(files.map((file) => [file.fileName, file])),
    pages: [...pages].filter((page) => page.startsWith(`${app}src/`)),
  };
}

/** Runs build with NODE_ENV as a production build has it, and puts it back. */
async function asProduction<Built>(build: () => Promise<Built>): Promise<Built> {
  const before = process.env["NODE_ENV"];
  process.env["NODE_ENV"] = "production";
  try {
    return await build();
  } finally {
    process.env["NODE_ENV"] = before;
  }
}

let built: Promise<BuiltClient> | undefined;

/**
 * How long the client's build may take as the file's setup. It takes about 3 s alone, but past 15 s
 * beside the whole gate's other steps (flakes.md, F46); made by the first test that read it, it spent
 * that test's limit.
 */
const buildLimitMs = 60_000;

// The build is the file's setup, not any one test's: its tests read it, built once.
beforeAll(async () => {
  built ??= buildClient();
  await built;
}, buildLimitMs);

/** The client's pages that load hls.js before they run, built once for the file, from web/. */
async function builtPagesHoldingHls(): Promise<string[]> {
  built ??= buildClient();
  const { files, pages } = await built;
  const web = fileURLToPath(new URL("../../..", import.meta.url));
  return pagesHolding(files, pages, isHls).map((page) => page.slice(web.length));
}

// The web audit of 2026-12-08, F1: every test above read the sources, and passed, while a film's
// page loaded hls.js, 228 KB gzipped, before Play. What a page imported from the player's entry was
// two small functions, but whatever reaches the entry reaches every module it names, and Rolldown
// placed the SDK modules the page and the player share in the player's chunk, with hls.js; the
// chunk groups vite.config.ts kept for it moved one module at a time and missed the next. A page
// that does not play now reads the player through @orpheum/player/without-hls, and this holds the
// built client to it: the pages that load hls.js before they run are those that play.
describe("what each page loads before it runs, as built", () => {
  it("is hls.js only where a film plays: the Play page, Watch Together's viewer and a cast's receiver", async () => {
    expect(await builtPagesHoldingHls()).toEqual([
      // A cast's receiver between videos: a guest's cast follows its session's film here
      // (FollowsTheGroupHere, play-group.tsx), and the cast's next video plays here at once.
      "apps/web/src/cast-ready.tsx",
      // A guest by link's way in, around the Play page of their group's film (D740's slice 8).
      "apps/web/src/play-join.tsx",
      "apps/web/src/play.tsx",
      // The UI gallery draws the player's own controls (player-tracks.tsx); its menu entry is a
      // developer's alone (app-shell.tsx).
      "apps/web/src/ui-gallery.tsx",
    ]);
  });
});

/** What each page of the client makes a browser fetch before it runs, gzipped, in kB, from web/. */
async function builtPageKilobytes(): Promise<Record<string, number>> {
  built ??= buildClient();
  const { files, pages } = await built;
  const web = fileURLToPath(new URL("../../..", import.meta.url));
  const weights = pageWeights(files, pages, (code) => gzipSync(code).length);
  return Object.fromEntries(
    Object.entries(weights).map(([page, bytes]) => [
      page.slice(web.length),
      Math.ceil(bytes / 1000),
    ]),
  );
}

// The web audit of 2026-12-08, F1 and F2: nothing measured what a page costs to open, so a film's
// page came to carry the player and Home 48 scripts, unseen. Each page has a ceiling on what the
// browser fetches before it runs, gzipped: a little over what it weighs today, so a change that adds
// to a page's first load says so here and is either meant (raise the ceiling in the same commit,
// with its reason) or moved behind an `import()`. Lower a ceiling when work brings a page under it.
//
// Raised 2026-12-09 with the React Compiler (D647 step 5; vite.config.ts): the code it adds to keep
// each drawing weighs 5 to 12% of a page gzipped (the client's entry 265 to 286 kB, the heaviest page
// that plays 615 to 665), and bought a quarter less script time in the player on a slowed processor
// (its controls shown for 20 s: 1840 to 1410 ms; its menus opened: 1020 to 745 ms; staging, 6x slower).
//
// The page that plays raised again 2026-12-09, 670 to 675 kB: Simple's subtitle drawing, meant, grew
// it to 671 by the day's work on it (D653 to D660: fades, colours, karaoke, places by alignment, lines
// kept apart), all of it the player's own drawing of a line, which runs as the film's page opens.
//
// And 2026-12-12, 675 to 676 kB: the Cast events a failed cast reports to the core's log (VQ482;
// cast-attempt-events.ts) brought it to 675.2. The owner, the same day: the ceilings were set by
// what the apps weighed then and have no other basis, and the beta's features will grow them.
// During the beta a small, meant growth is raised by whoever makes it, with its reason here; a big
// jump is looked into first for a cause that can be removed (a dependency nobody meant to pull in,
// code that belongs behind an `import()`), and goes to the owner only when none is found.
//
// And 2026-12-12 again, 676 to 677 kB: the device's magnification (magnification.ts), applied at the
// client's start before it draws, so it loads with every page.
//
// And 2026-12-13, 677 to 678 kB: Simple's fading of a line in steps (line-fade.ts, D689), part of the
// player's own drawing of a line, as D653 to D660's was.
//
// And 2026-12-13 again, the client's entry 290 to 291 kB and the page that plays 678 to 679 kB: Home's
// gear and its dialog of the device's magnification (magnification-setting.tsx, D694), which Home
// draws, so the entry carries its stepper and its dialog.
//
// And 2026-12-13 a third time, the entry 291 to 292 kB and the page that plays 679 to 680 kB: every
// icon button a button by role (icon-button.tsx), which says in script what a `<button>` gave it
// (its disabled, its focus order), and the layout parts (layout.tsx) the entry now draws its rows by.
//
// And 2026-12-13 a fourth time, every other page 355 to 356 kB: the posters a row (magnification.ts,
// the owner, 2026-12-13) took the stepper out of the entry, which most pages are 2 kB lighter by,
// but This machine, which still draws steppers (system-work.tsx), now carries it itself.
//
// And 2026-12-13 a fifth time, the page that plays 680 to 681 kB: Simple handing a line's fade, move
// and turn to the browser to animate (line-animation.ts, D699), part of the player's own drawing of a
// line, as D653 to D660's was.
//
// And 2026-12-13 a sixth time, the page that plays 681 to 682 kB: Simple keeping a line still shown,
// its elements and its animations, across the caption's draws (page-caption-lines.ts), so a moving
// line no longer jumps back as another cue comes; the player's own drawing of a line again.
//
// And 2026-12-13 a seventh time, the page that plays 682 to 683 kB: Simple reading a line's edge's
// width from its file and drawing it (subtitle-colours.ts, page-caption-lines.ts, D703), with the
// colours and sizes set inside a line (D702) before it; the player's own drawing of a line again.
//
// And 2026-12-13 an eighth time, the page that plays 683 to 684 kB: Simple's shadow, box and edge of
// a part (caption-edge.ts, D705), its run of back-to-back lines as one (line-run.ts, D704), and its
// fade by an alpha's transform, edge of unseen words and plain drawing (line-shape.ts, D706); the
// player's own drawing of a line again.
//
// And 2026-12-13 a ninth time, the page that plays 684 to 686 kB: Simple giving a line's colour, its
// size and karaoke's sweep to the browser to animate (line-recolour.ts, line-grow.ts,
// karaoke-sweep.ts, D707); the player's own drawing of a line again.
//
// And 2026-12-13 a tenth time, the page that plays 686 to 687 kB: Simple's caption keeping its own
// steady time and working out which cues are due from the track's whole list (steady-time.ts,
// due-cues.ts, D708); the player's own drawing of a line again.
//
// And 2026-12-14, the page that plays 687 to 688 kB: Down and Up between rows of posters landing in
// the next row (focus-containers.ts's inNextRow, D719), part of the focus engine every page loads.
//
// And 2026-12-14 again, every other page 356 to 357 kB: those arrows passing a control that stands
// between two rows (focus-containers.ts's rowOfPostersPast, D720), the focus engine again; the System
// page, the heaviest of them, was the one over.
//
// And 2026-12-14 a third time, the entry 292 to 295 kB, every other page 357 to 361 kB and the page
// that plays 688 to 692 kB: the list of libraries beside the rail and the moving of a library in it
// by a pointer, a finger, the keys and its menu (libraries-list.tsx, libraries-list-input.ts,
// library-move.ts, library-order-moving.ts; D722 §5), meant: it is the shell's own, opened at a
// press with nothing to wait for, and pulls in no dependency.
// And 2026-12-14 a fourth time, the entry 295 to 297 kB, every other page 361 to 362 kB and the page
// that plays 692 to 694 kB: a phone's bar of tabs and its drawer (navigation-tabs.tsx and its
// styles; D722 §1), meant: a form of the shell's navigation, drawn with the page's first paint, and
// it pulls in no dependency.
// And 2026-12-14 a fifth time, every other page 362 to 363 kB: the rail's panel opening with the
// place the person is at in view, its head staying as it scrolls, and the rail scrolling where a
// window is too short for it (navigation-behaviour.ts and navigation-rail.css; D722 §1), meant: a
// hook of a few lines and a few rules, which took the heaviest page, System, over a whole kB.
// And 2026-12-14 a sixth time, the entry 297 to 298 kB, every other page 363 to 364 kB and the page
// that plays 694 to 695 kB: a television's navigation, the rail and panel answering the remote and
// the question before leaving (navigation-television.tsx, navigation-television-input.ts and its
// styles; D722 §11), meant: a form of the shell's navigation as a phone's tabs are, with the
// banner's own code gone in the same change, and it pulls in no dependency. The entry then 298 to
// 299 kB and the page that plays 695 to 696 kB: the focus engine's mark of what stands at a side
// of the screen (focus-containers.ts's atTheSide), by which Left reaches that rail, a few lines that
// took each over a whole kB.
// And 2026-12-14 a seventh time, the entry 299 to 301 kB, every other page 364 to 366 kB and the
// page that plays 696 to 701 kB: the bar of what plays elsewhere and its session card (D722 §6, §7).
// Investigated before raising, the page that plays having jumped: the bar's own code and words are
// no part of any of these, loading once a cast or a session is on (now-playing-code.tsx,
// now-playing-words.ts). What the entry gained is the bar's place and the card's state
// (now-playing.tsx, session-panel-open.ts), a little more than the tray's signs it lost. The rest is
// no code at all: the bar shares the transport, the remote's source and the film of a cast with the
// Play page (player-controls.tsx, remote-source.ts, castee-film.ts), so the bundler gives each a
// chunk of its own where the Play page's chunk held them, and several small chunks compress worse
// than one (about 5 kB of the page that plays). Meant: the alternative is a second copy of the transport
// in the bar's chunk, which a person with a cast on would load twice.
// And 2026-12-14 an eighth time, every other page 366 to 367 kB: the navigation's Attention, its
// count, the panel's row and the mark on a phone's More tab (attention-count.ts and the
// navigation's forms; D722 §8), meant: a few lines more than the tray's warning sign they replace,
// which took the heaviest page, System, over a whole kB.
// And 2026-12-14 a ninth time, the entry 301 to 302 kB, every other page 367 to 368 kB and the page
// that plays 701 to 703 kB: Admin's frame (listed-pages-frame.tsx, D722 §9), which the shell draws around
// an admin's pages and so loads with it, with its link up (up-link.tsx) in a chunk the trail shares.
// Meant: the frame decides before any admin's page has loaded, and it had first drawn the libraries'
// words in with the trail (307 kB), which the split of the link from the trail took out again.
// And 2026-12-15 a tenth time, the entry alone, 302 to 303 kB: a hold laid again after a Back goes
// forward onto its entry and pushes none (navigation-held-entries.ts), some thirty lines that took
// an entry already at its ceiling's edge over the next whole kB. Meant: the navigation is in the
// entry by nature, and without the lines a television's second Back leaves the app.
// And 2026-12-15 an eleventh time, the heaviest of the other pages, System, 368 to 369 kB and the
// page that plays 703 to 704 kB, the entry still within 303: the frame of the person's own pages
// (own-frame.tsx, D724 §4), which the shell draws around them as it does an admin's and so loads
// with it, and who is signed in at the open rail's foot (D724 §5). Meant: the frame decides before
// any of the person's pages has loaded, as Manage's does; the menu it replaces weighed nothing of
// its own, a drop-down other pages still open.
// And 2026-12-15 a twelfth time, the entry 303 to 304 kB and System 369 to 370 kB, the page that plays
// still within 704: what a failed voice call reads of itself for the core's log, each side's candidates
// and the pairs it tried by kind and count (together-voice-diagnosis.ts), some hundred lines. Meant:
// voice is in the entry, and six calls that failed at the connect timer said nothing of why.
// And 2026-12-15 a thirteenth time, the entry 304 to 307 kB, System 370 to 373 kB and the page that
// plays 704 to 707 kB: a voice call not connected 3 s after its offer was accepted made again through
// the hosted relay, remembered per partner, and its account for the core's log (together-voice-relay.ts
// and the call's and session's lines for it, D727 §2, §5), some three hundred lines in all, the ladder
// and the relay's credentials already in the entry. Meant: voice is in the entry, and a call that does
// not connect directly had no way through.
// And 2026-12-15 a fourteenth time, the entry 307 to 308 kB, System 373 to 374 kB and the page that
// plays 707 to 708 kB: the first read a loader hands on, checked whole before any of it is used and
// handed out a part at a time to the reads that would have asked for it (first-read.ts here and in
// the sdk, D723 §2). Meant: the start is in the entry by nature, and the read saves the requests the
// shell and the first screen waited on.
// And 2026-12-15 a fifteenth time, the page that plays 708 to 709 kB, the entry and the other pages
// still within theirs: the loader's one start request at a client origin (core-start.ts and the
// checks it shares with the requests asked apart, loader-run-client.ts; D723 §1, §4), some hundred
// and fifty lines that took a page at its ceiling's edge over the next whole kB. Meant: the start
// saves the separate requests for the compatibility answer, the manifest and the client's page.
// And 2026-12-16, System 374 to 378 kB, the entry and the page that plays still within theirs: the
// settings pages draw their heading through Page as the libraries' pages do (D735), and Page carries
// the trail a page's way up is drawn with (up-trail.tsx with the link and the Back target it sets, some
// 5 kB gzipped, in a chunk the libraries' pages already fetched). Measured: the rise is that chunk,
// fetched once and shared by every page after. Meant: one component
// draws every page's heading and way up, so the look and the focus order cannot differ by page.
// And 2026-12-17, System 378 to 379 kB, the others still within theirs: a session's connection names
// its device in its hello (device.ts's naming from the user agent, now in the session's connection,
// D742 §3) and every name a session shows is told apart from another of it (shownName and its callers,
// D740 §7), some hundred lines that took the page at its ceiling's edge over the next whole kB. Meant:
// two people of one name in a session are told apart wherever either is named.
// The same day, within the 379: Next up's Play, on Home and a
// series' page, starts from the beginning (D743 §4), a few lines more. Meant: Next up never resumes.
// And the same day, System 379 to 380 kB: another's talking ring, read where their voice plays every
// 100 ms and held lit 400 ms (voice-talking.ts and the store's noteOthersTalking, D742 §1), which took
// the page, already at its edge, over. Meant: whoever talks is seen talking, with nothing sent.
// And the same day, the page that plays 709 to 710 kB, by 291 bytes: the comings and goings over the
// film and the session's "Here:" line draw each person by their chip (together-news.tsx, corner-notes,
// D740's slice 6), the chip already in the page; its own stylesheet and wrapper were dropped first to
// save 114 bytes. Meant: a person is the same colour wherever they are named.
// And 2026-12-18, the page that plays 710 to 711 kB, the others still within theirs: the overlay's
// two groups and their line, 👥's count of who is in the session, and a guest's play and steps
// greyed saying whose they are, the timeline without its knob (D740's slice 8), some fifty lines that
// took the page at its edge over the next whole kB. Meant: a guest sees what they may not use, and
// whose it is, rather than a bar with holes in it.
// And the same day, the entry 308 to 309 kB and the page that plays 711 to 712 kB: Host from here
// (D740's slice 10), the protocol's hostMoved parsed in the SDK the entry carries, and over the film a
// guest's note of where the host moved, with the film's place, and the old device staying on its
// page, paused, told where the session is hosted now. Meant: a host's move is no one's leaving.
// And the same day, the entry 309 to 310 kB, System 380 to 381 kB and the page that plays 712 to
// 713 kB, each by under 1 kB at its edge: a guest is told who ended their session and how far the
// group watched (D740's slice 11, board 38), read as it ends (together-ended-session.ts, in the
// session's ending, which the entry carries), and an invite used up says so in a heading (board 39).
// The pop-up itself, its chip, title read and icon, was moved behind an import() first
// (together-ended-code.tsx): in the entry it took it 2 kB over. Meant: a guest whose host ends the
// session is told by whom and where to pick it up.
// Then the entry 310 to 311 kB, System 381 to 382 kB and the page that plays 713 to 714 kB, each by
// under 1 kB at its edge: Connection is poor (D740's slice 13), each device judging its own link
// from its film's stalls and its voice calls (together-link.ts, in the SDK the entry carries), the
// chip's weak-signal icon and the panel's words, and the person's own notice. Meant: a person whose
// link fails is seen, and told, as their connection, not the server, is the fault.
// And the same day, System 382 to 383 kB, at its edge: an arrow out of a frame's page, Left to the
// menu's row of the page shown and Up and Down nowhere (D751 §1, §2), Down from the rail's last row
// going nowhere, and a page opened from a frame's page arriving in it (D732 §2), a few dozen lines
// of the focus code every page carries. Meant: the arrows go where the owner walked them to.
// Then the entry 311 to 312 kB and the page that plays 714 to 715 kB, each by under 1 kB at its
// edge: the live connection's devicesChanged, the tab's one list of devices read again for every
// reader on it (use-resource.ts's readAgain) and a read's answer kept through a failure while Cast's
// menu reconnects, in place of the copy the menu kept (D752 §6). Meant: a device renamed shows its
// new name in every list open.
// Then, 2026-12-19, the entry 312 to 314 kB, every other page 383 to 386 kB and the pages that play
// 715 to 718 kB (the one that joins a session; the others 716 kB): the session store took the output (D752's slice 1), where the film plays and how it
// moves between here, a hand-over and another screen (session-output.ts), with the hand-over's 30 s
// clock, the live connection's word it follows, and the company with the host's open invitations. The
// store is in the entry, which every page carries, as page-live.ts feeds it; the cast code that read
// the live connection itself in the pages that play moved into it, so those grew least. Looked into
// first: no dependency came with it, and the output cannot sit behind an import(), as the store
// follows each word the server says as it comes. Meant: one store says where the film plays.
// Then, 2026-12-19, nothing over the ceilings above, though slice 0's change removed more than it
// added: the one control set (control-set.ts, R90), which the bar, the pad and the overlay
// each draw from in place of their own rules, a guest's controls hidden, not greyed (R24, R45; the
// UI revamp's slice 0, D756). Meant: one place decides which buttons a surface shows.
// Then, 2026-12-19, the entry 314 to 315 kB and the page that joins a session 718 to 719 kB, each by
// under 1 kB at its edge: the page's one Watch Together connection per membership, held by every
// part that reads it and its voice (session-connection.ts), and the role it says anew as what the
// page does changes (the SDK's setRole and setStateEveryMs). No dependency came with it. Meant: a
// page shows as one device of its person's, not one per part.
// Then, 2026-12-19, the entry 315 to 316 kB, the page that joins a session 719 to 720 kB and every
// other page 386 to 388 kB, each by under 1.5 kB: the frame that places the one bar of what plays on
// every page (the UI revamp's slices 2 and 4, D752 §2) and useHeldAnswer, by which the bar shows the
// last thing played without reading Home. Looked into first: hls.js had come with the bar (+4 kB), now
// kept out through @orpheum/player/without-hls, and the bar itself loads in its own chunk after the
// page. No dependency came with it. Meant: one bar on every page.
// Then, 2026-12-19, System 386 to 387 kB and the page that joins a session 719 to 721 kB, each by
// under 2 kB at its edge: the hand-over keeps when the screen was asked and where the film was sent
// from (session-output.ts, cast-starts.ts, monotonic-clock.ts), in the store the entry carries; the
// player's card itself loads behind an import() (player-hand-over.tsx). Measured: with the card
// removed the pages are still over, so the rise is the store's few dozen bytes at the edge. No
// dependency came with it. Meant: the card counts down and says where the film picks up (R33, R34).
// The two together, the same day: the page that joins a session 723 kB, the bar's and the card's
// edges summed; measured after both landed, nothing else grew.
// Then, 2026-12-19, the entry 316 to 317 kB, by under 1 kB at its edge (315,984 bytes before): the
// bar of what plays keeps the page's scroll and focus clear of the window's foot (scroll-into-view.ts
// takes the highest of what covers it) and an arrow from the rail returns to the page, not the bar's
// chips (focus-navigation.ts). No dependency came with it. Meant: nothing focused stands behind the bar.
// Then, 2026-12-19, the page that joins a session 723 to 725 kB, by under 2 kB at its edge: a problem
// report holds the player's last ten minutes and the route its media take (D761 §2, §6;
// @orpheum/player's history.ts, the sdk's routeOf), which every page that plays carries to report
// from. No dependency came with it. Meant: a slow link is diagnosable from one report.
// Then, 2026-12-20, 725 to 727 kB, by 1 kB at its edge: the session sheet (session-sheet.tsx, D752
// §4), which a joined guest opens from the bar's chips, with a guest's control given live (R24,
// together-guest-controls.tsx), landing beside the Debug drawer's opener (debug-tools.tsx, R72). No
// dependency came with it. Meant: one sheet holds what plays where and who watches.
// Then, 2026-12-20, every other page 388 to 389 kB, by under 1 kB at its edge (System the one over):
// the film the player's ← sent to picture-in-picture plays on in its own Play page, kept under the
// page (picture-in-picture-kept.ts, kept-page.tsx and .css), and the bar works it (R41). Looked into
// first: hls.js had come with the bar through the player's commands, now kept out through
// @orpheum/player/without-hls (media-session.ts, seek-to.ts). No dependency came with it. Meant: ←
// leaves the player and the film plays on.
// Then, 2026-12-20, 727 to 728 kB, by under 1 kB at its edge (the page that joins a session the one
// over): where the browser has Document picture-in-picture, the player's ← puts the film in a window
// of the page's own, its caption with it (film-window.ts, D764). Looked into first: hls.js had come
// with the bar through the slot of a kept video, now kept in film-window.ts, which imports nothing.
// No dependency came with it. Meant: a desktop's picture-in-picture shows the page's caption.
// Then, 2026-12-20, the entry 317 to 319 kB, every other page 389 to 391 and a page that plays 728
// to 730, each by under 3 kB at the entry (315,268 bytes before, 318,038 after): the bar's revision
// (D766). Measured module by module against the commit before: the link's page asking its guest
// only to answer the join (together-viewer-address.ts, 2.7 kB unzipped), the bar's × hiding the last
// thing played on every device (home-read.ts, 2.2 kB), the voice's glow (together-voice.tsx, 0.8
// kB). Looked into first: hls.js had come with the bar through the cast remote's ⏮ and ⏭, now kept
// out in cast-remote-moves.ts. No dependency came with it. Meant: the bar is one bar in four parts.
// Then, 2026-12-20, the entry 319 to 321 kB and every other page 391 to 393, by under 2 kB at the
// entry: the bar's ▶ opens the film's own window (D766 §2, B7), in picture-in-picture-kept.ts (6.2 kB
// unzipped as built; its source 7.4 to 12.7 kB), film-window.ts (3.1 kB, a window opened before its film is placed
// takes it as it is) and link.tsx (the press that opens a window rather than a page). They load with
// the entry, as the kept film's page does, since the window opens only within the press. No
// dependency came with it. Meant: on a computer, ▶ plays the film in its window, the page staying.
// Then, 2026-12-21, the entry 321 to 322 kB and every other page 393 to 394, by 1.3 kB gzipped at
// the entry, though it carries less: Watch Together's dialog gone (D752 §4), its loader
// together-dialog-code.tsx with it, the entry's modules are the same less that loader, 8 kB fewer
// unzipped. Measured chunk by chunk against the commit before: the bundler now puts the voice's
// modules (together-voice.tsx, use-voice.ts, volume-range.tsx and their SDK half, 12.5 kB gzipped)
// in a chunk of their own beside the entry, which the entry still loads first, and the two compress
// apart worse than as one. No module and no dependency came with it. Meant: the dialog's copies go.
// Then, 2026-12-22, the loader 135 to 136 kB: the mover of the storage keys D783 renamed (renamed-
// keys.ts), run first in the loader, removed after one release (D783 §5). No dependency came with it.
// Then, 2026-12-22, a page that plays 730 to 731 kB, by under 1 kB at its edge (the page that joins a
// session the one over): the bar keeps the film this device played (device-film.ts,
// now-playing-device-film.ts, play-way-back.ts), the way back carries its poster and two lines
// (player-back.tsx), and a guest's Leave asks first (together-leave.tsx), less the server's last
// played that home-read.ts read (D787 §1-§3, P2, P18). No dependency came with it. Meant: the bar's
// film is this device's.
// Then, 2026-12-22, the entry 322 to 323 kB, every other page 394 to 395 and a page that plays 731 to
// 733 (the page that joins a session the one over), each by under 2 kB at its edge: a guest is held
// on the Play page of the group's film in the routing itself (together-guest-held.tsx, P16, D787
// §7), whose Back asks P18's question, so the question (together-leave.tsx, confirm-button.tsx) and
// the leaving (together-leaving.ts) now load with the entry, where the bar's chunk had carried them.
// No dependency came with it. Meant: a guest leaves only by saying so.
// Then, 2026-12-22, a page that plays 733 to 734 kB, by under 1 kB at its edge (the page that joins a
// session the one over): the session sheet's Watching with holds Show who's talking
// (talking-face-switch.tsx, talking-face-choice.ts, D798), the first switch that page draws, so the
// switch (switch.tsx) comes with it. No dependency came with it. Meant: each browser may hide the
// face of who talks.
// Then, 2026-12-22, a page that plays 734 to 735 kB, under 1 kB (joining a session the one over): a
// guest's full-screen way back names the film as the session does and is a × (D800, play-group-
// film.tsx, cast-words.ts), its question to leave holding the overlay. No dependency came with it.
// Then, 2026-12-23, every other page 395 to 396 kB and a page that plays 735 to 736, each by under
// 1 kB at its edge (This machine and the page that joins a session the ones over): the castee
// page's end of the cast in full screen's place, asked first (cast-end-button.tsx, its struck Cast
// icon in player-icons.tsx and its words, D803), which the player's row and the remote pad take as
// a slot. No dependency came with it. Meant: a cast ends from where full screen stands.
// Then, 2026-12-23, the loader 136 to 137 kB, the entry 323 to 324 and a page that plays 736 to 737,
// each by under 1 kB at its edge: the one verdict on a failure (the sdk's failure-verdict.ts, D805),
// which the sdk's PathKeeper, play reports and WebRTC reopening and the page's problem words, waits
// and blame all read, less the four readings it replaces (dead-end-reason.ts's list,
// client-origin-run.ts's and reopen.ts's own). No dependency came with it. Meant: no two parts of the
// page read one failure two ways.
// Then, 2026-12-23, a page that plays 737 to 738 kB, under 1 kB (joining a session the one over): a
// bootstrap token's end as the discovery says it (discovery-located.ts, D806). No dependency came.
// Then, 2026-12-23, every other page 396 to 397 kB, under 1 kB (System the one over): a guest's ⚙
// is the Play page's (D754 §6; subtitle-finding.ts, player-menus.tsx). No dependency came with it.
// Then, 2026-12-23, the entry 324 to 325 kB, under 1 kB: a receiver casting onward lets its cast go
// (page-live.ts's useLetsGoOnceItCastsOnward). No dependency came with it.
// Then, 2026-12-25, a page that plays 740 to 741 kB, under 1 kB: every setting drawn by one line
// (setting-line.tsx, D844), its stylesheet and the Switch its autoplay and sound delay now use. No
// dependency came with it. Meant: a setting looks the same wherever it is.
const ceilingsInKilobytes = {
  /** The loader: all a person waits on before the core is found. */
  "apps/web/src/loader-main.tsx": 143, // from 142, 2027-01-01: a television known by its having no pointer and no touch, and Android asked of input-mode.ts, now device-description.ts (D912 §1–2), <1 kB, no dependency; from 141, 2026-12-30: the API client revalidating by ETag, its GET timeout and one retry (client-answers.ts, D891 §3), <1 kB, no dependency; from 140, 2026-12-26: the words of Host from here asked at a Watch Together press and of AirPlay cast again after Take back (en-together.ts, D867 §14), <1 kB; from 139, 2026-12-25: Controllers seen's words, <1 kB
  /** The client's entry, which Home draws from. */
  "apps/web/src/client-main.tsx": 341, // from 340, 2026-12-30: the confirm dialog's option and a restore's Without keys on the one Checkbox (checkbox.tsx, D895 §1), <1 kB, no dependency; from 338, 2026-12-30: an answer read a moment ago not read again, a write ending its freshness (answer-freshness.ts, use-resource.ts, D891 §3), <1 kB, no dependency; and the API client revalidating by ETag, its GET timeout and one retry (client-answers.ts, D891 §3), <1 kB, no dependency; from 337, 2026-12-30: the words of a restore's seven refusals (problem.checkExpired to problem.keysNotThisBackups in en.ts, file-picker.md §9.2), <1 kB, no dependency; from 336, 2026-12-28: a host whose session a restart lost told so and offered the film again, Play beside the notice's OK (together-session-end.ts, notice-note.tsx, D875 §15), <1 kB, no dependency; from 335, 2026-12-28: the session a film taken over went into kept with the end, and a film taken back told to the host's devices (together-connection-snapshot.ts, D875 §6), <1 kB, no dependency; from 334, 2026-12-27: what the person's devices play read again as the server says it changed, and the own session a take over hands this device (my-playing.ts, D872 §1, §3), <1 kB, no dependency; from 333, 2026-12-27: a device's rights read from GET /me, its navigation leading to no library where browsing is masked (rights.ts, navigation-places.ts, D871 §12), <1 kB, no dependency; from 332, 2026-12-26: the credential a guest's place moved away from kept, and Take back by it at home for a signed-in guest (together-storage.ts, notice-note.tsx, D870), <1 kB, no dependency; from 331, 2026-12-26: a guest by link's moved-away link kept in the tab, so their page mounted afresh still offers Take back (together-storage.ts, VQ581, D867 §12), <1 kB, no dependency; from 330, 2026-12-26: whether a signed-in guest's seat is on another device, which decides if any page shows (seat-elsewhere.ts, D867 §14), <1 kB, no dependency; from 329, 2026-12-26: another's status popping up in their talking circle (status-pop-ups.ts, D867 §3), <1 kB, no dependency; from 328, 2026-12-26: Safari's full screen under a Mac's notch (isBelowTheNotch) and a paused film's Play taken up (takeUpOwnSessionsFilm), <1 kB, no dependency
  /**
   * The file picker, a dialog in a chunk of its own (file-picker-code.tsx), loaded only as an admin
   * opens it from a library's pages: what it adds is fetched then, never before a page draws.
   */
  "apps/web/src/file-picker.tsx": 414, // 2026-12-29: the picker itself, 13 kB over the library page it opens on (plans/file-picker.md, D881), no dependency
  /** Every other page that plays nothing. */
  other: 407, // from 406, 2026-12-30: the RecordRow (record-row.tsx, the client audit's §4.2, D895) and its stylesheet, a library in Libraries and a device in Your devices drawn by it, library-manage.tsx the one over at its edge, <1 kB, no dependency; from 405, 2026-12-30: the forms' raw ticks on the one Checkbox (checkbox.tsx, D895 §1), <1 kB, no dependency; from 404, 2026-12-29: a folder and its machine written one way, as the file picker reads them (placeText, onlyMachineName, file-picker.md §8, D881), library-manage.tsx the one over at its edge, what placeText imports already on that page through Choose, <1 kB, no dependency; from 403, 2026-12-28: a host whose session a restart lost told so and offered the film again (together-session-end.ts, notice-note.tsx, D875 §15), <1 kB, no dependency; from 402, 2026-12-28: the session a film taken over went into kept with the end, and a film taken back told to the host's devices (together-connection-snapshot.ts, D875 §6), <1 kB, no dependency; from 401, 2026-12-27: the cast this tab's browser makes said to the session, for a move to offer it again (casting-made-here.ts, the sdk's together-casting.ts, D871 §8), <1 kB, no dependency; from 400, 2026-12-27: a device's rights read from GET /me (rights.ts, D871 §12), <1 kB, no dependency; from 399, 2026-12-26: the credential a guest's place moved away from kept in the tab (together-storage.ts, D870), <1 kB, no dependency; from 398, 2026-12-26: a guest by link's moved-away link kept in the tab (together-storage.ts, VQ581, D867 §12), <1 kB, no dependency; from 397, 2026-12-23: a TV's four margins (D814), <1 kB, no dependency
  /** A page that plays: it carries hls.js and the player. */
  playing: 775, // from 774, 2026-12-30: the typed Button (button.tsx, the client audit's §4.2, D895), its by-role variants in base.css and its gallery buttons, ui-gallery.tsx the one over at its edge, <1 kB, no dependency; from 773, 2026-12-30: the RecordRow (record-row.tsx, the client audit's §4.2, D895), its stylesheet and its gallery rows, ui-gallery.tsx the one over at its edge, <1 kB, no dependency; from 772, 2026-12-30: the Card (card.tsx, the client audit's §4.2, D895), its stylesheet and its gallery cards, ui-gallery.tsx the one over at its edge, <1 kB, no dependency; from 771, 2026-12-30: the transport's buttons drawn once for the bar and the pad (transport-buttons.tsx, D895 §1 (g)), the UI gallery over by under 1 kB as built, no dependency; from 770, 2026-12-30: an answer read a moment ago not read again (answer-freshness.ts, D891 §3), <1 kB, no dependency; and the API client revalidating by ETag, its GET timeout and one retry (client-answers.ts, D891 §3), <1 kB, no dependency; from 767, 2026-12-30: Updates and backups' Restore a backup… and its loader (restore-code.tsx), the confirm's busy, fields, wide and consequence options (confirm-button.tsx) and the file picker's busy Use and its note (file-picker.md §9.1), 3 kB, the gallery drawing all three, the restore's own page, question and words loaded on demand (restore-backup.tsx), no dependency; from 760, 2026-12-29: the gallery's Browse drawn from the file picker's set, its stylesheet, row, path field and search (library-folders-view.tsx, file-picker.md §12), 7 kB, the gallery the one over, the old Browse it replaces gone, the picker's own behaviour kept out (file-picker-search-keys.ts), no dependency; from 759, 2026-12-29: the file picker's search, its magnifier icon and its three gallery states (file-picker.md §6), <1 kB, no dependency; from 758, 2026-12-29: the ended seat's screen held until the move home lands (useSeatHeldUntilHome, D878), <1 kB, no dependency; from 757, 2026-12-28: a cast naming the own session it was asked from, a take over meanwhile refusing it unsaid (castFromSession, isTakenOverMeanwhile, D875 §17), <1 kB, no dependency; from 756, 2026-12-28: a Chromecast picked but not reached named in the words of a failed start (unreachedDeviceOf, castStart.unreached, D875 §14), <1 kB, no dependency; from 755, 2026-12-27: the problem words for a film on another network (otherNetwork, D874 §1), <1 kB, no dependency; from 754, 2026-12-27: the Play page going home once another device of the person's takes its film over (useGoesHomeOnceTakenOver, D872 §5), <1 kB, no dependency; from 753, 2026-12-27: a move here offering again the cast the device it moved from made (offerCastAgain, CastAgainOffer, D871 §8) and the casting said, <1 kB, no dependency; from 752, 2026-12-27: the talking microphone opened again as its headset goes (together-voice-microphone.ts, production's voice outage), <1 kB, no dependency; from 751, 2026-12-26: the AirPlay cast-back offer's effect in a hook module of its own (together-cast-back-airplay.ts), a view having none, <1 kB, no dependency; from 750, 2026-12-26: a signed-in guest's Take back by the link of a place moved away (movePlaceBackByLink, D867 §13), <1 kB, no dependency; from 749, 2026-12-26: a guest by link's Take back of a place moved away (useTakeBack, D867 §12), <1 kB, no dependency; from 748, 2026-12-26: another's status popping up in their talking circle (status-pop-ups.ts, D867 §3), <1 kB, no dependency; from 747, 2026-12-26: voice says whether it sends and judges whom it cannot hear (D867 §12), <1 kB, no dependency; from 746, 2026-12-25: a poster asks again only while the page holds a sign-in or a membership, and a guest by link's bar ends their page as the session ends (D818), <1 kB, no dependency
} as const;

/** The ceiling of a page, by its path from web/. */
function ceilingOf(page: string, playing: readonly string[]): number {
  if (
    page === "apps/web/src/loader-main.tsx" ||
    page === "apps/web/src/client-main.tsx" ||
    page === "apps/web/src/file-picker.tsx"
  ) {
    return ceilingsInKilobytes[page];
  }
  return playing.includes(page) ? ceilingsInKilobytes.playing : ceilingsInKilobytes.other;
}

describe("what each page weighs before it runs, as built", () => {
  it("is under its ceiling, gzipped", async () => {
    const playing = await builtPagesHoldingHls();
    const over = Object.entries(await builtPageKilobytes())
      .filter(([page, kilobytes]) => kilobytes > ceilingOf(page, playing))
      .map(
        ([page, kilobytes]) =>
          `${page}: ${String(kilobytes)} kB, over ${String(ceilingOf(page, playing))} kB`,
      );
    expect(over).toEqual([]);
  });
});

// Diagnostics' Problem reports set a file's sound offset for everyone through file-sound-offset.tsx, which the
// Sound menu draws and which reached the player for the sound's timing: the page loaded hls.js, and
// 1640 KB of script, to show a list of reports (2026-12-06). It sets it through
// everyones-sound-offset.ts, which reaches no player.
// The problem reports are on Diagnostics now (K60), which must load no player either.
describe("what Diagnostics loads before it draws", () => {
  it("is no player and no hls.js", () => {
    const loadedBy = loadedAtStart("./diagnostics.tsx");
    expect(loadedBy.has("./system-problem-reports.tsx")).toBe(true);
    expect(loadedBy.has("./everyones-sound-offset.ts")).toBe(true);
    const unwanted = [...loadedBy.keys()].filter(
      (path) => path === "@orpheum/player" || path === "hls.js",
    );
    expect(unwanted.map((path) => chainTo(loadedBy, path))).toEqual([]);
  });
});

// Cast's dialog read its list of devices from cast-to.tsx, which also held the Play page's choice of
// where its film plays and so imported the castee's controls, Up next's code and the player with
// them: the dialog loaded hls.js, 1713 KB of script in all (2026-12-06). The Play page's choice is
// play-or-send-on.tsx's. Of the player the dialog reads only its AirPlay offer, airplay.ts, which
// imports nothing, through the player's entry without hls.js. It is the session sheet now (D875).
const airPlayOffer: Record<string, string> = import.meta.glob(
  "../../../packages/player/src/airplay.ts",
  { query: "?raw", import: "default", eager: true },
);

describe("what Cast's dialog loads before it draws", () => {
  const offerSource = Object.values(airPlayOffer)[0] ?? "";

  it("is of the player only what its airplay.ts holds, which imports nothing, and nothing that plays", () => {
    expect(offerSource).toContain("export function isAirPlayOffered(");
    expect(offerSource).not.toMatch(/^import\s/mu);
    const loadedBy = loadedAtStart("./session-sheet.tsx");
    expect(loadedBy.has("./cast-to.tsx")).toBe(true);
    expect(loadedBy.has("@orpheum/player") ? chainTo(loadedBy, "@orpheum/player") : "").toBe("");
    const outside = [...loadedBy.keys()]
      .filter((path) => path.startsWith("./"))
      .flatMap((path) =>
        playerNamesOf(sources[path] ?? "")
          .filter((name) => !offerSource.includes(`export function ${name}(`))
          .map((name) => `${name}: ${chainTo(loadedBy, path)}`),
      );
    expect(outside).toEqual([]);
    const playing = ["./play-castee.tsx", "./up-next.tsx", "./watching.ts", "hls.js"];
    expect(
      playing.filter((path) => loadedBy.has(path)).map((path) => chainTo(loadedBy, path)),
    ).toEqual([]);
  });

  it("finds no hls.js in what it loads as built", async () => {
    expect(await builtPagesHoldingHls()).not.toContain("apps/web/src/session-sheet.tsx");
  });
});

describe("what the loader loads before it draws (web architecture audit, 2026-11-10, startup 2)", () => {
  it("is neither origin's role: each is loaded when the page is found to be at its origin", () => {
    const loadedBy = loadedAtStart("./loader-main.tsx");
    expect(loadedBy.has("./part-load.ts")).toBe(true);
    const roles = ["./loader-at-loader-origin.tsx", "./loader-at-client-origin.tsx"];
    expect(
      roles.filter((path) => loadedBy.has(path)).map((path) => chainTo(loadedBy, path)),
    ).toEqual([]);
    expect(sources["./loader-main.tsx"]).toContain('import("./loader-at-loader-origin.tsx")');
    expect(sources["./loader-main.tsx"]).toContain('import("./loader-at-client-origin.tsx")');
  });
});

// The audit's Startup 5 and 6 moved what the shell and every tab read out of the discovery's start
// and the WebRTC path, which load later; one left defined there too would be a second way to read
// the same thing (AGENTS.md rule 11), and the next change would mend one of them.
describe("what the shell reads of the page and the address, moved out of what loads later", () => {
  it("is defined in one module each", () => {
    const moved: Record<string, string> = {
      discoveryClientApiOf: "./discovery-page.ts",
      discoveryHasRealms: "./discovery-page.ts",
      transportParameter: "./transport-wanted.ts",
      pathName: "./transport-wanted.ts",
      wantsWebrtc: "./transport-wanted.ts",
    };
    const definedIn = Object.keys(moved).map((name) => {
      const defining = new RegExp(`^export (?:async )?(?:function|const) ${name}\\b`, "mu");
      return [
        name,
        Object.entries(sources)
          .filter(([path, source]) => path.startsWith("./") && defining.test(source))
          .map(([path]) => path),
      ];
    });
    expect(Object.fromEntries(definedIn)).toEqual(
      Object.fromEntries(Object.entries(moved).map(([name, path]) => [name, [path]])),
    );
  });
});
