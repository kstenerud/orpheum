// SPDX-License-Identifier: MPL-2.0

/*
 * A guest's leaving, asked first wherever they can do it (P18, P19; D787 §7): the pop-up's Leave
 * (LeaveButton), the player's ‹ (BackArrow's leaving) and the browser's own Back (useLeaveQuestion)
 * all open the one question, "Leave Watch Together?", whose Leave alone sends anything. Its Leave is
 * the irreversible red, as ConfirmButton and ConfirmDialog draw it by default: it cannot be undone.
 */

import "./now-playing-words.ts";

import type { TogetherEndReason } from "@orpheum/sdk/together";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton, ConfirmDialog } from "./confirm-button.tsx";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { useTogetherLeaving } from "./together-leaving.ts";
import type { Membership } from "./together-storage.ts";

/** A guest's way out: their membership, and what their page does once it has ended (how, by reason). */
export interface GuestLeaving {
  readonly membership: Membership;
  readonly onLeft: (reason: TogetherEndReason) => void;
}

/** The question's words, the pop-up's and the ‹'s alike (P18). */
function useLeaveWords(): {
  readonly question: string;
  readonly consequence: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
} {
  const { t } = useTranslation();
  return {
    question: t("together.leaveQuestion"),
    consequence: t("together.leaveConsequence"),
    confirmLabel: t("together.leave"),
    cancelLabel: t("nowPlaying.keepWatching"),
  };
}

/** A guest's Leave (P18, P19): red, pressed it asks first; confirmed, the membership ends. */
export function LeaveButton(props: GuestLeaving): JSX.Element {
  const { t } = useTranslation();
  const { isBusy, problem, leave } = useTogetherLeaving((cause) => problemText(t, cause));
  const words = useLeaveWords();
  return (
    <>
      <ConfirmButton
        label={t("together.leave")}
        question={words.question}
        consequence={words.consequence}
        confirmLabel={words.confirmLabel}
        cancelLabel={words.cancelLabel}
        isDisabled={isBusy}
        onConfirm={() => {
          leave(props.membership, props.onLeft);
        }}
      />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/**
 * The same question opened by something other than Leave (the ‹, the browser's Back): ask opens it;
 * question is what to draw meanwhile, null while not asked. Leave ends the membership as LeaveButton's
 * does; Keep watching, Escape or a press outside close it, nothing sent. The request is the caller's
 * hook's, so it outlives the question closing as Leave is pressed. onOpenChange is told as it opens
 * and closes (BackArrow's onQuestionOpenChange).
 */
export function useLeaveQuestion(
  leaving: GuestLeaving | undefined,
  onOpenChange?: (isOpen: boolean) => void,
): {
  readonly ask: () => void;
  readonly isBusy: boolean;
  readonly question: JSX.Element | null;
} {
  const { t } = useTranslation();
  const { isBusy, problem, leave } = useTogetherLeaving((cause) => problemText(t, cause));
  const words = useLeaveWords();
  const [isAsking, setIsAsking] = useState(false);
  const question = (
    <>
      {isAsking && leaving !== undefined ? (
        <ConfirmDialog
          {...words}
          onConfirm={() => {
            leave(leaving.membership, leaving.onLeft);
          }}
          onClose={() => {
            setIsAsking(false);
            onOpenChange?.(false);
          }}
        />
      ) : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
  return {
    ask: () => {
      setIsAsking(true);
      onOpenChange?.(true);
    },
    isBusy,
    question: isAsking || problem !== undefined ? question : null,
  };
}
