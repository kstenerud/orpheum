// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of system-discovery-connect.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./system-words.ts";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useDiscoveryRequests } from "./discovery.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import {
  issuerProblem,
  useConnecting,
  type Asked,
  type Connecting,
} from "./discovery-connecting.ts";

/** Connect's request, as connecting's, and whether the core asked for the admin's password. */
export interface Linking extends Connecting {
  readonly isPasswordAsked: boolean;
}

/**
 * Connect (D527 §2.1): the core enrolled if it is not, and the browser sent to the discovery's
 * account page that links it, which stays there once it has (D528 §2); the admin's password given only once
 * the core asked for it, holding no away-from-home key for them (§2.2). A refusal reads the core's
 * standing again, which an enrolment before it may have changed.
 */
export function useLink(reload: () => void): Linking {
  const { navigation } = useServices();
  const { link } = useDiscoveryRequests();
  const [isPasswordAsked, setIsPasswordAsked] = useState(false);
  const connecting = useConnecting(
    async (asked, identity, idempotencyKey) => {
      try {
        navigation.leave(await link({ ...asked, identity }, idempotencyKey));
      } catch (cause) {
        reload();
        throw cause;
      }
    },
    (t, cause, asked) => {
      if (isRefusedAt(cause, "body.password")) {
        setIsPasswordAsked(true);
      }
      return linkProblem(t, cause, asked);
    },
  );
  return { ...connecting, isPasswordAsked };
}

/**
 * Why Connect failed, each of its refusals in its own words (D527 §4): the password needed, or not
 * the admin's; the page's origin missing; the discovery's name or identity; only an admin; the core
 * no longer enrolled; the discovery not answering; any other failure as every request's.
 */
function linkProblem(t: TFunction, cause: unknown, asked: Asked): string {
  if (isRefusedAt(cause, "body.password")) {
    return asked.password === ""
      ? t("system.discovery.passwordNeeded")
      : t("system.discovery.wrongPasswordToLink");
  }
  if (isRefusedAt(cause, "header.Origin")) {
    return t("system.discovery.noOrigin");
  }
  return (
    issuerProblem(t, cause, asked) ??
    problemText(t, cause, {
      invalidRequest: t("system.discovery.linkRefused"),
      forbidden: t("system.discovery.onlyAdmins"),
      conflict: t("system.discovery.linkNotConnected"),
      providerError: t("system.discovery.linkUnanswered"),
    })
  );
}
