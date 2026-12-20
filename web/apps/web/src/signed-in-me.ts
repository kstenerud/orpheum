// SPDX-License-Identifier: MPL-2.0

/**
 * Who is signed in, as the shell read it, for every screen within it (D478): a screen that needs to
 * know reads the shell's, not GET /me again (the client-server audit of 2026-11-13, finding 8). The
 * shell's own read (app.tsx), and the check of the session while the page is shown (client-main.tsx),
 * ask here too.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { createContext, use, type Context } from "react";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import {
  rememberAnswer,
  useResource,
  type Resource,
  type ResourceOptions,
} from "./use-resource.ts";

/** The signed-in person, as GET /me answers. */
export type Me = components["schemas"]["UserBody"];

/** Who is signed in, and a way to read it again once something about them changed. */
export interface SignedInMe {
  readonly me: Resource<Me>;
  readonly readMeAgain: () => void;
  /**
   * Keeps a change the client made to who is signed in as the answer read, asking nothing: the
   * rights a link was just given, which the next link starts with (D740 §3).
   */
  readonly keepMe: (me: Me) => void;
}

/** The shell's read of who is signed in (app.tsx's SignedIn provides it). */
export const MeContext: Context<SignedInMe | undefined> = createContext<SignedInMe | undefined>(
  undefined,
);

/** A read the shell's makes needless: it never answers, so it asks nothing and sets nothing. */
const readsNothing = (): Promise<Me> => new Promise(() => undefined);

/**
 * Who is signed in: the shell's read, or, with none above (a screen drawn alone, as a test draws
 * one), the screen's own, made only when isAsked (a page that may be open signed out asks nothing
 * then).
 */
export function useMe(isAsked = true): SignedInMe {
  const shared = use(MeContext);
  const { api } = useServices();
  const isOwnRead = shared === undefined && isAsked;
  const [me, readMeAgain] = useResource(
    isOwnRead ? "me" : "me-not-read",
    isOwnRead ? async () => dataOrThrow(await api.GET("/me")) : readsNothing,
  );
  return (
    shared ?? {
      me,
      readMeAgain,
      keepMe: (value) => {
        rememberAnswer("me", value);
      },
    }
  );
}

/**
 * The shell's read of who is signed in, under key: with what the shell reads as it starts where
 * isShellRead (GET /me?shell, D476), given standing for that read where it is a value.
 */
export function useShellMeRead(
  key: string,
  asked: { readonly isShellRead: boolean; readonly given: ResourceOptions<Me>["given"] },
): [Resource<Me>, () => void] {
  const { api } = useServices();
  const { isShellRead } = asked;
  return useResource(
    key,
    async () =>
      dataOrThrow(
        isShellRead
          ? await api.GET("/me", { params: { query: { shell: true } } })
          : await api.GET("/me"),
      ),
    { given: asked.given },
  );
}

/** Asks the server who is signed in, its answer unread: a refused session is the api's to notice. */
export async function askWhoIsSignedIn(api: Api): Promise<unknown> {
  return await api.GET("/me");
}
