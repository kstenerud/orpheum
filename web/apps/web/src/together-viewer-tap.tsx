// SPDX-License-Identifier: MPL-2.0

import type { RosterMember } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { use, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { InShellContext } from "./app-shell.tsx";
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
    <ViewerPage
      className="together-viewer__continue"
      inShellClassName="together-viewer__continue--in-shell"
    >
      <p>
        {host === undefined ? t("together.invitedBySomeone") : t("together.invitedBy", { host })}
      </p>
      {/* Its tap is the page's (useKeptVideo, playWaitingAtTaps): the button only asks for one. */}
      <button type="button">{t("together.tapToContinue")}</button>
    </ViewerPage>
  );
}

/**
 * A Watch Together guest's page: the whole page, its own main landmark, for a guest by link alone,
 * who sees none of the app (D246 §3); a screen in the shell, under its banner, for a signed-in guest,
 * who keeps the tray, the menu and Your account (D372 §9; the owner, 2026-10-29: a guest's page had no
 * banner, so Show debug tools, or a cast from it, needed a second tab).
 */
export function ViewerPage(props: {
  readonly className: string;
  /** Its class in the shell, beside className, written whole so the stylesheets' test finds it. */
  readonly inShellClassName: string;
  readonly children: ReactNode;
}): JSX.Element {
  const isInShell = use(InShellContext);
  return isInShell ? (
    <div className={`${props.className} ${props.inShellClassName}`}>{props.children}</div>
  ) : (
    <main className={props.className}>{props.children}</main>
  );
}

/**
 * A guest's Play page, in the own Play page's frame (play.tsx's .play, ui-duplicates-audit-2026-12-23.md):
 * in the shell, its film's frame straight in the Play page's slot, as the own Play page's is, so the
 * page fits the screen as that one does (play.css); for a guest by link, who sees none of the app
 * (D246 §3), its own main landmark, padded as the shell's main is.
 */
export function GuestsPlayPage(props: { readonly children: ReactNode }): JSX.Element {
  const isInShell = use(InShellContext);
  return isInShell ? (
    <>{props.children}</>
  ) : (
    <main className="app-shell__main">{props.children}</main>
  );
}
