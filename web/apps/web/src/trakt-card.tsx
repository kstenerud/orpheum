// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { Trans, useTranslation } from "react-i18next";

import {
  answerTraktHistoryOffer,
  cancelTraktLink,
  getTraktLink,
  startTraktLink,
  unlinkTrakt,
  type TraktLink,
} from "./accounts.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { newIdempotencyKey } from "./idempotent.ts";
import { shownAndEveryPoller, useBackgroundChangesPoller } from "./polling.ts";
import { useServices } from "./services.tsx";
import { useRequest } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** The key one's own Trakt link is read by. */
const traktLinkKey = "trakt-link";

/**
 * How often the card reads a link being made, in milliseconds: the interval Trakt's device flow
 * gives the server for asking it.
 */
const pendingLinkReadEveryMs = 5000;

/**
 * The poller of a link being made: every pendingLinkReadEveryMs while the page shows, and at once
 * when its tab comes back from trakt.tv. The background poller, backed off to its longest wait by
 * the time a person had answered there, left the card on its code after they refused (the owner on
 * staging, 2026-12-05).
 */
const pendingLinkPoller = shownAndEveryPoller(pendingLinkReadEveryMs);

/**
 * One's own Trakt link and how to read it again: read by pendingLinkPoller while it is being made,
 * and by the background poller otherwise.
 */
function useOwnLink(): ReturnType<typeof useResource<TraktLink>> {
  const { api } = useServices();
  const backgroundPoller = useBackgroundChangesPoller();
  const [isPending, setIsPending] = useState(false);
  const resource = useResource(traktLinkKey, () => getTraktLink(api), {
    poller: isPending ? pendingLinkPoller : backgroundPoller,
  });
  const [link] = resource;
  const isReadPending = link.state === "loaded" && link.value.state === "pending";
  if (isPending !== isReadPending) {
    setIsPending(isReadPending);
  }
  return resource;
}

/**
 * A person's own link to their Trakt account (D610; plans/trakt.md, stage a): Link starts it and
 * shows the code to enter at trakt.tv, which the card polls for until linked; linked, it names the
 * account, says what is sent (stage b) and what is not, and offers Unlink. While the admin has Trakt
 * off it says so and offers nothing. Trakt's attribution closes it, as Trakt's terms ask.
 */
export function TraktCard(): JSX.Element {
  const { t } = useTranslation();
  const { api } = useServices();
  const [link, reload] = useOwnLink();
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
          onAnswered={reload}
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
  /** Told the offer at linking was answered: the card reads the link again. */
  readonly onAnswered: () => void;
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
          <HistoryOffer offer={link.historyOffer} onAnswered={props.onAnswered} />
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

/** One answer to the offer at linking, as a button. */
function OfferButton(props: {
  readonly label: string;
  readonly isBusy: boolean;
  readonly onClick: () => void;
}): JSX.Element {
  return (
    <button type="button" disabled={props.isBusy} onClick={props.onClick}>
      {props.label}
    </button>
  );
}

/**
 * The offer at linking, to send to Trakt what the person watched here before they linked (D622 §9):
 * asked once, with yes and no; being sent, said so; declined, the one control that asks again.
 * Done, or with no offer, nothing.
 */
function HistoryOffer(props: {
  readonly offer: TraktLink["historyOffer"];
  readonly onAnswered: () => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { api } = useServices();
  const { isBusy, problem, runRequest } = useRequest(() => t("trakt.offerFailed"));
  const answer =
    (isSend: boolean): (() => void) =>
    (): void => {
      runRequest(async () => {
        await answerTraktHistoryOffer(api, isSend);
        props.onAnswered();
      });
    };
  const failed = problem === undefined ? null : <output>{problem}</output>;
  switch (props.offer) {
    case "asked":
      return (
        <div>
          <p>{t("trakt.offerAsked")}</p>
          <OfferButton label={t("trakt.offerSend")} isBusy={isBusy} onClick={answer(true)} />{" "}
          <OfferButton label={t("trakt.offerDecline")} isBusy={isBusy} onClick={answer(false)} />
          {failed}
        </div>
      );
    case "send":
      return <p>{t("trakt.offerSending")}</p>;
    case "declined":
      return (
        <p>
          {t("trakt.offerDeclined")}{" "}
          <OfferButton label={t("trakt.offerSendNow")} isBusy={isBusy} onClick={answer(true)} />
          {failed}
        </p>
      );
    case "done":
    case undefined:
      return null;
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
