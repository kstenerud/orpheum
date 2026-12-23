// SPDX-License-Identifier: MPL-2.0

import "./cast-words.ts";

import { useMemo, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { AirPlayGrants } from "./airplay-types.ts";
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
import { LinkGuestsCastContext } from "./play-guest.ts";
import { problemText } from "./problem.ts";
import { castSoundRangeModeKept } from "./together-sound.ts";
import type { Membership } from "./together-storage.ts";
import { useHeldGuestSession } from "./together-voice-hold.ts";
import { useRequest } from "./use-request.ts";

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
 * It is started and stopped from the session sheet's Playing on (cast-dialog.tsx), the one place a
 * cast is (D752 §4).
 *
 * In Safari, Playing on offers AirPlay after it, as the Cast menu does (AirPlayEntry), for the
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
    });
  };
  return {
    isOffered: ways !== undefined,
    castingTo: held?.channel.receiverName,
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
 * A guest by link's cast, held around their page and the bar beside it (play-join.tsx's GuestsWayIn),
 * so the stage that says the film plays on a Chromecast (play-group.tsx) and the sheet's Playing on,
 * which starts and stops it, read the one cast, with the session it is cast in (LinkGuestsCast).
 */
export function LinkGuestsCastHolder(props: {
  readonly membership: Membership;
  readonly children: ReactNode;
}): JSX.Element {
  const cast = useGuestsCast(props.membership, true);
  const snapshot = useHeldGuestSession(props.membership)?.snapshot;
  const held = useMemo(() => ({ cast, snapshot }), [cast, snapshot]);
  return <LinkGuestsCastContext value={held}>{props.children}</LinkGuestsCastContext>;
}
