// SPDX-License-Identifier: MPL-2.0

/**
 * The browser tier's servers: each worker starts one of its own (its fixture, browser-map.ts), on
 * loopback, in a directory of its own, over a library generated here with the pinned FFmpeg, so
 * workers run side by side and no test meets another worker's state. `make test-browser` builds the
 * binary, with the web client in it, and names it and FFmpeg in the environment. Each library is
 * new, one timing film per browser, so no browser plays a copy another already prepared (cut-a §8,
 * M3); its films are copies of those the film cache keeps, made once, by Playwright's global setup
 * here, before any worker starts (film-cache.ts).
 */

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { request } from "@playwright/test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { filmCache } from "./film-cache.ts";
import { freePort, onAFreePort } from "./free-port.ts";
import { deliveries, ownAddresses, rewritten, rewrittenMessage } from "./local-paths.ts";
import { buildReleasedClients, isCrossReleaseRun } from "./released-builds.ts";

/** The people and films the tests use; the spec reads them from here. */
export const owner = { name: "owner", password: "owner-browser-test" } as const;
export const warmUpFilm = "Warm Up Film";

/**
 * A second short film, for a test that plays one after the warm-up's and must tell them apart: twice
 * its length, where the timing film's 90 s of 1080p cost every server a minute of chunks.
 */
export const secondFilm = "Second Film";

/**
 * A film a minute long, for a test that must see a film still playing some seconds on: the warm-up's
 * ten seconds end inside a wait, and a film at its end reads as paused.
 */
export const minuteFilm = "Minute Film";

/**
 * A film no browser plays from its ladder, which is prepared instead (D260 §1): an MPEG-2 picture no
 * browser decodes, smaller than the lowest quality its chunks offer.
 */
export const preparedFilm = "Prepared Film";

/**
 * A series of two episodes, for a test that plays one into the next: made as the warm-up's 10 s film
 * is, then as the second film's 20 s one, so a page tells which it plays by its length.
 */
export const series = "Show Name";

/**
 * Where the last run's server logs are kept, beside the dev loop's state and ignored by git: one per
 * server, named by who started it ("browser-server-chromium-0.log", a worker's).
 */
const serverLogDirectory = new URL("../../.dev/", import.meta.url);

/** The log a server started as name keeps. */
function serverLogPath(name: string): URL {
  return new URL(`browser-server-${name}.log`, serverLogDirectory);
}

/** The environment variable that carries the server's address from the setup to the spec. */
export const serverAddressEnvVariable = "ORPHEUM_BROWSER_SERVER";

/** The film one browser times, made for it alone. */
export function timingFilm(browser: string): string {
  return `Timing Film ${browser}`;
}

const browsers = ["chromium", "firefox"] as const;

/** A 5.1 source whose centre pulses, as a film's dialogue would. */
const fiveOneSourceFilter =
  "aevalsrc=0.1*sin(2*PI*220*t)|0.1*sin(2*PI*247*t)|0.35*sin(2*PI*1000*t)*mod(floor(t*2)\\,2)|" +
  "0.05*sin(2*PI*45*t)|0.04*sin(2*PI*330*t)|0.04*sin(2*PI*392*t):c=5.1:s=48000";

const timingAssText = `[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BorderStyle, Outline, Alignment, MarginV
Style: Default,sans-serif,64,&H00FFFFFF,&H00000000,1,3,2,60

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:04.00,Default,,0,0,0,,{\\i1}The timing film{\\i0} carries an ASS track.
`;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is not set: run the browser tests with make test-browser`);
  }
  return value;
}

function nfoXml(title: string, year: number): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<movie>\n  <title>${title}</title>\n  <year>${String(year)}</year>\n</movie>\n`;
}

/** A film a test needs: its name, and how FFmpeg makes it. */
export interface Film {
  readonly title: string;
  readonly year: number;
  readonly extension: string;
  readonly ffmpegInputArguments: readonly string[];
  /** Whether a poster.jpg sits beside it, the local artwork a library reads (no provider is reached). */
  readonly hasPoster?: boolean;
}

