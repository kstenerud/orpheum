// SPDX-License-Identifier: MPL-2.0

import { overReason, type TogetherEndReason } from "@orpheum/sdk/together";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { problemText } from "./problem.ts";
import { useServices, useToken } from "./services.ts";
import { SessionEndedDialog } from "./together-ended-code.tsx";
import type { EndedSession } from "./together-ended-session.ts";
import { NoLink } from "./together-join.tsx";
import type { SessionsAsked } from "./together-session-end.ts";
import { deadEndOf } from "./together-joining.ts";
import { endedHereSite, forgetEndedHere } from "./together-storage.ts";
import { ViewerPage } from "./together-viewer-tap.tsx";
import { StatusNote } from "./status-note.tsx";

// A Watch Together viewer's page when it is in no session: no link and no session to be in, and
// the session over.

/**
 * No link in the address and no session here: signed in, the server is asked for their session
 * first, and without one they are taken home (useGoneFromUnder); else there is nothing to join.
 */
export function NoSessionHere(props: {
  readonly isSignedIn: boolean;
  readonly asked: SessionsAsked | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { asked } = props;
  if (!props.isSignedIn) {
    return <NoLink />;
  }
  if (asked === undefined) {
    return <StatusNote told={{ kind: "loading", text: t("common.loading") }} />;
  }
  return (
    <>
      <StatusNote told={{ kind: "problem", text: problemText(t, asked.failure) }} />
      <button type="button" onClick={asked.askAgain}>
        {t("together.askAgain")}
      </button>
    </>
  );
}

/**
 * Why the session is over for this viewer, and that the page has nothing more to show; or, sent away
 * because the host's connection could not carry everyone, a way back in (D286 §5). Words, where
 * given, say why in place of the reason's own sentence (D675 §10). A guest by link alone, signed in
 * to nothing, is told it in the session's pop-up over this page (SessionEndedDialog): their host
 * ending it, as read when it ended (board 38), else why; its OK goes where every dead end goes
 * (deadEndOf): the site their join named, noted as the session ended (D781, amending D780 §6), else
 * deadEndsDestination, the session no longer noted as ended here (D778 §4, amending D774 §4's
 * sign-in). A signed-in guest has the shell's navigation around it, and goes home from it.
 */
export function SessionOver(props: {
  readonly reason: TogetherEndReason;
  readonly words?: string | undefined;
  readonly ended?: EndedSession | undefined;
  readonly onAgain: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const token = useToken();
  const [isEndedShown, setIsEndedShown] = useState(true);
  const told = props.words ?? t(`together.over.${overReason(props.reason)}`);
  const isSentAway = props.reason === "uploadFull";
  const isLinkGuest = token === undefined;
  const isDialogShown = isEndedShown && !isSentAway && (isLinkGuest || props.ended !== undefined);
  // A guest by link's one way on: closed by Escape, Back or a press outside, the pop-up goes on as
  // its OK does, since the page under it has nowhere to go (D778 §4).
  const goOn = (): void => {
    const website = endedHereSite(tabStorage());
    forgetEndedHere(tabStorage());
    navigation.leave(deadEndOf(website));
  };
  return (
    <ViewerPage className="together-viewer" inShellClassName="together-viewer--in-shell">
      <output>{told}</output>
      {isDialogShown ? (
        <SessionEndedDialog
          ended={props.ended}
          told={told}
          isSignedIn={false}
          onClose={
            isLinkGuest
              ? goOn
              : () => {
                  setIsEndedShown(false);
                }
          }
          onOk={isLinkGuest ? goOn : undefined}
        />
      ) : null}
      {isSentAway ? (
        <button type="button" onClick={props.onAgain}>
          {t("together.over.joinAgain")}
        </button>
      ) : null}
    </ViewerPage>
  );
}
