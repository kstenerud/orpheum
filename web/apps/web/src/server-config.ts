// SPDX-License-Identifier: MPL-2.0

/**
 * The server's settings as the server keeps them (GET /config): read under one key for Settings and
 * the Update page, each saved (PUT /config) and reset (POST /config/{key}/reset) on its own, only
 * the setting a change is about taking the server's answer.
 */

import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { dataOrThrow, fieldProblemText } from "./problem.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";
import type { Setting, SettingValue } from "./setting-values.ts";

/** A set with value added, or taken out. */
export function withMember(
  set: ReadonlySet<string>,
  value: string,
  isMember: boolean,
): ReadonlySet<string> {
  const next = new Set(set);
  if (isMember) {
    next.add(value);
  } else {
    next.delete(value);
  }
  return next;
}

/**
 * The settings as loaded, with what saves and resets each on its own: only the setting a change is
 * about takes the server's answer, so no other row is drawn again, nor a field anyone types in.
 */
export function useSettingChanges(loaded: readonly Setting[]): {
  readonly settings: readonly Setting[];
  readonly problems: ReadonlyMap<string, string>;
  readonly saved: ReadonlySet<string>;
  readonly resetting: ReadonlySet<string>;
  readonly save: (key: string, value: SettingValue) => void;
  readonly reset: (key: string) => void;
} {
  const { t } = useTranslation();
  const { api } = useServices();
  const [settings, setSettings] = useState(loaded);
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [resetting, setResetting] = useState<ReadonlySet<string>>(() => new Set());
  const [saved, setSaved] = useState<ReadonlySet<string>>(() => new Set());
  /** Takes the server's answer for one setting, or why it refused, beside it; it says it saved. */
  const settle = useCallback(
    async (key: string, send: () => Promise<Setting | undefined>): Promise<void> => {
      let problem = "";
      try {
        const answered = await send();
        if (answered !== undefined) {
          setSettings((previous) => previous.map((each) => (each.key === key ? answered : each)));
        }
      } catch (cause: unknown) {
        problem = fieldProblemText(t, cause, { fields: { [`body.valuesByKey.${key}`]: key } });
      }
      setProblems((previous) =>
        (previous.get(key) ?? "") === problem ? previous : new Map(previous).set(key, problem),
      );
      setSaved((previous) => withMember(previous, key, problem === ""));
    },
    [t],
  );
  const save = useCallback(
    (key: string, value: SettingValue): void => {
      void settle(key, async () => {
        const body = { valuesByKey: { [key]: value } };
        const answer = dataOrThrow(await api.PUT("/config", { body }));
        return answer.settings?.find((each) => each.key === key);
      });
    },
    [api, settle],
  );
  const reset = useCallback(
    (key: string): void => {
      setResetting((previous) => withMember(previous, key, true));
      void settle(key, async () =>
        dataOrThrow(
          await api.POST("/config/{key}/reset", {
            params: { path: { key } },
            ...idempotent(newIdempotencyKey()),
          }),
        ),
      ).finally(() => {
        setResetting((previous) => withMember(previous, key, false));
      });
    },
    [api, settle],
  );
  return { settings, problems, saved, resetting, save, reset };
}

/** The server's settings, as the tab last read them. */
export function useServerSettings(): Resource<readonly Setting[]> {
  const { api } = useServices();
  const [loaded] = useResource("config", async () => {
    const configBody = dataOrThrow(await api.GET("/config"));
    return configBody.settings ?? [];
  });
  return loaded;
}
