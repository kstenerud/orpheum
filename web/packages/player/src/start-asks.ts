// SPDX-License-Identifier: MPL-2.0

/**
 * A playback's first chunks, asked for as its start is answered (D627). The answer carries the
 * playlists of the quality and the sound the playback starts on (D502 §3), so the chunks it will
 * load first are known the moment it arrives: each stream's init and the chunk where it starts. A
 * Fire TV asked for them only 0.4–0.8 s later, once its page had drawn the player and hls.js was
 * made and had read the playlists (the profile of 2026-12-06), and they then took 0.2–0.9 s to
 * come. Asked here beside all that, each is held for hls.js's own ask for it (start-asks-loader.ts),
 * which takes the load under way or its answer. One that fails, a chunk not made yet (425) among
 * them, is asked for by hls.js as it always was; one never taken is given up.
 *
 * Nothing here reads hls.js: the page asks as its answer arrives, before the player's code runs.
 */

import { browserFetch } from "@orpheum/sdk/ready";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { bodyOf } from "./response-body.ts";

/** A playlist as the path it names answers it. */
interface Playlist {
  readonly url: string;
  readonly text: string;
}

/** The playlists a start was answered with, of which its quality's and its sound's name its chunks. */
export interface AskedPlaylists {
  readonly picture: Playlist;
  readonly sound?: Playlist | undefined;
}

/** What a chunk asked ahead tells the load that took it. */
interface AskTaker {
  /** More of it has come: its bytes so far are the ask's loaded. */
  readonly onProgress: () => void;
  /** It ended: its bytes, or "failed", are the ask's ended. */
  readonly onEnded: () => void;
}

/** A chunk asked ahead of hls.js's ask for it, timed by performance.now(), hls.js's clock. */
export interface AskedAhead {
  readonly url: string;
  readonly startedMs: number;
  /** When its answer's headers came; undefined before. */
  firstMs?: number;
  /** When it ended; undefined before. */
  endedMs?: number;
  loaded: number;
  /** Its bytes, or that it failed: not answered 200, lost, or given up. Undefined while it loads. */
  ended?: Uint8Array | "failed";
  /** The load that took it, told of it from then on. */
  taker?: AskTaker | undefined;
  /** Gives it up: a load under way is stopped. */
  readonly stop: () => void;
}

/** How long a chunk asked ahead is kept for an ask of it: past it, it is given up, and its bytes let go. */
const askedAheadKeptMs = 15_000;

const httpOk = 200;

/** The address url names, as hls.js asks for it: whole, against base, the page's own where none is given. */
export function absoluteOf(url: string, base: string = globalThis.location.href): string {
  return new URL(url, base).href;
}

/**
 * A playlist's chunks, each by its address as the playlist writes it and where it starts, and its
 * init's where it names one. No address is made whole here: one made for each chunk of a film took
 * a Fire TV some 60 ms as its Play page drew (staging, 2026-12-06).
 */
function chunksOf(playlist: Playlist): {
  readonly init: string | undefined;
  readonly chunks: readonly { readonly url: string; readonly startPositionSeconds: number }[];
} {
  const chunks: { url: string; startPositionSeconds: number }[] = [];
  let init: string | undefined = undefined;
  let startPositionSeconds = 0;
  let lengthSeconds: number | undefined = undefined;
  for (const line of playlist.text.split("\n").map((each) => each.trim())) {
    const length = /^#EXTINF:([\d.]+)/u.exec(line)?.[1];
    init ??= /^#EXT-X-MAP:.*URI="([^"]+)"/u.exec(line)?.[1];
    if (length !== undefined) {
      lengthSeconds = Number(length);
    } else if (line !== "" && !line.startsWith("#") && lengthSeconds !== undefined) {
      chunks.push({ url: line, startPositionSeconds });
      startPositionSeconds += lengthSeconds;
      lengthSeconds = undefined;
    }
  }
  return { init, chunks };
}

/**
 * The addresses a playlist's player loads first from positionSeconds, each whole: its init, where it names
 * one, and the chunk holding positionSeconds, the last where it is past them all; none for a playlist of
 * no chunks.
 */
