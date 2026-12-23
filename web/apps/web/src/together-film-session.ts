// SPDX-License-Identifier: MPL-2.0

import {
  openPlaybackSession,
  type PlaybackRules,
  type PlaybackSession,
  type PlaybackState,
  PlayerSeen,
} from "@orpheum/player";
import type { LadderOffer } from "@orpheum/sdk/moving-down";
import type { OwnAskCause } from "@orpheum/sdk/playback-request";
import type { SoundChoice } from "@orpheum/sdk/playback-sound";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { tellsNoFilmHere } from "@orpheum/sdk/together-follow-group";
import { use, useCallback, useEffect, useState } from "react";

import { noteDecisionTimes } from "./decision-times.ts";
import { useLatest } from "./latest.ts";
import { pageReportContexts } from "./play-state-video-events.ts";
import type { Resource } from "./resource.ts";
import { FilmUnderTheMembershipContext } from "./together-film-membership.ts";
import { useServices, type Services } from "./services.ts";
import { playsAsViewer } from "./together-playback.ts";
import type { GuestSound, GuestSoundKeeper } from "./together-sound.ts";
import type { ViewersStart } from "./together-start.ts";
import type { PlaybackDecision } from "./watching.ts";
import type { MovedDown } from "./film-parts.ts";

/**
 * The Watch Together guest's page's playback of the group's film, in a playback session
 * (playback-assembled-once.md phase 3b, @orpheum/player's PlaybackSession): asked for by the
 * membership with the guest's sound (D598 §2) and start (D628 §4), reported and its interest said by
 * the membership (D191 §2, D309), asked for again as the guest keeps another sound or the core lost
 * it (§4 B5), and its player's failure and link read from the page's own player, in the kept video
 * the session attaches to each playback (PlaybackSession.attach, phase 3c).
 */

/**
 * What the guest's page does with the core's answers and at its film's end (playback-assembled-once.md
 * §4, §7): a playback the core lost is asked for again (B5); it says its interest (B6); and it lets go of
 * nothing, as before, the group's film the guest's.
 */
const guestPageRules: PlaybackRules = {
  shouldReopenWhenGone: true,
  shouldSendInterest: true,
  shouldLetGoAtEnd: false,
  shouldReopenWhenCopyGivenUp: false,
  shouldReportUntilItsVideoGoes: false,
  shouldSeekToTheStart: false,
};

/** The group's film as it plays for the guest: its decision, the start its ask asked, its move down. */
export interface GroupFilmShown {
  readonly decision: PlaybackDecision;
  /** The viewer's start its ask asked (viewersStartOf, D628 §4). */
  readonly start: ViewersStart;
  /** The lower quality its player moved to, a stall having started it (D253); once, per playback. */
  readonly moved: MovedDown | undefined;
}

/** What the guest's page plays its film by: what it shows, its player's part, and its sound's. */
export interface GroupFilmPlayback {
  readonly shown: Resource<GroupFilmShown>;
  /** What the page's player tells the session: its link and its failure. */
  readonly player: PlayerSeen;
  /** Carries out a sound the guest kept: anew where it needs a playback of its own (D598 §2). */
  readonly chooseSound: (choice: SoundChoice) => void;
  /**
   * Asks for the group's film again, the cause the guest's page gives (a subtitle fetched), from
   * where the group is (startOf): its tracks read again, the group's play changed in nothing.
   */
  readonly askAgain: (cause: OwnAskCause) => void;
}

/** What the group's film is played for: the membership, the session's video, and the guest's. */
export interface GroupFilmOfTheGuest {
  readonly credential: string;
  /** The session's kept video, the one the film plays in (useKeptVideo). */
  readonly keptVideo: HTMLVideoElement;
  readonly sound: GuestSoundKeeper;
  /** The viewer's start, read at each ask from the group as it is then (viewersStartOf). */
  readonly startOf: () => ViewersStart;
  /**
   * What the player moves to as its lower quality is ready: offer, from where the group is, with the
   * audio track the original plays (MovedDown).
   */
  readonly movedTo: (mediaToken: string, offer: LadderOffer) => MovedDown;
}

