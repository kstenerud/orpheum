// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
import "./layout-decision.ts";
import "./i18n.ts";

import { StrictMode } from "react";

import { i18n } from "./i18n.ts";
import type * as AtClientOriginRole from "./loader-at-client-origin.tsx";
import type * as AtLoaderOriginRole from "./loader-at-loader-origin.tsx";
import { startTheLoader } from "./loader-start.ts";
import { exportingFunction, loadRole } from "./part-load.ts";

// The loader's page: what it draws, handed to its start (loader-start.ts), which reaches the page.
startTheLoader({
  loading: () => (
    <StrictMode>
      <p>{i18n.t("common.loading")}</p>
    </StrictMode>
  ),
  notConfigured: () => <p>{i18n.t("loader.notConfigured")}</p>,
  strict: (page) => <StrictMode>{page}</StrictMode>,
  atLoaderOrigin: async (at, parts) => {
    const { startAtLoaderOrigin } = await loadRole(
      "loader's role at its own origin",
      {
        load: async () => await import("./loader-at-loader-origin.tsx"),
        isRole: exportingFunction<typeof AtLoaderOriginRole>("startAtLoaderOrigin"),
      },
      parts,
    );
    return startAtLoaderOrigin(at);
  },
  atClientOrigin: async (at, parts) => {
    const { AtClientOriginPage } = await loadRole(
      "loader's role at a client's origin",
      {
        load: async () => await import("./loader-at-client-origin.tsx"),
        isRole: exportingFunction<typeof AtClientOriginRole>("AtClientOriginPage"),
      },
      parts,
    );
    return <AtClientOriginPage at={at} />;
  },
});