/** Makes one film, in its own folder with an NFO naming it, as a library holds one. */
async function makeFilm(ffmpeg: string, library: string, film: Film): Promise<void> {
  const folder = path.join(library, `${film.title} (${String(film.year)})`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, `${film.title} (${String(film.year)}).nfo`),
    nfoXml(film.title, film.year),
  );
  await filmCache.put(
    ffmpeg,
    film.ffmpegInputArguments,
    path.join(folder, `${film.title} (${String(film.year)}).${film.extension}`),
  );
  if (film.hasPoster === true) {
    execFileSync(ffmpeg, [
      ...["-v", "error", "-f", "lavfi", "-i", "color=c=teal:s=200x300"],
      ...["-frames:v", "1", path.join(folder, "poster.jpg")],
    ]);
  }
}

/**
 * The film the acceptance names: H.264 at 1080p, TrueHD 5.1, which no browser plays, and an
 * ASS track, a minute and a half long.
 */
function timingFilmArguments(assPath: string, hueDegrees: number): string[] {
  return [
    ...[
      "-f",
      "lavfi",
      "-i",
      `testsrc2=size=1920x1080:rate=24:duration=90,hue=h=${String(hueDegrees)}`,
    ],
    ...["-f", "lavfi", "-i", `${fiveOneSourceFilter}:d=90`],
    ...["-i", assPath],
    ...["-map", "0:v", "-map", "1:a", "-map", "2:s"],
    ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p", "-g", "48"],
    ...["-c:a", "truehd", "-strict", "-2", "-c:s", "ass"],
    ...["-metadata:s:a:0", "language=eng", "-metadata:s:s:0", "language=eng"],
    // A track named as a release is, wider than a phone's screen: the menu must not widen the page.
    ...["-metadata:s:s:0", `title=${longTrackName}`],
  ];
}

/** A subtitle track's name as downloaded subtitles and rips carry them: one unbroken release name. */
export const longTrackName =
  "Timing.Film.2026.Directors.Cut.1080p.BluRay.x264.DTS-HD.MA.5.1-ReleaseGroupName";

/**
 * A short film no browser decodes, MPEG-2, so it is prepared: 160×120, under the 144 lines a twin is
 * made at, and every quality of the ladder, so it is offered nothing on its ladder in its picture's
 * place (D323 §1); at 320×240 its twin played and nothing was prepared (check-pr, 2026-10-20).
 */
const preparedFilmArguments = [
  ...["-f", "lavfi", "-i", "testsrc2=size=160x120:rate=24:duration=10"],
  ...["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000:duration=10"],
  ...["-c:v", "mpeg2video", "-q:v", "5", "-c:a", "aac", "-ac", "2"],
];

const secondFilmArguments = [
  ...["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=20,hue=h=180"],
  ...["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=48000:duration=20"],
  ...["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2"],
  ...["-movflags", "+faststart"],
];

const minuteFilmArguments = [
  ...["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=60,hue=h=90"],
  ...["-f", "lavfi", "-i", "sine=frequency=550:sample_rate=48000:duration=60"],
  ...["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2"],
  ...["-movflags", "+faststart"],
];

