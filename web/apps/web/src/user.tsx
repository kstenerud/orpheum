// SPDX-License-Identifier: MPL-2.0

import "./people-words.ts";

import { realmName } from "@orpheum/sdk/realm";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Device, Rename, UserPageBody } from "./accounts.ts";
import { BusyGroup } from "./busy-group.tsx";
import { ConfirmButton } from "./confirm-button.tsx";
import { dateText, dateTimeText } from "./date-time-text.ts";
import { SignInFailures } from "./sign-in-failures.tsx";
import { ActivateDevice } from "./device-activation.tsx";
import { TextField } from "./field.tsx";
import { FormRow } from "./form-row.tsx";
import { IssuedInvitationView, type IssuedInvitation } from "./users.tsx";
import { personWords, registrationText } from "./person-words.ts";
import { fieldProblemText } from "./problem.ts";
import { useMe } from "./signed-in-me.ts";
import { rolesListedOf, useRolesRead } from "./roles.ts";
import { useSectionGiven, UserSectionsContext } from "./page-sections.ts";
import { Page } from "./page.tsx";
import { RoleChooser } from "./people-dialogs.tsx";
import { usePersonChanges, type PersonChanges } from "./person-changes.ts";
import { usePersonRead } from "./person-read.ts";
import { NoLibraryNote } from "./roles-section.tsx";
import { PasswordField } from "./password-field.tsx";
import { useServices } from "./services.ts";
import { Loaded } from "./loaded.tsx";
import { useRequest } from "./use-request.ts";
import { RecentDevices } from "./your-devices.tsx";
import { StatusNote, useSaveState } from "./status-note.tsx";
import { SubmitButton } from "./submit-button.tsx";

/**
 * One person, for the admin: their name, which can be changed; a reset password link, one at a
 * time, until when it is live, Cancel and Renew (D466), or for one not registered yet a new
 * registration link; a device of theirs activated by the code it shows (D288 §2); their devices, which can be removed;
 * what they have watched (the owner, 2026-09-27); and removing them, which an admin cannot do to
 * themselves (S40).
 */
export function UserPage(props: { readonly userId: number }): JSX.Element {
  const { t } = useTranslation();
  const { me } = useMe();
  const isSelf = me.state === "loaded" && me.value.id === props.userId;
  const isRemovable = me.state === "loaded" && !isSelf;
  // The page's first read stands for the person's, their devices' and the roles' (person-read.ts).
  // Who is signed in is the shell's (D478).
  const { read, person, reloadUser, devices, reloadDevices } = usePersonRead(props.userId);
  const { actions, issued, isBusy, problem } = usePersonActions(usePersonChanges(props.userId), {
    reloadUser,
    reloadDevices,
  });
  return (
    <UserSectionsContext value={read}>
      <BusyGroup isBusy={isBusy}>
        <section className="person">
          <Loaded
            resource={person}
            render={(value) => (
              <Page
                heading={value.user.name}
                upward={{
                  crumbs: [
                    {
                      label: t("people.heading"),
                      to: { screen: "users" },
                      isIt: (route) => route.screen === "users",
                    },
                  ],
                  here: value.user.name,
                }}
              >
                <PersonHead
                  person={value}
                  actions={actions}
                  isRemovable={isRemovable}
                  isSelf={isSelf}
                  onActivated={reloadDevices}
                />
                <OwnLink person={value} onRevoke={actions.revokeOwnLink} />
                <ResetLink person={value} actions={actions} />
                <SignInFailures account={value.user} name={value.user.name} />
                {issued === undefined ? null : <IssuedInvitationView issued={issued} />}
                {problem === undefined ? null : (
                  <StatusNote told={{ kind: "problem", text: problem }} />
                )}
                {/* Under the person's Loaded, so the page is one Loading until its first read
                    lands, not a heading the person's head then pushes down (the late-redraws
                    audit's finding 12, 2026-11-28). */}
                <h2>{t("person.devices")}</h2>
                <Loaded
                  resource={devices}
                  render={(list) => <RecentDevices devices={list} onRemove={actions.remove} />}
                />
              </Page>
            )}
          />
        </section>
      </BusyGroup>
    </UserSectionsContext>
  );
}

