// SPDX-License-Identifier: MPL-2.0

/**
 * The server's keys and passwords as the server keeps them (GET /secrets, never a value, D194), and
 * an admin's saving (PUT /secrets/{name}) and removing (DELETE) of each, each one's refusal or
 * "Saved" kept beside it.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { dataOrThrow, fieldProblemText, throwIfRefused } from "./problem.ts";
import { withMember } from "./server-config.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** An outside provider's state: whether its key or login works, its day's count, a wait, down. */
export type Provider = components["schemas"]["ProviderBody"];

/** The keys and passwords, in the server's order, and each outside provider's state (D836). */
export interface Secrets {
  readonly secrets: readonly Secret[];
  readonly providers: readonly Provider[];
}

/** The keys and passwords and the providers, as the tab last read them. */
export function useSecrets(): readonly [Resource<Secrets>, () => void] {
  const { api } = useServices();
  return useResource("secrets", async () => {
    const secretsBody = dataOrThrow(await api.GET("/secrets"));
    return { secrets: secretsBody.secrets ?? [], providers: secretsBody.providers ?? [] };
  });
}

/** What saves and removes each key, with each one's refusal or "Saved", then reads them again. */
export function useKeyChanges(reload: () => void): {
  readonly problems: ReadonlyMap<string, string>;
  readonly saved: ReadonlySet<string>;
  readonly save: (name: string, value: string) => void;
  readonly remove: (name: string) => void;
} {
  const { t } = useTranslation();
  const { api } = useServices();
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());
  const settle = useCallback(
    async (name: string, send: () => Promise<Parameters<typeof throwIfRefused>[0]>) => {
      let problem = "";
      try {
        throwIfRefused(await send());
      } catch (cause: unknown) {
        problem = fieldProblemText(t, cause, { fields: { "body.value": name } });
      }
      setProblems((previous) => new Map(previous).set(name, problem));
      setSaved((previous) => withMember(previous, name, problem === ""));
      reload();
    },
    [t, reload],
  );
  const save = useCallback(
    (name: string, value: string): void => {
      void settle(name, () =>
        api.PUT("/secrets/{name}", { params: { path: { name } }, body: { value } }),
      );
    },
    [api, settle],
  );
  const remove = useCallback(
    (name: string): void => {
      void settle(name, () => api.DELETE("/secrets/{name}", { params: { path: { name } } }));
    },
    [api, settle],
  );
  return { problems, saved, save, remove };
}

/** A key or password, as the server shows it: never its value (D194). */
export type Secret = components["schemas"]["SecretBody"];
