// SPDX-License-Identifier: MPL-2.0

import type { components } from "@orpheum/sdk/gen/api";
import type { PictureChoice, PlaybackPicture } from "@orpheum/sdk/playback-picture";
import { failureText } from "@orpheum/sdk/problem";
import { textWhenReady } from "@orpheum/sdk/ready";
import type { RemotesPanel } from "@orpheum/sdk/receiver-panels";
import { startingSubtitleKey, subtitleTrackKey } from "@orpheum/sdk/subtitle-track";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";

import { drawPageCaption, simpleLinesOf, type PageCaption } from "@orpheum/player";

import type { PanelWays } from "./sound-panel.ts";

/** A subtitle track the core offers for the film. */
type SubtitleTrack = components["schemas"]["SubtitleTrackBody"];

/** What the core decides for a film the receiver plays, as far as its subtitles go; an older core's may lack parts. */
export type PictureDecision = Partial<
  Pick<components["schemas"]["StartPlaybackOutputBody"], "preferences" | "subtitles">
>;

/** How the picture panel reads a track's text: the receiver's way to its core, signed in. */
/** What the picture panel works with besides: how the film is asked for again, a subtitle fetched. */
export interface PictureWays extends PanelWays {
  /** Asks for the film again where it stands, its new decision offering the subtitle just fetched. */
  readonly askAgainFetched?: (() => void) | undefined;
}

export interface SubtitleReach {
  readonly fetch: FetchRequest;
  readonly authorization: string;
}

/** A WebVTT timestamp: hours optional. */
const vttTime = /(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})/g;

/** A WebVTT timestamp, hours and all, of at ms. */
function vttTimeOf(positionMs: number): string {
  const pad = (n: number, width: number): string => String(n).padStart(width, "0");
  const hours = pad(Math.floor(positionMs / 3_600_000), 2);
  const minutes = pad(Math.floor(positionMs / 60_000) % 60, 2);
  const seconds = pad(Math.floor(positionMs / 1000) % 60, 2);
  return `${hours}:${minutes}:${seconds}.${pad(positionMs % 1000, 3)}`;
}

/** text, a WebVTT track, with every cue moved later by ms (earlier when negative), none before 0. */
export function shiftedVtt(text: string, ms: number): string {
  if (ms === 0) {
    return text;
  }
  const moved = (...parts: (string | undefined)[]): string => {
    // The match, then its hours (none where the cue has none), minutes, seconds and thousandths.
    const [h, m, s, f] = parts.slice(1, 5).map((part) => Number(part ?? 0));
    const positionMs = (((h ?? 0) * 60 + (m ?? 0)) * 60 + (s ?? 0)) * 1000 + (f ?? 0);
    return vttTimeOf(Math.max(0, positionMs + ms));
  };
  return text
    .split("\n")
    .map((line) => (line.includes("-->") ? line.replace(vttTime, moved) : line))
    .join("\n");
}

/**
 * The share of the picture's height kept clear under a Chromecast's caption: under the web app's
 * twentieth, as a Chromecast's picture has no edge a television cuts off (the owner, 2026-12-03: the
 * browser's own caption stood "1 to 1.5 lines" too high). A justified constant, a share.
 */
const captionMarginShare = 0.03;

/**
 * The Chromecast's subtitles as its cast's remote works them (D434, D555 §3), as a browser receiver's
 * Subtitles menu is worked (the web app's picture-panel.ts): the tracks the core offers, the person's
 * choice of the file to start with, and their timing, each choice kept for the person by the sender
 * (the web app's cast-remote-keep.ts), as this guest receiver is refused the person's routes. A
 * track shows as the video's own WebVTT track, its cues drawn by the receiver as the page's caption,
 * always in the Simple style (D658 §5): a cast's receiver is a television's, and JASSUB's ASS layer,
 * the Full renderer, is more than a 3rd-generation Chromecast should draw over a film, so it never
 * runs here. Simple's places, windows, colours and karaoke are read from the track's ASS; where that
 * cannot be read, its cues are drawn plain at the foot. The original is never offered: the receiver
 * asks for no container of a file's own (receiverFormats). A subtitle found on the remote is offered
 * and shown once the film is asked for again where it stands (askAgainFetched), as the web app's
 * Play page asks again at a fetch (the owner, 2027-01-01: a subtitle fetched over a Chromecast's
 * film showed nothing).
 */
export class ReceiverPicturePanel implements RemotesPanel<PictureChoice> {
  private readonly listeners = new Set<() => void>();
  private readonly tracks: readonly SubtitleTrack[];
  private key: string | undefined;
  private offsetMs: number;
  private shown:
    | { readonly element: HTMLTrackElement; readonly url: string; readonly caption: PageCaption }
    | undefined;
  private text: string | undefined;
  /** The Simple style's lines of the track read (D658 §5); undefined where its ASS was not read. */
  private simple: ReturnType<typeof simpleLinesOf> | undefined;
  /** Counts the tracks asked for, so a text read after another was chosen is dropped. */
  private asked = 0;
  /** Ends the read of a track's text under way, another chosen or the film gone. */
  private reading: AbortController | undefined;