/**
 * Plays the group's film for the guest in a playback session, opened as its sound is read and ended
 * as the page lets the film go: a playback opened is this guest's alone, kept for no other reader
 * (D478).
 */
export function useGroupFilmPlayback(film: GroupFilmOfTheGuest): GroupFilmPlayback {
  const { api, playableFormats, pathMoves } = useServices();
  const [player] = useState(() => new PlayerSeen());
  const [shown, setShown] = useState<Resource<GroupFilmShown>>({ state: "loading" });
  const [session, setSession] = useState<PlaybackSession | undefined>(undefined);
  const { credential, keptVideo, sound } = film;
  const startOf = useLatest(film.startOf);
  const movedTo = useLatest(film.movedTo);
  const underTheMembership = use(FilmUnderTheMembershipContext);
  useEffect(() => {
    let opened: PlaybackSession | undefined;
    let letGo = (): void => undefined;
    let isGone = false;
    sound.read().then(
      (kept) => {
        if (isGone) {
          return;
        }
        const given = { api, playableFormats, pathMoves };
        const asked = { credential, keptVideo, sound: kept, player };
        const started = openGroupFilmSession(given, asked, () => startOf.current());
        opened = started.session;
        letGo = underTheMembership?.plays(opened) ?? letGo;
        setSession(opened);
        opened.subscribe(
          showing({ session: opened, keptVideo, player, movedTo, setShown }, started.lastStart),
        );
      },
      (cause: unknown) => {
        if (!isGone) {
          setShown({ state: "failed", cause });
        }
      },
    );
    return () => {
      isGone = true;
      letGo();
      opened?.end("left");
    };
  }, [
    api,
    playableFormats,
    pathMoves,
    credential,
    keptVideo,
    sound,
    player,
    startOf,
    movedTo,
    underTheMembership,
  ]);
  return { shown, player, ...useSessionsWays(session) };
}

/** The guest's ways with their playback's session, each doing nothing until it is open. */
function useSessionsWays(
  session: PlaybackSession | undefined,
): Pick<GroupFilmPlayback, "chooseSound" | "askAgain"> {
  const chooseSound = useCallback(
    (choice: SoundChoice) => {
      session?.chooseSound(choice);
    },
    [session],
  );
  const askAgain = useCallback(
    (cause: OwnAskCause) => {
      session?.askAgainFor({ cause });
    },
    [session],
  );
  return { chooseSound, askAgain };
}

/**
 * Opens the session of the group's film for the guest, its media loads signed by the membership
 * (playsAsViewer), each ask's start read by startOf and kept as the last asked.
 */
function openGroupFilmSession(
  given: Pick<Services, "api" | "playableFormats" | "pathMoves">,
  asked: {
    readonly credential: string;
    readonly keptVideo: HTMLVideoElement;
    readonly sound: GuestSound;
    readonly player: PlayerSeen;
  },
  startOf: () => ViewersStart,
): { readonly session: PlaybackSession; readonly lastStart: () => ViewersStart | undefined } {
  playsAsViewer(asked.credential);
  let lastStart: ViewersStart | undefined;
  const session = openPlaybackSession({
    api: given.api,
    ask: {
      kind: "group",
      credential: asked.credential,
      soundRangeMode: asked.sound.soundRangeMode,
      isDialogueBoostOn: asked.sound.isDialogueBoostOn,
      start: () => {
        lastStart = startOf();
        return lastStart.asked;
      },
    },
    formats: given.playableFormats(),
    // The page's player reads the chunks (ViewsPlayback), by the membership (viewerForMedia).
    media: {},
    reportContexts: pageReportContexts(given.pathMoves),
    rules: guestPageRules,
    nowMs: () => performance.now(),
    // The core started it where the viewer's start asked (D628 §4).
    startPositionMs: (decision) => decision.resumePositionMs,
    // Its start is timed from its ask as a person's alone is (D631 §1).
    decided: (decision, times) => {
      noteDecisionTimes(decision.mediaToken, times);
    },
  });
  return { session, lastStart: () => lastStart };
}