const warmUpArguments = [
  ...["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24:duration=10"],
  ...["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=10"],
  ...["-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "2"],
  ...["-movflags", "+faststart"],
];

/**
 * The core instance's full config (D242): where it listens, its home network and its log. The browser
 * reaches it on loopback, which a deployment never counts as home (the Plex-chain review's L1), so the
 * tests' admin names it. When isOnTheMachinesNetwork, the core takes the default route's address as
 * its address at home (D452 §3), so a browser on this machine reaching it over WebRTC from that
 * address is home too.
 */
function coreConfigToml(port: number, isOnTheMachinesNetwork: boolean): string {
  return `[server]
listen = "127.0.0.1:${String(port)}"
home_networks = ["127.0.0.0/8", "::1/128"]
address_at_home_from_default_route = ${String(isOnTheMachinesNetwork)}

[log]
level = "info"
format = "text"
`;
}

/** The node instance's full config: the core's socket it dials, its media and its FFmpeg. */
function nodeConfigToml(paths: {
  coreSocket: string;
  libraries: readonly string[];
  ffmpegDirectory: string;
}): string {
  const { coreSocket, libraries, ffmpegDirectory } = paths;
  return `[node]
name = "browser-test"
core_socket = "${coreSocket}"
root_paths = [${libraries.map((library) => `"${library}"`).join(", ")}]
ffmpeg_dir = "${ffmpegDirectory}"
confinement_policy = "report"
prepared_budget_gib = 1

[log]
level = "info"
format = "text"
`;
}

/** The seed's series library, over shows: its series' metadata from their NFOs, as the films'. */
function seriesLibraryToml(shows: string): string {
  return `
[[library]]
name = "Shows"
kind = "series"
root_path = "${shows}"
metadata_source = "nfo"
change_detection = "watch"
is_writable = false
`;
}

function seedToml(library: string, shows: string | undefined): string {
  return `node_name = "browser-test"

[[user]]
name = "${owner.name}"
password = "${owner.password}"
role = "admin"

[[library]]
name = "Films"
kind = "movie"
root_path = "${library}"
metadata_source = "nfo"
change_detection = "watch"
is_writable = false
${shows === undefined ? "" : seriesLibraryToml(shows)}
[settings]
shouldCheckForUpdates = false
`;
}

/** Waits until the core says it is ready, failing if it exits or is not within a minute. */
async function waitUntilReady(
  url: string,
  core: ChildProcess,
  readLog: () => string,
): Promise<void> {
  const deadline = Date.now() + 60_000;
  const client = await request.newContext();
  while (Date.now() < deadline) {
    if (core.exitCode !== null) {
      throw new Error(`the core exited (${String(core.exitCode)}):\n${readLog()}`);
    }
    try {
      // Health answers 200 while the core starts too, so a container manager leaves it be; its
      // status says when the rest answers (a worker's first sign-in was told "migrating", 2026-10-18).
      const answer = await client.get(`${url}/api/v1/health`);
      const health: unknown = answer.ok() ? await answer.json() : undefined;
      if (
        typeof health === "object" &&
        health !== null &&
        Reflect.get(health, "status") === "ready"
      ) {
        await client.dispose();
        return;
      }
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await client.dispose();
  throw new Error(`the core was not ready within 60 s:\n${readLog()}`);
}

/**
 * How a role is started: the binary, the instances, where its output goes, and the built web client
 * the core serves in place of the binary's own, when one is named (webClientVariable).
 */
interface Launch {
  readonly binary: string;
  readonly instances: { readonly core: string; readonly node: string };
  readonly appendToLog: (chunk: Buffer) => void;
  readonly webClient?: string | undefined;
}

/**
 * The environment variable naming a built web client's folder that a development binary serves in
 * place of its own, as the core's client or as a discovery's loader (Go's webClientVariable).
 */
export const webClientVariable = "ORPHEUM_DEV_WEB_CLIENT";

/** The environment a role is started in: this process's, with webClient served when one is named. */
export function servingWebClient(webClient: string | undefined): NodeJS.ProcessEnv {
  return webClient === undefined ? process.env : { ...process.env, [webClientVariable]: webClient };
}

/** Starts one of orpheum's roles on its own instance, its output appended to the log. */
function startRole(
  role: "core" | "node",
  { binary, instances, appendToLog, webClient }: Launch,
): ChildProcess {
  const started = spawn(binary, [role, "--instance", instances[role]], {
    stdio: ["ignore", "pipe", "pipe"],
    env: servingWebClient(role === "core" ? webClient : undefined),
  });
  started.stdout.on("data", appendToLog);
  started.stderr.on("data", appendToLog);
  return started;
}

/**
 * Makes the core's and the node's instances, each of its own (D242), as an admin makes them, with
 * the node's full config written for the test; the core's is written as it starts, with its port
 * (writeCoreConfig).
 */
function makeInstances(paths: {
  binary: string;
  root: string;
  libraries: readonly string[];
  ffmpegDirectory: string;
}): Launch["instances"] {
  const { binary, root, libraries, ffmpegDirectory } = paths;
  const instances = { core: path.join(root, "core"), node: path.join(root, "node") };
  execFileSync(binary, ["default-config", instances.core]);
  execFileSync(binary, ["default-config", "--node", instances.node]);
  writeFileSync(
    path.join(instances.node, "persistent", "config.toml"),
    nodeConfigToml({
      coreSocket: path.join(instances.core, "run", "core.sock"),
      libraries,
      ffmpegDirectory,
    }),
  );
  return instances;
}

/** Writes the core instance's full config (coreConfigToml), listening on port. */
function writeCoreConfig(core: string, port: number, isOnTheMachinesNetwork: boolean): void {
  writeFileSync(
    path.join(core, "persistent", "config.toml"),
    coreConfigToml(port, isOnTheMachinesNetwork),
  );
}

/**
 * The browser tier's setup: the films every spec uses made once, into the film cache, before the
 * workers start a server each over them (the worker's fixture, browser-map.ts), so no two encode the
 * same film at once; in a cross-release run, which plays no film, each release's web client built or
 * found kept instead (released-builds.ts). The last run's server logs go, as each server writes its
 * own.
 */
export default async function globalSetup(): Promise<void> {
  const found = rewritten(await deliveries(ownAddresses()));
  if (found.length > 0) {
    throw new Error(rewrittenMessage(found));
  }
  if (isCrossReleaseRun()) {
    buildReleasedClients();
    return;
  }
  const ffmpeg = path.join(requiredEnv("ORPHEUM_TEST_FFMPEG_DIR"), "ffmpeg");
  const root = mkdtempSync(path.join(tmpdir(), "orpheum-browser-films-"));
  try {
    await makeFilms(ffmpeg, path.join(root, "films"), specFilms(root));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  // The timed pass's setup keeps the first pass's logs, beside which it writes its own.
  if (process.env["ORPHEUM_E2E_TIMING"] === "1") {
    return;
  }
  for (const name of readdirSync(serverLogDirectory)) {
    if (/^browser-server(-.+)?\.log$/u.test(name)) {
      rmSync(new URL(name, serverLogDirectory));
    }
  }
}

/** The films the browser tier's specs use, their subtitles written under root. */
function specFilms(root: string): Film[] {
  const assPath = path.join(root, "timing.ass");
  writeFileSync(assPath, timingAssText);
  return [
    {
      title: warmUpFilm,
      year: 2020,
      extension: "mp4",
      ffmpegInputArguments: warmUpArguments,
      hasPoster: true,
    },
    {
      title: secondFilm,
      year: 2022,
      extension: "mp4",
      ffmpegInputArguments: secondFilmArguments,
    },
    {
      title: minuteFilm,
      year: 2025,
      extension: "mp4",
      ffmpegInputArguments: minuteFilmArguments,
    },
    {
      title: preparedFilm,
      year: 2021,
      extension: "mkv",
      ffmpegInputArguments: preparedFilmArguments,
    },
    ...browsers.map((browser, index) => ({
      title: timingFilm(browser),
      year: 2024,
      extension: "mkv",
      ffmpegInputArguments: timingFilmArguments(assPath, index * 90),
    })),
  ];
}

/**
 * Makes the series in shows: its folder with the tvshow.nfo naming it, and its two episodes in its
 * first season's folder, numbered by their names alone, each from the film cache. Each carries a
 * comment of its own, so its bytes are not its film's: the server takes the same bytes for one file
 * in two places, and played it as the film, which has no Up next.
 */
async function makeSeries(ffmpeg: string, shows: string): Promise<void> {
  const folder = path.join(shows, series);
  const season = path.join(folder, "Season 1");
  mkdirSync(season, { recursive: true });
  writeFileSync(
    path.join(folder, "tvshow.nfo"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<tvshow>\n  <title>${series}</title>\n  <year>2023</year>\n</tvshow>\n`,
  );
  await Promise.all(
    [warmUpArguments, secondFilmArguments].map(async (ffmpegInputArguments, index) => {
      const episode = `Episode ${String(index + 1)}`;
      await filmCache.put(
        ffmpeg,
        [...ffmpegInputArguments, "-metadata", `comment=${series}, ${episode}`],
        path.join(season, `${episode}.mp4`),
      );
    }),
  );
}

/** Makes films in library, all at once, each from the film cache where it has it. */
async function makeFilms(ffmpeg: string, library: string, films: readonly Film[]): Promise<void> {
  filmCache.prune();
  await Promise.all(
    films.map(async (film) => {
      await makeFilm(ffmpeg, library, film);
    }),
  );
}

/** How startServer starts the server; each is the ordinary run's when not given. */
export interface ServerOptions {
  /** Whether the films and the series every spec uses are made; the acceptance plays none of them. */
  readonly shouldMakeSpecFilms?: boolean;
  /** The name the server's log is kept under. */
  readonly logName?: string;
  /** A built web client's folder, which the core serves in place of the binary's own. */
  readonly webClient?: string | undefined;
  /**
   * Whether the core shares this machine's network, so a browser reaching it over WebRTC from the
   * machine's own address administers; only loopback is home otherwise.
   */
  readonly isOnTheMachinesNetwork?: boolean;
}

/**
 * Makes the library, with extraFilms beside the films and the series every spec uses, or alone when
 * shouldMakeSpecFilms is false, as for the acceptance, which plays none of them (the test audit, 2026-10-08); starts
 * the server — the core, then the node beside it, two services as in deployment (D235 §4), the core
 * serving webClient's built client when one is named — and returns what stops both, keeps its log as logName's, and removes everything.
 */
export async function startServer(
  extraFilms: readonly Film[],
  {
    shouldMakeSpecFilms = true,
    logName = "acceptance",
    webClient,
    isOnTheMachinesNetwork = false,
  }: ServerOptions = {},
): Promise<() => Promise<void>> {
  const binary = requiredEnv("ORPHEUM_TEST_BINARY");
  const ffmpegDirectory = requiredEnv("ORPHEUM_TEST_FFMPEG_DIR");
  const ffmpeg = path.join(ffmpegDirectory, "ffmpeg");
  const root = mkdtempSync(path.join(tmpdir(), "orpheum-browser-"));
  const library = path.join(root, "films");
  // The series is the specs' too: the acceptance, which plays none of their films, has none.
  const shows = shouldMakeSpecFilms ? path.join(root, "shows") : undefined;
  await Promise.all([
    makeFilms(ffmpeg, library, [...(shouldMakeSpecFilms ? specFilms(root) : []), ...extraFilms]),
    ...(shows === undefined ? [] : [makeSeries(ffmpeg, shows)]),
  ]);

  const libraries = shows === undefined ? [library] : [library, shows];
  const instances = makeInstances({ binary, root, libraries, ffmpegDirectory });
  // The seed reads the config the core serves with; its port is found again as the core starts.
  writeCoreConfig(instances.core, await freePort(), isOnTheMachinesNetwork);
  const seedPath = path.join(root, "seed.toml");
  writeFileSync(seedPath, seedToml(library, shows));
  execFileSync(binary, ["dev", "seed", "--instance", instances.core, "--seed", seedPath]);

  let log = "";
  const appendToLog = (chunk: Buffer): void => {
    log += chunk.toString();
  };
  const launch: Launch = { binary, instances, appendToLog, webClient };
  // Seeded after its port was found, the core is started again on another if that was taken (F51).
  const core = await onAFreePort(async (port) => {
    writeCoreConfig(instances.core, port, isOnTheMachinesNetwork);
    const started = startRole("core", launch);
    const url = `http://127.0.0.1:${String(port)}`;
    // The spec reads the address from here: in a worker, the server its fixture started.
    process.env[serverAddressEnvVariable] = url;
    await waitUntilReady(url, started, () => log);
    return started;
  });
  // The node dials the core's socket, which exists once the core answers: started now, its first
  // hello does not wait for a status tick.
  const node = startRole("node", launch);
  // A key the core does not read is a key this config names wrongly, as after a rename (D227):
  // the tests would run on its starting value, not the one written here.
  const unread = log.split("\n").filter((line) => line.includes("nothing reads it"));
  if (unread.length > 0) {
    node.kill("SIGTERM");
    core.kill("SIGTERM");
    throw new Error(`the test config names keys the core does not read:\n${unread.join("\n")}`);
  }

  return async () => {
    const exited = [node, core].map(
      (started) => new Promise((resolve) => started.once("exit", resolve)),
    );
    node.kill("SIGTERM");
    core.kill("SIGTERM");
    await Promise.all(exited);
    // The server's log outlives the run, beside its results: a failure is read from it.
    writeFileSync(serverLogPath(logName), log);
    rmSync(root, { recursive: true, force: true });
  };
}
