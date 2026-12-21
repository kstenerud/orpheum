// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CredentialsForm, CredentialsNotice } from "./credentials-form.tsx";
import { TextField } from "./field.tsx";
import { TogetherIcon } from "./icons.tsx";
import { missingText, useFormFields, type FormFields } from "./form-fields.ts";
import { ApiProblem, failedFields, fieldProblemText, type FormWords } from "./problem.ts";
import { useServices, useToken } from "./services.ts";
import { useMe } from "./signed-in-me.ts";
import { SubmitButton } from "./submit-button.tsx";
import { useJoinRequests, useLinkState, type LinkState } from "./together-joining.ts";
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
 * which leaves for the project's site, as the server names it (the owner, 2026-12-20). Someone
 * signed in here is asked no name: the line says they join as their account's, which the join sends,
 * and Join waits, busy, while who they are is still being read (the owner, 2026-12-04: a field filled
 * in from the account came empty when the account loaded late).
 * A person is in one session at most (D372 §8): one in another, signed in or by the membership this
 * browser keeps, heldCredential, is asked "Leave ‹session› to join this one?" first, and leaves it
 * only by saying so.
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
  if (!canFollow || link.state !== "admits") {
    return <NoFormYet canFollow={canFollow} linkState={link.state} />;
  }
  const { other, isBusy, problem } = join;
  return (
    <CredentialsForm
      heading={t("together.joinHeading")}
      onSubmit={() => {
        if (joinAs.kind === "waiting") {
          return; // Join is busy meanwhile, so this is only a press its busy took no notice of.
        }
        const name = joinAs.kind === "known" ? joinAs.name : typedName;
        if (
          joinAs.kind === "known" ||
          fields.check([["body.name", missingText(t, t("together.name"), name)]])
        ) {
          props.onSubmitted();
          join.send(name);
        }
      }}
    >
      <JoinExplain joinAs={joinAs} name={typedName} setTypedName={setTypedName} fields={fields} />
      {problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problem, id: fields.problemId }} />
      )}
      {other === undefined ? (
        <JoinOrDecline
          isBusy={isBusy}
          isJoinBusy={isBusy || joinAs.kind === "waiting"}
          declinedTo={link.declinedTo}
        />
      ) : (
        <LeaveOtherToJoin other={other} isBusy={isBusy} onStay={join.stay} />
      )}
    </CredentialsForm>
  );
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

/**
 * Join, busy while isJoinBusy, and Decline under it, which leaves for declinedTo: the project's site,
 * or a search engine's where the server names none (D772 §3).
 */
function JoinOrDecline(props: {
  readonly isBusy: boolean;
  readonly isJoinBusy: boolean;
  readonly declinedTo: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { declinedTo } = props;
  return (
    <>
      <SubmitButton label={t("together.join")} isBusy={props.isJoinBusy} />
      <button
        type="button"
        disabled={props.isBusy}
        onClick={() => {
          navigation.leave(declinedTo);
        }}
      >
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
 * Joining by props.secret as a name: the join's request, refused while its person is in another
 * session, which is then the question asked (other); sent again once asked, it says to leave it
 * (D372 §8).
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
  readonly send: (name: string) => void;
  readonly stay: () => void;
} {
  const { t } = useTranslation();
  const { join } = useJoinRequests();
  const [other, setOther] = useState<OtherSession | undefined>(undefined);
  const { isBusy, problem, failure, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, joinWords(t)),
  );
  const { secret, heldCredential, onJoined } = props;
  const send = (name: string): void => {
    const shouldLeaveOther = other !== undefined;
    runRequest(async (idempotencyKey) => {
      const answer = join(
        {
          secret,
          name,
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
 * join this one?", their own ending for everyone in it (D372 §8): leaving submits the join again,
 * saying so; staying asks nothing more.
 */
function LeaveOtherToJoin(props: {
  readonly other: OtherSession;
  readonly isBusy: boolean;
  readonly onStay: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { other } = props;
  return (
    <>
      <StatusNote
        told={{
          kind: "problem",
          text: other.isHost
            ? t("together.leaveOwnToJoin")
            : t("together.leaveOtherToJoin", { host: other.hostName }),
        }}
      />
      <SubmitButton label={t("together.leaveAndJoin")} isBusy={props.isBusy} />
      <button type="button" disabled={props.isBusy} onClick={props.onStay}>
        {t("together.stayInOther")}
      </button>
    </>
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
 * The membership a join's answer gives: its session, its credential, the locator a discovery finds it
 * by, and the site where its guest by link goes once the session ends (D781).
 */
function membershipOf(joined: {
  readonly sessionId: number;
  readonly membershipCredential: string;
  readonly locator: string;
  readonly website?: string | undefined;
}): Membership {
  return {
    sessionId: joined.sessionId,
    credential: joined.membershipCredential,
    locator: joined.locator,
    ...(joined.website === undefined || joined.website === "" ? {} : { website: joined.website }),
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
  const isSignedIn = useToken() !== undefined;
  // Signed out, no one is asked about; signed in, the shell has read who (D478).
  const { me } = useMe(isSignedIn);
  if (!isSignedIn || me.state === "failed") {
    return { kind: "asked" };
  }
  return me.state === "loaded" ? { kind: "known", name: me.value.name } : { kind: "waiting" };
}
