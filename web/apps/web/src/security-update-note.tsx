// SPDX-License-Identifier: MPL-2.0

import { useTranslation } from "react-i18next";

import { useSnoozed } from "./browser-flags.ts";
import { Link } from "./link.tsx";
import { snoozedKey } from "./update.tsx";
import { useUpdate } from "./update-hooks.ts";
import type { BannerNotice } from "./banner-notice.ts";

/**
 * The banner above every page while the server's version has a security fix pending, for its admins
 * alone (security-updates.md Part B), a warning Banner (D538 §1): what the fix is and Update now, the
 * way to Updates and backups, whose steps give the command that installs it. It cannot be
 * dismissed while the fix is pending; Remind me tomorrow hides it, that version's, in this browser
 * for a day, kept in its storage, which a browser that refuses storage keeps for the page's life
 * alone. A newer release with no security fix is no banner: the settings page says it. Everyone else
 * sees nothing, and nothing is asked of the server for them.
 */
export function useSecurityUpdateNotice(isAdmin: boolean): BannerNotice | undefined {
  const { t } = useTranslation();
  const update = useUpdate(isAdmin);
  const fix = update.state === "loaded" ? update.value?.security : undefined;
  const [isSnoozed, snooze] = useSnoozed(snoozedKey, fix?.fixedIn);
  if (!isAdmin || update.state !== "loaded" || fix === undefined || isSnoozed) {
    return undefined;
  }
  return {
    key: "security update",
    tone: "warning",
    text: t("update.banner", { version: fix.fixedIn, summary: fix.summary.replace(/\.$/u, "") }),
    actions: <Link to={{ screen: "update" }}>{t("update.updateNow")}</Link>,
    putAway: {
      kind: "remind tomorrow",
      onRemind: snooze,
    },
  };
}
