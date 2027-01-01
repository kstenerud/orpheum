// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";

import { useState, type JSX } from "react";
import { Page } from "./page.tsx";
import type { Device } from "./accounts.ts";
import { useTranslation } from "react-i18next";

import { useAppInstall } from "./app-install.ts";
import { ButtonByRole } from "./button-by-role.tsx";
import { chooseOk, okChoices, useOkChoice, useOkChoiceOffered } from "./controller-choice.ts";
import { ExamplePosters } from "./example-posters.tsx";
import { Cluster, Stack } from "./layout.tsx";
import { useDeviceSubtitleStyle } from "./device-subtitle-style.ts";
import { DeviceAudioDelay } from "./sound-offset-input.tsx";
import { askThisPageFullScreen } from "./film-fullscreen.ts";
import { layoutNow } from "./layout-decision.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { Link } from "./link.tsx";
import { useMyDeviceChanges, useMyDevices } from "./my-devices.ts";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import { MagnificationSetting } from "./magnification-setting.tsx";
import { useRequest } from "./use-request.ts";
import { useServices } from "./services.ts";
import { DeviceName } from "./your-devices.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * Which face button of a game controller is OK in this browser (controller-choice.ts): automatic, by
 * the controller's make, unless the person chose; kept in the browser, so shown whether or not the
 * browser is one of their devices. Offered only where a controller was connected or a choice kept as
 * the page was arrived on, and so until it is left (D838 K74, useOkChoiceOffered).
 */
function ControllerChoice(): JSX.Element | null {
  const { t } = useTranslation();
  const chosen = useOkChoice();
  const isOffered = useOkChoiceOffered();
  if (!isOffered) {
    return null;
  }
  return (
    <>
      <h2>{t("thisDevice.controller.heading")}</h2>
      <p>{t("thisDevice.controller.explain")}</p>
      <fieldset>
        <legend>{t("thisDevice.controller.legend")}</legend>
        {okChoices.map((choice) => (
          <label key={choice}>
            <input
              type="radio"
              name="controller-ok"
              value={choice}
              checked={chosen === choice}
              onChange={() => {
                chooseOk(choice);
              }}
            />
            {t(`thisDevice.controller.${choice}`)}
          </label>
        ))}
      </fieldset>
    </>
  );
}

/**
 * How large this device draws its posters and the text under them (magnification.ts, D696): the
 * device's own, by its kind, unless the person set one; kept in the browser, and drawn at once as it
 * is set (magnification-setting.tsx).
 */
function MagnificationSection(): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <h2>{t("thisDevice.magnification.heading")}</h2>
      <p>{t("thisDevice.magnification.explain")}</p>
      {/* The examples a step of the space scale under − + and Default, never touching them (the
          owner, 2026-12-25). */}
      <Stack space="3">
        <MagnificationSetting />
        <ExamplePosters />
      </Stack>
    </>
  );
}

/**
 * Screen edges, on a television alone (D814 C6): what calibrating is for, and Calibrate display, whose
 * press asks the browser for full screen, which only a press may (C7), as it opens the page.
 */
function ScreenEdgesSection(): JSX.Element | null {
  const { t } = useTranslation();
  const { navigation } = useServices();
  if (layoutNow().form !== "television") {
    return null;
  }
  return (
    <>
      <h2>{t("thisDevice.display.heading")}</h2>
      <p>{t("thisDevice.display.explain")}</p>
      <p>
        <ButtonByRole
          onClick={() => {
            void askThisPageFullScreen();
            navigation.go({ screen: "calibrate-display" });
          }}
        >
          {t("thisDevice.display.calibrate")}
        </ButtonByRole>
      </p>
    </>
  );
}

/** The subtitle styles, in the order the player's menu offers them (D616 §1). */
const subtitleStyles = ["automatic", "simple", "full"] as const;

/**
 * This device's default subtitle style (D658 §2): the one every film and series the person chose no
 * style for is drawn in here, shown as the built-in one (Simple on a television, Automatic elsewhere)
 * until chosen, and kept on the server as it is chosen.
 */
function SubtitleStyleChoice(): JSX.Element | null {
  const { t } = useTranslation();
  const { style, choose, refusal } = useDeviceSubtitleStyle();
  if (style === undefined) {
    return null;
  }
  return (
    <>
      <h2>{t("thisDevice.subtitleStyle.heading")}</h2>
      <p>{t("thisDevice.subtitleStyle.explain")}</p>
      <fieldset>
        <legend>{t("thisDevice.subtitleStyle.legend")}</legend>
        {subtitleStyles.map((each) => (
          <label key={each}>
            <input
              type="radio"
              name="subtitle-style"
              value={each}
              checked={style === each}
              onChange={() => {
                choose(each);
              }}
            />
            {t(`thisDevice.subtitleStyle.${each}`)}
          </label>
        ))}
      </fieldset>
      {refusal === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: problemText(t, refusal) }} />
      )}
    </>
  );
}