/** What the admin does to a person. */
interface PersonActions {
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
  const saved = async <Answer,>(request: Promise<Answer>): Promise<Answer> => {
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
function usePersonActions(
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

/**
 * Until when the person's own link leads them back through a discovery, and ending it; nothing while
 * they have none (D292 §4).
 */
function OwnLink(props: {
  readonly person: UserPageBody;
  readonly onRevoke: () => void;
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { user, ownLinkExpiresAtMs } = props.person;
  if (ownLinkExpiresAtMs === undefined) {
    return null;
  }
  return (
    <div className="person__own-link">
      <p>{t("person.ownLink", { date: dateText(ownLinkExpiresAtMs, i18n.language) })}</p>
      <ConfirmButton
        label={t("person.revokeOwnLink")}
        question={t("person.revokeOwnLinkQuestion", { name: user.name })}
        consequence={t("person.revokeOwnLinkConsequence", { name: user.name })}
        confirmLabel={t("person.revokeOwnLinkConfirm")}
        onConfirm={props.onRevoke}
      />
    </div>
  );
}

/**
 * Until when a registered person's reset password link is live, with Cancel, which ends it, and
 * Renew, which makes a new one in its place and shows it; never the outstanding link itself, and
 * nothing while there is none (D466 §4).
 */
function ResetLink(props: {
  readonly person: UserPageBody;
  readonly actions: PersonActions;
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { user, resetLinkExpiresAtMs } = props.person;
  if (!user.hasPassword || resetLinkExpiresAtMs === undefined) {
    return null;
  }
  return (
    <div className="person__reset-link">
      <p>{t("person.resetLink", { date: dateTimeText(resetLinkExpiresAtMs, i18n.language) })}</p>
      <div className="page-actions">
        <ConfirmButton
          label={t("person.cancelResetLink")}
          question={t("person.cancelResetLinkQuestion", { name: user.name })}
          consequence={t("person.cancelResetLinkConsequence", { name: user.name })}
          confirmLabel={t("person.cancelResetLinkConfirm")}
          onConfirm={props.actions.cancelResetLink}
        />
        <ConfirmButton
          label={t("person.renewResetLink")}
          question={t("person.renewResetLinkQuestion", { name: user.name })}
          isHarmless
          consequence={t("person.renewResetLinkConsequence", { name: user.name })}
          confirmLabel={t("person.renewResetLinkConfirm")}
          onConfirm={() => {
            props.actions.issueLink(user.name, true);
          }}
        />
      </div>
    </div>
  );
}

/**
 * The button that makes a person's link: for a registered person a reset password link (D466 §1),
 * which, while one is outstanding, ResetLink's Renew stands in for; for one not yet registered a
 * first link, any sent before staying live (D318 §1).
 */
function NewLinkButton(props: {
  readonly person: UserPageBody;
  readonly actions: PersonActions;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { user, resetLinkExpiresAtMs } = props.person;
  if (!user.hasPassword) {
    return (
      <ConfirmButton
        label={t("people.newLink")}
        question={t("people.newLinkQuestion", { name: user.name })}
        isHarmless
        consequence={t("people.newLinkConsequence", { name: user.name })}
        confirmLabel={t("people.newLinkConfirm")}
        onConfirm={() => {
          props.actions.issueLink(user.name, false);
        }}
      />
    );
  }
  if (resetLinkExpiresAtMs !== undefined) {
    return null;
  }
  return (
    <ConfirmButton
      label={t("person.newResetLink")}
      question={t("person.newResetLinkQuestion", { name: user.name })}
      isHarmless
      consequence={t("person.newResetLinkConsequence", { name: user.name })}
      confirmLabel={t("person.newResetLinkConfirm")}
      onConfirm={() => {
        props.actions.issueLink(user.name, true);
      }}
    />
  );
}

/**
 * A person's name, whether they have a password, the admin's actions on them in one row under it (New
 * reset password link, or New link for one not yet registered, and Remove where they may be
 * removed; ui-audit-2026-11-04.md §3, A person), their settings, each saved at once, and
 * activating a device of theirs. Nothing of what they watch: that is not shown to an admin (D643 §7).
 */
function PersonHead(props: {
  readonly person: UserPageBody;
  readonly actions: PersonActions;
  readonly isRemovable: boolean;
  readonly isSelf: boolean;
  readonly onActivated: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { user } = props.person;
  return (
    <>
      <p>{registrationText(t, user)}</p>
      <div className="page-actions person__actions">
        <NewLinkButton person={props.person} actions={props.actions} />
        {props.isRemovable ? (
          <ConfirmButton
            label={t("person.remove", { name: user.name })}
            question={t("person.removeQuestion", { name: user.name })}
            consequence={t("person.removeConsequence", { name: user.name })}
            confirmLabel={t("person.removeConfirm")}
            onConfirm={props.actions.removeUser}
          />
        ) : null}
      </div>
      <NameField name={user.name} isSelf={props.isSelf} onRename={props.actions.rename} />
      <SavedField
        label={t("people.adminNote")}
        initialValue={user.adminNote ?? ""}
        onSave={props.actions.setNote}
        isOptional
        maxLength={200}
      />
      <RoleChoice current={user.role} onSave={props.actions.giveRole} />
      <ActivateDevice userId={user.id} onActivated={props.onActivated} />
    </>
  );
}

/**
 * The person's role, their whole access, which the admin may change (D243 §4); saved as it is chosen
 * (the owner, 2026-11-04, Q5), saying Saved, or the refusal, beside it.
 */
function RoleChoice(props: {
  readonly current: string;
  readonly onSave: (role: string) => Promise<void>;
}): JSX.Element {
  const [roles] = useRolesRead(
    useSectionGiven(UserSectionsContext, (sections) => ({
      value: rolesListedOf(sections.roles),
    })),
  );
  const [role, setRole] = useState(props.current);
  const { told, save } = useSaveState();
  const names =
    roles.state === "loaded" ? roles.value.roles.map((each) => each.name) : [props.current];
  return (
    <div className="form-row">
      <RoleChooser
        roleNames={names}
        role={role}
        onChoose={(chosen) => {
          setRole(chosen);
          void save(() => props.onSave(chosen));
        }}
      />
      <StatusNote told={told} />
      <NoLibraryNote
        roles={roles.state === "loaded" ? roles.value.roles : undefined}
        roleName={role}
      />
    </div>
  );
}

/**
 * The person's name, saved at once as SavedField's field is, saying what a name may hold (D738 §4).
 * A change beyond its case changes the name they sign in from away by (D738 §2): the admin renaming
 * themselves gives their password too, and the name waits for it; renaming someone else drops their
 * key, which the field then says, with how they make it again.
 */
function NameField(props: {
  readonly name: string;
  readonly isSelf: boolean;
  readonly onRename: (rename: Rename) => Promise<boolean>;
}): JSX.Element {
  const { t } = useTranslation();
  const [value, setValue] = useState(props.name);
  const [sent, setSent] = useState<string | undefined>(props.name);
  // The name the server has, which a change of case alone keeps the key of.
  const [saved, setSaved] = useState(props.name);
  const [password, setPassword] = useState("");
  const [droppedFor, setDroppedFor] = useState<string | undefined>(undefined);
  const { told, save } = useSaveState();
  const isPasswordNeeded = props.isSelf && realmName(value) !== realmName(saved);
  const send = (): void => {
    if (value === sent || value.trim() === "" || (isPasswordNeeded && password === "")) {
      return;
    }
    setSent(value);
    void save(async () => {
      const isAwayKeyDropped = await props.onRename(
        isPasswordNeeded ? { name: value, currentPassword: password } : { name: value },
      );
      setSaved(value);
      setPassword("");
      setDroppedFor(isAwayKeyDropped ? value : undefined);
    }).then((isSaved) => {
      if (!isSaved) {
        setSent(undefined);
      }
    });
  };
  return (
    <FormRow onSubmit={send}>
      <TextField
        label={t("people.name")}
        hint={t("people.nameRule")}
        maxLength={100}
        isVerbatim
        value={value}
        onChange={setValue}
        onBlur={send}
      />
      {isPasswordNeeded ? (
        <RenamePassword
          value={password}
          onChange={(typed) => {
            setPassword(typed);
            setSent(undefined);
          }}
        />
      ) : null}
      <StatusNote told={told} />
      {droppedFor === undefined ? null : <p>{t("person.awayKeyDropped", { name: droppedFor })}</p>}
    </FormRow>
  );
}

/** The admin's own password, which renaming themselves waits for, and the button that sends both. */
function RenamePassword(props: {
  readonly value: string;
  readonly onChange: (password: string) => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <PasswordField
        label={t("person.renamePassword")}
        hint={t("person.renamePasswordHint")}
        autoComplete="current-password"
        value={props.value}
        onChange={props.onChange}
      />
      <SubmitButton label={t("person.rename")} isBusy={false} />
    </>
  );
}

/**
 * One text field of the person's, saved at once (the owner, 2026-11-04, Q5): on Enter or on leaving
 * it, and only a value not already sent; an optional one may be left empty. Saved, or the refusal,
 * shows beside it.
 */
function SavedField(props: {
  readonly label: string;
  readonly initialValue: string;
  readonly onSave: (value: string) => Promise<void>;
  readonly isOptional?: boolean;
  readonly maxLength?: number;
}): JSX.Element {
  const [value, setValue] = useState(props.initialValue);
  const [sent, setSent] = useState<string | undefined>(props.initialValue);
  const { told, save } = useSaveState();
  const send = (): void => {
    if (value === sent || (props.isOptional !== true && value.trim() === "")) {
      return;
    }
    setSent(value);
    void save(() => props.onSave(value)).then((isSaved) => {
      if (!isSaved) {
        setSent(undefined);
      }
    });
  };
  return (
    <FormRow onSubmit={send}>
      <label>
        {props.label}{" "}
        <input
          required={props.isOptional !== true}
          maxLength={props.maxLength ?? 100}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
          onBlur={send}
        />
      </label>
      <StatusNote told={told} />
    </FormRow>
  );
}
