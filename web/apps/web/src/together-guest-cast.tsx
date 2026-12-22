// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useCallback, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import type { AirPlayGrants } from "./airplay-types.ts";
import { useAirPlayHere, useIsOnAirPlay } from "./airplay-here.ts";
import { BrowserCastEntry } from "./browser-cast-entry.tsx";
import { castFailedWords, tellsOfVersionStop } from "./cast-version-stop.ts";
import {
  useTogetherCastGrantAsking,
  useEndsTheGuestCastLetGo,
  type GuestReceiver,
  openGuestReceiverBy,
  useGuestCastAskingBy,
} from "./google-cast.ts";
import { GuestCastFailure } from "./google-cast-ready.ts";
import { useMembershipAirPlayGrants } from "./membership-airplay-grants.ts";
import { Popover } from "./popover.tsx";
import { problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { castSoundRangeModeKept } from "./together-sound.ts";
import type { Membership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";
import { StatusNote } from "./status-note.tsx";

/**
 * A Watch Together guest by link, signed in to nothing, casting to a Chromecast (D518): Chromecast
 * alone is offered, as the signed-in Cast menu's last choice is (ChromecastEntry), Orpheum's own
 * devices needing a sign-in (D515 §2). The grant it hands the device is asked for by the guest's
 * membership (POST /together/cast-grants), and the device reaches the core by the membership's
 * locator, as the signed-in cast's reaches it by the session's (google-cast.ts's
 * openGuestReceiverBy). The device takes the guest's part in their session, another device of
 * theirs following the group (cast-receiver's guest-part.ts); no cast is made to it, which needs a
 * person's session. The page's cast is its Cast session: Stop casting ends it, as does the page's
 * going, and Chrome's own Cast control ends it too, as the signed-in cast's ends with its session.
 *
 * In Safari, the pop-up offers AirPlay after it, as the Cast menu does (AirPlayEntry), for the
 * group's film the guest's player plays on its ladder (D519 §1): its grant is asked for and revoked
 * by the guest's membership (membership-airplay-grants.ts), the player handing the film over and back as
 * the signed-in person's does. Each film the group plays is a playback of its own, whose AirPlay is a
 * grant of its own: the film's change ends AirPlay of the last one, revoking its grant.
 */

/** A Watch Together guest's cast to a Chromecast, from their page. */
export interface GuestsCast {
  /** Whether this page may cast to a Chromecast: Chrome, on a page its loader serves (guestCastOf). */
  readonly isOffered: boolean;
  /** The name of the Chromecast that takes the guest's part, while one does. */
  readonly castingTo: string | undefined;
  /** Whether Cast's pop-up is open, Chromecast offered: until a device takes the part. */
  readonly isChoosing: boolean;
  readonly setIsChoosing: (isChoosing: boolean) => void;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** Opens Chrome's picker and hands the device picked its grant; showsLog, its log on screen. */
  readonly start: (showsLog: boolean) => void;
  /** Ends the Cast session: the device lets go of the guest's part and goes home. */
  readonly stop: () => void;
  /** The membership's AirPlay grants, which the guest's player AirPlays by (D519 §1). */
  readonly airPlayGrants: AirPlayGrants | undefined;
}

/**
 * The guest of membership's cast to a Chromecast, where isOffered: on the page of a guest by link
 * alone, a signed-in guest casting from the tray's Cast as any person does (D371 §4).
 */
export function useGuestsCast(membership: Membership, isOffered: boolean): GuestsCast {
  const { t } = useTranslation();
  const { credential, locator } = membership;
  const askGrant = useTogetherCastGrantAsking(credential, isOffered);
  const ways = useGuestCastAskingBy(askGrant);
  const airPlayGrants = useMembershipAirPlayGrants(credential, isOffered);
  const [held, setHeld] = useState<GuestReceiver | undefined>(undefined);
  const [isChoosing, setIsChoosing] = useState(false);
  const { isBusy, problem, runRequest } = useRequest((failure) =>
    castFailedWords(failure, (cause) =>
      cause instanceof GuestCastFailure ? t("cast.chromecastFailed") : problemText(t, cause),
    ),
  );
  // Each Cast session let go of, by Stop casting or the page's going, is finished with (D661).
  useEndsTheGuestCastLetGo(held);
  const start = (showsLog: boolean): void => {
    if (ways === undefined) {
      return;
    }
    runRequest(async () => {
      // The range the guest chose for a Chromecast of the name picked, handed with its grant (D598 §3).
      const soundRangeModeFor = (name: string) => castSoundRangeModeKept(name);
      const receiver = await openGuestReceiverBy(ways, { locator, showsLog, soundRangeModeFor });
      if (receiver === undefined) {
        return; // the guest picked no device
      }
      // Ended from Chrome's own Cast control, or by the device as the guest's part ends; refused for
      // its version, the device says so first (D675 §9).
      tellsOfVersionStop(receiver.channel);
      receiver.channel.onEnded(() => {
        setHeld((now) => (now === receiver ? undefined : now));
      });
      setHeld(receiver);
      setIsChoosing(false);
    });
  };
  return {
    isOffered: ways !== undefined,
    castingTo: held?.channel.receiverName,
    isChoosing,
    setIsChoosing,
    isBusy,
    problem,
    start,
    stop: () => {
      setHeld(undefined);
    },
    airPlayGrants,
  };
}

/**
 * The guest's Cast, on their page's panel: while no Chromecast takes their part, Cast, which opens a
 * pop-up at itself of the one choice, Chromecast (a quick choice from a list is a pop-up at its
 * opener, not a dialog: dialogs-spec, D538 §3), why a cast failed said under Cast once the pop-up
 * has closed for Chrome's picker; while one does, which it is and Stop casting. Chromecast waits
 * while the session is not connected, as the Cast menu's does while the live connection is down;
 * then AirPlay, where the guest's player offers it (Safari), as the Cast menu's last choice. Pressing
 * either closes the pop-up, focus back on Cast, as the film goes to it (popover.tsx).
 */
export function GuestsCastEntry(props: {
  readonly cast: GuestsCast;
  readonly snapshot: TogetherSnapshot | undefined;
}): JSX.Element | null {
  const { cast, snapshot } = props;
  const airPlayHere = useAirPlayHere();
  const isAirPlayOffered = cast.airPlayGrants !== undefined && airPlayHere !== undefined;
  // Open, the pop-up stays as the group's film changes, AirPlay offered again for the next one.
  if (!cast.isOffered && !isAirPlayOffered && !cast.isChoosing) {
    return null;
  }
  if (cast.castingTo !== undefined) {
    return <GuestsCastOn cast={cast} name={cast.castingTo} snapshot={snapshot} />;
  }
  return <GuestsCastOpener cast={cast} snapshot={snapshot} isAirPlayOffered={isAirPlayOffered} />;
}

/** Cast, which opens its pop-up of choices at itself, and under it why a cast failed. */
function GuestsCastOpener(props: {
  readonly cast: GuestsCast;
  readonly snapshot: TogetherSnapshot | undefined;
  readonly isAirPlayOffered: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { cast } = props;
  const openerRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={openerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={cast.isChoosing}
        onClick={() => {
          cast.setIsChoosing(!cast.isChoosing);
        }}
      >
        {t("cast.page")}
      </button>
      {cast.isChoosing ? <GuestsCastChoices {...props} openerRef={openerRef} /> : null}
      {cast.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: cast.problem }} />
      )}
    </>
  );
}

