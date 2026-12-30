// SPDX-License-Identifier: MPL-2.0

import { KeyRefused, proofRefusal } from "@orpheum/sdk/discovery";
import type { DeadEndCause } from "@orpheum/sdk/discovery-dead-end";
import { useMemo, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CopyWhatHappened } from "./what-happened.tsx";
import { GateMessage } from "./discovery-gate-message.tsx";

import { RealmSignIn, type RealmProblem } from "./realm-sign-in.tsx";

import { CredentialsForm } from "./credentials-form.tsx";
import { copyToClipboard } from "./clipboard.ts";
import { dateTimeText } from "./date-time-text.ts";
import { rememberedRealm, rememberRealm, type Start } from "./discovery-start.ts";
import { i18n } from "./i18n.ts";
import { StatusNote } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";
import type { OneReach, Phase } from "./discovery-reach.ts";
import { Button } from "./button.tsx";
import {
  type GateParts,
  deadEndOf,
  useRealmSend,
  useReach,
  useGoneOnceNotFound,
  useReachingAtOnce,
} from "./discovery-reach.ts";

/** What the realm sign-in says above its button, by the phase it shows in. */
const realmProblems: Partial<Record<Phase, RealmProblem>> = {
  realmWrong: "wrong",
  realmUnreached: "unreached",
  realmFailed: "failed",
  realmTurnedAway: "turnedAway",
  realmOffline: "offline",
  realmAgain: "again",
  realmKeyRefused: "keyRefused",
};

/** The realm sign-in's words for a dead end, by the cause the page knows (D398 §3). */
const unreachedBy: Record<DeadEndCause, RealmProblem> = {
  noIpv6: "unreachedNoIpv6",
  secureUnfinished: "unreachedSecure",
  unknown: "unreached",
};

/**
 * What the realm sign-in says in phase: a dead end whose cause the page knows names it (D398 §3).
 */
function realmProblemOf(phase: Phase, cause: DeadEndCause): RealmProblem | undefined {
  const problem = realmProblems[phase];
  return problem === "unreached" ? unreachedBy[cause] : problem;
}

/**
 * The phases that offer what happened to copy and send (K16), by a link or a remembered core and by
 * a realm's sign-in alike: the core found but not reached (deadEnd, realmUnreached), its reach
 * failed for other than the network (failed, realmFailed; D779 §2), or its path lost (pathLost); and
 * the core reached but this browser running no service worker to carry its media (noWorker), or
 * refusing the device's key (keyRefused, realmKeyRefused).
 */
const phasesTellingWhatHappened: ReadonlySet<Phase> = new Set<Phase>([
  "deadEnd",
  "failed",
  "pathLost",
  "noWorker",
  "keyRefused",
  "realmUnreached",
  "realmFailed",
  "realmKeyRefused",
]);

/**
 * The phase a start opens in: a link's core, a hand-off's or a remembered one is reached at once
 * (D767); with none, the realm sign-in where the discovery has realms.
 */
function firstPhase(start: Start, parts: GateParts): Phase {
  if (
    start.kind === "link" ||
    start.kind === "handoff" ||
    (start.kind === "remembered" && parts.sessionOf(start.core) !== undefined)
  ) {
    return "connecting";
  }
  if (!parts.hasRealms) {
    return "notFound";
  }
  return start.kind === "none" && start.keyRefusedBy !== undefined ? "realmKeyRefused" : "realm";
}

/** What happened, for its person to copy, when a client origin sent the page here for a refused key. */
function happenedAtStart(start: Start): string | undefined {
  return start.kind === "none" && start.keyRefusedBy !== undefined
    ? deadEndOf(start.keyRefusedBy, undefined, new KeyRefused(proofRefusal))
    : undefined;
}

/**
 * The page a discovery's origin opens on, until the core is reached (webrtc-transport.md W4c): a
 * link's core or a remembered one is reached at once, a link spent by nothing done here (D767); with
 * neither, the page says how to get in. When nothing reaches the core, it says so for
 * whoever reads it and tells the discovery (§3.6).
 */
