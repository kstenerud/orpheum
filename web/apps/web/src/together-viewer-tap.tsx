// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useToldContinueAsked } from "./together-tap.ts";

/**
 * The page of a guest back in their session who has not tapped it since it opened, as after a
 * reload: who invited them and Tap to continue, whose tap is the one that lets the film and the
 * voices play with sound (the owner, 2026-10-13: "put an opaque overlay on top of it that just says
 * 'You've been invited by X to watch together. Tap to continue'"), and nothing of the session
 * until then: "as if it really were a separate page". A guest who joined has tapped Join, and never
 * sees it.
 */
export function TapToContinue(props: {
  readonly roster: readonly RosterMember[];
  /** The session's connection once connected, by which the page says how it came to be shown. */
  readonly connection: Pick<TogetherConnection, "note"> | undefined;
  readonly hasJoinedHere: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const host = props.roster.find((member) => member.isHost)?.name;
  useToldContinueAsked(props.connection, props.hasJoinedHere);
  return (
    <ViewerPage className="together-viewer__continue">
      <p>
        {host === undefined ? t("together.invitedBySomeone") : t("together.invitedBy", { host })}
      </p>
      {/* Its tap is the page's (useKeptVideo, playWaitingAtTaps): the button only asks for one. */}
      <button type="button">{t("together.tapToContinue")}</button>
    </ViewerPage>
  );
}

/**
 * A Watch Together guest's page, a screen in the shell under its banner and the bar, a guest by link's
 * as a signed-in guest's (D372 §9, D816), in the shell's one main landmark.
 */
export function ViewerPage(props: {
  readonly className: string;
  readonly children: ReactNode;
}): JSX.Element {
  return <div className={props.className}>{props.children}</div>;
}
