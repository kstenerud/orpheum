// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  cancelTraktLink,
  getTraktLink,
  startTraktLink,
  unlinkTrakt,
  type TraktLink,
} from "./accounts.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { newIdempotencyKey } from "./idempotent.ts";
import { useBackgroundChangesPoller } from "./polling.ts";
import { useServices } from "./services.tsx";
import { useResource } from "./use-resource.ts";

/** The key one's own Trakt link is read by. */
const traktLinkKey = "trakt-link";

/**
 * A person's own link to their Trakt account (D610; plans/trakt.md, stage a): Link starts it and
 * shows the code to enter at trakt.tv, which the card polls for until linked; linked, it names the
 * account, says what is sent (stage b) and what is not, and offers Unlink. While the admin has Trakt
 * off it says so and offers nothing. Trakt's attribution closes it, as Trakt's terms ask.
 */
export function TraktCard(): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const [link, reload] = useResource(traktLinkKey, () => getTraktLink(api), {
    poller: useBackgroundChangesPoller(),
  });
  const [started, setStarted] = useState<TraktLink | undefined>(undefined);
  const [isStarting, setIsStarting] = useState(false);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const read = link.state === "loaded" ? link.value : undefined;
  // A start's answer shows at once; the next read that is no longer pending replaces it.
  const shown = read?.state === "pending" || read === undefined ? (started ?? read) : read;
  const start = (): void => {
    setProblem(undefined);
    setIsStarting(true);
    startTraktLink(api, newIdempotencyKey()).then(
      (answer) => {
        setIsStarting(false);
        setStarted(answer);
        reload();
      },
      () => {
        setIsStarting(false);
        setProblem(t("trakt.startFailed"));
      },
    );
  };
  return (
    <section aria-labelledby="trakt-heading">
      <h2 id="trakt-heading">{t("trakt.heading")}</h2>
      {shown === undefined ? null : (
        <TraktState
          link={shown}
          isStarting={isStarting}
          onStart={start}
          onCancel={() => {
            setStarted(undefined);
            cancelTraktLink(api).then(reload, reload);
          }}
          onUnlink={() => {
            setProblem(undefined);
            unlinkTrakt(api).then(
              (isRevoked) => {
                if (!isRevoked) {
                  setProblem(t("trakt.unlinkedNotRevoked"));
                }
                setStarted(undefined);
                reload();
              },
              () => {
                reload();
              },
            );
          }}
        />
      )}
      {problem === undefined ? null : <output>{problem}</output>}
      <p>{t("trakt.attribution")}</p>
    </section>
  );
}

interface TraktStateProps {
  readonly link: TraktLink;
  readonly isStarting: boolean;
  readonly onStart: () => void;
  readonly onCancel: () => void;
  readonly onUnlink: () => void;
}

/** The link's state, after what is wrong with Trakt for the whole server, if anything. */
function TraktState(props: TraktStateProps): JSX.Element {
  const { t } = useTranslation();
  const { problem, state } = props.link;
  return (
    <>
      {problem === undefined || state === "off" ? null : <output>{t(`trakt.${problem}`)}</output>}
      <LinkState {...props} />
    </>
  );
}

function LinkState(props: TraktStateProps): JSX.Element {
  const { t } = useTranslation();
  const { link } = props;
  const linkButton = (label: string): JSX.Element => <LinkButton label={label} {...props} />;
  switch (link.state) {
    case "off":
      return <p>{t("trakt.off")}</p>;
    case "pending":
      return <PendingLink link={link} onCancel={props.onCancel} />;
    case "linked":
      return (
        <>
          <p>{t("trakt.linked", { name: link.accountName })}</p>
          <p>{t("trakt.whatIsSent")}</p>
          <p>{t("trakt.whatIsRead")}</p>
          <ConfirmButton
            label={t("trakt.unlink")}
            question={t("trakt.unlinkAsked")}
            consequence={t("trakt.unlinkConsequence")}
            confirmLabel={t("trakt.unlink")}
            onConfirm={props.onUnlink}
          />
        </>
      );
    case "needsLinkingAgain":
      return (
        <>
          <p>{t("trakt.needsLinkingAgain", { name: link.accountName })}</p>
          {linkButton(t("trakt.linkAgain"))}
        </>
      );
    case "expired":
      return (
        <>
          <p>{t("trakt.expired")}</p>
          {linkButton(t("trakt.link"))}
        </>
      );
    case "failed":
      return (
        <>
          <p>{failureText(t, link.failure)}</p>
          {linkButton(t("trakt.link"))}
        </>
      );
    case "none":
      return (
        <>
          <p>{t("trakt.none")}</p>
          {linkButton(t("trakt.link"))}
        </>
      );
  }
}

/** Starts a link, and says so while Trakt is asked for a code. */
function LinkButton(props: {
  readonly label: string;
  readonly link: TraktLink;
  readonly isStarting: boolean;
  readonly onStart: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  // While Trakt refuses this server's app no link can start: the card says why.
  const isRefused = props.link.problem === "appRefused";
  return (
    <button type="button" disabled={props.isStarting || isRefused} onClick={props.onStart}>
      {props.isStarting ? t("trakt.starting") : props.label}
    </button>
  );
}

/** A started link: the code, the address to enter it at, and Cancel. */
function PendingLink(props: {
  readonly link: TraktLink;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { link } = props;
  return (
    <>
      <p>
        <Trans
          t={t}
          i18nKey="trakt.enter"
          values={{ address: link.verificationUrl }}
          components={{
            traktLink: (
              <a href={link.verificationUrl} rel="noreferrer noopener" target="_blank">
                {null}
              </a>
            ),
          }}
        />
      </p>
      <output aria-label={t("trakt.code")}>{link.userCode}</output>
      <p>{t("trakt.waiting")}</p>
      <button type="button" onClick={props.onCancel}>
        {t("trakt.cancel")}
      </button>
    </>
  );
}

function failureText(
  t: ReturnType<typeof useTranslation>["t"],
  failure: TraktLink["failure"],
): string {
  switch (failure) {
    case "denied":
      return t("trakt.denied");
    case "accountLimit":
      return t("trakt.accountLimit");
    case "trakt":
    case undefined:
      return t("trakt.failedTrakt");
  }
}
