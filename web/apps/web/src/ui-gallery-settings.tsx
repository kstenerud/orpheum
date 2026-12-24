// SPDX-License-Identifier: MPL-2.0

import "./gallery-words.ts";
import "./settings-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { SectionSettingsView } from "./server-settings.tsx";
import { SettingInfo } from "./setting-info.tsx";
import { AdvancedView, AdvancedWall } from "./settings-advanced.tsx";
import { KeysView } from "./settings-keys.tsx";
import type { KeyChanges, SettingChanges } from "./settings-services.tsx";
import { UnreadSettingsFold } from "./settings-unread.tsx";
import { ShortPageView } from "./settings.tsx";
import type { Setting } from "./setting-values.ts";
import type { Provider, Secret } from "./server-secrets.ts";

/** A setting of the gallery's General section, important and at its starting value unless changed. */
function gallerySetting(changed: Partial<Setting> & Pick<Setting, "key" | "kind">): Setting {
  return {
    description: "",
    value: "",
    startingValue: "",
    isModified: false,
    isImportant: true,
    section: "general",
    setAtMs: 0,
    ...changed,
  };
}

/** A setting of each kind a section's page draws: a Switch, a Stepper and a text Field. */
const gallerySettings: readonly Setting[] = [
  gallerySetting({ key: "shouldCheckForUpdates", kind: "bool", value: true, startingValue: true }),
  gallerySetting({
    key: "continueWatchingMaxWorks",
    kind: "integer",
    value: 20,
    startingValue: 20,
    minimum: 1,
    maximum: 50,
  }),
  gallerySetting({ key: "timeZone", kind: "string", value: "Europe/Berlin", isModified: true }),
];

/** A whole number from 1 to maximum. */
function galleryNumber(key: string, value: number | null, maximum: number): Setting {
  return gallerySetting({
    key,
    kind: "integer",
    value,
    startingValue: value,
    minimum: 1,
    maximum,
  });
}

/**
 * The short page's settings: Household's, the upload speed and the update check unanswered, and
 * Trakt's switch.
 */
const shortPageSettings: readonly Setting[] = [
  gallerySetting({ key: "timeZone", kind: "string", value: "Europe/Berlin", isModified: true }),
  gallerySetting({ key: "sortLocale", kind: "string", value: "en" }),
  galleryNumber("finishedAfterPercent", 90, 100),
  galleryNumber("inProgressAfterPercent", 5, 100),
  galleryNumber("sessionIdleExpiryHours", 2160, 87_600),
  galleryNumber("artworkCacheCeilingGib", 20, 1000),
  gallerySetting({ key: "serverUploadMbps", kind: "integer", value: null, startingValue: null }),
  gallerySetting({ key: "shouldMapPorts", kind: "bool", value: true, startingValue: true }),
  galleryNumber("backupEveryHours", 6, 168),
  gallerySetting({ key: "shouldCheckForUpdates", kind: "bool", value: null, startingValue: null }),
  gallerySetting({ key: "shouldUseTrakt", kind: "bool", value: false, startingValue: false }),
];

/** A key or password as the server shows it, one a person sets, in use, unset unless changed. */
function gallerySecret(changed: Partial<Secret> & Pick<Secret, "name">): Secret {
  return {
    description: "",
    isSet: false,
    needsReentry: false,
    isMadeByServer: false,
    isInUse: true,
    ...changed,
  };
}

/** The keys and passwords: one set, with its last four; one not; one to be entered again. */
const gallerySecrets: readonly Secret[] = [
  gallerySecret({ name: "tmdbApiKey", isSet: true, lastChars: "4f2a" }),
  gallerySecret({ name: "opensubtitlesUsername" }),
  gallerySecret({ name: "opensubtitlesPassword", isSet: true, needsReentry: true }),
];

/** The providers: one with a day's count and when more comes, one that refused its login. */
const galleryProviders: readonly Provider[] = [
  {
    destination: "tmdbApi",
    name: "TMDB",
    credentials: "accepted",
    ratePerSecond: 4,
    backgroundRatePerSecond: 2,
  },
  {
    destination: "opensubtitles",
    name: "OpenSubtitles",
    credentials: "refused",
    quota: {
      remaining: 12,
      allowed: 20,
      reservedForUsers: 5,
      reservedForUsersPercent: 25,
      resetAtMs: Date.UTC(2026, 0, 2),
    },
    ratePerSecond: 1,
    backgroundRatePerSecond: 0.5,
  },
];

const ignore = (): void => undefined;

/** Changes that go nowhere, for a view drawn with fixed values. */
const noChanges: SettingChanges & KeyChanges = {
  problems: new Map(),
  save: ignore,
  reset: ignore,
  remove: ignore,
};

