// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { ActionRow } from "./action-row.tsx";
import { ConfirmButton, ConfirmDialog } from "./confirm-button.tsx";
import { Page } from "./page.tsx";
import { problemText } from "./problem.ts";
import type { HostedElsewhere } from "./session-store.ts";
import { signOutQuestion } from "./sign-out-question.ts";
import { StatusNote } from "./status-note.tsx";
import { castsEndingWords } from "./casts-ending.ts";
import { useTakeSeat } from "./seat-elsewhere.ts";
import { useRequest } from "./use-request.ts";

/**
 * The screen a signed-in guest's other device shows while their seat is elsewhere (D867 §14), in
 * place of every page, in a guest by link's words (D871 §10): that they are in the session on
 * ‹device›, with Move here, which takes the seat, or, on the device it was taken from, that their
 * place moved to ‹device›, with Take back. Where moving it here ends casts of theirs, it asks first,
 * naming them (D867 §7); taken back, it asks nothing (D867 §13). Sign out stays, under it.
 */
export function SeatElsewhere(props: {
  readonly seat: HostedElsewhere;
  readonly onSignOut: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const take = useTakeSeat(props.seat.sessionId);
  const { isBusy, problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const [isAsking, setIsAsking] = useState(false);
  const { deviceName, castsEnding = [], isTakenFrom = false } = props.seat;
  const takeHere = (): void => {
    runRequest(async (idempotencyKey) => {
      await take(idempotencyKey);
    });
  };
  return (
    <Page heading={t("watchTogether.heading")} job={seatWords(t, props.seat)}>
      <ActionRow
        main={
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              if (castsEnding.length === 0 || isTakenFrom) {
                takeHere();
              } else {
                setIsAsking(true);
              }
            }}
          >
            {isTakenFrom ? t("watchTogether.takeBack") : t("together.moveHere")}
          </button>
        }
        secondary={
          <ConfirmButton
            {...signOutQuestion(t)}
            label={t("nav.signOut")}
            confirmLabel={t("nav.signOut")}
            onConfirm={props.onSignOut}
          />
        }
      />
      {isAsking ? (
        <ConfirmDialog
          {...castsEndingWords(t, deviceName, castsEnding)}
          question={t("watchTogether.moveHereQuestion")}
          confirmLabel={t("together.moveHere")}
          isHarmless
          onConfirm={takeHere}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </Page>
  );
}

/** Where the seat is, in the session on ‹device› or moved there from here; the device named where known. */
function seatWords(t: TFunction, seat: HostedElsewhere): string {
  const device = seat.deviceName;
  if (seat.isTakenFrom === true) {
    return device === undefined
      ? t("together.over.movedAway")
      : t("watchTogether.movedAwayNamed", { device });
  }
  return device === undefined
    ? t("together.moveHereExplain")
    : t("watchTogether.moveHereExplainNamed", { device });
}
