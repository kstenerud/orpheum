// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { CredentialsForm, CredentialsNotice } from "./credentials-form.tsx";
import { PageCanClose, useDeadEnd } from "./dead-end.tsx";
import { TextField } from "./field.tsx";
import { TogetherIcon } from "./icons.tsx";
import { missingText, useFormFields, type FormFields } from "./form-fields.ts";
import {
  ApiProblem,
  failedFields,
  fieldProblemText,
  problemText,
  type FormWords,
} from "./problem.ts";
import { useServices } from "./services.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import { useMe } from "./signed-in-me.ts";
import { SubmitButton } from "./submit-button.tsx";
import { useJoinRequests, useLinkState, type LinkState } from "./together-joining.ts";
import { hostOwnSessionHere } from "./together-mine.ts";
import type { Membership } from "./together-storage.ts";
import { useRequest } from "./use-request.ts";
import { StatusNote } from "./status-note.tsx";

/** An address with no link in it, and no session this tab is in: only what to do instead. */
export function NoLink(): JSX.Element {
  const { t } = useTranslation();
  return (
    <CredentialsNotice heading={t("together.joinHeading")}>
      <p>{t("together.noLink")}</p>
    </CredentialsNotice>
  );
}

/**
 * How a refused join is told: its name field, and a link that does not work (notFound), in the words
 * every such link is told in (D778 §3).
 */
function joinWords(t: (key: string) => string): FormWords {
  return {
    fields: { "body.name": t("together.name") },
    overrides: { notFound: t("discovery.notFound.text") },
  };
}

/**
 * Whom a join is for: a new place, by the name the others will see, or the link's place, on another
 * device already, moved here, which keeps its own name (D867 §5, §12).
 */
type JoinBy = { readonly name: string } | { readonly shouldMoveHere: true };

/** The session a person joining is in already: whose, and whether their own (D372 §8). */
interface OtherSession {
  readonly hostName: string;
  readonly isHost: boolean;
}

/** The other session a join was refused for, from its refusal; undefined for any other failure. */
function otherSessionOf(cause: unknown): OtherSession | undefined {
  return cause instanceof ApiProblem ? cause.withCode("inAnotherSession")?.detail : undefined;
}

/**
 * Joining by a link: the name the others will see, and Join (watch-together.md: one Join), or Decline,
 * which leaves by the page's dead end (useDeadEnd), for the project's site (the owner, 2026-12-20;
 * D807 §3). Someone
 * signed in here is asked no name: the line says they join as their account's, which the join sends,
 * and Join waits, busy, while who they are is still being read (the owner, 2026-12-04: a field filled
 * in from the account came empty when the account loaded late).
 * A person is in one session at most (D372 §8): one in another, signed in or by the membership this
 * browser keeps, heldCredential, is asked "Leave ‹session› to join this one?" first, and leaves it
 * only by saying so. A link whose place is on another device already asks no name but whether to move
 * the place here, which ends it there (D867 §5).
 */
export function JoinForm(props: {
  readonly secret: string;
  /** The membership this browser keeps, of a session it may be in by link alone. */
  readonly heldCredential?: string | undefined;
  /** Called at once from the submitting, within the tap that did it. */
  readonly onSubmitted: () => void;
  readonly onJoined: (membership: Membership) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const canFollow = useServices().canFollowAGroup();
  const joinAs = useJoinAs();
  const [typedName, setTypedName] = useState("");
  const link = useLinkState(props.secret, canFollow);
  const join = useJoin(props);
  const fields = useFormFields(join.failure, failedFields(join.failure, joinWords(t)));
  const deadEnd = useDeadEnd();
  if (deadEnd.isReached) {
    return <PageCanClose />;
  }
  const isMove = link.state === "moves";
  if (!canFollow || (link.state !== "admits" && !isMove)) {
    return <NoFormYet canFollow={canFollow} linkState={link.state} />;
  }
  const { other, isBusy, problem } = join;
  /** Sends the join, leaving the other session or not, once its name is there or its place moves. */
  const submitter = (shouldLeaveOther: boolean) => (): void => {
    const by = isMove
      ? ({ shouldMoveHere: true } as const)
      : nameToJoinBy(joinAs, typedName, (typed) =>
          fields.check([["body.name", missingText(t, t("together.name"), typed)]]),
        );
    if (by !== undefined) {
      props.onSubmitted();
      join.send(by, shouldLeaveOther);
    }
  };
  return (
    <>
      <CredentialsForm heading={t("together.joinHeading")} onSubmit={submitter(false)}>
        <JoinFields
          isMove={isMove}
          joinAs={joinAs}
          typedName={typedName}
          setTypedName={setTypedName}
          fields={fields}
          isBusy={isBusy}
          problem={problem}
          onDecline={deadEnd.go}
        />
      </CredentialsForm>
      {other === undefined ? null : (
        <LeaveOtherToJoin other={other} onLeave={submitter(true)} onStay={join.stay} />
      )}
    </>
  );
}

/**
 * The join form's fields: what joining does, the name asked for a new place, or the question whether
 * to move a place that is on another device here (D867 §5), then the problem and the buttons.
 */
function JoinFields(props: {
  readonly isMove: boolean;
  readonly joinAs: JoinAs;
  readonly typedName: string;
  readonly setTypedName: (name: string) => void;
  readonly fields: FormFields;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly onDecline: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { isMove, joinAs, fields, isBusy, problem } = props;
  return (
    <>
      {isMove ? (
        <p>{t("together.moveHereExplain")}</p>
      ) : (
        <JoinExplain
          joinAs={joinAs}
          name={props.typedName}
          setTypedName={props.setTypedName}
          fields={fields}
        />
      )}
      {problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problem, id: fields.problemId }} />
      )}
      <JoinOrDecline
        label={isMove ? t("together.moveHere") : t("together.join")}
        isBusy={isBusy}
        isJoinBusy={isBusy || (!isMove && joinAs.kind === "waiting")}
        onDecline={props.onDecline}
      />
    </>
  );
}