/**
 * Install Orpheum web app and what installing gives (D715 §2, §3), drawn only where installing can work here
 * (app-install.ts): nothing where the browser has neither an install call nor an offer to install, where the page is already the
 * installed app, or inside a frame. The press is the one thing that asks to install (D715 §4).
 */
function InstallRow(): JSX.Element | null {
  const { t } = useTranslation();
  const { canInstall, install } = useAppInstall();
  if (!canInstall) {
    return null;
  }
  return (
    <Cluster space="3">
      <ButtonByRole onClick={install}>{t("thisDevice.install.button")}</ButtonByRole>
      <span>{t("thisDevice.install.explain")}</span>
    </Cluster>
  );
}

/**
 * This device's name, kept on Enter or on leaving its field and then said Saved, and under it, a
 * step of the space scale apart and not against it (the owner, 2026-12-14), Install Orpheum web app.
 */
function NameAndInstall(props: { readonly device: Device }): JSX.Element {
  const { t } = useTranslation();
  const { device } = props;
  const changes = useMyDeviceChanges();
  const { problem, runRequest } = useRequest((cause) => problemText(t, cause));
  // The name last kept, shown in the one read's place: reading the list again would draw it anew,
  // taking focus from Rename. Said Saved, as the page has no Save (ui-audit-2026-11-04.md Q5).
  const [savedName, setSavedName] = useState<string | undefined>(undefined);
  return (
    <>
      <h2>{t("thisDevice.name")}</h2>
      <Stack space="3">
        <div>
          <div {...arrivalMark}>
            <DeviceName
              device={savedName === undefined ? device : { ...device, name: savedName }}
              onRename={(_, name) => {
                setSavedName(undefined);
                runRequest(async () => {
                  await changes.rename(device.id, name);
                  setSavedName(name);
                });
              }}
            />
            {savedName === undefined ? null : <output>{t("thisDevice.nameSaved")}</output>}
          </div>
          {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
        </div>
        <InstallRow />
      </Stack>
    </>
  );
}

/**
 * The sound timing test, a page of this one's, as it sets this device's sound offset (the owner,
 * 2026-11-06), for everyone: the device lab that offered it to testers went (D555 §12), and the
 * sound-timing page stayed (the owner, 2026-11-25).
 */
function SoundTimingLink(): JSX.Element {
  const { t } = useTranslation();
  return (
    <p>
      <Link to={{ screen: "sound-timing" }}>{t("thisDevice.soundTiming.open")}</Link>
    </p>
  );
}

/**
 * The settings of the device the person is using, in one place, each kept at once with no Save
 * (ui-audit-2026-11-04.md Q5), in the order of D838 K74: its name, kept on Enter or on leaving its
 * field and then said Saved, with Install Orpheum web app where the browser can install it (D715); how large
 * it draws posters (the owner, 2026-12-12), with made-up films at that size (K76); its default
 * subtitle style (D658 §2); its sound offset, its Audio delay (R62) for a device listed as the
 * person's, with the sound timing test beside it; on a television the edges of its screen (D814);
 * and which button of a game controller is OK, where one is in use. How it makes sound is asked of
 * no one (D336 §4). The person's other devices are on Devices (K72).
 */
export function ThisDevice(): JSX.Element {
  const { t } = useTranslation();
  const [devices] = useMyDevices();
  // Audio delay is a listed device's, drawn after the subtitle style once the list is read (K74).
  const listed =
    devices.state === "loaded" ? devices.value.find((each) => each.isThisDevice) : undefined;
  return (
    <Page heading={t("thisDevice.heading")}>
      <p>{t("thisDevice.explain")}</p>
      <Loaded
        resource={devices}
        render={(list) => {
          const device = list.find((each) => each.isThisDevice);
          if (device === undefined) {
            return (
              <>
                <p>{t("thisDevice.notListed")}</p>
                <InstallRow />
              </>
            );
          }
          return <NameAndInstall device={device} />;
        }}
      />
      <MagnificationSection />
      <SubtitleStyleChoice />
      {listed === undefined ? null : <DeviceAudioDelay keptMs={listed.soundOffsetMs} />}
      <SoundTimingLink />
      <ScreenEdgesSection />
      <ControllerChoice />
    </Page>
  );
}