  constructor(
    decision: PictureDecision,
    private readonly ways: PictureWays,
    private readonly reach: SubtitleReach,
  ) {
    this.tracks = (decision.subtitles ?? []).filter((each) => subtitleTrackKey(each) !== undefined);
    this.key = startingSubtitleKey(decision.preferences, this.tracks);
    this.offsetMs = decision.preferences?.subtitleOffsetMs ?? 0;
    this.show();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** What the film shows that may be chosen, as its remote shows it; undefined with no track. */
  readonly read = (): PlaybackPicture | undefined =>
    this.tracks.length === 0
      ? undefined
      : {
          ...(this.key === undefined ? {} : { subtitleKey: this.key }),
          ...(this.offsetMs === 0 ? {} : { subtitleOffsetMs: this.offsetMs }),
          canPlayOriginal: false,
        };

  readonly choose = (choice: PictureChoice): void => {
    if (choice.kind === "subtitles") {
      if (
        choice.key === this.key ||
        (choice.key !== undefined &&
          !this.tracks.some((each) => subtitleTrackKey(each) === choice.key))
      ) {
        return; // the subtitles showing chosen again load nothing again (D903 §3, D905 §6)
      }
      this.key = choice.key;
      this.text = undefined;
      this.show();
      this.told();
    } else if (choice.kind === "subtitleOffset") {
      this.offsetMs = choice.ms;
      this.draw();
      this.told();
    } else if (choice.kind === "subtitleFetched") {
      this.ways.askAgainFetched?.();
    }
  };

  /** Takes the track shown off the video, the film ended or another started. */
  destroy(): void {
    this.asked += 1;
    this.reading?.abort();
    this.takeOff();
  }

  /** Reads the chosen track's text and draws it, or takes the track off for none. */
  private show(): void {
    this.asked += 1;
    const asked = this.asked;
    const track = this.tracks.find((each) => subtitleTrackKey(each) === this.key);
    if (track === undefined) {
      this.takeOff();
      return;
    }
    this.reading?.abort();
    const reading = new AbortController();
    this.reading = reading;
    // A track still being extracted is waited for (425, D217 §6), as the Play page waits: the next
    // episode of a cast moved on is asked for before its text exists.
    const read = (url: string): Promise<string> =>
      textWhenReady(new URL(url, globalThis.location.origin).href, {
        signal: reading.signal,
        fetch: (asked, init) => {
          const headers = new Headers(init.headers);
          headers.set("Authorization", this.reach.authorization);
          return this.reach.fetch(new Request(asked, { ...init, headers }));
        },
      });
    // Its ASS gives Simple its lines (D658 §5); unread, the cues are drawn plain, as before.
    const ass = read(track.assUrl).catch((cause: unknown) => {
      if (!reading.signal.aborted) {
        this.ways.note(`could not read the subtitles' styling, drawn plain: ${failureText(cause)}`);
      }
      return undefined;
    });
    void Promise.all([read(track.vttUrl), ass])
      .then(([text, assText]) => {
        if (asked === this.asked) {
          this.text = text;
          this.simple = assText === undefined ? undefined : simpleLinesOf(assText);
          this.draw();
        }
      })
      .catch((cause: unknown) => {
        if (reading.signal.aborted) {
          return;
        }
        this.ways.note(`could not read the subtitles: ${failureText(cause)}`);
      });
  }

  /**
   * Shows the track read, at its timing: the video's own text track, hidden, whose cues the receiver
   * draws as the page's caption (index.html dresses it), in Simple (D658 §5). The timing moves the
   * cues; Simple finds each cue's line by its length and words, and times its window and karaoke
   * from the cue's start, so they move with it, as on the Play page.
   */
  private draw(): void {
    if (this.text === undefined) {
      return;
    }
    this.takeOff();
    const url = URL.createObjectURL(
      new Blob([shiftedVtt(this.text, this.offsetMs)], { type: "text/vtt" }),
    );
    const element = document.createElement("track");
    element.kind = "subtitles";
    element.src = url;
    this.ways.video.append(element);
    // Not a default track, which a browser may choose to show by itself after this.
    // Read, not shown by the browser: the receiver draws its cues itself, as the web app does (D612).
    element.track.mode = "hidden";
    const caption = drawPageCaption(this.ways.video, element.track, {
      className: "receiver__caption",
      marginShare: captionMarginShare,
      simple: this.simple,
    });
    this.shown = { element, url, caption };
  }

  private takeOff(): void {
    if (this.shown === undefined) {
      return;
    }
    this.shown.caption.remove();
    this.shown.element.remove();
    URL.revokeObjectURL(this.shown.url);
    this.shown = undefined;
  }

  private told(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
