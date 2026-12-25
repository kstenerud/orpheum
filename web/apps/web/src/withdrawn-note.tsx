// SPDX-License-Identifier: MPL-2.0

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage } from "./browser-storage.ts";
import { Link } from "./link.tsx";
import { isSnoozed, snooze, useUpdate, withdrawnSnoozedKey } from "./update.tsx";
import type { BannerNotice } from "./banner-notice.ts";

/**
 * The banner above every page while the publisher has withdrawn the version the server runs, for its
 * admins alone (D852 §2), a warning Banner built as the security update's is (security-update-note.tsx):
 * the version and why, and What to do, the way to Updates and backups, which gives the publisher's
 * advice. It cannot be dismissed while the version stays withdrawn; Remind me tomorrow hides it, that
 * version's, in this browser for a day. Everyone else sees nothing, and nothing is asked of the server
 * for them.
 */
export function useWithdrawnNotice(isAdmin: boolean): BannerNotice | undefined {
  const { t } = useTranslation();
  const update = useUpdate(isAdmin);
  const [snoozedVersion, setSnoozedVersion] = useState<string | undefined>(undefined);
  // The page's time when drawn first: a snooze that ends while the page stays open shows again at
  // its next load.
  const [shownAtMs] = useState(() => Date.now());
  const value = update.state === "loaded" ? update.value : undefined;
  const withdrawn = value?.withdrawn;
  if (
    !isAdmin ||
    value === undefined ||
    withdrawn === undefined ||
    snoozedVersion === value.version ||
    isSnoozed(browserStorage(), { key: withdrawnSnoozedKey, what: value.version }, shownAtMs)
  ) {
    return undefined;
  }
  const { version } = value;
  return {
    key: "release withdrawn",
    tone: "warning",
    text: t("update.withdrawn.banner", { version, why: withdrawn.why.replace(/\.$/u, "") }),
    actions: <Link to={{ screen: "update" }}>{t("update.withdrawn.whatToDo")}</Link>,
    putAway: {
      kind: "remind tomorrow",
      onRemind: () => {
        snooze(browserStorage(), { key: withdrawnSnoozedKey, what: version }, Date.now());
        setSnoozedVersion(version);
      },
    },
  };
}
