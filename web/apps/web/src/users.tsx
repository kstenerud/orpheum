// SPDX-License-Identifier: MPL-2.0

import "./people-words.ts";

import "./users.css";

import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { Page } from "./page.tsx";
import { useTranslation } from "react-i18next";

import { registrationUrl, type Account, type Invitation } from "./accounts.ts";
import { GridList } from "./grid-list.tsx";
import { InvitationDialog, InvitationsSection } from "./invitations-section.tsx";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { CreateAccountDialog, InviteDialog, type RoleChoices } from "./people-dialogs.tsx";
import { accountStatusText } from "./person-words.ts";
import { QrCode } from "./qr-code.tsx";
import { usePeopleReads } from "./people-read.ts";
import { roleLabel, type RolesListed } from "./roles.ts";
import { RoleDialog } from "./role-dialog.tsx";
import { RolesSection } from "./roles-section.tsx";
import { useServices } from "./services.ts";
import { Section } from "./section.tsx";
import { Share } from "./share.tsx";
import type { Resource } from "./use-resource.ts";
import { Button } from "./button.tsx";

/** What the admin last issued, to pass on: a person's link or a device's code. */
export interface IssuedInvitation {
  readonly name: string;
  readonly invitation: components["schemas"]["IssuedSecretBody"];
  /** A registered person's reset password link (D466), headed as one. */
  readonly isReset?: boolean;
}

/**
 * The dialog the page has open, if any: one of the three that make something, a role's (a new one
 * with no roleId, else that role) or an invitation's.
 */
type DialogState =
  | { readonly kind: "account" | "inviting" }
  | { readonly kind: "role"; readonly roleId?: number }
  | {
      readonly kind: "invitation";
      readonly invitation: Invitation;
      readonly link: components["schemas"]["IssuedSecretBody"] | undefined;
    };

/** The accounts, with the buttons that make a person: Invite someone, the main one, then Create account. */
function AccountsSection(props: {
  readonly accounts: Resource<Account[]>;
  readonly onOpen: (open: DialogState) => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <Section
      id="people-accounts"
      heading={t("people.accounts")}
      actions={
        <>
          <Button
            variant="main"
            onClick={() => {
              props.onOpen({ kind: "inviting" });
            }}
          >
            {t("people.inviteSomeone")}
          </Button>
          <button
            type="button"
            onClick={() => {
              props.onOpen({ kind: "account" });
            }}
          >
            {t("people.createAccount")}
          </button>
        </>
      }
    >
      <Loaded resource={props.accounts} render={(list) => <UsersList accounts={list} />} />
    </Section>
  );
}

/**
 * The household, for the admin (D399, revising D218 and D246 §2; D833): three sections, each with
 * its buttons in its heading, each opening a dialog with its controls: the accounts, each leading to
 * the person's page, with Invite someone (the main one) and Create account; the invitations, each
 * opening its dialog; and the roles, each leading to the role's page, with Create role. The invitations are read apart from the page's read
 * (usePeopleReads), so they come after the accounts, their Loading there: above them, they pushed
 * the accounts down as they answered, or let them up (the owner, 2026-11-28). A new invitation opens its own dialog at once, with
 * the link to pass on; a new account or role opens nothing.
 */
export function Users(): JSX.Element {
  const { t } = useTranslation();
  const { accounts, reloadAccounts, invitations, reloadInvitations, roles, reloadRoles } =
    usePeopleReads();
  const roleList = roles.state === "loaded" ? roles.value.roles : undefined;
  const choices = { roleNames: roleList?.map((role) => role.name) ?? ["user"], roles: roleList };
  const [open, setOpen] = useState<DialogState | undefined>(undefined);
  const close = (): void => {
    setOpen(undefined);
  };
  return (
    <Page heading={t("people.heading")}>
      <AccountsSection accounts={accounts} onOpen={setOpen} />
      <Loaded
        resource={invitations}
        render={(list) => (
          <InvitationsSection
            invitations={list}
            onOpen={(invitation) => {
              setOpen({ kind: "invitation", invitation, link: undefined });
            }}
          />
        )}
      />
      <Loaded
        resource={roles}
        render={(listed) => (
          <RolesSection
            roles={listed.roles}
            onCreate={() => {
              setOpen({ kind: "role" });
            }}
            onOpen={(role) => {
              setOpen({ kind: "role", roleId: role.id });
            }}
          />
        )}
      />
      <OpenDialog
        open={open}
        choices={choices}
        roles={roles}
        onClose={close}
        onOpen={setOpen}
        onChanged={{ reloadAccounts, reloadInvitations, reloadRoles }}
      />
    </Page>
  );
}