export function DiscoveryGate(props: {
  readonly start: Start;
  readonly parts: GateParts;
}): JSX.Element {
  const { start } = props;
  const { happened, cause, parts } = useDeadEndTold(start, props.parts);
  const [phase, setPhase] = useState<Phase>(() => firstPhase(start, parts));
  // A realm sign-in under way keeps its form, its button saying so (D297 §5).
  const [isRealmSending, setIsRealmSending] = useState(false);
  const { oneReach, reachThen, reachAgain, waiting } = useReach(parts, start, setPhase);
  useGoneOnceNotFound(phase, start, parts);
  useReachingAtOnce(start, parts, reachThen);
  const shownHappened =
    phasesTellingWhatHappened.has(phase) && !isRealmSending ? happened : undefined;
  // On the page, below its form: after it, it fell below a page a screen tall (the owner, 2026-11-07).
  const after = (heading: string): ReactNode => (
    <CopyWhatHappened
      text={shownHappened === undefined ? undefined : `${heading}\n${shownHappened}`}
      copy={copyToClipboard}
    />
  );
  if (phase === "realm" || realmProblems[phase] !== undefined || isRealmSending) {
    return (
      <RealmGate
        parts={parts}
        problem={realmProblemOf(phase, cause)}
        oneReach={oneReach}
        onSending={setIsRealmSending}
        onEnded={setPhase}
        after={after}
      />
    );
  }
  return (
    <GateMessage
      phase={start.kind === "none" ? "none" : phase}
      cause={cause}
      onRetry={reachAgain}
      waiting={waiting}
      after={after}
    />
  );
}

/**
 * What the last dead end told, and the parts that hear it: what happened, for its person to copy and
 * send (K16), and the cause its page names (D398 §3).
 */
function useDeadEndTold(
  start: Start,
  given: GateParts,
): {
  readonly happened: string | undefined;
  readonly cause: DeadEndCause;
  readonly parts: GateParts;
} {
  const [happened, setHappened] = useState<string | undefined>(() => happenedAtStart(start));
  const [cause, setCause] = useState<DeadEndCause>("unknown");
  const parts = useMemo(
    () => ({
      ...given,
      onDeadEnd: (told: string, toldCause: DeadEndCause) => {
        setHappened(told);
        setCause(toldCause);
      },
    }),
    [given],
  );
  return { happened, cause, parts };
}

/** What the realm sign-in's page is given; after comes below its form (CredentialsForm's after). */
interface RealmGateProps {
  readonly parts: GateParts;
  readonly problem: RealmProblem | undefined;
  readonly oneReach: OneReach;
  readonly onSending: (isSending: boolean) => void;
  readonly onEnded: (phase: Phase) => void;
  readonly after: (heading: string) => ReactNode;
}

/**
 * The realm sign-in's page and what its submit does: the realm kept or forgotten as asked, the core
 * reached by realm, and the form kept, its button saying so, until that ends (D297 §5).
 */
function RealmGate(props: RealmGateProps): JSX.Element {
  const { parts, oneReach } = props;
  const { isSending, changed, send, cancelChange } = useRealmSend(oneReach, {
    parts,
    onSending: props.onSending,
    onEnded: props.onEnded,
  });
  if (changed !== undefined) {
    return (
      <ServerChanged
        claimedAtMs={changed.claimedAtMs}
        isSending={isSending}
        onContinue={() => {
          send(changed.typed, true);
        }}
        onCancel={cancelChange}
      />
    );
  }
  return (
    <RealmSignIn
      rememberedRealm={rememberedRealm(parts.realmStorage)}
      isSending={isSending}
      problem={props.problem}
      onUseCode={parts.onUseCode}
      accountOrigin={parts.accountOrigin}
      after={props.after}
      onSubmit={(typed) => {
        rememberRealm(
          parts.realmStorage,
          typed.isRemembered ? typed.realm.trim().toLowerCase() : undefined,
        );
        send(typed, false);
      }}
    />
  );
}

/**
 * The warning a realm sign-in stops at when the realm's server is another than the one this browser
 * reached before (D312 §2): the household's server changed, when, and what to do if no one in it
 * changed it; going on reaches the new one.
 */
function ServerChanged(props: {
  readonly claimedAtMs: number;
  readonly isSending: boolean;
  readonly onContinue: () => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <CredentialsForm heading={t("discovery.changed.heading")} onSubmit={props.onContinue}>
      <StatusNote
        told={{
          kind: "problem",
          text:
            props.claimedAtMs > 0
              ? t("discovery.changed.since", { at: dateTimeText(props.claimedAtMs, i18n.language) })
              : t("discovery.changed.text"),
        }}
      />
      <p>{t("discovery.changed.ifNot")}</p>
      <SubmitButton label={t("discovery.changed.continue")} isBusy={props.isSending} />
      <Button variant="quiet" disabled={props.isSending} onClick={props.onCancel}>
        {t("discovery.changed.cancel")}
      </Button>
    </CredentialsForm>
  );
}
