// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of user.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./people-words.ts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Device, Rename } from "./accounts.ts";
import type { IssuedInvitation } from "./users-model.ts";
import { personWords } from "./person-words.ts";
import { fieldProblemText } from "./problem.ts";
import type { PersonChanges } from "./person-changes.ts";
import { useServices } from "./services.ts";
import { useRequest } from "./use-request.ts";

/** What the admin does to a person. */
export interface PersonActions {
  /** Renames them, with the admin's own password renaming themselves: whether their key was dropped. */
  readonly rename: (rename: Rename) => Promise<boolean>;
  readonly setNote: (note: string) => Promise<void>;
  readonly giveRole: (role: string) => Promise<void>;
  readonly issueLink: (name: string, isReset: boolean) => void;
  readonly cancelResetLink: () => void;
  readonly remove: (device: Device) => void;
  readonly removeUser: () => void;
  readonly revokeOwnLink: () => void;
}

/**
 * The person's settings saved at once: each field says how it went (StatusNote), and the page is
 * read again.
 */
function savedSettings(
  changes: PersonChanges,
  reloadUser: () => void,
): Pick<PersonActions, "rename" | "setNote" | "giveRole"> {
  const saved = async <Answer>(request: Promise<Answer>): Promise<Answer> => {
    const answer = await request;
    reloadUser();
    return answer;
  };
  return {
    rename: (rename: Rename) => saved(changes.rename(rename)),
    setNote: (note: string) => saved(changes.setNote(note)),
    giveRole: (role: string) => saved(changes.giveRole(role)),
  };
}

/** What the admin does to a person, one request at a time, and what it issued and why one failed. */
export function usePersonActions(
  changes: PersonChanges,
  reloads: { readonly reloadUser: () => void; readonly reloadDevices: () => void },
): {
  readonly actions: PersonActions;
  readonly issued: IssuedInvitation | undefined;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
} {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const [issued, setIssued] = useState<IssuedInvitation | undefined>(undefined);
  const { isBusy, problem, runRequest } = useRequest((cause) =>
    fieldProblemText(t, cause, personWords(t)),
  );
  // A change to the person, after which their page is read again.
  const change = (request: () => Promise<void>): void => {
    runRequest(async () => {
      await request();
      reloads.reloadUser();
    });
  };
  const actions = {
    ...savedSettings(changes, reloads.reloadUser),
    // A reset link replaces the outstanding one (D466 §2); the page, read again, says until when.
    issueLink: (name: string, isReset: boolean): void => {
      runRequest(async (idempotencyKey) => {
        const invitation = await changes.issueLink(idempotencyKey);
        setIssued({ name, invitation, isReset });
        reloads.reloadUser();
      });
    },
    // The link shown, cancelled, no longer works, so it is no longer shown (D466 §4).
    cancelResetLink: (): void => {
      change(async () => {
        await changes.cancelLinks();
        setIssued(undefined);
      });
    },
    remove: (device: Device): void => {
      runRequest(async () => {
        await changes.removeDevice(device.id);
        reloads.reloadDevices();
      });
    },
    revokeOwnLink: (): void => {
      change(changes.revokeOwnLink);
    },
    removeUser: (): void => {
      runRequest(async () => {
        await changes.remove();
        navigation.go({ screen: "users" });
      });
    },
  };
  return { actions, issued, isBusy, problem };
}
