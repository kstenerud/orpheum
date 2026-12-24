// SPDX-License-Identifier: MPL-2.0

import "./settings.css";
import "./settings-words.ts";

import type { TFunction } from "i18next";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage } from "./browser-storage.ts";
import { camelKey } from "./catalogue-key.ts";
import { ConfirmDialog } from "./confirm-button.tsx";
import { Field } from "./field.tsx";
import { arrivalMark } from "./focus-navigation.ts";
import { isOnTelevision } from "./input-mode.ts";
import { Link } from "./link.tsx";
import { Loaded } from "./loaded.tsx";
import { Page } from "./page.tsx";
import type { Route } from "./router.ts";
import { networkSettingKeys, SettingRowsView } from "./server-settings.tsx";
import { useServerSettings, useSettingChanges } from "./server-config.ts";
import { useServices } from "./services.ts";
import { sectionOrder, type SettingsSection } from "./settings-pages.ts";
import type { SettingChanges } from "./settings-services.tsx";
import { UnreadSettingsFold } from "./settings-unread.tsx";
import { Switch } from "./switch.tsx";
import { useUnreadSettings } from "./unread-settings.ts";
import type { Upward } from "./upward.ts";
import { isFound, settingDescription, settingLabel, type Setting } from "./setting-values.ts";

/**
 * Where this browser keeps that Advanced settings opens without its warning, the person having
 * unticked "Ask me each time" (ruling K51): "1", or absent to ask.
 */
export const isAdvancedWarningSkippedKey = "orpheum.settings.isAdvancedWarningSkipped";

/** Whether this browser shouldAsk before showing Advanced settings, and what changes that. */
function useAsksEachTime(): readonly [boolean, (shouldAsk: boolean) => void] {
  const [shouldAsk, setShouldAsk] = useState(
    () => browserStorage().getItem(isAdvancedWarningSkippedKey) !== "1",
  );
  return [
    shouldAsk,
    (shouldAsk: boolean): void => {
      if (shouldAsk) {
        browserStorage().removeItem(isAdvancedWarningSkippedKey);
      } else {
        browserStorage().setItem(isAdvancedWarningSkippedKey, "1");
      }
      setShouldAsk(shouldAsk);
    },
  ];
}

/** A section's name in the person's words. */
function sectionName(t: TFunction, section: SettingsSection): string {
  return t(`settings.sections.${camelKey(section)}`);
}

/** Advanced settings' place: beneath Settings, which its trail leads up to. */
function advancedUpward(t: TFunction): Upward {
  return {
    crumbs: [
      {
        label: t("settings.heading"),
        to: { screen: "settings" },
        isIt: (route: Route) => route.screen === "settings" && route.page === undefined,
      },
    ],
    here: t("settings.advancedHeading"),
  };
}

/**
 * Advanced settings (D836, rulings K51–K57): the warning first, unless this browser no longer shouldAsk
 * or the address names a setting (K55); Cancel goes back to Settings. Then whether to ask, the search,
 * "Only those someone set", every section's settings folded beneath its heading, and the settings
 * this release does not read at the foot.
 */
export function AdvancedSettings(props: { readonly arrival: string | undefined }): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const [shouldAsk, setShouldAsk] = useAsksEachTime();
  const [wall, setWall] = useState<"asking" | "passed" | "cancelled">(() =>
    shouldAsk && props.arrival === undefined ? "asking" : "passed",
  );
  useEffect(() => {
    if (wall === "cancelled") {
      navigation.go({ screen: "settings" });
    }
  }, [wall, navigation]);
  const heading = t("settings.advancedHeading");
  if (wall !== "passed") {
    return (
      <Page heading={heading} upward={advancedUpward(t)}>
        {wall === "asking" ? (
          <AdvancedWall
            onShow={(shouldAsk) => {
              setShouldAsk(shouldAsk);
              setWall("passed");
            }}
            onCancel={() => {
              setWall("cancelled");
            }}
          />
        ) : null}
      </Page>
    );
  }
  return (
    <Page heading={heading} upward={advancedUpward(t)} job={t("settings.advancedJob")}>
      <div className="settings__advanced">
        <Switch label={t("settings.askEachTimeHere")} isOn={shouldAsk} onSwitch={setShouldAsk} />
      </div>
      <LoadedAdvanced arrival={props.arrival} />
    </Page>
  );
}

/**
 * The warning in front of Advanced settings (ruling K51): harmless, its main button showing them,
 * "Ask me each time" ticked at first. Closing it any other way is its Cancel.
 */
export function AdvancedWall(props: {
  readonly onShow: (shouldAskEachTime: boolean) => void;
  readonly onCancel: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      question={t("settings.wallQuestion")}
      consequence={t("settings.wallConsequence")}
      confirmLabel={t("settings.wallConfirm")}
      option={t("settings.askEachTime")}
      isOptionTickedAtFirst
      isHarmless
      // The dialog closes before it confirms: the confirm, coming last, wins the cancel.
      onClose={props.onCancel}
      onConfirm={props.onShow}
    />
  );
}

