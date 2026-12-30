// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { CredentialsNotice } from "./credentials-form.tsx";

/** What a page shows at a dead end with no site to go to: that it can be closed (D807 §4). */
export function PageCanClose(): JSX.Element {
  const { t } = useTranslation();
  return (
    <CredentialsNotice heading={t("together.joinHeading")}>
      <p>{t("together.pageCanClose")}</p>
    </CredentialsNotice>
  );
}
