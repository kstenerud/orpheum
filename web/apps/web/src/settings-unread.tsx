// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";

import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { StatusNote } from "./status-note.tsx";
import type { UnreadSetting, UnreadSettings } from "./unread-settings.ts";

/** The fold's id at the foot of Advanced settings. */
const unreadFoldId = "settings-unread";

/**
 * The settings this release does not read, folded at the foot of Advanced settings, each with its
 * value and why, and deleting one only once confirmed (D202 §2). They need no one, so Needs you never
 * lists them (ruling K57). Nothing shows while there are none.
 */
export function UnreadSettingsFold(props: { readonly unread: UnreadSettings }): JSX.Element | null {
  const { t } = useTranslation();
  const { listed, isBusy, problem, remove } = props.unread;
  if (listed.length === 0 && problem === undefined) {
    return null;
  }
  return (
    <details id={unreadFoldId} className="settings__fold">
      <summary>{t("settings.unread.heading")}</summary>
      <p>{t("settings.unread.what")}</p>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
      <ul>
        {listed.map((setting) => (
          <li key={setting.key}>
            {unreadText(t, setting)}{" "}
            <ConfirmButton
              label={t("settings.unread.delete")}
              labelForReader={t("settings.unread.deleteFor", { key: setting.key })}
              isDisabled={isBusy}
              question={t("settings.unread.question", { key: setting.key })}
              consequence={t("settings.unread.consequence", { key: setting.key })}
              confirmLabel={t("settings.unread.confirm")}
              onConfirm={() => {
                remove(setting.key);
              }}
            />
          </li>
        ))}
      </ul>
    </details>
  );
}

/** What an unread setting holds, and why nothing reads it. */
function unreadText(t: TFunction, setting: UnreadSetting): string {
  const value = JSON.stringify(setting.value);
  return setting.retiredIn === undefined || setting.retiredIn === ""
    ? t("settings.unread.typo", { key: setting.key, value })
    : t("settings.unread.retired", {
        key: setting.key,
        value,
        release: setting.retiredIn,
        reason: setting.retiredReason ?? "",
      });
}
