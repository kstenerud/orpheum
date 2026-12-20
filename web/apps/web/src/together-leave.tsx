// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk/together";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { problemText } from "./problem.ts";
import { useTogetherLeaving } from "./together-leaving.ts";
import type { Membership } from "./together-storage.ts";
import { StatusNote } from "./status-note.tsx";

/** A guest's Leave: the membership ends, and with it every device of it. */
export function LeaveButton(props: {
  readonly membership: Membership;
  readonly onLeft: (reason: TogetherEndReason) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { isBusy, problem, leave } = useTogetherLeaving((cause) => problemText(t, cause));
  return (
    <>
      <button
        type="button"
        disabled={isBusy}
        onClick={() => {
          leave(props.membership, props.onLeft);
        }}
      >
        {t("together.leave")}
      </button>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}
