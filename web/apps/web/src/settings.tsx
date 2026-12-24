// SPDX-License-Identifier: MPL-2.0

import "./settings.css";
import "./settings-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { pageNeedsYou, usePageAttention } from "./attention-list.tsx";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { Page } from "./page.tsx";
import { SettingRowsView, type SettingScale } from "./server-settings.tsx";
import { useServerSettings, useSettingChanges } from "./server-config.ts";
import { useKeyChanges, useSecrets, type Secrets } from "./server-secrets.ts";
import { AdvancedSettings } from "./settings-advanced.tsx";
import { ServicesView, type KeyChanges, type SettingChanges } from "./settings-services.tsx";
import { useArrivalOnAdvanced } from "./settings-short-arrival.ts";
import type { Setting } from "./setting-values.ts";

/** Household's settings on the short page, in its order (D836, ruling K50). */
const householdKeys = [
  "timeZone",
  "sortLocale",
  "finishedAfterPercent",
  "inProgressAfterPercent",
  "sessionIdleExpiryHours",
  "artworkCacheCeilingGib",
] as const;

/**
 * The settings that stay on the short page beneath their own heading until their homes are built
 * (the plan's slice 2), in its order.
 */
const interimKeys = [
  "serverUploadMbps",
  "shouldMapPorts",
  "backupEveryHours",
  "shouldCheckForUpdates",
] as const;

/** The settings the short page shows; an address naming another leads to Advanced settings. */
const shortPageKeys: ReadonlySet<string> = new Set([
  ...householdKeys,
  ...interimKeys,
  "shouldUseTrakt",
]);

/** The sign-in lapse in days on the short page, kept in hours (the plan's answer 2.2). */
const shortPageScales: ReadonlyMap<string, SettingScale> = new Map([
  ["sessionIdleExpiryHours", { label: "settings.sessionIdleExpiryDays", per: 24 }],
]);

/**
 * Settings, for an admin (D836): the short page at /settings, and Advanced settings at
 * /settings/advanced; an address may name the setting or key focus arrives at.
 */
export function Settings(props: {
  readonly page?: "advanced" | undefined;
  readonly setting?: string | undefined;
}): JSX.Element {
  if (props.page === "advanced") {
    return <AdvancedSettings arrival={props.setting} />;
  }
  return <ShortPage arrival={props.setting} />;
}

/** The settings of keys, in the keys' order, those the server lacks left out. */
function picked(settings: readonly Setting[], keys: readonly string[]): readonly Setting[] {
  return keys.flatMap((key) => settings.filter((setting) => setting.key === key));
}

/**
 * Settings' short page as drawn (D836, ruling K50): Household, then the settings waiting for their
 * homes, then Services, then the way to Advanced settings. Focus arrives on the setting or key the
 * address names, else Household's first. What it reads is given, so the gallery draws it too.
 */
export function ShortPageView(props: {
  readonly settings: readonly Setting[];
  readonly secrets: Secrets;
  readonly arrival: string | undefined;
  readonly changes: SettingChanges;
  readonly keys: KeyChanges;
}): JSX.Element {
  const { t } = useTranslation();
  const { changes } = props;
  const rows = {
    problems: changes.problems,
    saved: changes.saved,
    onSave: changes.save,
    onReset: changes.reset,
  };
  return (
    <>
      <section aria-labelledby="settings-household" className="settings__part">
        <h2 id="settings-household">{t("settings.household")}</h2>
        <SettingRowsView
          {...rows}
          settings={picked(props.settings, householdKeys)}
          scales={shortPageScales}
          arrival={props.arrival}
        />
      </section>
      <section aria-labelledby="settings-interim" className="settings__part">
        <h2 id="settings-interim">{t("settings.interim")}</h2>
        <SettingRowsView
          {...rows}
          settings={picked(props.settings, interimKeys)}
          arrival={props.arrival ?? ""}
        />
      </section>
      <ServicesView
        secrets={props.secrets.secrets}
        providers={props.secrets.providers}
        trakt={props.settings.find((setting) => setting.key === "shouldUseTrakt")}
        arrival={props.arrival ?? ""}
        keys={props.keys}
        settings={changes}
      />
      <p>
        <Link to={{ screen: "settings", page: "advanced" }}>{t("settings.advancedLink")}</Link>
      </p>
    </>
  );
}

/**
 * The short page's settings as they change, an address naming one it does not show led to Advanced
 * settings. Its keys' changes are held above the keys' read, which a change reads again, so a key's
 * refusal outlives the read.
 */
function ChangingShortPage(props: {
  readonly loaded: readonly Setting[];
  readonly secrets: Secrets;
  readonly keys: KeyChanges;
  readonly arrival: string | undefined;
}): JSX.Element {
  const changes = useSettingChanges(props.loaded);
  useArrivalOnAdvanced(props.arrival, props.loaded, shortPageKeys);
  const { keys } = props;
  return (
    <ShortPageView
      settings={changes.settings}
      secrets={props.secrets}
      arrival={props.arrival}
      changes={changes}
      keys={keys}
    />
  );
}

/**
 * Settings' short page (D836): Needs you while a key or Trakt needs the admin; then the page, once
 * both the settings and the keys are read.
 */
function ShortPage(props: { readonly arrival: string | undefined }): JSX.Element {
  const { t } = useTranslation();
  const attention = usePageAttention("settings");
  const settings = useServerSettings();
  const [secrets, reloadSecrets] = useSecrets();
  const keys = useKeyChanges(reloadSecrets);
  return (
    <Page
      heading={t("settings.heading")}
      job={t("settings.job")}
      needsYou={pageNeedsYou(attention)}
    >
      <Loaded
        resource={settings}
        render={(loaded) => (
          <Loaded
            resource={secrets}
            render={(readSecrets) => (
              <ChangingShortPage
                loaded={loaded}
                secrets={readSecrets}
                keys={keys}
                arrival={props.arrival}
              />
            )}
          />
        )}
      />
    </Page>
  );
}
