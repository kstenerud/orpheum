// SPDX-License-Identifier: MPL-2.0

import { idempotent, newIdempotencyKey } from "./idempotent.ts";
import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { linkKinds, readSecret } from "@orpheum/sdk/link";
import { allPages, pageLimitMax } from "@orpheum/sdk/pages";
import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";

import { dataOrThrow, throwIfRefused } from "./problem.ts";
import { thisDevice, type NewDevice } from "./device.ts";
import type { Session } from "./session.ts";

/** One person, as the admin's list shows them. */
export type Account = components["schemas"]["UserEntryBody"];

/**
 * What signing in answers: the new session's token, the device it is on, that device's secret, the
 * proof a later sign-in resumes it by (the third audit's A8), and its locator, which a discovery finds
 * the server by (discovery-core.md K7), and who is signed in, with what the shell reads as it starts (D476).
 */
export type SignInResult = Readonly<
  Pick<components["schemas"]["SessionOutputBody"], "token" | "deviceSecret" | "locator">
> & {
  readonly user: components["schemas"]["UserBody"];
};

/**
 * The link a registration invitation is shared as: its origin, /r, and the secret after #, so the
 * browser never sends it to the server's logs or anyone else (D218 §1, D776 §1). The core names
 * the link, at the discovery's client while one has claimed it, else at this page's origin; one it
 * did not name is made the same way here.
 */
export function registrationUrl(
  origin: string,
  issued: { readonly secret: string; readonly link?: string | undefined },
): string {
  return issued.link ?? `${origin}/${linkKinds.register}#${issued.secret}`;
}

/**
 * The secret a link carries after #, in its one canonical form (D776 §2), or undefined when it
 * carries none a link could: 29 characters of safe32, either case.
 */
export function secretFromHash(hash: string): string | undefined {
  return readSecret(hash.startsWith("#") ? hash.slice(1) : hash);
}

/**
 * The Users page's first read: the accounts' first page, as listAccounts asks it, with what the
 * page's other sections read, the roles (the client-server audit's finding 10).
 */
export async function listAccountsPage(
  api: Api,
): Promise<components["schemas"]["UsersOutputBody"]> {
  return dataOrThrow(
    await api.GET("/users", { params: { query: { limit: pageLimitMax, sections: true } } }),
  );
}

/** Everyone, for the admin: every page of them. */
export async function listAccounts(api: Api): Promise<Account[]> {
  return await allPages(async (query) => {
    const page = dataOrThrow(await api.GET("/users", { params: { query } }));
    return { entries: page.users ?? [], nextCursor: page.nextCursor };
  });
}

/** An account the admin sets up in full: a name, a password, a role, and a note of who it is for. */
export interface NewAccount {
  readonly name: string;
  readonly password: string;
  readonly role: string;
  readonly adminNote: string;
}

/** Sets a person's account up in full (D246 §2). */
export async function createAccount(
  api: Api,
  account: NewAccount,
  idempotencyKey: string,
): Promise<Account> {
  const { adminNote, ...unnoted } = account;
  const body = adminNote === "" ? unnoted : { ...account };
  return dataOrThrow(await api.POST("/users", { body, ...idempotent(idempotencyKey) })).user;
}

/** An invitation not yet used: its role, and the admin's note of who it is for. */
export type Invitation = components["schemas"]["InvitationBody"];

/** Invites someone to make their own account under a role, with a note of who it is for (D246 §2). */
export async function invite(
  api: Api,
  invitation: { readonly role: string; readonly adminNote: string },
  idempotencyKey: string,
): Promise<{ invitation: Invitation; link: components["schemas"]["IssuedSecretBody"] }> {
  return dataOrThrow(
    await api.POST("/invitations", { body: { ...invitation }, ...idempotent(idempotencyKey) }),
  );
}

/** The invitations still waiting, newest first; a used one is not listed (D403). */
export async function listInvitations(api: Api): Promise<Invitation[]> {
  return await allPages(async (query) => {
    const page = dataOrThrow(await api.GET("/invitations", { params: { query } }));
    return { entries: page.invitations ?? [], nextCursor: page.nextCursor };
  });
}

/** Withdraws an invitation still waiting: none of its links admits anyone. */
export async function withdrawInvitation(api: Api, invitationId: number): Promise<void> {
  throwIfRefused(await api.DELETE("/invitations/{id}", { params: { path: { id: invitationId } } }));
}

/** What a link is for: an invitation, or a registration link for the person it names. */
export type LinkKind = components["schemas"]["LinkKindOutputBody"];

/**
 * What a link is for, without using it: asked as its page opens, not by a click, and a question
 * that changes nothing, so each asking is its own (D244 §4).
 */