/**
 * Cast's pop-up at its opener: Chromecast where this page casts to one, then AirPlay where it is
 * offered; while the film plays on AirPlay, AirPlay alone, one cast at a time (D523 §7). Its name is
 * Cast's heading, "Cast to", as the signed-in Cast dialog's list's is.
 */
function GuestsCastChoices(props: {
  readonly cast: GuestsCast;
  readonly snapshot: TogetherSnapshot | undefined;
  readonly isAirPlayOffered: boolean;
  readonly openerRef: RefObject<HTMLButtonElement | null>;
}): JSX.Element {
  const { t } = useTranslation();
  const { cast } = props;
  const { navigation } = useServices();
  const isOnAirPlay = useIsOnAirPlay();
  const close = useCallback((): void => {
    cast.setIsChoosing(false);
  }, [cast]);
  // The press closes the pop-up, whose entry held for Back is then stepped off: Chrome on Android
  // cancels its picker at a step in the history, so the cast starts once the step is over (a Pixel,
  // 2026-11-30: the picker cancelled 56 ms after it was asked for, at every press).
  const castOnceClosed = (showsLog: boolean): void => {
    navigation.whenNoneHeld(() => {
      cast.start(showsLog);
    });
  };
  return (
    <Popover label={t("cast.heading")} openerRef={props.openerRef} isFromItsTop onClose={close}>
      <div className="cast-to">
        <BrowserCastEntry
          chromecast={
            cast.isOffered && !isOnAirPlay
              ? {
                  isStale: props.snapshot?.status !== "connected" || cast.isBusy,
                  onCast: castOnceClosed,
                }
              : undefined
          }
          airPlay={props.isAirPlayOffered ? { onPressed: close } : undefined}
        />
      </div>
    </Popover>
  );
}

/** Which Chromecast takes the guest's part, playing the group's film or waiting for one, and Stop. */
function GuestsCastOn(props: {
  readonly cast: GuestsCast;
  readonly name: string;
  readonly snapshot: TogetherSnapshot | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { name } = props;
  const isPlaying = (props.snapshot?.group?.fileId ?? 0) !== 0;
  return (
    <section className="cast-on" aria-label={t("cast.page")}>
      <p>{isPlaying ? t("cast.playingOn", { name }) : t("cast.castingTo", { name })}</p>
      <button type="button" onClick={props.cast.stop}>
        {t("cast.stop")}
      </button>
    </section>
  );
}
