// SPDX-License-Identifier: MPL-2.0

import { useSessionVoice } from "./session-voice.ts";
import "./watch-together.css";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { useCallback, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { problemText } from "./problem.ts";
import { useToken } from "./services.ts";
import { useOverWhenEnded } from "./together-group-plays.ts";
import { InviteInline } from "./together-invite.tsx";
import { useInviteShown } from "./together-inviting.ts";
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

/**
 * Watch Together's dialog, which a title's Watch together, the bar's Session and the sign over
 * a film open over whatever page is shown and which never moves it (D384 §2, D722 §6; the owner: "Watch together keeps track of the shared video being played
 * and offers a way to get back to it, but ultimately there is one playback page that everything goes
 * through"): for one who may host, starting a session and running it, what plays with the way back
 * to its film's Play page (no Stop for everyone: R25), voice and the volumes, the people and Invite, and
 * ending it (watch-together.tsx), which closes the dialog, nothing opening it again (D385's Also); for
 * a signed-in guest, the way back to the group's film and Leave; for a host whose session is on another of
 * their devices, where it is, and Host from here (D442 §2, D740 §4), which a device receiving its cast never
 * offers (D446 §4). The sign over the playing film opens the
 * same dialog, the session's panel moved in under its controls (D433).
 */
export function TogetherDialog(props: {
  readonly onClose: () => void;
  /**
   * Where the session's panel is moved, under what plays, when the sign over the playing film
   * opens the dialog (D433 §2, together-over-the-film.tsx); nothing from a title's page or the card. With it, the panel
   * holds Talk and the volumes, which the host's controls then leave to it, and the guest's Leave; a
   * guest, at the group's film already, is offered no way back to it.
   */
  readonly panelPlace?: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const inviteShown = useTogetherInvite(props.panelPlace !== undefined);
  // The invite is the dialog's body, with its own Cancel and Done, which close it (together-invite.tsx).
  return (
    <ModalDialog
      label={t("watchTogether.heading")}
      heading={t("watchTogether.heading")}
      onClose={props.onClose}
      footer={inviteShown.isShown ? undefined : <DialogClose onClose={props.onClose} />}
    >
      {inviteShown.isShown ? (
        <InviteInline onMaking={inviteShown.show} onDone={props.onClose} />
      ) : (
        <WatchingWith
          onClose={props.onClose}
          onInvite={inviteShown.show}
          panelPlace={props.panelPlace}
        />
      )}
    </ModalDialog>
  );
}

/**
 * Whether the invite stands in the place of what opened it, and the way to show it: at once where
 * nothing is on and what opened it opens on the invite (isOpenedOnTheInvite), else as Invite is
 * pressed (together-inviting.ts).
 */
export function useTogetherInvite(hasPanel: boolean): ReturnType<typeof useInviteShown> {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isGuest = useMembership(browserStorage, "viewer") !== undefined && !isHosting;
  const isElsewhere = useHostedElsewhereHere() !== undefined;
  return useInviteShown({ isHosting, isGuest, isElsewhere, hasPanel });
}

/**
 * Who watches with this person, Watch Together's dialog's body and the session sheet's Watching with
 * (session-sheet.tsx) alike: a guest's session, a session hosted on another device, or the host's
 * controls, the people and Invite; given panelPlace, the session's panel among them.
 */
export function WatchingWith(props: {
  readonly onClose: () => void;
  readonly onInvite: () => void;
  readonly panelPlace?: ReactNode;
  /** As WatchTogetherControls's: false in the session sheet, which says what plays elsewhere. */
  readonly showsWhatPlays?: boolean;
}): JSX.Element {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const viewing = useMembership(browserStorage, "viewer");
  const hasPanel = props.panelPlace !== undefined;
  const isGuest = viewing !== undefined && !isHosting;
  const elsewhere = useHostedElsewhereHere();
  const isElsewhere = elsewhere !== undefined;
  return (
    <section className="watch-together">
      {isGuest && !hasPanel ? <GuestsSession membership={viewing} onEnded={props.onClose} /> : null}
      {elsewhere === undefined ? null : <OnElsewhere elsewhere={elsewhere} />}
      {isGuest || isElsewhere ? null : (
        <WatchTogetherControls
          onEnded={props.onClose}
          onInvite={props.onInvite}
          panelPlace={isHosting ? props.panelPlace : undefined}
          showsWhatPlays={props.showsWhatPlays ?? true}
        />
      )}
      {/* The host's panel stands under what plays, among the controls; any other at the foot. */}
      {isHosting ? null : props.panelPlace}
    </section>
  );
}

/**
 * A signed-in guest's session, in Watch Together's dialog: the way back to the group's film, whose
 * Play page is theirs in the session (voice, their volume and Leave under it), or that nothing plays
 * yet, with Leave beside it, the viewer page's own, so a device whose Play page is out of reach (as
 * under Android's own full screen) still leaves (the owner's 11-20 finding 2, 2026-11-07); left, the
 * session ends here as any end does. Read by a panel of the session while the dialog is open, which plays nothing. A session the
 * server no longer has (lost with a restart, or ended unseen) ends here as any end does: the
 * membership forgotten, the page home and told so, the dialog closed (the owner's S23, staging,
 * 2026-10-30: the sign stayed blue and the dialog said "Loading…" for good).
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
  const { onEnded } = props;
  const ends = useCallback(
    (reason: TogetherEndReason) => {
      onEnded();
      over.end(reason);
    },
    [onEnded, over],
  );
  useOverWhenEnded(snapshot, ends, "gone");
  const session = useSessionState(props.membership.credential);
  const voice = useSessionVoice();
  if (snapshot?.status !== "connected") {
    return <StatusNote told={{ kind: "loading", text: t("common.loading") }} />;
  }
  const fileId = snapshot.group?.fileId ?? 0;
  const leave = (
    <LeaveButton
      membership={props.membership}
      onLeft={(reason) => {
        onEnded();
        over.end(reason);
      }}
    />
  );
  return <GuestsSessionPanel session={session} fileId={fileId} voice={voice} leave={leave} />;
}

/**
 * The session the person hosts on another of their devices, in Watch Together's dialog: that it is
 * on, there ("Now hosting on ‹device›"), and Host from here, which makes this tab its host's one
 * device, the other told it moved and staying (D442 §2, D740 §4). Starting another is not offered: it
 * would end this one (D372 §8). A part they have as a guest on another device is said and moved here
 * the same way, in a guest's words, Move it here (D555, the owner's point 3).
 */
function OnElsewhere(props: { readonly elsewhere: HostedElsewhere }): JSX.Element {
  const { t } = useTranslation();
  const moveHere = useMoveHere(props.elsewhere);
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const { deviceName, isGuest = false } = props.elsewhere;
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
          runRequest(async (idempotencyKey) => {
            await moveHere(idempotencyKey);
          });
        }}
      >
        {t(isGuest ? "watchTogether.moveHere" : "watchTogether.hostHere")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}
