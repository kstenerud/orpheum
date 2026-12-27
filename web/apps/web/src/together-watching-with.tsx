// SPDX-License-Identifier: MPL-2.0

import { useSessionVoice } from "./session-voice.ts";
import "./watch-together.css";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { useCallback, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useLinkGuest } from "./play-guest.ts";
import { problemText } from "./problem.ts";
import { useToken } from "./services.ts";
import { useOverWhenEnded } from "./together-group-plays.ts";
import { GuestsSessionPanel } from "./together-guest-panel.tsx";
import { LeaveButton } from "./together-leave.tsx";
import { useMembership } from "./together-membership.ts";
import { OwnSessionControls } from "./together-host-elsewhere.tsx";
import { useCastsBackOnTakeBack } from "./together-cast-back-press.ts";
import { CastAgainOffer } from "./together-cast-back-offer.tsx";
import { useMoveHere, useHostedElsewhereHere } from "./together-mine.ts";
import { useSessionState, type HostedElsewhere } from "./session-store.ts";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";
import { useTogether } from "./use-together.ts";
import { StatusNote } from "./status-note.tsx";
import { TalkingFaceSwitch } from "./talking-face-switch.tsx";

/**
 * Who watches with this person, the session sheet's Watching with (session-sheet.tsx), the one place
 * Watch Together is worked from (D752 §4): for a guest, signed in or by link, their session and Leave; for a host
 * whose session is on another of their devices, the controls as with none, whose Invite someone asks
 * Host from here first (D867 §14, together-host-elsewhere.tsx), or, where it moved away from this
 * device, where it is and Take back (D867 §13); for one who may host, starting a session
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
  // The host's other device looks as it would with no session (D867 §14); where the session moved
  // away from it, it says so, with Take back.
  const takenFrom = elsewhere?.isTakenFrom === true ? elsewhere : undefined;
  // Here, not in Take back's own part, which goes as the session comes back, a picker still open.
  const castsBack = useCastsBackOnTakeBack(props.onClose);
  return (
    <section className="watch-together">
      {isGuest ? <GuestsSession membership={viewing} onEnded={props.onClose} /> : null}
      {takenFrom === undefined ? null : <TakeBack elsewhere={takenFrom} onTakeBack={castsBack} />}
      <CastAgainOffer onPicked={props.onClose} />
      {isGuest || takenFrom !== undefined ? null : (
        <OwnSessionControls
          elsewhere={elsewhere}
          onEnded={props.onClose}
          onInvite={props.onInvite}
        />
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
 * The session the person hosts, moved away from this device to another of theirs, in Watching with:
 * where it is ("Now hosting on ‹device›"), and Take back, which asks nothing and makes this tab its
 * host's one device again, the other told it moved and staying (D442 §2, D740 §4, D867 §13). Starting
 * another is not offered: it would end this one (D372 §8). Take back brings back, within its press,
 * the cast the move away ended here (together-cast-back.ts, D867 §14). A signed-in guest's part on
 * another device is the seat's, which a screen of its own offers (together-seat.tsx).
 */
function TakeBack(props: {
  readonly elsewhere: HostedElsewhere;
  /** Told, within Take back's press, to bring back the cast the move away ended. */
  readonly onTakeBack: (sessionId: number) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const moveHere = useMoveHere(props.elsewhere);
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const { deviceName, sessionId } = props.elsewhere;
  return (
    <>
      <p>
        {deviceName === undefined
          ? t("watchTogether.onElsewhere")
          : t("watchTogether.onElsewhereNamed", { device: deviceName })}
      </p>
      <button
        type="button"
        className="watch-together__start"
        disabled={isBusy}
        onClick={() => {
          props.onTakeBack(sessionId);
          runRequest(async (idempotencyKey) => {
            await moveHere(idempotencyKey);
          });
        }}
      >
        {t("watchTogether.takeBack")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}
