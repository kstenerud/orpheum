// SPDX-License-Identifier: MPL-2.0

import {
  creditsStartOf,
  dataOrThrow,
  failureText,
  isNearItsEnd,
  isPlayableNext,
  placeCode,
  type Api,
  type components,
  type PlaceWords,
} from "@orpheum/sdk";

/**
 * A Chromecast's Up next (D471, the cells' table: a Google Cast device without a remote): near the
 * film's end it shows the next episode and that it is chosen on the phone or computer casting, with
 * nothing to press, as the device takes nothing. It shows by the rule the caster's remote shows its
 * own Up next by (the web client's castee-up-next.tsx), isNearItsEnd, from the credits where the film
 * has a credits segment, as the player does locally (D546), the film's position being the
 * session's, which the receiver leads, and only where the next episode can be read now; so the two
 * show and go together, from the one session, with no message of their own.
 */

/** What plays after a file, as the server offers it (GET /files/{id}/up-next). */
type UpNext = components["schemas"]["UpNextBody"];

/** A typed range of the film, as its playback's decision gives it (POST /playback). */
type Segment = components["schemas"]["SegmentBody"];

/** The words the TV says an episode's place in: the web client's English catalogue's (title.*, ordering.*). */
const placeWords: PlaceWords = {
  episodeCode: (season, number) => `S${String(season)}E${String(number)}`,
  episode: (number) => `Episode ${String(number)}`,
  groupPlace: (group, number) => `${group} · ${String(number)}`,
  part: (number) => `Part ${String(number)}`,
  specials: "Specials",
  season: (season) => `Season ${String(season)}`,
};

/** The place of the episode, as the web client says it (the SDK's placeCode). */
function placeOf(upNext: UpNext): string {
  return placeCode(placeWords, upNext.ordering, {
    ...upNext.episode,
    isOnlyGroup: upNext.isOnlyGroup,
  });
}

/**
 * What the TV shows of upNext: the offer's words, as the caster's say it, and where it is chosen; none
 * where nothing plays next, or it cannot be read now (the caster offers none then either).
 */
export function upNextLines(upNext: UpNext | undefined): readonly string[] | undefined {
  if (upNext === undefined || !isPlayableNext(upNext.episode)) {
    return undefined;
  }
  return [
    `Up next: ${placeOf(upNext)} · ${upNext.episode.name ?? ""}`,
    "Choose it on your phone or computer",
  ];
}

/** The video's events after which Up next is shown or hidden again. */
const shownAgainAfter = ["timeupdate", "seeked", "ended", "durationchange", "emptied"] as const;

/** The episode that plays next, as the card shows it: its file, and the title it plays as. */
export interface NextShown {
  readonly fileId: number;
  readonly itemId: number;
}

/**
 * The Up next drawn over the receiver's video, for the film it plays now. Each time it comes to show,
 * it tells whoever asked (tellsShown) the episode it shows, which the receiver warms up then, as the
 * web app's Up next warms its own as it shows (its up-next.tsx's useWarmsUpNext; the owner,
 * 2026-11-27).
 */
export class UpNextCard {
  private fileId = 0;
  private creditsStartMs: number | undefined;
  private lines: readonly string[] | undefined;
  private next: NextShown | undefined;
  private card: HTMLElement | undefined;
  /** The lines the card shows now, undefined while hidden: it is drawn again only as they change. */
  private shownLines: readonly string[] | undefined;
  private onShown: (next: NextShown) => void = () => undefined;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly api: Api,
    private readonly note: (line: string) => void,
  ) {
    for (const type of shownAgainAfter) {
      video.addEventListener(type, () => {
        this.draw();
      });
    }
  }

  /** Has onShown told the episode the card shows, each time it comes to show. */
  tellsShown(onShown: (next: NextShown) => void): void {
    this.onShown = onShown;
  }

  /**
   * Asks what plays after fileId, the film the receiver plays now, 0 for none, and shows it then:
   * from the credits, where its segments, as its playback gave them, have a credits segment.
   */
  plays(fileId: number, segments: readonly Segment[] = []): void {
    if (fileId === this.fileId) {
      return;
    }
    this.fileId = fileId;
    this.creditsStartMs = creditsStartOf(segments);
    this.lines = undefined;
    this.next = undefined;
    this.draw();
    if (fileId === 0) {
      return;
    }
    void this.api
      .GET("/files/{id}/up-next", { params: { path: { id: fileId } } })
      .then(dataOrThrow)
      .then((answer) => {
        if (this.fileId === fileId) {
          this.lines = upNextLines(answer.upNext);
          const episode = answer.upNext?.episode;
          this.next =
            this.lines === undefined || episode === undefined
              ? undefined
              : { fileId: episode.fileId, itemId: episode.itemId };
          this.draw();
        }
      })
      .catch((cause: unknown) => {
        this.note(`could not read what plays next: ${failureText(cause)}`);
      });
  }

  /**
   * Whether an episode that can be read now is known to play after the film, as the caster offers
   * it; false while what plays next is unknown, or could not be read.
   */
  hasNext(): boolean {
    return this.lines !== undefined;
  }

  /** Takes the card away, the receiver no cast's now. */
  remove(): void {
    this.fileId = 0;
    this.creditsStartMs = undefined;
    this.lines = undefined;
    this.next = undefined;
    this.shownLines = undefined;
    this.card?.remove();
    this.card = undefined;
  }

  private draw(): void {
    const { video, lines, creditsStartMs } = this;
    const durationMs = Number.isFinite(video.duration) ? video.duration * 1000 : 0;
    const isShown =
      lines !== undefined &&
      isNearItsEnd({
        atMs: video.currentTime * 1000,
        durationMs,
        hasEnded: video.ended,
        creditsStartMs,
      });
    if (!isShown) {
      this.shownLines = undefined;
      if (this.card !== undefined) {
        this.card.hidden = true;
      }
      return;
    }
    if (this.shownLines === lines) {
      return; // shown already, at each timeupdate: drawn, and told, once
    }
    this.shownLines = lines;
    if (this.next !== undefined) {
      this.onShown(this.next);
    }
    const card = this.cardOver(video);
    if (card === undefined) {
      return;
    }
    card.replaceChildren(
      ...lines.map((line) => {
        const each = card.ownerDocument.createElement("p");
        each.textContent = line;
        return each;
      }),
    );
    card.hidden = false;
  }

  /** The card, placed after the video in its page; none for a video in no page. */
  private cardOver(video: HTMLVideoElement): HTMLElement | undefined {
    const page = video.parentElement;
    if (this.card === undefined && page !== null) {
      this.card = page.ownerDocument.createElement("div");
      this.card.className = "receiver__up-next";
      this.card.setAttribute("role", "status");
      video.after(this.card);
    }
    return this.card;
  }
}
