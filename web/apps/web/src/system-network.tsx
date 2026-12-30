// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import {
  useNetworkSaving,
  useServerRestart,
  type Network,
  type NetworkState,
} from "./network-settings.ts";
import { isRefusedAt, problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import type { SaveTold } from "./status-note-hooks.ts";
import { TextField } from "./field.tsx";
import { SubmitButton } from "./submit-button.tsx";

type Setting = keyof Network;

/**
 * The house's network settings, which are the app's, not the compose file's (D462 §2): the ports
 * the server runs on and a form keeping new ones, which the server's next start takes. It stands in
 * Network's Connection details (K41); what is wrong with them stands outside it, in
 * NetworkSettingsWarnings (K42).
 */
export function HouseNetworkSection(props: {
  readonly state: NetworkState;
  readonly onChanged: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { state } = props;
  return (
    <section aria-labelledby="system-network">
      <h2 id="system-network">{t("system.network.heading")}</h2>
      <p>{t("system.network.what")}</p>
      <p>
        {t("system.network.running", state.running)}{" "}
        {state.running.router === ""
          ? t("system.network.noRouter")
          : t("system.network.routerRunning", { router: state.running.router })}
      </p>
      <NetworkForm kept={state.kept} onChanged={props.onChanged} />
    </section>
  );
}

/**
 * What is wrong with the house's network settings, each with its action, on Network itself and never
 * in its Connection details (K42): a port kept that would not bind at the start, said with the
 * default the server took instead, so no setting locks anyone out (D462 §10.11); and settings kept
 * that the server has yet to take, with what takes them: the restart, or the install script's next
 * run.
 */
export function NetworkSettingsWarnings(props: { readonly state: NetworkState }): JSX.Element {
  const { t } = useTranslation();
  const { state } = props;
  return (
    <>
      {state.fellBack.map((setting) => (
        <p className="needs-fixing" key={setting}>
          <output>
            {t(
              setting === "httpsPort"
                ? "system.network.fellBackHttpsPort"
                : "system.network.fellBackWebrtcPort",
              { kept: state.kept[setting], running: state.running[setting] },
            )}
          </output>
        </p>
      ))}
      {state.pending || state.fellBack.length > 0 ? <Takes appliedBy={state.appliedBy} /> : null}
    </>
  );
}

/** How the form's last save went: why it was refused, else Saved, else nothing yet. */
function toldOf(problem: string | undefined, saved: string | undefined): SaveTold {
  if (problem !== undefined) {
    return { kind: "problem", text: problem };
  }
  return saved === undefined ? undefined : { kind: "success", text: saved };
}

/** What takes the settings kept: this page's restart, or the install script's next run. */
function Takes(props: { readonly appliedBy: NetworkState["appliedBy"] }): JSX.Element {
  const { t } = useTranslation();
  const [isRestarting, setIsRestarting] = useState(false);
  const { isBusy, problem, restart } = useServerRestart((cause) => problemText(t, cause));
  if (props.appliedBy === "script") {
    return <p>{t("system.network.pendingScript")}</p>;
  }
  return (
    <>
      <p className="needs-fixing">
        <output>{t("system.network.pendingRestart")}</output>
      </p>
      <ConfirmButton
        label={t("system.network.restart")}
        isDisabled={isBusy || isRestarting}
        question={t("system.network.restartQuestion")}
        isHarmless
        consequence={t("system.network.restartConsequence")}
        confirmLabel={t("system.network.restartConfirm")}
        onConfirm={() => {
          restart(() => {
            setIsRestarting(true);
          });
        }}
      />
      {isRestarting ? <output>{t("system.network.restarting")}</output> : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/** The form keeping new settings, saying which one the server refused and why, in plain words. */
function NetworkForm(props: {
  readonly kept: Network;
  readonly onChanged: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [entered, setEntered] = useState({
    httpsPort: String(props.kept.httpsPort),
    webrtcPort: String(props.kept.webrtcPort),
    router: props.kept.router,
  });
  const [isSaved, setIsSaved] = useState(false);
  const { isBusy, problem, save } = useNetworkSaving((cause) => {
    const setting = refusedSetting(cause);
    return setting === undefined ? problemText(t, cause) : t(refusalKey[setting]);
  });
  const field = (setting: Setting): JSX.Element => (
    <TextField
      label={t(`system.network.${setting}`)}
      hint={setting === "router" ? t("system.network.routerHint") : undefined}
      isOptional={setting === "router"}
      inputMode={setting === "router" ? "decimal" : "numeric"}
      value={entered[setting]}
      onChange={(value) => {
        setIsSaved(false);
        setEntered({ ...entered, [setting]: value });
      }}
    />
  );
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setIsSaved(false);
        save(
          {
            httpsPort: Number(entered.httpsPort.trim()),
            webrtcPort: Number(entered.webrtcPort.trim()),
            router: entered.router.trim(),
          },
          () => {
            setIsSaved(true);
            props.onChanged();
          },
        );
      }}
    >
      {field("httpsPort")}
      {field("webrtcPort")}
      {field("router")}
      <StatusNote told={toldOf(problem, isSaved ? t("system.network.saved") : undefined)} />
      <SubmitButton label={t("system.network.save")} isBusy={isBusy} />
    </form>
  );
}

const refusalKey = {
  httpsPort: "system.network.refusedHttpsPort",
  webrtcPort: "system.network.refusedWebrtcPort",
  router: "system.network.refusedRouter",
} as const;

/** The setting the server refused, by its invalidRequest's location ("body.httpsPort"). */
function refusedSetting(cause: unknown): Setting | undefined {
  const settings: readonly Setting[] = ["httpsPort", "webrtcPort", "router"];
  return settings.find((setting) => isRefusedAt(cause, `body.${setting}`));
}