export async function linkKind(api: Api, secret: string): Promise<LinkKind> {
  return dataOrThrow(
    await api.POST("/registration/link", { body: { secret }, ...idempotent(newIdempotencyKey()) }),
  );
}

/** Changes the admin's note of who a person is for; empty removes it. */
export async function setAdminNote(api: Api, userId: number, adminNote: string): Promise<void> {
  throwIfRefused(
    await api.PUT("/users/{id}/admin-note", {
      params: { path: { id: userId } },
      body: { adminNote },
    }),
  );
}

/**
 * A new registration link for a person: for one with a password, a reset link, which cancels the
 * outstanding one (D466 §2); for one without, a first link, leaving the others live (D318 §1).
 */
export async function issueRegistrationInvitation(
  api: Api,
  userId: number,
  idempotencyKey: string,
): Promise<components["schemas"]["IssuedSecretBody"]> {
  return dataOrThrow(
    await api.POST("/users/{id}/registration-invitation", {
      params: { path: { id: userId } },
      ...idempotent(idempotencyKey),
    }),
  );
}

/**
 * Cancels every outstanding registration link of a person's, a reset password link among them; their
 * password and sessions stay (D318 §3, D466 §4).
 */
export async function cancelRegistrationLinks(api: Api, userId: number): Promise<void> {
  throwIfRefused(
    await api.DELETE("/users/{id}/registration-invitation", { params: { path: { id: userId } } }),
  );
}

/** Signs this device in with a name and password. */
async function signIn(
  api: Api,
  credentials: { readonly name: string; readonly password: string; readonly device: NewDevice },
  idempotencyKey: string,
): Promise<SignInResult> {
  return dataOrThrow(
    await api.POST("/session", { body: { ...credentials }, ...idempotent(idempotencyKey) }),
  );
}

/** Signs this device in as name with password, keeping the session the server answers with. */
export async function signInThisDevice(
  services: { readonly api: Api; readonly session: Session },
  credentials: { readonly name: string; readonly password: string },
  idempotencyKey: string,
): Promise<void> {
  const { api, session } = services;
  const { token, deviceSecret, locator, user } = await signIn(
    api,
    { ...credentials, device: thisDevice(session) },
    idempotencyKey,
  );
  session.signIn(token, { deviceId: user.device?.id, deviceSecret, locator, user });
}

/**
 * Whether the server still needs its first admin, asked before anyone signs in, and, while it does,
 * its address in the house as it knows or guesses it, to a page at home (D452 §4).
 */
export async function setupNeeded(api: Api): Promise<{
  readonly isRequired: boolean;
  readonly addressAtHome: string;
  readonly isAddressAtHomeKnown: boolean;
  readonly isSetupCodeInLogAlone: boolean;
}> {
  const setup = dataOrThrow(await api.GET("/setup"));
  return {
    isRequired: setup.isRequired,
    addressAtHome: setup.addressAtHome ?? "",
    isAddressAtHomeKnown: setup.isAddressAtHomeKnown ?? false,
    isSetupCodeInLogAlone: setup.isSetupCodeInLogAlone ?? false,
  };
}

/**
 * Makes a server's first admin with the one-time setup code it printed (cut-a §5.2's POST /setup),
 * under the click's key, which the server keeps apart from the same key's sign-in by the path.
 */
export async function completeSetup(
  api: Api,
  first: {
    readonly setupCode: string;
    readonly name: string;
    readonly password: string;
    readonly addressAtHome?: string;
  },
  idempotencyKey: string,
): Promise<void> {
  const { addressAtHome, ...rest } = first;
  const body =
    addressAtHome === undefined || addressAtHome === "" ? rest : { ...rest, addressAtHome };
  dataOrThrow(await api.POST("/setup", { body, ...idempotent(idempotencyKey) }));
}

/**
 * Uses a link: an invitation makes the account with the name chosen; a registration link sets the
 * person's new password. Either signs this device in.
 */
export async function register(
  api: Api,
  registration: {
    readonly secret: string;
    readonly name?: string;
    readonly password: string;
    readonly device: NewDevice;
  },
  idempotencyKey: string,
): Promise<SignInResult> {
  return dataOrThrow(
    await api.POST("/registration", { body: { ...registration }, ...idempotent(idempotencyKey) }),
  );
}

/** What entering a device's code gives: the check code it now shows too, and the name it is listed by. */
export type Activation = components["schemas"]["ActivationOutputBody"];

/**
 * Enters the code a device shows (D288 §2): for oneself, or, an admin, for the person userId, under
 * the name the device will be listed by; with keyHash, the code was scanned from the device's QR code,
 * and the answer has no check code (D321).
 */