/** Settings' short page, its TMDB key unset, a secret the server made among its keys. */
function GalleryShortPage(): JSX.Element {
  return (
    <ShortPageView
      settings={shortPageSettings}
      secrets={{
        secrets: [
          gallerySecret({ name: "tmdbApiKey" }),
          ...gallerySecrets.slice(1),
          gallerySecret({ name: "turnSecret", isSet: true, isMadeByServer: true }),
        ],
        providers: galleryProviders,
      }}
      traktItems={[]}
      arrival=""
      changes={noChanges}
      keys={noChanges}
    />
  );
}

/** Advanced settings' warning, behind a button, as a dialog opens only as asked. */
function GalleryWall(): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t("gallery.settingsWallOpen")}
      </button>
      {isOpen ? (
        <AdvancedWall
          onShow={() => {
            setIsOpen(false);
          }}
          onCancel={() => {
            setIsOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

/** Advanced settings as searched for search, which can be searched again. */
function GalleryAdvanced(props: {
  readonly search: string;
  readonly isOnlySet?: boolean;
}): JSX.Element {
  const [search, setSearch] = useState(props.search);
  const [isOnlySet, setIsOnlySet] = useState(props.isOnlySet ?? false);
  return (
    <AdvancedView
      settings={gallerySettings}
      search={search}
      onSearch={setSearch}
      isOnlySet={isOnlySet}
      onOnlySet={setIsOnlySet}
      isFoldedAtFirst={false}
      arrival=""
      changes={noChanges}
    />
  );
}

/** A section's settings as each change went: saved, refused, or not yet answered. */
function GallerySection(props: {
  readonly isSaved?: boolean;
  readonly refusal?: string;
}): JSX.Element {
  const { refusal } = props;
  const keys = gallerySettings.map((setting) => setting.key);
  const problems = new Map<string, string>();
  if (refusal !== undefined) {
    for (const key of keys) {
      problems.set(key, refusal);
    }
  }
  return (
    <SectionSettingsView
      settings={gallerySettings}
      section="general"
      problems={problems}
      saved={new Set(props.isSaved === true ? keys : [])}
      onSave={ignore}
      onReset={ignore}
    />
  );
}

/** One state of Settings' pages, under its heading. */
function GalleryState(props: {
  readonly heading: string;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <div className="ui-gallery__notes">
      <h3>{props.heading}</h3>
      {props.children}
    </div>
  );
}

/**
 * Settings' pages (D538 §11, D836), drawn by their own views: the short page, an upload speed and an
 * update check unanswered, a provider's count; Advanced settings' warning; Advanced settings open,
 * searched, found nothing and only those someone set; the settings this release does not read; a
 * section's settings saved, refused and before its change is answered; Keys and passwords; and What
 * it is for.
 */
export function GallerySettings(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-settings">
      <h2 id="gallery-settings">{t("gallery.settings")}</h2>
      <GalleryState heading={t("gallery.settingsShort")}>
        <GalleryShortPage />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsWall")}>
        <GalleryWall />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsAdvanced")}>
        <GalleryAdvanced search="" />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsFound")}>
        <GalleryAdvanced search={t("gallery.settingsFoundSearch")} />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsNoneFound")}>
        <GalleryAdvanced search={t("gallery.settingsNoneFoundSearch")} />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsOnlySet")}>
        <GalleryAdvanced search="" isOnlySet />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsUnread")}>
        <UnreadSettingsFold
          unread={{
            listed: [{ key: "oldSetting", value: 3, retiredIn: "0.9.0" }],
            isAnswered: true,
            isBusy: false,
            problem: undefined,
            remove: ignore,
          }}
        />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsSaved")}>
        <GallerySection isSaved />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsRefused")}>
        <GallerySection refusal={t("gallery.settingsRefusal")} />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsUnsaved")}>
        <GallerySection />
      </GalleryState>
      <GalleryState heading={t("gallery.settingsKeys")}>
        <KeysView secrets={gallerySecrets} problems={new Map()} onSave={ignore} onRemove={ignore} />
      </GalleryState>
      <GalleryInfo />
    </section>
  );
}

/** What it is for: what a setting is for and its default, in the help button's pop-up. */
function GalleryInfo(): JSX.Element {
  const { t } = useTranslation();
  const label = t("settings.labels.backupEveryHours");
  const description = t("settings.descriptions.backupEveryHours");
  return (
    <GalleryState heading={t("gallery.settingsInfo")}>
      <SettingInfo
        label={label}
        configName="backupEveryHours"
        description={description}
        defaultText="6"
      />
    </GalleryState>
  );
}
