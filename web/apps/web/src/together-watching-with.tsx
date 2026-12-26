// SPDX-License-Identifier: MPL-2.0

import { useSessionVoice } from "./session-voice.ts";
import "./watch-together.css";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { useCallback, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { useLinkGuest } from "./play-guest.ts";
import { problemText } from "./problem.ts";
import { useToken } from "./services.ts";
import { useOverWhenEnded } from "./together-group-plays.ts";
import { GuestsSessionPanel } from "./together-guest-panel.tsx";
import { LeaveButton } from "./together-leave.tsx";
import { useMembership } from "./together-membership.ts";
import { useMoveHere, useHostedElsewhereHere } from "./together-mine.ts";
import { useSessionState, type HostedElsewhere } from "./session-store.ts";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";
import { useTogether } from "./use-together.ts";
import { WatchTogetherControls } from "./watch-together.tsx";
import { StatusNote } from "./status-note.tsx";
import { TalkingFaceSwitch } from "./talking-face-switch.tsx";

/**
 * Who watches with this person, the session sheet's Watching with (session-sheet.tsx), the one place
 * Watch Together is worked from (D752 §4): for a guest, signed in or by link, their session and Leave; for a host
 * whose session is on another of their devices, where it is, and Host from here (D442 §2, D740 §4),
 * which a device receiving its cast never offers (D446 §4); for one who may host, starting a session
 * and running it, voice and the volumes, the people and Invite, and ending it (watch-together.tsx),
 * which onClose is told (D385's Also); in a session, the switch for who talks over the film (D798).
 * What plays, and the way back to its film, is the sheet's
 * Playing on.
 */
export function WatchingWith(props: {
  readonly onClose: () => void;
  readonly onInvite: () => void;
}): JSX.Element {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const viewing = useMembership(browserStorage, "viewer");
  const isGuest = viewing !== undefined && !isHosting;
  const elsewhere = useHostedElsewhereHere();
  const isElsewhere = elsewhere !== undefined;
  return (
    <section className="watch-together">
      {isGuest ? <GuestsSession membership={viewing} onEnded={props.onClose} /> : null}
      {elsewhere === undefined ? null : <OnElsewhere elsewhere={elsewhere} />}
      {isGuest || isElsewhere ? null : (
        <WatchTogetherControls onEnded={props.onClose} onInvite={props.onInvite} />
      )}
      <TalkingFaceSwitch />
    </section>
  );
}

/**
 * A guest's session, in Watching with, signed in or by link (useLinkGuest): the way back to the group's film, whose Play page
 * is theirs in the session (voice, their volume and Leave under it), or that nothing plays yet, with
 * Leave beside it, the viewer page's own, so a device whose Play page is out of reach (as under
 * Android's own full screen) still leaves (the owner's 11-20 finding 2, 2026-11-07); left, the
 * session ends here as any end does. Read by a panel of the session while the sheet is open, which
 * plays nothing. A session the server no longer has (lost with a restart, or ended unseen) ends here
 * as any end does: the membership forgotten, the page home and told so, the sheet closed (the owner's
 * S23, staging, 2026-10-30: the sign stayed blue and the dialog said "Loading…" for good).
 */
function GuestsSession(props: {
  readonly membership: Membership;
  readonly onEnded: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { snapshot } = useTogether({
    credential: props.membership.credential,
    sessionToken: useToken(),
    role: "panel",
  });
  const { over } = useSessionEnd(true, undefined);
  // A guest by link, signed in to nothing, has no home to be taken to: their session ends as their
  // page around ends it, which says why there (useHeldLinkGuest).
  const endHere = useLinkGuest()?.onOver ?? over.end;
  const { onEnded } = props;
  const ends = useCallback(
    (reason: TogetherEndReason) => {
      onEnded();
      endHere(reason);
    },
    [onEnded, endHere],
  );
  useOverWhenEnded(snapshot, ends, "gone");
  const session = useSessionState(props.membership.credential);
  const voice = useSessionVoice();
  if (snapshot?.status !== "connected") {
    return <StatusNote told={{ kind: "loading", text: t("common.loading") }} />;
  }
  const fileId = snapshot.group?.fileId ?? 0;
  const leave = <LeaveButton membership={props.membership} onLeft={ends} />;
  return <GuestsSessionPanel session={session} fileId={fileId} voice={voice} leave={leave} />;
}

/**
 * The session the person hosts on another of their devices, in Watching with: that it is
 * on, there ("Now hosting on ‹device›"), and Host from here, which makes this tab its host's one
 * device, the other told it moved and staying (D442 §2, D740 §4). Starting another is not offered: it
 * would end this one (D372 §8). A part they have as a guest on another device is said and moved here
 * the same way, in a guest's words, Move it here (D555, the owner's point 3). Where the move ends
 * casts, the press asks first, naming them (D867 §7); on the device it moved away from, the press
 * is Take back, and asks nothing (D867 §13).
 */
function OnElsewhere(props: { readonly elsewhere: HostedElsewhere }): JSX.Element {
  const { t } = useTranslation();
  const moveHere = useMoveHere(props.elsewhere);
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const [isAsking, setIsAsking] = useState(false);
  const { deviceName, isGuest = false, castsEnding = [], isTakenFrom = false } = props.elsewhere;
  const move = (): void => {
    runRequest(async (idempotencyKey) => {
      await moveHere(idempotencyKey);
    });
  };
  return (
    <>
      <p>
        {deviceName === undefined
          ? t(isGuest ? "watchTogether.joinedElsewhere" : "watchTogether.onElsewhere")
          : t(isGuest ? "watchTogether.joinedElsewhereNamed" : "watchTogether.onElsewhereNamed", {
              device: deviceName,
            })}
      </p>
      <button
        type="button"
        className="watch-together__start"
        disabled={isBusy}
        onClick={() => {
          if (castsEnding.length === 0 || isTakenFrom) {
            move();
          } else {
            setIsAsking(true);
          }
        }}
      >
        {t(pressWords(isGuest, isTakenFrom))}
      </button>
      {isAsking ? (
        <ConfirmDialog
          {...castsEndingWords(t, deviceName, castsEnding)}
          confirmLabel={t(pressWords(isGuest, false))}
          isHarmless
          onConfirm={move}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/** What the press that moves a part here says: Take back where it moved away from here (D867 §13). */
function pressWords(isGuest: boolean, isTakenFrom: boolean): string {
  if (isTakenFrom) {
    return "watchTogether.takeBack";
  }
  return isGuest ? "watchTogether.moveHere" : "watchTogether.hostHere";
}

/**
 * Host from here's question where the move ends casts: each cast that cannot follow named, and an
 * AirPlay cast, the browser's own and unseen by the server, said in general (D867 §7).
 */
function castsEndingWords(
  t: TFunction,
  deviceName: string | undefined,
  castsEnding: readonly string[],
): {
  question: string;
  consequence: string;
  lines: { text: string; isLoud: boolean }[];
} {
  return {
    question: t("watchTogether.hostHereQuestion"),
    consequence:
      deviceName === undefined
        ? t("watchTogether.hostHereConsequenceUnnamed")
        : t("watchTogether.hostHereConsequence", { device: deviceName }),
    lines: [
      ...castsEnding.map((receiver) => ({
        text: t("watchTogether.castEnds", { receiver }),
        isLoud: false,
      })),
      { text: t("watchTogether.airPlayEnds"), isLoud: false },
    ],
  };
}