/**
 * The name a join for a new place sends: the account's, or the one typed where isTypedNameGiven says
 * it is there; undefined while who is signed in is still read, Join busy meanwhile, so the press is
 * one its busy took no notice of.
 */
function nameToJoinBy(
  joinAs: JoinAs,
  typedName: string,
  isTypedNameGiven: (typed: string) => boolean,
): JoinBy | undefined {
  if (joinAs.kind === "known") {
    return { name: joinAs.name };
  }
  return joinAs.kind === "asked" && isTypedNameGiven(typedName) ? { name: typedName } : undefined;
}

/** What the form says of who joins: asked a name, told the account's, or waiting on it. */
function JoinExplain(props: {
  readonly joinAs: JoinAs;
  readonly name: string;
  readonly setTypedName: (name: string) => void;
  readonly fields: FormFields;
}): JSX.Element {
  const { t } = useTranslation();
  const { joinAs } = props;
  if (joinAs.kind === "asked") {
    return (
      <>
        <p>{t("together.joinExplain")}</p>
        <JoinNameField name={props.name} setTypedName={props.setTypedName} fields={props.fields} />
      </>
    );
  }
  return (
    <p>
      {joinAs.kind === "known"
        ? t("together.joinAsExplain", { name: joinAs.name })
        : t("together.joinWaitingExplain")}
    </p>
  );
}

/** Join, as label says, busy while isJoinBusy, and Decline under it, which calls onDecline (the dead end). */
function JoinOrDecline(props: {
  readonly label: string;
  readonly isBusy: boolean;
  readonly isJoinBusy: boolean;
  readonly onDecline: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <SubmitButton label={props.label} isBusy={props.isJoinBusy} />
      <button type="button" disabled={props.isBusy} onClick={props.onDecline}>
        {t("together.decline")}
      </button>
    </>
  );
}

/** What shows in the join's form's place: a browser that cannot follow, or the link's state. */
function NoFormYet(props: {
  readonly canFollow: boolean;
  readonly linkState: LinkState;
}): JSX.Element {
  const { t } = useTranslation();
  if (!props.canFollow) {
    // Told before joining, so no one waits for a device that could never keep up (D250 §7).
    return (
      <CredentialsNotice heading={t("together.joinHeading")}>
        <p className="needs-fixing">
          <output>{t("together.cannotFollow")}</output>
        </p>
      </CredentialsNotice>
    );
  }
  if (props.linkState === "own") {
    return <OwnSessionLink />;
  }
  if (props.linkState === "refused") {
    // The playback batch's board 39. The server says nothing of a refused link's session (VQ172),
    // so whose it was is not said.
    return (
      <CredentialsNotice heading={t("discovery.notFound.heading")} sign={<TogetherIcon />}>
        <p className="needs-fixing">
          <output>{t("discovery.notFound.text")}</output>
        </p>
      </CredentialsNotice>
    );
  }
  return (
    <CredentialsNotice heading={t("together.joinHeading")}>
      <p>{t("together.checkingLink")}</p>
    </CredentialsNotice>
  );
}

/**
 * The link of a session the signed-in person hosts, which they cannot join as a guest: said to be
 * their own, with Host from here, which makes this tab the session's host (D867 §12), then goes to the
 * home page, D867 naming no place to go.
 */
