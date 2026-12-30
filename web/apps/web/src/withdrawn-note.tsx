// SPDX-License-Identifier: MPL-2.0

import { useTranslation } from "react-i18next";

import { useSnoozed } from "./browser-flags.ts";
import { Link } from "./link.tsx";
import { withdrawnSnoozedKey } from "./update.tsx";
import { useUpdate } from "./update-hooks.ts";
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
  const value = update.state === "loaded" ? update.value : undefined;
  const withdrawn = value?.withdrawn;
  const [isSnoozed, snooze] = useSnoozed(withdrawnSnoozedKey, value?.version);
  if (!isAdmin || value === undefined || withdrawn === undefined || isSnoozed) {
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
      onRemind: snooze,
    },
  };
}
