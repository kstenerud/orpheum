// SPDX-License-Identifier: MPL-2.0

/**
 * Signing this device in by the pages before anyone is signed in: whether the server still needs
 * its first admin (GET /setup), what a registration link is for, and signing in by a name and
 * password, by setting the server up (POST /setup, A31) or by a link (D218 §5, D246 §2), each of
 * which keeps the session the server answers with.
 */

import { useEffect, useMemo } from "react";

import {
  completeSetup,
  linkKind,
  register,
  setupNeeded,
  signInThisDevice,
  type LinkKind,
} from "./accounts.ts";
import { thisDevice } from "./device.ts";
import { useServices } from "./services.tsx";
import { useResource, type Resource } from "./use-resource.ts";

/** Whether the server still needs its first admin, and its address at home as it knows it. */
export type SetupNeeded = Awaited<ReturnType<typeof setupNeeded>>;

/** Whether the server still needs its first admin, asked before anyone signs in (A31, D452 §4). */
export function useSetupNeeded(): Resource<SetupNeeded> {
  const { api } = useServices();
  const [setup] = useResource("setup", () => setupNeeded(api));
  return setup;
}

/** What the link whose secret this is is for, as the server says, read as its page opens. */
export function useLinkKind(secret: string): Resource<LinkKind> {
  const { api } = useServices();
  const [kind] = useResource("link-kind", async () => await linkKind(api, secret));
  return kind;
}

/** A server's first admin, as setting it up makes them. */
type FirstAdmin = Parameters<typeof completeSetup>[1];

/** What a person registering by a link enters: a name only for an invitation. */
interface Registration {
  readonly secret: string;
  readonly name?: string;
  readonly password: string;
}

/**
 * The ways this device signs in, each under the click's key and each failing with why the server
 * refused it; a sign-in keeps the session the server answers with.
 */
export interface SigningIn {
  readonly signIn: (
    credentials: { readonly name: string; readonly password: string },
    idempotencyKey: string,
  ) => Promise<void>;
  /** Makes the server's first admin with the setup code it printed; it signs no one in. */
  readonly setUp: (first: FirstAdmin, idempotencyKey: string) => Promise<void>;
  /** Uses a link, signing this device in as the person it made or set the password of. */
  readonly register: (registration: Registration, idempotencyKey: string) => Promise<void>;
}

/** The ways this device signs in, on the app's server, into the app's session. */
export function useSigningIn(): SigningIn {
  const { api, session } = useServices();
  return useMemo(
    () => ({
      signIn: (credentials, idempotencyKey) =>
        signInThisDevice({ api, session }, credentials, idempotencyKey),
      setUp: (first, idempotencyKey) => completeSetup(api, first, idempotencyKey),
      register: async (registration, idempotencyKey) => {
        const { token, deviceSecret, locator, user } = await register(
          api,
          { ...registration, device: thisDevice(session) },
          idempotencyKey,
        );
        session.signIn(token, { deviceId: user.device?.id, deviceSecret, locator, user });
      },
    }),
    [api, session],
  );
}

/**
 * Takes a device still signed in home in a used invitation link's place (register.tsx): its person
 * has nothing to do with the link, whose secret leaves the address and the history as at a
 * registration.
 */
export function useGoesHomeInTheLinksPlace(): void {
  const { navigation } = useServices();
  useEffect(() => {
    navigation.replace({ screen: "home" });
  }, [navigation]);
}