function OwnSessionLink(): JSX.Element {
  const { t } = useTranslation();
  const { api, navigation } = useServices();
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  return (
    <CredentialsNotice heading={t("together.joinHeading")} sign={<TogetherIcon />}>
      <p>{t("together.ownSession")}</p>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => {
          runRequest(async (idempotencyKey) => {
            await hostOwnSessionHere(api, idempotencyKey);
            navigation.replace({ screen: "home" });
          });
        }}
      >
        {t("watchTogether.hostHere")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </CredentialsNotice>
  );
}

/**
 * Joining by props.secret as a name: the join's request, refused while its person is in another
 * session, which is then the question asked (other); sent again from the question's Leave and join,
 * it says to leave it (D372 §8).
 */
function useJoin(props: {
  readonly secret: string;
  readonly heldCredential?: string | undefined;
  readonly onJoined: (membership: Membership) => void;
}): {
  readonly other: OtherSession | undefined;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  /** What the last join failed with, which marks the name when it is about it. */
  readonly failure: unknown;
  /** Sends the join, for whom by says, saying to leave the other session where shouldLeaveOther. */
  readonly send: (by: JoinBy, shouldLeaveOther: boolean) => void;
  readonly stay: () => void;
} {
  const { t } = useTranslation();
  const { join } = useJoinRequests();
  const [other, setOther] = useState<OtherSession | undefined>(undefined);
  const { isBusy, problem, failure, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, joinWords(t)),
  );
  const { secret, heldCredential, onJoined } = props;
  const send = (by: JoinBy, shouldLeaveOther: boolean): void => {
    runRequest(async (idempotencyKey) => {
      const answer = join(
        {
          secret,
          ...by,
          ...(heldCredential === undefined ? {} : { heldCredential }),
          ...(shouldLeaveOther ? { shouldLeaveOther } : {}),
        },
        idempotencyKey,
      );
      try {
        onJoined(membershipOf(await answer));
      } catch (cause) {
        const asked = otherSessionOf(cause);
        if (asked === undefined) {
          throw cause;
        }
        setOther(asked);
      }
    });
  };
  return {
    other,
    isBusy,
    problem,
    failure,
    send,
    stay: () => {
      setOther(undefined);
    },
  };
}

/**
 * The question a person in another session is asked before joining this one, "Leave ‹session› to
 * join this one?", their own ending for everyone in it (D372 §8): the confirm (ConfirmDialog, ui.md
 * rule 8, D822 §7), Don't join its abort, which asks nothing more, and Leave and join its red action,
 * which sends the join again, saying to leave.
 */
function LeaveOtherToJoin(props: {
  readonly other: OtherSession;
  readonly onLeave: () => void;
  readonly onStay: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { other } = props;
  return (
    <ConfirmDialog
      question={
        other.isHost
          ? t("together.leaveOwnToJoin")
          : t("together.leaveOtherToJoin", { host: other.hostName })
      }
      consequence={
        other.isHost ? t("together.leaveOwnConsequence") : t("together.leaveOtherConsequence")
      }
      confirmLabel={t("together.leaveAndJoin")}
      cancelLabel={t("together.stayInOther")}
      onConfirm={props.onLeave}
      onClose={props.onStay}
    />
  );
}

/** The name to join by, its field. */
function JoinNameField(props: {
  readonly name: string;
  readonly setTypedName: (typed: string) => void;
  /** Where the form's fields stand: the name's error, and its mark from the last refusal. */
  readonly fields: FormFields;
}): JSX.Element {
  const { t } = useTranslation();
  const { name, setTypedName, fields } = props;
  return (
    <TextField
      {...fields.fieldOf("body.name")}
      label={t("together.name")}
      maxLength={100}
      autoComplete="nickname"
      value={name}
      onChange={fields.editing("body.name", setTypedName)}
    />
  );
}

/**
 * The membership a join's answer gives: its session, its credential, and the locator a discovery
 * finds it by.
 */
function membershipOf(joined: {
  readonly sessionId: number;
  readonly membershipCredential: string;
  readonly locator: string;
}): Membership {
  return {
    sessionId: joined.sessionId,
    credential: joined.membershipCredential,
    locator: joined.locator,
  };
}

/**
 * Who a person joins as: asked, by the name's field, when signed out (or when who is signed in could
 * not be read); known, their account's name, unasked, when signed in; waiting while that is read.
 */
type JoinAs =
  | { readonly kind: "asked" }
  | { readonly kind: "waiting" }
  | { readonly kind: "known"; readonly name: string };

/** Who the person joining joins as (JoinAs), from who the shell read is signed in. */
function useJoinAs(): JoinAs {
  const isSignedIn = useWhoIsHere() === "signedIn";
  // Signed out, no one is asked about; signed in, the shell has read who (D478).
  const { me } = useMe(isSignedIn);
  if (!isSignedIn || me.state === "failed") {
    return { kind: "asked" };
  }
  return me.state === "loaded" ? { kind: "known", name: me.value.name } : { kind: "waiting" };
}