/** Every setting as read, each saved or reset on its own, and the unread ones at the foot. */
function LoadedAdvanced(props: { readonly arrival: string | undefined }): JSX.Element {
  const settings = useServerSettings();
  const unread = useUnreadSettings();
  return (
    <>
      <Loaded
        resource={settings}
        render={(loaded) => <ChangingAdvanced loaded={loaded} arrival={props.arrival} />}
      />
      <UnreadSettingsFold unread={unread} />
    </>
  );
}

/** Advanced settings' search and switch, held here, over the settings as they change. */
function ChangingAdvanced(props: {
  readonly loaded: readonly Setting[];
  readonly arrival: string | undefined;
}): JSX.Element {
  const changes = useSettingChanges(props.loaded);
  const [search, setSearch] = useState("");
  const [isOnlySet, setIsOnlySet] = useState(false);
  const [isFoldedAtFirst] = useState(isOnTelevision);
  return (
    <AdvancedView
      settings={changes.settings}
      search={search}
      onSearch={setSearch}
      isOnlySet={isOnlySet}
      onOnlySet={setIsOnlySet}
      isFoldedAtFirst={isFoldedAtFirst}
      arrival={props.arrival}
      changes={changes}
    />
  );
}

/** Whether a setting is shown: the search finds it, and with "Only those someone set" it was set. */
function isShown(
  t: TFunction,
  setting: Setting,
  filter: { readonly search: string; readonly isOnlySet: boolean },
): boolean {
  if (filter.isOnlySet && !setting.isModified) {
    return false;
  }
  return isFound(filter.search, [
    settingLabel(t, "labels", setting.key),
    setting.key,
    settingDescription(t, setting),
  ]);
}

/**
 * Advanced settings as drawn (D836, rulings K52–K56): the search, by name, key and description, and
 * "Only those someone set", a setting set to its default among them (K53); then each section with
 * something to show, in the server's order, folded beneath its heading, folded at first on a
 * television and open elsewhere, a search opening what it finds. The address in the home is a link
 * to Network, which sets it (K54). Focus arrives on the setting the address names, else the search.
 * What it reads is given, so the gallery draws it too.
 */
export function AdvancedView(props: {
  readonly settings: readonly Setting[];
  readonly search: string;
  readonly onSearch: (search: string) => void;
  readonly isOnlySet: boolean;
  readonly onOnlySet: (isOnlySet: boolean) => void;
  readonly isFoldedAtFirst: boolean;
  readonly arrival: string | undefined;
  readonly changes: SettingChanges;
}): JSX.Element {
  const { t } = useTranslation();
  const { search, isOnlySet } = props;
  const isSearching = search.trim() !== "";
  const shown = props.settings.filter((setting) => isShown(t, setting, { search, isOnlySet }));
  return (
    <>
      <search className="settings__filters">
        <Field label={t("settings.search")}>
          {(control) => (
            <input
              {...control}
              {...(props.arrival === undefined ? arrivalMark : {})}
              type="search"
              value={search}
              onChange={(event) => {
                props.onSearch(event.target.value);
              }}
            />
          )}
        </Field>
        <Switch label={t("settings.onlySet")} isOn={isOnlySet} onSwitch={props.onOnlySet} />
      </search>
      {shown.length === 0 ? <p>{t("settings.noneFound")}</p> : null}
      {sectionOrder.map((section) => (
        <SectionFold
          key={section}
          section={section}
          settings={shown.filter((setting) => setting.section === section)}
          isOpen={!props.isFoldedAtFirst || isSearching || isOnlySet}
          arrival={props.arrival}
          changes={props.changes}
        />
      ))}
    </>
  );
}

/** A section's fold: its heading, then its settings by key, open where told or holding the arrival. */
function SectionFold(props: {
  readonly section: SettingsSection;
  readonly settings: readonly Setting[];
  readonly isOpen: boolean;
  readonly arrival: string | undefined;
  readonly changes: SettingChanges;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { changes } = props;
  if (props.settings.length === 0) {
    return null;
  }
  const sorted = props.settings.toSorted((first, second) => first.key.localeCompare(second.key));
  const rows = sorted.filter((setting) => !networkSettingKeys.has(setting.key));
  const onNetwork = sorted.filter((setting) => networkSettingKeys.has(setting.key));
  const hasArrival = sorted.some((setting) => setting.key === props.arrival);
  return (
    <details
      className="settings__fold"
      id={`settings-${props.section}`}
      open={props.isOpen || hasArrival}
    >
      <summary>
        <h2>{sectionName(t, props.section)}</h2>
      </summary>
      <SettingRowsView
        settings={rows}
        arrival={props.arrival ?? ""}
        problems={changes.problems}
        saved={changes.saved}
        onSave={changes.save}
        onReset={changes.reset}
      />
      {onNetwork.map((setting) => (
        <p key={setting.key} className="settings__row" id={`setting-${setting.key}`}>
          <Link to={{ screen: "network" }}>
            {t("settings.setOnNetwork", { label: settingLabel(t, "labels", setting.key) })}
          </Link>
        </p>
      ))}
    </details>
  );
}