/** The dialog the page has open, if any, and what the page reloads once it has changed something. */
function OpenDialog(props: {
  readonly open: DialogState | undefined;
  readonly choices: RoleChoices;
  /** The page's roles, which the role dialog shows: it reads none of its own (D478). */
  readonly roles: Resource<RolesListed>;
  readonly onClose: () => void;
  readonly onOpen: (open: DialogState) => void;
  readonly onChanged: {
    readonly reloadAccounts: () => void;
    readonly reloadInvitations: () => void;
    readonly reloadRoles: () => void;
  };
}): JSX.Element {
  return (
    <>
      {props.open?.kind === "role" ? (
        <RoleDialog
          roleId={props.open.roleId}
          roles={props.roles}
          onSaved={props.onChanged.reloadRoles}
          onClose={() => {
            props.onClose();
            props.onChanged.reloadRoles();
          }}
        />
      ) : null}
      {props.open?.kind === "account" ? (
        <CreateAccountDialog
          choices={props.choices}
          onClose={props.onClose}
          onCreated={() => {
            props.onClose();
            props.onChanged.reloadAccounts();
            props.onChanged.reloadRoles();
          }}
        />
      ) : null}
      {props.open?.kind === "inviting" ? (
        <InviteDialog
          choices={props.choices}
          onClose={props.onClose}
          onInvited={(invitation, link) => {
            props.onOpen({ kind: "invitation", invitation, link });
            props.onChanged.reloadInvitations();
          }}
        />
      ) : null}
      {props.open?.kind === "invitation" ? (
        <InvitationDialog
          invitation={props.open.invitation}
          link={props.open.link}
          onClose={props.onClose}
          onWithdrawn={() => {
            props.onClose();
            props.onChanged.reloadInvitations();
          }}
        />
      ) : null}
    </>
  );
}

/**
 * What was just issued, to pass on: a link also as a QR code a phone's camera opens (D218 §1). A
 * reset link is shown here once, when made, and never again (D466 §4).
 */
export function IssuedInvitationView(props: { readonly issued: IssuedInvitation }): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { issued } = props;
  const text = registrationUrl(navigation.origin(), issued.invitation);
  return (
    <div className="people__issued">
      <h2>
        {t(issued.isReset === true ? "people.issuedReset" : "people.issued", { name: issued.name })}
      </h2>
      <QrCode text={text} label={t("people.qrLabel", { name: issued.name })} />
      <Share text={text} invitation={issued.invitation} />
    </div>
  );
}

/**
 * Everyone, each leading to their page (the owner, 2026-09-27): name, the admin's note, role, and
 * that they have not used their link yet (pages-spec-2); nothing of what they watch (D643 §7).
 */
export function UsersList(props: { readonly accounts: readonly Account[] }): JSX.Element {
  const { t } = useTranslation();
  return (
    <GridList
      isStacked
      rows={props.accounts}
      rowKey={(account) => String(account.id)}
      columns={[
        { key: "name", text: "truncate", cell: (account) => account.name },
        { key: "note", text: "wrap", cell: (account) => account.adminNote },
        { key: "role", text: "fit", cell: (account) => roleLabel(t, account.role) },
        { key: "status", text: "wrap", cell: (account) => accountStatusText(t, account) },
      ]}
      target={(account, drawn) => <Link to={{ screen: "user", userId: account.id }} {...drawn} />}
      isArrival
    />
  );
}
