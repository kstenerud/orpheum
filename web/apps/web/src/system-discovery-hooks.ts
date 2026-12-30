// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of system-discovery.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./system-words.ts";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useDiscoveryRequests } from "./discovery.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import {
  issuerProblem,
  useConnecting,
  type Asked,
  type Connecting,
} from "./discovery-connecting.ts";
import { useRequest } from "./use-request.ts";

/** Connecting the core to a discovery by the admin's password alone, enrolling it unlinked (D391 §3). */
export function useEnrolling(reload: () => void): Connecting {
  const { enrol } = useDiscoveryRequests();
  return useConnecting(async (asked, identity, idempotencyKey) => {
    const { issuer, password } = asked;
    await enrol({ issuer, password, identity }, idempotencyKey);
    reload();
  }, connectProblem);
}

/**
 * Why connecting failed: the password's and the issuer's own refusals in their words, the suggested
 * discovery's when this build knows none of its root keys, any other failure as every request's.
 */
function connectProblem(t: TFunction, cause: unknown, asked: Asked): string {
  if (isRefusedAt(cause, "body.password")) {
    return t("system.discovery.wrongPasswordToConnect");
  }
  return issuerProblem(t, cause, asked) ?? problemText(t, cause);
}

/**
 * Claiming by the account's key and the admin's password: the key's and the password's own refusals
 * in their words, any other failure as every request's, and the standing read again after.
 */
export function useClaim(reload: () => void): Claiming {
  const { t } = useTranslation();
  const { claim: sendClaim } = useDiscoveryRequests();
  const claiming = useRequest((cause) =>
    isRefusedAt(cause, "body.password")
      ? t("system.discovery.wrongPassword")
      : problemText(t, cause, {
          invalidRequest: t("system.discovery.wrongKey"),
          conflict: t("system.discovery.notPending"),
        }),
  );
  const claim = (key: string, password: string): void => {
    claiming.runRequest(async (idempotencyKey) => {
      await sendClaim(key, password, idempotencyKey);
      reload();
    });
  };
  return { isBusy: claiming.isBusy, problem: claiming.problem, onClaim: claim };
}

/** Claiming by the account's key: whether a claim is under way, why the last failed, and making one. */
export interface Claiming {
  readonly isBusy: boolean;
  readonly problem: string | undefined;
  readonly onClaim: (key: string, password: string) => void;
}
