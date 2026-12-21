// SPDX-License-Identifier: MPL-2.0

import "./watch-together.css";

import { useState, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { BusyGroup } from "./busy-group.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { useBackgroundChangesPoller } from "./polling.ts";
import { ApiProblem, fieldProblemText } from "./problem.ts";
import { useServices, useToken } from "./services.ts";
import { Loaded } from "./loaded.tsx";
import { useFocusBackOnInvite } from "./together-invite-focus.ts";
import { useMembership } from "./together-membership.ts";
import { hostingWords, useInviting } from "./together-inviting.ts";
import { IssuedLink } from "./together-link.tsx";
import type { Issued } from "./together-inviting.ts";
import { HostsSessionPanel, MakeLinkInline } from "./together-people.tsx";
import { useSessionState } from "./session-store.ts";
import { useHostRequests } from "./together-hosting.ts";
import { noteEndingHere, useHostsSessionOver } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { HostVoiceControls, useHostVoice } from "./together-voice.tsx";
import { useRequest } from "./use-request.ts";
import { useTogether } from "./use-together.ts";
import { VoicesBalanceSlider } from "./voices-balance-slider.tsx";
import {
  useClosedOnJoining,
  useHostedDetailsRead,
  useHostedSessionOver,
  type SessionDetails,
} from "./hosted-details.ts";
import { TogetherDebug } from "./together-debug.tsx";
import { TogetherPlays } from "./together-plays.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * What the host does with their session, in Watch Together's dialog (together-dialog.tsx, D384 §2):
 * start one, or have back the one this tab started, and run it. Opening it over the film stops
 * nothing (D364 §15). Ending the session here is told onEnded once it is forgotten: the dialog
 * closes then, its work done (D385's Also).
 */
export function WatchTogetherControls(props: {
  readonly onEnded: () => void;
  /** Opens the invite, which starts a session as it makes the first link (together-invite.tsx). */
  readonly onInvite: () => void;
  /**
   * Where the session's panel is moved, under what plays, in the dialog over the film: it holds Talk
   * and the volumes, which these then leave to it (D433 §2); nothing from the tray.
   */
  readonly panelPlace?: ReactNode;
  /**
   * Whether what plays leads the session's controls, its film's name, the way back to it and Stop
   * casting (TogetherPlays): not in the session sheet, whose Playing on holds the cast and whose bar
   * holds the film (R10, R20, R21, R23).
   */
  readonly showsWhatPlays?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  // Started here, or had back from the server on another of the host's devices (D267 §2).
  const membership = useMembership(tabStorage, "host");
  // A session the server says is over is forgotten, so nothing asks for it again; the screen says
  // it is over until a new one starts (staging, 2026-10-28: a page asked every 5 s for one gone).
  const [isOver, setIsOver] = useState(false);
  const over = useHostsSessionOver();
  return (
    <>
      {membership === undefined ? (
        <>
          {isOver ? <output>{t("watchTogether.over")}</output> : null}
          <StartSession onInvite={props.onInvite} />
        </>
      ) : (
        <HostedSession
          key={membership.sessionId}
          membership={membership}
          panelPlace={props.panelPlace}
          showsWhatPlays={props.showsWhatPlays ?? true}
          onOver={() => {
            setIsOver(true);
            over(membership.sessionId, "gone");
          }}
          onEnded={() => {
            over(membership.sessionId, "hostEnded");
            props.onEnded();
          }}
        />
      )}
    </>
  );
}

/**
 * With no session on: what Watch Together does, and Invite someone, whose Make link starts the
 * session (D740's slice 5). Shown where the invite did not open at once: a session just over.
 */
function StartSession(props: { readonly onInvite: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { canFollowAGroup } = useServices();
  if (!canFollowAGroup()) {
    // The host's player is a member's too (D250 §2), and must keep in step (D250 §7).
    return (
      <p className="needs-fixing">
        <output>{t("watchTogether.cannotHost")}</output>
      </p>
    );
  }
  return (
    <>
      <p>{t("watchTogether.explain")}</p>
      <button type="button" className="watch-together__start" onClick={props.onInvite}>
        {t("watchTogether.makeLinkHeading")}
      </button>
    </>
  );
}

/**
 * The session this tab hosts, read again as people join; over, as the server says when it is asked,
 * it is given up (onOver), and asked for no more.
 */
function HostedSession(props: {
  readonly membership: Membership;
  readonly panelPlace: ReactNode;
  readonly showsWhatPlays: boolean; // as WatchTogetherControls's
  readonly onOver: () => void;
  readonly onEnded: () => void;
}): JSX.Element | null {
  const { sessionId } = props.membership;
  // The tab's last answer shows at once; the one POST /together handed stands for the first read.
  const [details, reload] = useHostedDetailsRead(sessionId, {
    poller: useBackgroundChangesPoller(),
  });
  const isOver = useHostedSessionOver(details, props.onOver);
  if (isOver) {
    return null; // forgotten at once, and the screen offers a new one
  }
  return (
    <Loaded
      resource={details}
      render={(value) => (
        <SessionView
          membership={props.membership}
          panelPlace={props.panelPlace}
          showsWhatPlays={props.showsWhatPlays}
          details={value}
          onChanged={reload}
          onEnded={props.onEnded}
        />
      )}
    />
  );
}

/** Whether someone has joined by the link whose secret is secret. */
function isUsed(details: SessionDetails, secret: string): boolean {
  return (details.links ?? []).some(
    (link) => link.secret === secret && link.usedByMemberId !== undefined,
  );
}

/** Whether someone has joined by the link dialog shows, unused as it was shown (useClosedOnJoining). */
function isJoinedBy(dialog: SessionDialog, details: SessionDetails): boolean {
  return dialog?.kind === "issued" && !dialog.wasUsed && isUsed(details, dialog.secret);
}

/** What stands in the place of the session's controls: inviting, or a link to pass on (D752 §4). */
type SessionDialog =
  | { readonly kind: "makeLink" }
  | ({ readonly kind: "issued"; readonly wasUsed: boolean } & Issued)
  | undefined;

/** Ending the session, apart from the people above it, so it is never pressed for theirs. */
function EndSession(props: {
  readonly sessionId: number;
  readonly run: (request: (idempotencyKey: string) => Promise<void>) => void;
  readonly onEnded: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { end } = useHostRequests();
  const id = props.sessionId;
  return (
    <ConfirmButton
      label={t("watchTogether.end")}
      question={t("watchTogether.endQuestion")}
      consequence={t("watchTogether.endConsequence")}
      confirmLabel={t("watchTogether.endConfirm")}
      onConfirm={() => {
        props.run(async () => {
          noteEndingHere(id, true);
          try {
            await end(id);
          } catch (cause) {
            // A session the server no longer has is ended, as when the answer to an end that
            // ended it was lost and this is its second try (principles §28): as Leave takes it.
            if (!(cause instanceof ApiProblem && cause.code === "notFound")) {
              noteEndingHere(id, false);
              throw cause;
            }
          }
          props.onEnded();
        });
      }}
    />
  );
}

/**
 * The invite drawn in the place of the session's controls (D752 §4): making a link, or a link to pass
 * on, their Cancel and Done bringing the controls back.
 */
function SessionInviteInline(props: {
  readonly dialog: NonNullable<SessionDialog>;
  readonly onChanged: () => void;
  readonly onIssued: (issued: Issued) => void;
  readonly onInvite: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { dialog } = props;
  if (dialog.kind === "issued") {
    return <IssuedLink issued={dialog} onInviteAnother={props.onInvite} onDone={props.onClose} />;
  }
  return <SessionInvite {...props} />;
}

/** Invite someone into the session on, its link then to pass on (onIssued). */
function SessionInvite(props: {
  readonly onChanged: () => void;
  readonly onIssued: (issued: Issued) => void;
  readonly onClose: () => void;
}): JSX.Element {
  const inviting = useInviting((issued) => {
    props.onIssued(issued);
    props.onChanged();
  });
  return <MakeLinkInline {...inviting} onMake={inviting.make} onCancel={props.onClose} />;
}

/** The session page's own connection to its session, a panel: it plays nothing (TogetherPlays). */
function usePanelConnection(membership: Membership): ReturnType<typeof useTogether> {
  const token = useToken();
  return useTogether({ credential: membership.credential, sessionToken: token, role: "panel" });
}

/**
 * Talk, then the Voices ↔ Film slider in the film's volume's place, for the host (D281 §4, D768 §1);
 * each person's own volume is in their ⋮ (D768 §4).
 */
function HostSound(): JSX.Element {
  return (
    <>
      <HostVoiceControls />
      <VoicesBalanceSlider />
    </>
  );
}

/**
 * What stands in the place of the host's session's controls, the invite or a link to pass on, gone as
 * the link's person joins (useClosedOnJoining).
 */
function useSessionDialog(details: SessionDetails): {
  readonly dialog: SessionDialog;
  readonly invite: () => void;
  readonly showIssued: (issued: Issued) => void;
  readonly close: () => void;
  /** The controls, given back the focus as what stood in their place goes. */
  readonly controlsRef: RefObject<HTMLDivElement | null>;
} {
  const [dialog, setDialog] = useState<SessionDialog>(undefined);
  useClosedOnJoining(isJoinedBy(dialog, details), setDialog);
  const controlsRef = useFocusBackOnInvite(dialog !== undefined);
  return {
    dialog,
    controlsRef,
    invite: () => {
      setDialog({ kind: "makeLink" });
    },
    showIssued: (issued) => {
      setDialog({ kind: "issued", ...issued, wasUsed: isUsed(details, issued.secret) });
    },
    close: () => {
      setDialog(undefined);
    },
  };
}

/**
 * A session as its host runs it, in Watch Together's dialog (D281 §5, D364 §15, D384 §2): what plays,
 * the way back to it (no Stop for everyone, which is pause: R25), voice and the Voices ↔ Film slider
 * (D768 §1), the people with a dialog each, their voice's volume in it (D768 §4), Invite, drawn in
 * their place until done, and ending it.
 */
function SessionView(props: {
  readonly membership: Membership;
  readonly panelPlace: ReactNode; // as WatchTogetherControls's
  readonly showsWhatPlays: boolean; // as WatchTogetherControls's
  readonly details: SessionDetails;
  readonly onChanged: () => void;
  readonly onEnded: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const session = usePanelConnection(props.membership);
  const people = useSessionState(props.membership.credential);
  const voice = useHostVoice();
  const { dialog, invite, showIssued, close, controlsRef } = useSessionDialog(props.details);
  const { isBusy, problem, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, hostingWords(t)),
  );
  if (dialog !== undefined) {
    return (
      <div className="watch-together__controls" ref={controlsRef}>
        <SessionInviteInline
          dialog={dialog}
          onChanged={props.onChanged}
          onIssued={showIssued}
          onInvite={invite}
          onClose={close}
        />
      </div>
    );
  }
  return (
    <div className="watch-together__controls" ref={controlsRef}>
      <BusyGroup isBusy={isBusy}>
        <HostsSessionPanel
          layout={props.panelPlace === undefined ? "page" : "player"}
          lead={leadOf(props, session)}
          details={props.details}
          roster={session.snapshot?.roster}
          session={people}
          voice={voice}
          run={runRequest}
          onChanged={props.onChanged}
          onIssued={showIssued}
          onInvite={invite}
          sound={props.panelPlace ?? <HostSound />}
          end={
            <EndSession
              sessionId={props.details.sessionId}
              run={runRequest}
              onEnded={props.onEnded}
            />
          }
        >
          {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
        </HostsSessionPanel>
      </BusyGroup>
      <TogetherDebug snapshot={session.snapshot} />
    </div>
  );
}

/** What leads the host's panel: what plays (TogetherPlays) where it shows that, else nothing. */
function leadOf(
  props: {
    readonly showsWhatPlays: boolean;
    readonly details: SessionDetails;
    readonly onChanged: () => void;
  },
  session: ReturnType<typeof useTogether>,
): JSX.Element | undefined {
  return props.showsWhatPlays ? (
    <TogetherPlays session={session} details={props.details} onChanged={props.onChanged} />
  ) : undefined;
}
