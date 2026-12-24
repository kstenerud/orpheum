// SPDX-License-Identifier: MPL-2.0

import "./settings.css";
import "./settings-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { AttentionList } from "./attention-list.tsx";
import type { AttentionItem } from "./attention-pages.ts";
import { camelKey } from "./catalogue-key.ts";
import { dateTimeText } from "./date-time-text.ts";
import { i18n } from "./i18n.ts";
import { waitingText } from "./jobs.tsx";
import type { Provider, Secret } from "./server-secrets.ts";
import { SettingRowsView } from "./server-settings.tsx";
import { KeysView } from "./settings-keys.tsx";
import type { Setting, SettingValue } from "./setting-values.ts";

/**
 * Each service of Services (D836, ruling K50): its heading's key, its keys' names in the catalogue's
 * form, and the providers' destinations whose state it shows.
 */
const services = [
  { heading: "tmdb", keys: ["tmdbApiKey"], providers: ["tmdbApi", "tmdbImages"] },
  {
    heading: "opensubtitles",
    keys: ["opensubtitlesUsername", "opensubtitlesPassword"],
    providers: ["opensubtitles"],
  },
  { heading: "dns", keys: ["dnsProviderToken"], providers: [] },
] as const;

/** Whether an item of Needs you is Trakt's, which shows with Trakt too. */
export function isTraktItem(item: AttentionItem): boolean {
  return item.kind.startsWith("trakt");
}

/**
 * A provider's state (D231 §5): whether its key or login works, what is left of its day's count and
 * when more comes, a wait it asked for, and whether it is down.
 */
function ProviderStatus(props: { readonly provider: Provider }): JSX.Element {
  const { t } = useTranslation();
  const { name, credentials, quota, waitUntil, down } = props.provider;
  return (
    <>
      <p>
        <strong>{name}</strong> {t(`settings.credentials.${credentials}`)}
        {quota === undefined
          ? null
          : ` ${t("settings.quota", { remaining: quota.remaining, allowed: quota.allowed })}`}
        {quota?.resetAtMs === undefined
          ? null
          : ` ${t("settings.quotaResets", { at: dateTimeText(quota.resetAtMs, i18n.language) })}`}
        {waitUntil === undefined
          ? null
          : ` ${t("settings.waitUntil", { at: dateTimeText(waitUntil, i18n.language) })}`}
      </p>
      {down === undefined ? null : (
        <p className="needs-fixing">
          <output>{waitingText(t, down, i18n.language)}</output>
        </p>
      )}
    </>
  );
}

/** What changes a key, each one's refusal and "Saved" beside it. */
export interface KeyChanges {
  readonly problems: ReadonlyMap<string, string>;
  readonly saved?: ReadonlySet<string> | undefined;
  readonly save: (name: string, value: string) => void;
  readonly remove: (name: string) => void;
}

/** What changes a setting, each one's refusal and "Saved" beside it. */
export interface SettingChanges {
  readonly problems: ReadonlyMap<string, string>;
  readonly saved?: ReadonlySet<string> | undefined;
  readonly save: (key: string, value: SettingValue) => void;
  readonly reset: (key: string) => void;
}

/** A service's keys, beneath its heading. */
function ServiceKeys(props: {
  readonly secrets: readonly Secret[];
  readonly arrival: string | undefined;
  readonly keys: KeyChanges;
}): JSX.Element {
  const { keys } = props;
  return (
    <KeysView
      secrets={props.secrets}
      heading="h3"
      arrival={props.arrival ?? ""}
      problems={keys.problems}
      saved={keys.saved}
      onSave={keys.save}
      onRemove={keys.remove}
    />
  );
}

/**
 * Settings' Services (D836, ruling K50): TMDB, OpenSubtitles and the DNS provider where its token is
 * used, each with its providers' state and its keys; Trakt, its switch and what it needs; then the
 * secrets the server made itself, which show only whether they are set. Drawn from what it is given,
 * so the gallery draws it too.
 */
export function ServicesView(props: {
  readonly secrets: readonly Secret[];
  readonly providers: readonly Provider[];
  /** The shouldUseTrakt setting, once read. */
  readonly trakt: Setting | undefined;
  /** Needs you's Trakt lines. */
  readonly traktItems: readonly AttentionItem[];
  /** The key or setting the page's address names; "" or another, none of these. */
  readonly arrival: string | undefined;
  readonly keys: KeyChanges;
  readonly settings: SettingChanges;
}): JSX.Element {
  const { t } = useTranslation();
  const inUse = props.secrets.filter((secret) => secret.isInUse && !secret.isMadeByServer);
  const madeByServer = props.secrets.filter((secret) => secret.isMadeByServer);
  return (
    <section aria-labelledby="settings-services" className="settings__part">
      <h2 id="settings-services">{t("settings.services")}</h2>
      <p>{t("settings.servicesJob")}</p>
      {services.map((service) => {
        const names: readonly string[] = service.keys;
        const secrets = inUse.filter((secret) => names.includes(camelKey(secret.name)));
        const destinations: readonly string[] = service.providers;
        const providers = props.providers.filter((provider) =>
          destinations.includes(provider.destination),
        );
        if (secrets.length === 0 && providers.length === 0) {
          return null;
        }
        const isTmdbOwn = service.heading === "tmdb" && secrets.every((secret) => !secret.isSet);
        return (
          <section key={service.heading} aria-labelledby={`settings-${service.heading}`}>
            <h3 id={`settings-${service.heading}`}>{t(`settings.${service.heading}`)}</h3>
            {providers.map((provider) => (
              <ProviderStatus key={provider.destination} provider={provider} />
            ))}
            {isTmdbOwn ? <p>{t("settings.tmdbOwnKey")}</p> : null}
            <ServiceKeys secrets={secrets} arrival={props.arrival} keys={props.keys} />
          </section>
        );
      })}
      <section aria-labelledby="settings-trakt">
        <h3 id="settings-trakt">{t("settings.trakt")}</h3>
        {props.traktItems.length === 0 ? null : <AttentionList items={props.traktItems} />}
        {props.trakt === undefined ? null : (
          <SettingRowsView
            settings={[props.trakt]}
            arrival={props.arrival ?? ""}
            problems={props.settings.problems}
            saved={props.settings.saved}
            onSave={props.settings.save}
            onReset={props.settings.reset}
          />
        )}
      </section>
      <MadeByServer secrets={madeByServer} arrival={props.arrival} keys={props.keys} />
    </section>
  );
}

/** The secrets the server made itself, under their heading; nothing while there are none. */
function MadeByServer(props: {
  readonly secrets: readonly Secret[];
  readonly arrival: string | undefined;
  readonly keys: KeyChanges;
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.secrets.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="settings-own">
      <h3 id="settings-own">{t("settings.ownServer")}</h3>
      <ServiceKeys secrets={props.secrets} arrival={props.arrival} keys={props.keys} />
    </section>
  );
}