/**
 * What the page does with each of its session's states: shows it (shownAfter), each playback decided
 * attached to the kept video, which the page's player plays it in, its player forgotten first.
 */
function showing(
  page: {
    readonly session: PlaybackSession;
    readonly keptVideo: HTMLVideoElement;
    readonly player: PlayerSeen;
    readonly movedTo: { readonly current: GroupFilmOfTheGuest["movedTo"] };
    readonly setShown: (
      next: (before: Resource<GroupFilmShown>) => Resource<GroupFilmShown>,
    ) => void;
  },
  lastStart: () => ViewersStart | undefined,
): (state: PlaybackState) => void {
  let attached: PlaybackDecision | undefined;
  return (state) => {
    const moved = movedOf(state, page.movedTo.current);
    if (state.phase === "playing" && state.decision !== attached) {
      attached = state.decision;
      page.player.forget(); // another playback attached
      const { mediaToken } = state.decision;
      page.session.attach(page.keptVideo, { mediaToken, player: page.player });
    }
    page.setShown((before) => shownAfter(before, state, { lastStart, moved }));
  };
}

/** Where the state says the attached playback's player moves to its lower quality, the move. */
function movedOf(
  state: PlaybackState,
  movedTo: GroupFilmOfTheGuest["movedTo"],
): MovedDown | undefined {
  return state.phase === "playing" && state.movedDown !== undefined
    ? movedTo(state.decision.mediaToken, state.movedDown)
    : undefined;
}

/**
 * What the guest's page shows after its session's state: a playback attached, its decision with the
 * start its ask asked, and its move down once; a playback not started, why. Any other state keeps
 * the film shown, which plays on while its next is asked for.
 */
function shownAfter(
  before: Resource<GroupFilmShown>,
  state: PlaybackState,
  seen: {
    readonly lastStart: () => ViewersStart | undefined;
    readonly moved: MovedDown | undefined;
  },
): Resource<GroupFilmShown> {
  if (state.phase === "notStarted") {
    return { state: "failed", cause: state.cause };
  }
  if (state.phase !== "playing") {
    return before;
  }
  const { decision } = state;
  const shown = before.state === "loaded" ? before.value : undefined;
  if (shown?.decision.mediaToken === decision.mediaToken) {
    return seen.moved === undefined || shown.moved !== undefined
      ? before
      : { state: "loaded", value: { ...shown, moved: seen.moved } };
  }
  const start = seen.lastStart() ?? { asked: {}, isAheadOfPlayingGroup: false };
  return { state: "loaded", value: { decision, start, moved: undefined } };
}

/**
 * Has the guest's playback session read the page's player through player: its link's speed, and
 * whether it failed, a failed player's page reporting no stall (D533 §3).
 */
export function useToldThePlayersLink(
  player: PlayerSeen,
  readLinkKbps: () => number | undefined,
  failure: string | undefined,
): void {
  useEffect(() => {
    player.sees({ readLinkKbps, failure });
  }, [player, readLinkKbps, failure]);
}

/**
 * Tells the session, through connection, that this page plays no film while it casts the group's
 * film, isCasting, so it never leads in its receiver's place (D374 §1); and plays again after.
 */
export function useToldNoFilmHereWhileCasting(
  connection: TogetherConnection | undefined,
  isCasting: boolean,
): void {
  useEffect(
    () => (isCasting && connection !== undefined ? tellsNoFilmHere(connection) : undefined),
    [isCasting, connection],
  );
}
