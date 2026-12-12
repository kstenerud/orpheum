// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { chooseOk, okChoices, useOkChoice } from "./controller-choice.ts";
import { useDeviceSubtitleStyle } from "./device-subtitle-style.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { Link } from "./link.tsx";
import { useMyDeviceChanges, useMyDevices } from "./my-devices.ts";
import { problemText } from "./problem.ts";
import { Loaded } from "./loaded.tsx";
import {
  automaticMagnification,
  automaticMagnificationOf,
  chooseMagnification,
  magnificationChoices,
  useMagnificationChoice,
  type MagnificationChoice,
} from "./magnification.ts";
import { ValueChooser } from "./route-chooser.tsx";
import { useRequest } from "./use-request.ts";
import { DeviceName } from "./your-devices.tsx";
import { StatusNote } from "./status-note.tsx";

/**
 * Which face button of a game controller is OK in this browser (controller-choice.ts): automatic, by
 * the controller's make, unless the person chose; kept in the browser, so shown whether or not the
 * browser is one of their devices.
 */
function ControllerChoice(): JSX.Element {
  const { t } = useTranslation();
  const chosen = useOkChoice();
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
 * How large this device draws everything but the film (magnification.ts, the owner, 2026-12-12): automatic, by the
 * kind of device, unless the person chose; kept in the browser, and drawn at once as it is chosen. A
 * pop-up chooser, its choices too many for radio rows (ui.md, forms).
 */
function MagnificationSetting(): JSX.Element {
  const { t } = useTranslation();
  const chosen = useMagnificationChoice();
  const percentText = (percent: number): string =>
    t("thisDevice.magnification.percent", { percent });
  const choices: readonly { readonly value: MagnificationChoice; readonly label: string }[] = [
    {
      value: "automatic",
      label: t("thisDevice.magnification.automatic", { percent: automaticMagnification() }),
    },
    ...magnificationChoices.map((percent) => ({ value: percent, label: percentText(percent) })),
  ];
  return (
    <>
      <h2>{t("thisDevice.magnification.heading")}</h2>
      <p>
        {t("thisDevice.magnification.explain", {
          television: automaticMagnificationOf.television,
          other: automaticMagnificationOf.other,
        })}
      </p>
      <ValueChooser
        fieldLabel={t("thisDevice.magnification.legend")}
        choices={choices}
        current={chosen}
        onChoose={(choice) => {
          chooseMagnification(choice);
        }}
      />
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
 * (ui-audit-2026-11-04.md Q5): its name, kept on Enter or on leaving its field and then said Saved,
 * how large it draws everything (the owner, 2026-12-12), its default subtitle style (D658 §2) and which button of a game controller is OK, each kept as it is
 * chosen. How it makes sound is asked of
 * no one (D336 §4); its sound offset is set under the video. The person's other devices are on their account page.
 */
export function ThisDevice(): JSX.Element {
  const { t } = useTranslation();
  const [devices] = useMyDevices();
  const changes = useMyDeviceChanges();
  const { problem, runRequest } = useRequest((cause) => problemText(t, cause));
  // The name last kept, shown in the one read's place: reading the list again would draw it anew,
  // taking focus from Rename. Said Saved, as the page has no Save (ui-audit-2026-11-04.md Q5).
  const [savedName, setSavedName] = useState<string | undefined>(undefined);
  return (
    <section className="this-device" aria-labelledby="this-device-heading">
      <h1 id="this-device-heading">{t("thisDevice.heading")}</h1>
      <p>{t("thisDevice.explain")}</p>
      <Loaded
        resource={devices}
        render={(list) => {
          const device = list.find((each) => each.isThisDevice);
          if (device === undefined) {
            return <p>{t("thisDevice.notListed")}</p>;
          }
          return (
            <>
              <h2>{t("thisDevice.name")}</h2>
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
              {problem === undefined ? null : (
                <StatusNote told={{ kind: "problem", text: problem }} />
              )}
            </>
          );
        }}
      />
      <MagnificationSetting />
      <ControllerChoice />
      <SubtitleStyleChoice />
      <SoundTimingLink />
      <p>
        <Link to={{ screen: "account" }}>{t("thisDevice.elsewhere")}</Link>
      </p>
    </section>
  );
}
