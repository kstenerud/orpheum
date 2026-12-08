// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";

import type { TFunction } from "i18next";
import type { JSX, MouseEvent } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { StatusNote } from "./status-note.tsx";
import type { UnreadSetting, UnreadSettings } from "./unread-settings.ts";
import { focusWithNoRing } from "./focus-navigation.ts";

/** The fold's id on Settings' index, which its Needs you line leads to. */
const unreadFoldId = "settings-unread";

/**
 * Opens the fold in place of following the link, and puts focus on its summary with no ring: the page
 * moved focus there, not the person's key, as its other moves of focus show none (the owner,
 * 2026-12-07).
 */
function openFold(event: MouseEvent<HTMLAnchorElement>): void {
  const fold = document.getElementById(unreadFoldId);
  if (!(fold instanceof HTMLDetailsElement)) {
    return;
  }
  event.preventDefault();
  fold.open = true;
  const summary = fold.querySelector("summary");
  if (summary !== null) {
    focusWithNoRing(summary);
  }
}

/**
 * Needs you's line for the settings this release does not read (pages-spec-3), leading to their
 * fold on the index, which it opens: nothing while there are none.
 */
export function UnreadLine(props: { readonly count: number }): JSX.Element | null {
  const { t } = useTranslation();
  if (props.count === 0) {
    return null;
  }
  return (
    <li>
      <a href={`#${unreadFoldId}`} onClick={openFold}>
        {props.count === 1
          ? t("settings.unread.lineOne")
          : t("settings.unread.line", { count: props.count })}
      </a>
    </li>
  );
}

/**
 * The settings this release does not read, folded on Settings' index, each with its value and why,
 * and deleting one only once confirmed (D202 §2). Nothing shows while there are none.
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
