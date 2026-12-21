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
import { forgetEndedHere } from "./together-storage.ts";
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
 * given, say why in place of the reason's own sentence (D675 §10). Ended by its host, as read when it
 * ended, the guest by link alone is told so first by the session's pop-up (board 38), Close alone in
 * it, over this page. A guest by link alone, signed in to nothing, has somewhere to go from it, the
 * server's sign-in (D774 §4); a signed-in guest has the shell's navigation around it.
 */
export function SessionOver(props: {
  readonly reason: TogetherEndReason;
  readonly words?: string | undefined;
  readonly ended?: EndedSession | undefined;
  readonly onAgain: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [isEndedShown, setIsEndedShown] = useState(true);
  return (
    <ViewerPage className="together-viewer" inShellClassName="together-viewer--in-shell">
      <output>{props.words ?? t(`together.over.${overReason(props.reason)}`)}</output>
      {props.ended === undefined || !isEndedShown ? null : (
        <SessionEndedDialog
          ended={props.ended}
          isSignedIn={false}
          onClose={() => {
            setIsEndedShown(false);
          }}
        />
      )}

      {props.reason === "uploadFull" ? (
        <button type="button" onClick={props.onAgain}>
          {t("together.over.joinAgain")}
        </button>
      ) : (
        <ToTheSignIn />
      )}
    </ViewerPage>
  );
}

/**
 * The way on from a guest by link's ended session, signed in to nothing: the server's sign-in, in
 * place, the session no longer noted as ended here, so a reload shows the sign-in and what fails
 * there is said (D774 §4). None for a signed-in guest, whose shell is around the page.
 */
function ToTheSignIn(): JSX.Element | null {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const token = useToken();
  if (token !== undefined) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => {
        forgetEndedHere(tabStorage());
        navigation.replace({ screen: "home" });
      }}
    >
      {t("together.over.toSignIn")}
    </button>
  );
}