export async function activateDevice(
  api: Api,
  activation: {
    readonly code: string;
    readonly deviceName: string;
    readonly userId?: number;
    readonly keyHash?: string;
  },
  idempotencyKey: string,
): Promise<Activation> {
  // Named on the server's schema, so a field the schema has not is a type error here, not a silent
  // drop: a scanned code's keyHash among them (D321).
  const body: components["schemas"]["ActivationInputBody"] = {
    code: activation.code,
    deviceName: activation.deviceName,
  };
  if (activation.userId !== undefined) {
    body.userId = activation.userId;
  }
  if (activation.keyHash !== undefined) {
    body.keyHash = activation.keyHash;
  }
  return dataOrThrow(await api.POST("/pairings/code", { body, ...idempotent(idempotencyKey) }));
}

/** Says whether the two check codes match: only a match activates the device (D288 §3). */
export async function answerActivation(
  api: Api,
  answer: { readonly code: string; readonly isMatch: boolean },
  idempotencyKey: string,
): Promise<void> {
  throwIfRefused(
    await api.POST("/pairings/check", { body: { ...answer }, ...idempotent(idempotencyKey) }),
  );
}

/**
 * Answers a code entered by casting to its device instead of activating it (D469 §1): the device signs
 * in for that one cast as a guest receiver this device alone casts to, named as it is said.
 */
export async function castToActivation(
  api: Api,
  code: string,
  idempotencyKey: string,
): Promise<components["schemas"]["CastToPairingOutputBody"]> {
  return dataOrThrow(
    await api.POST("/pairings/cast", { body: { code }, ...idempotent(idempotencyKey) }),
  );
}

/** Changes one's own password. */
export async function changePassword(
  api: Api,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  throwIfRefused(await api.PUT("/me/password", { body: { currentPassword, newPassword } }));
}

/** Whether an admin administers from away from home too: their own setting, set from home (D302). */
export async function setAdminAway(api: Api, adminAway: "never" | "always"): Promise<void> {
  throwIfRefused(await api.PUT("/me/admin-away", { body: { adminAway } }));
}

/** One of a person's devices. */
export type Device = components["schemas"]["DeviceBody"];

/**
 * The key the tab keeps one's own devices by: the account's list, this device's and the Cast menu's
 * are one read (D480 §3).
 */
export const myDevicesKey = "my-devices";

/** One's own devices, most recently used first. */
export async function listMyDevices(api: Api): Promise<Device[]> {
  return dataOrThrow(await api.GET("/me/devices")).devices ?? [];
}

/** Renames one of one's devices. */
export async function renameMyDevice(api: Api, deviceId: number, name: string): Promise<void> {
  throwIfRefused(
    await api.PUT("/me/devices/{id}", {
      params: { path: { id: deviceId } },
      body: { name },
    }),
  );
}

/** Keeps how far one of the person's devices moves its sound from its picture, in ms: + later. */
export async function setMyDeviceSoundOffset(
  api: Api,
  deviceId: number,
  soundOffsetMs: number,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/me/devices/{id}", {
      params: { path: { id: deviceId } },
      body: { soundOffsetMs },
    }),
  );
}

/**
 * Keeps the range one of one's devices plays sound at, as its own (D336 §5, D598 §3): a receiving
 * device's, kept for it by the cast's sender (cast-remote-keep.ts).
 */
export async function setMyDeviceSoundRangeMode(
  api: Api,
  deviceId: number,
  soundRangeMode: PlayerSoundRangeMode,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/me/devices/{id}", {
      params: { path: { id: deviceId } },
      body: { soundRangeMode },
    }),
  );
}

/**
 * One of one's devices' data saver, a cast's receiver's among them: its quality for limited
 * networks, whether its network is limited, and the rungs its playback in progress is offered (D850).
 */
export type DeviceDataSaver = components["schemas"]["DeviceDataSaverOutputBody"];

/** One of one's devices' data saver (DeviceDataSaver). */
export async function getMyDeviceDataSaver(api: Api, deviceId: number): Promise<DeviceDataSaver> {
  return dataOrThrow(
    await api.GET("/me/devices/{id}/data-saver", { params: { path: { id: deviceId } } }),
  );
}

/**
 * Keeps one of one's devices' quality for limited networks, kbit/s with 0 for no limit, or whether
 * the network the core last saw it at is limited (D850 §3); the core applies it to its playbacks in
 * progress (D850 §4).
 */
export async function setMyDeviceDataSaver(
  api: Api,
  deviceId: number,
  change: { readonly limitedNetworkCapKbps: number } | { readonly isNetworkLimited: boolean },
): Promise<void> {
  throwIfRefused(
    await api.PUT("/me/devices/{id}", { params: { path: { id: deviceId } }, body: change }),
  );
}

/** Removes one of one's devices: it is signed out at its next request (D218 §4). */
export async function removeMyDevice(api: Api, deviceId: number): Promise<void> {
  throwIfRefused(await api.DELETE("/me/devices/{id}", { params: { path: { id: deviceId } } }));
}

