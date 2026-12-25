// SPDX-License-Identifier: MPL-2.0

import "./people-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { dateTimeText } from "./date-time-text.ts";

/** An account's failed sign-ins since its last success, as the server keeps them (D861 §5). */
export interface SignInFailuresOf {
  readonly signInFailures?: number;
  readonly lastSignInFailureAtMs?: number;
  readonly lastSignInFailureAddress?: string;
}

/**
 * How many sign-ins with a wrong password an account had since its last success, and when and from
 * where the last came (D861 §5): the person's own words on their account page, an admin's on the
 * person's page; nothing while none failed.
 */
export function SignInFailures(props: {
  readonly account: SignInFailuresOf;
  readonly name?: string;
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { signInFailures, lastSignInFailureAtMs, lastSignInFailureAddress } = props.account;
  if (signInFailures === undefined || signInFailures === 0) {
    return null;
  }
  const words = {
    count: signInFailures,
    at:
      lastSignInFailureAtMs === undefined ? "" : dateTimeText(lastSignInFailureAtMs, i18n.language),
    address: lastSignInFailureAddress ?? "",
    name: props.name ?? "",
  };
  return (
    <p className="sign-in-failures">
      {props.name === undefined
        ? t("person.ownSignInFailures", words)
        : t("person.signInFailures", words)}
    </p>
  );
}
