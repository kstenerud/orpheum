// SPDX-License-Identifier: MPL-2.0

import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { showNotice } from "./notice.ts";

/**
 * Tells the guest "You can now control playback" as the host gives them control, from none, while
 * the player shows; taken, the controls go with no word (R24, D752 §7). A player drawn with control
 * already given says nothing.
 */
export function useToldControlGiven(canControl: boolean): void {
  const { t } = useTranslation();
  const couldRef = useRef(canControl);
  useEffect(() => {
    if (canControl && !couldRef.current) {
      showNotice(t("watchTogether.panel.canNowControl"));
    }
    couldRef.current = canControl;
  }, [canControl, t]);
}