/** Signs every other device out; they stay listed. */
export async function signOutElsewhere(api: Api, idempotencyKey: string): Promise<void> {
  throwIfRefused(await api.POST("/me/devices/sign-out-elsewhere", idempotent(idempotencyKey)));
}

/** A person's page, for the admin: who they are and what they have watched. */
export type UserPageBody = components["schemas"]["UserPageOutputBody"];

/** A person's page. */
export async function getUser(api: Api, userId: number): Promise<UserPageBody> {
  return dataOrThrow(await api.GET("/users/{id}", { params: { path: { id: userId } } }));
}

/**
 * A person's page's first read: the person, with what the page's other sections read, their devices
 * and the roles to choose from (the client-server audit's finding 10).
 */
export async function getUserPage(api: Api, userId: number): Promise<UserPageBody> {
  return dataOrThrow(
    await api.GET("/users/{id}", {
      params: { path: { id: userId }, query: { sections: true } },
    }),
  );
}

/** A person as GET /users/{id} answers them, without what a page's first read carried besides. */
export function personOf(read: UserPageBody): UserPageBody {
  const person = { ...read };
  delete person.sections;
  return person;
}

/** A person's new name, and the admin's own password when they rename themselves (D738 §2). */
export interface Rename {
  readonly name: string;
  readonly currentPassword?: string;
}

/**
 * Renames a person, the admin renaming themselves giving their password (currentPassword), which
 * keeps their sign-in from away working under the new name; whether the person's away-from-home key
 * was dropped, renaming someone else beyond a change of case (D738 §2).
 */
export async function renameUser(api: Api, userId: number, rename: Rename): Promise<boolean> {
  const answer = dataOrThrow(
    await api.PUT("/users/{id}", { params: { path: { id: userId } }, body: rename }),
  );
  return answer.isAwayKeyDropped;
}

/** Removes a person: they are signed out everywhere, and their own watching is deleted (S40). */
export async function removeUser(api: Api, userId: number): Promise<void> {
  throwIfRefused(await api.DELETE("/users/{id}", { params: { path: { id: userId } } }));
}

/** The signed-in person's own link, the one they registered by. */
export type OwnLink = components["schemas"]["OwnLinkOutputBody"];

/** The signed-in person's own link, or undefined when they have none (D292 §4). */
export async function getOwnLink(api: Api): Promise<OwnLink | undefined> {
  const answer = await api.GET("/me/own-link");
  return answer.response.status === 404 ? undefined : dataOrThrow(answer);
}

/** Ends a person's own link, which leads them back through a discovery; they stay signed in. */
export async function revokeOwnLink(api: Api, userId: number): Promise<void> {
  throwIfRefused(await api.DELETE("/users/{id}/own-link", { params: { path: { id: userId } } }));
}

/** One's own link to Trakt, as one's card shows it (D610). */
export type TraktLink = components["schemas"]["TraktLinkBody"];

/** One's own link to Trakt: none, a code to enter at trakt.tv, linked, or why not. */
export async function getTraktLink(api: Api): Promise<TraktLink> {
  return dataOrThrow(await api.GET("/me/trakt"));
}

/** Starts linking one's Trakt account: the code to enter, and where. */
export async function startTraktLink(api: Api, idempotencyKey: string): Promise<TraktLink> {
  return dataOrThrow(await api.POST("/me/trakt/link", idempotent(idempotencyKey)));
}

/** Stops linking one's Trakt account: the code is forgotten. */
export async function cancelTraktLink(api: Api): Promise<void> {
  throwIfRefused(await api.DELETE("/me/trakt/link"));
}

/** Unlinks one's Trakt account, answering whether Trakt revoked it. */
export async function unlinkTrakt(api: Api): Promise<boolean> {
  return dataOrThrow(await api.DELETE("/me/trakt")).isRevoked;
}

/**
 * Answers the offer at linking: send to one's Trakt what one watched here before linking, or not
 * (D622 §9). Answers the link as it now stands.
 */
export async function answerTraktHistoryOffer(api: Api, isSend: boolean): Promise<TraktLink> {
  return dataOrThrow(await api.PUT("/me/trakt/history-offer", { body: { isSend } }));
}

/** A person's devices, for the admin. */
export async function listUserDevices(api: Api, userId: number): Promise<Device[]> {
  return (
    dataOrThrow(await api.GET("/users/{id}/devices", { params: { path: { id: userId } } }))
      .devices ?? []
  );
}

/** Removes a person's device, for the admin: a lost or given-away one. */
export async function removeUserDevice(api: Api, userId: number, deviceId: number): Promise<void> {
  throwIfRefused(
    await api.DELETE("/users/{id}/devices/{deviceId}", {
      params: { path: { id: userId, deviceId } },
    }),
  );
}
