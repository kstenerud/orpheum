// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Page } from "./page.tsx";
import { useLocalCheckTrial } from "./local-check-trial-run.ts";

/**
 * The browser check's bare trial (same-network.md §3.7, D875 §18), a page of This device's reached by
 * its address alone: this device's WebRTC candidates, the microphone allowed or not, and a check by
 * local addresses alone with each other device of the person's open on this page
 * (local-check-trial-run.ts). It goes once the trial has chosen.
 */
export function LocalCheckTrial(): JSX.Element {
  const { t } = useTranslation();
  const { state, allowMicrophone, callOthers } = useLocalCheckTrial();
  return (
    <Page
      heading={t("thisDevice.localCheckTrial.heading")}
      upward={{
        crumbs: [
          {
            label: t("thisDevice.heading"),
            to: { screen: "this-device" },
            isIt: (route) => route.screen === "this-device",
          },
        ],
        here: t("thisDevice.localCheckTrial.heading"),
      }}
    >
      <p>{t("thisDevice.localCheckTrial.explain")}</p>
      <p>{t("thisDevice.localCheckTrial.thisIs", { label: state?.label ?? "" })}</p>
      <p>
        <button type="button" onClick={callOthers}>
          {t("thisDevice.localCheckTrial.check")}
        </button>{" "}
        <button type="button" onClick={allowMicrophone} disabled={state?.hasMicrophone === true}>
          {t("thisDevice.localCheckTrial.microphone")}
        </button>
      </p>
      <ul aria-label={t("thisDevice.localCheckTrial.checks")}>
        {state?.peers.map((peer) => (
          <li key={peer.deviceId}>
            {t(`thisDevice.localCheckTrial.${peer.state}`, {
              label: peer.label,
              ms: peer.openedInMs ?? 0,
            })}
          </li>
        ))}
      </ul>
      <h2>{t("thisDevice.localCheckTrial.own")}</h2>
      <ul>
        {state?.own.map((candidate) => (
          <li key={`${candidate.address} ${candidate.type}`}>
            <code>{`${candidate.type} ${candidate.kind} ${candidate.address}`}</code>
          </li>
        ))}
      </ul>
    </Page>
  );
}
