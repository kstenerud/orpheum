// SPDX-License-Identifier: MPL-2.0

/**
 * What the page says when the client itself fails as it starts, above any screen's own boundary
 * (screen-load.tsx's, around a screen): a page saying so, never a black one. v0.8.18's client, under
 * v0.8.17's loader, threw a TypeError as React drew the signed-in shell; nothing caught it above the
 * screens, React unmounted everything, and the owner's production showed a black page with no word
 * and no way out (2026-11-29). The owner's decision of that day: whatever goes wrong, the person is
 * left where they can see what is wrong and how to recover. It is screen-load's "could not load"
 * page widened to the whole client: the same Reload, the same what happened to copy, the same
 * telling of the core's log (reportFailure, which sendFailuresToCore carries once an API exists),
 * and sign out, so a session that cannot draw is not a trap. Reload is the person's press, never
 * automatic here: the one automatic reload, into a newer client, is newer-client.ts's.
 */

import { Component, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { copyToClipboard } from "./clipboard.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import type { Session } from "./session.ts";
import { StatusNote } from "./status-note.tsx";
import { CopyWhatHappened } from "./what-happened.tsx";
import { reloadPage } from "./screen-code-load.ts";
import {
  drawingFailedText,
  isUnderLoaderHere,
  recoverAddressHere,
  tellDrawingFailed,
  type StartRefusal,
} from "./client-not-started.ts";

/**
 * The page saying the client could not start: what to do, under a loader that the server and the
 * site that loaded it are of different releases, Reload, Sign out where someone is signed in, and
 * what happened to copy. Refused before it ran, it says the refusal's words in their place, and
 * links to the way to recover it names.
 */
function ClientNotStartedPage(props: {
  readonly text: string;
  readonly isUnderLoader: boolean;
  readonly reload: () => void;
  /** Signs out; undefined where no one is signed in. */
  readonly signOut: (() => void) | undefined;
  /** Why the page was refused before it ran; undefined where it failed. */
  readonly refusal?: StartRefusal | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { refusal } = props;
  const recover = refusal === undefined ? undefined : recoverAddressHere(refusal.recover);
  return (
    <div className="screen-not-loaded">
      <StatusNote told={{ kind: "problem", text: t("clientNotStarted.said") }} />
      {refusal === undefined ? null : <p>{refusal.words}</p>}
      {refusal === undefined && props.isUnderLoader ? (
        <p>{t("clientNotStarted.releasesDiffer")}</p>
      ) : null}
      {recover === undefined ? null : (
        <p>
          <a href={recover}>{t("clientNotStarted.recover")}</a>
        </p>
      )}
      <p>{t("clientNotStarted.next")}</p>
      <button type="button" onClick={props.reload}>
        {t("screenNotLoaded.reload")}
      </button>
      {props.signOut === undefined ? null : (
        <ConfirmButton
          label={t("nav.signOut")}
          question={t("nav.signOutAsked")}
          consequence={t("nav.signOutConsequence")}
          confirmLabel={t("nav.signOut")}
          isHarmless
          onConfirm={props.signOut}
        />
      )}
      <CopyWhatHappened text={props.text} copy={copyToClipboard} />
    </div>
  );
}

/**
 * The could-not-start page for a page refused before it ran (D586 §9): the refusal's words, its way
 * to recover, Reload, and Sign out where someone is signed in. It is the one page saying a client
 * did not start, whichever side refused it.
 */
export function StartRefusedPage(props: {
  readonly refusal: StartRefusal;
  readonly text: string;
  /** Signs out; undefined where no one is signed in. */
  readonly signOut?: (() => void) | undefined;
  readonly reload?: () => void;
}): JSX.Element {
  return (
    <ClientNotStartedPage
      text={props.text}
      isUnderLoader={false}
      reload={props.reload ?? reloadPage}
      signOut={props.signOut}
      refusal={props.refusal}
    />
  );
}

interface ClientBoundaryProps {
  /** The session the client draws over: whether someone is signed in, and when that changes. */
  readonly session: Pick<Session, "token" | "subscribe">;
  /** Signs this device out (app.tsx's signOutHere). */
  readonly signOut: () => void;
  /** Loads the page again; the browser's own reload but in a test. */
  readonly reload?: () => void;
  readonly children: ReactNode;
}

interface ClientBoundaryState {
  readonly problem: { readonly cause: unknown } | undefined;
}

/**
 * Catches whatever fails as the client draws, above any screen's own boundary, and shows
 * ClientNotStartedPage instead; React offers this only as a class. Signed out, by its Sign out or
 * any other way, it draws the client again: its sign-in page, in the case that failed signed in.
 */
export class ClientBoundary extends Component<ClientBoundaryProps, ClientBoundaryState> {
  override state: ClientBoundaryState = { problem: undefined };
  private unsubscribe: (() => void) | undefined = undefined;

  static getDerivedStateFromError(cause: unknown): Partial<ClientBoundaryState> {
    return { problem: { cause } };
  }

  override componentDidMount(): void {
    this.unsubscribe = this.props.session.subscribe(() => {
      if (this.state.problem !== undefined && this.props.session.token() === undefined) {
        this.setState({ problem: undefined });
      }
    });
  }

  override componentWillUnmount(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  override componentDidCatch(cause: unknown): void {
    tellDrawingFailed(cause);
  }

  override render(): ReactNode {
    const { problem } = this.state;
    if (problem === undefined) {
      return this.props.children;
    }
    const isSignedIn = this.props.session.token() !== undefined;
    return (
      <ClientNotStartedPage
        text={drawingFailedText(problem.cause)}
        isUnderLoader={isUnderLoaderHere()}
        reload={this.props.reload ?? reloadPage}
        signOut={isSignedIn ? this.props.signOut : undefined}
      />
    );
  }
}