export function firstLoadsOf(playlist: Playlist, positionSeconds: number): readonly string[] {
  const { init, chunks } = chunksOf(playlist);
  // A point at a chunk's very start is that chunk's, as hls.js reads it (D626).
  const chunk =
    chunks.findLast((each) => each.startPositionSeconds <= positionSeconds + startSlackSeconds) ??
    chunks[0];
  if (chunk === undefined) {
    return [];
  }
  const base = absoluteOf(playlist.url);
  return (init === undefined ? [chunk.url] : [init, chunk.url]).map((url) => absoluteOf(url, base));
}

/** How far before a chunk's start a point still counts as that chunk's: a rounding's worth. */
const startSlackSeconds = 0.001;

/** What the asks of a start are made by. */
export interface AskingOptions {
  /** The fetch each is made by, where the page gives one (chunkedHlsConfig); the browser's when absent. */
  readonly fetch?: FetchRequest | undefined;
  /** The Authorization each carries, where the page has no media cookie (chunkedHlsConfig). */
  readonly authorization?: string | undefined;
}

/** Asks for url, held as an AskedAhead until taken or given up. */
function ask(url: string, options: AskingOptions): AskedAhead {
  const stopping = new AbortController();
  const asked: AskedAhead = {
    url,
    startedMs: performance.now(),
    loaded: 0,
    stop: () => {
      stopping.abort();
    },
  };
  const end = (ended: Uint8Array | "failed"): void => {
    if (asked.ended === undefined) {
      asked.ended = ended;
      asked.endedMs = performance.now();
      asked.taker?.onEnded();
    }
  };
  const headers = new Headers(
    options.authorization === undefined ? [] : [["Authorization", options.authorization]],
  );
  const init = { headers, signal: stopping.signal };
  const answered =
    options.fetch === undefined ? browserFetch(url, init) : options.fetch(new Request(url, init));
  answered
    .then((answer) => {
      asked.firstMs = performance.now();
      if (answer.status !== httpOk) {
        throw new Error(`asked ahead: ${String(answer.status)}`);
      }
      return bodyOf(answer, (loaded) => {
        asked.loaded = loaded;
        asked.taker?.onProgress();
      });
    })
    .then(end, () => {
      end("failed");
    });
  return asked;
}

/** A start's chunks asked ahead, each kept for the one ask that takes it. */
export class StartAsks {
  private readonly held = new Map<string, AskedAhead>();

  constructor(urls: readonly string[], options: AskingOptions) {
    for (const url of urls) {
      this.held.set(url, ask(url, options));
    }
    setTimeout(() => {
      this.giveUp();
    }, askedAheadKeptMs);
  }

  /** The ask of url, for the load that asks for it now; none where it was not asked, or was taken. */
  take(url: string): AskedAhead | undefined {
    const asked = this.held.get(url);
    this.held.delete(url);
    return asked;
  }

  /** Gives up every ask no load took. */
  giveUp(): void {
    for (const asked of this.held.values()) {
      asked.stop();
    }
    this.held.clear();
  }
}

/** The asks made by a start's playlists: the playlists are the answer's own, handed on as they are. */
const asksByPlaylists = new WeakMap<object, StartAsks>();

/**
 * Asks for the chunks a playback answered with playlists loads first from positionSeconds, to be held for
 * the player that plays by those playlists (startAsksOf); asked once for an answer.
 */
export function askStartAhead(
  playlists: AskedPlaylists,
  positionSeconds: number,
  options: AskingOptions = {},
): void {
  if (asksByPlaylists.has(playlists)) {
    return;
  }
  const urls = [playlists.picture, playlists.sound].flatMap((playlist) =>
    playlist === undefined ? [] : firstLoadsOf(playlist, positionSeconds),
  );
  asksByPlaylists.set(playlists, new StartAsks(urls, options));
}

/** The chunks asked ahead by playlists (askStartAhead); none where none were. */
export function startAsksOf(playlists: object | undefined): StartAsks | undefined {
  return playlists === undefined ? undefined : asksByPlaylists.get(playlists);
}
