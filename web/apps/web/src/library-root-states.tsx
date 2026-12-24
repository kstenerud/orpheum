// SPDX-License-Identifier: MPL-2.0

import "./libraries-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { TFunction } from "i18next";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { WarningIcon } from "./icons.tsx";

type Root = components["schemas"]["RootBody"];
type Unread = components["schemas"]["UnreadBody"];

/** The user and group a folder's node reads as, when it has said them. */
interface NodeAccount {
  readonly uid: number;
  readonly gid: number;
}

/**
 * What waits for the admin in one library folder, beneath it on its library's page (D832 §4–5): since
 * when it and each disk inside it have been offline, the removals its scan holds back with the first
 * of their names before the one button that removes them, and what its scans could not read.
 */
export function RootStates(props: {
  readonly root: Root;
  /** Removes what the held-back scan would remove; the folder's scan then runs again. */
  readonly onApproveRemovals: () => void;
}): JSX.Element {
  const { root } = props;
  return (
    <>
      <RootOffline root={root} />
      {root.lastScanOutcome === "withheld" && root.waiting !== undefined ? (
        <WaitingRemovals root={root} waiting={root.waiting} onRemove={props.onApproveRemovals} />
      ) : null}
      <UnreadPaths root={root} />
    </>
  );
}

/**
 * Since when the folder, and each disk mounted inside it, scans have found missing: nothing of theirs
 * is removed until an admin says they are gone or a scan finds them (D41, D231 §7).
 */
function RootOffline(props: { readonly root: Root }): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const offline = props.root.offline ?? [];
  if (offline.length === 0) {
    return null;
  }
  return (
    <div className="root-states__offline">
      <ul>
        {offline.map((missing) => {
          const since = dateTimeText(missing.offlineAtMs, i18n.language);
          return (
            <li key={missing.mountPath ?? ""}>
              <WarningIcon />
              {missing.mountPath === undefined
                ? t("libraries.offline", { since })
                : t("libraries.offlineDisk", { path: missing.mountPath, since })}
            </li>
          );
        })}
      </ul>
      <p>{t("libraries.offlineHelp")}</p>
    </div>
  );
}

/**
 * The removals a folder's scan holds back for the admin (D208 §3, D277 §2): why, since when, how many
 * and the first of their names, then the button that removes them, so what it removes is read before
 * it is pressed. What the scan saw plays meanwhile.
 */
function WaitingRemovals(props: {
  readonly root: Root;
  readonly waiting: NonNullable<Root["waiting"]>;
  readonly onRemove: () => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { waiting } = props;
  const named = waiting.firstPaths ?? [];
  return (
    <div className="root-states__waiting">
      <p>
        <WarningIcon />
        {t("libraries.waitingRoot", {
          count: waiting.fileCount,
          since: dateTimeText(waiting.waitingAtMs, i18n.language),
          reason: props.root.withheldReason ?? "",
        })}
      </p>
      <p>{t("libraries.waitingExplain")}</p>
      <ul>
        {named.map((path) => (
          <li key={path}>
            <code dir="auto">{path}</code>
          </li>
        ))}
      </ul>
      {waiting.fileCount > named.length ? (
        <p>{t("libraries.waitingMore", { count: waiting.fileCount - named.length })}</p>
      ) : null}
      <ConfirmButton
        label={t("libraries.waitingRemove", { count: waiting.fileCount })}
        question={t("libraries.waitingRemoveQuestion", { count: waiting.fileCount })}
        consequence={t("libraries.waitingRemoveConsequence", { count: waiting.fileCount })}
        confirmLabel={t("libraries.waitingRemoveConfirm")}
        onConfirm={props.onRemove}
      />
    </div>
  );
}

/**
 * What the folder's scans could not read (D163 §8, D277 §3): each with the platform's error, its
 * owner, group and mode, and the user and group its node reads as, so the admin can make it readable
 * to them.
 */
function UnreadPaths(props: { readonly root: Root }): JSX.Element | null {
  const { t } = useTranslation();
  const { root } = props;
  const unread = root.unread ?? [];
  if (unread.length === 0) {
    return null;
  }
  const node =
    root.nodeUid === undefined || root.nodeGid === undefined
      ? undefined
      : { uid: root.nodeUid, gid: root.nodeGid };
  return (
    <div className="root-states__unread">
      <h4>{t("libraries.unread")}</h4>
      <ul>
        {unread.map((path) => {
          const detail = path.errorDetail;
          return (
            <li key={path.path}>
              <p>
                <WarningIcon />
                <code dir="auto">{path.path}</code>{" "}
                {t("libraries.unreadWhy", {
                  text: detail.text,
                  owner: detail.ownerUid,
                  group: detail.groupGid,
                  mode: detail.modeText,
                })}
              </p>
              <p>{unreadFixText(t, path, node)}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * What to do about something a scan could not read: make it readable to the node only when it was
 * refused for permission, or its owner, group and mode show the node cannot read it; a file FFmpeg
 * could not read looks damaged, and any other failure is the disk's or share's (the first beta
 * install, 2026-11-19, #19b: a world-readable file FFmpeg could not read was told to chown).
 */
function unreadFixText(t: TFunction, path: Unread, node: NodeAccount | undefined): string {
  if (path.code === "permissionDenied" || (node !== undefined && !isReadableTo(path, node))) {
    return node === undefined
      ? t("libraries.unreadFixUnknownNode")
      : t("libraries.unreadFix", { uid: node.uid, gid: node.gid });
  }
  return path.code === "probeFailed" ? t("libraries.unreadDamaged") : t("libraries.unreadOther");
}

/**
 * Whether the path's owner, group and mode ("-rw-r-----") let the node's user and group read it;
 * true when they are not known, the node's other groups not being known either.
 */
function isReadableTo(path: Unread, node: NodeAccount): boolean {
  const { modeText, ownerUid, groupGid } = path.errorDetail;
  if (modeText.length < 10 || ownerUid < 0 || node.uid === 0) {
    return true;
  }
  // The owner's read bit, the group's, then everyone's, as ls shows them.
  if (ownerUid === node.uid) {
    return modeText[1] === "r";
  }
  return modeText[groupGid === node.gid ? 4 : 7] === "r";
}
