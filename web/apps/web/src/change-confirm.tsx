// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { WarnedChange } from "./change-preview.ts";
import { ConfirmDialog } from "./confirm-button.tsx";

/**
 * The confirm of a change to the libraries' folders whose preview warns of something (D671 §6): what
 * it would do, line by line, then Cancel, focused as it opens, and going ahead. Its action is in the
 * irreversible red only where a line is loud; videos only changing library are said plainly and no
 * louder.
 */
export function ChangeConfirm(props: {
  readonly change: WarnedChange;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { change } = props;
  return (
    <ConfirmDialog
      question={t("libraries.changeQuestion")}
      consequence={t("libraries.changeConsequence")}
      confirmLabel={t("libraries.changeConfirm")}
      isHarmless={!change.warnings.some((warning) => warning.isLoud)}
      lines={change.warnings}
      onConfirm={change.go}
      onClose={props.onClose}
    />
  );
}
