// SPDX-License-Identifier: MPL-2.0

import "./settings-words.ts";

import { ApiProblem } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CopyButton } from "./copy-button.tsx";
import { dateTimeText } from "./date-time-text.ts";
import { idempotent } from "./idempotent.ts";
import { Loaded } from "./loaded.tsx";
import { dataOrThrow, problemText } from "./problem.ts";
import { Section } from "./section.tsx";
import { useServerSettings, useSettingChanges, type Setting } from "./server-settings.tsx";
import { useServices } from "./services.tsx";
import { Switch } from "./switch.tsx";
import {
  composeUpdateCommand,
  composeUpdateCommandWindows,
  useReadUpdateAgain,
  useUpdate,
  type Update,
} from "./update.tsx";
import { useRequest } from "./use-request.ts";
import { shownSaveTold, StatusNote } from "./status-note.tsx";

/**
 * The folder the script's step names to show `--dir` written out, for a server that does not know its
 * own: one whose deployment was written before the core was told it.
 */
const exampleFolder = "/srv/orpheum";

/** The way the server was installed, as the server says it (D450 §2, D462 §9). */
type InstallRoute = Update["installRoute"];

/**
 * How to update, for an admin (security-updates.md Part B), the one place for updating, which the
 * menu's Update opens (D462 §8): the version the server runs, the newer one and the security fix it
 * lacks when there are, Check now, and the steps of the way the server was installed, with the
 * filled-in compose file when it changed (D462 §4).
 */
export function HowToUpdate(): JSX.Element {
  const { t } = useTranslation();
  const update = useUpdate(true);
  // What Check now answered, over the update read it was pressed on: shown until the next read.
  const [checked, setChecked] = useState<{ readonly over: Update; readonly answer: Update }>();
  return (
    <section className="update" aria-labelledby="update-heading">
      <h1 id="update-heading">{t("update.heading")}</h1>
      <Loaded
        resource={update}
        render={(value) => {
          const shown = checked !== undefined && checked.over === value ? checked.answer : value;
          return (
            <>
              <HowToUpdateView update={shown} />
              <CheckNow
                update={shown}
                onChecked={(answer) => {
                  if (value !== undefined) {
                    setChecked({ over: value, answer });
                  }
                }}
              />
            </>
          );
        }}
      />
      <UpdateChecking />
    </section>
  );
}

/**
 * Check now (D462 §8, §10.9): the server reads the release record at once, at most once a minute,
 * and the page shows what it found; one pressed sooner is told so, and the shell's own read of the
 * update is asked again, so the menu's mark follows.
 */
function CheckNow(props: {
  readonly update: Update | undefined;
  readonly onChecked: (answer: Update) => void;
}): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { api } = useServices();
  const readAgain = useReadUpdateAgain();
  const [isChecked, setIsChecked] = useState(false);
  const { isBusy, problem, runRequest } = useRequest((cause) => {
    if (cause instanceof ApiProblem && cause.withCode("rateLimited") !== undefined) {
      return t("update.checkedJustNow");
    }
    if (cause instanceof ApiProblem && cause.code === "conflict") {
      return t("update.nothingToCheck");
    }
    return problemText(t, cause);
  });
  const { update, onChecked } = props;
  if (update === undefined || update.version === "dev") {
    return null;
  }
  return (
    <>
      <p>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setIsChecked(false);
            runRequest(async (idempotencyKey) => {
              onChecked(
                dataOrThrow(await api.POST("/system/update/check", idempotent(idempotencyKey))),
              );
              setIsChecked(true);
              readAgain();
            });
          }}
        >
          {t("update.checkNow")}
        </button>{" "}
        {isChecked && problem === undefined && update.problem === undefined ? (
          <output>
            {t("update.checkedAt", { at: dateTimeText(update.checkedAt, i18n.language) })}
          </output>
        ) : null}
      </p>
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/**
 * The How to update page's content for what the server knows: the steps of the way the server was
 * installed, and every way's when it does not know (D450 §2, D462 §9).
 */
export function HowToUpdateView(props: {
  readonly update: Update | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { update } = props;
  if (update === undefined) {
    return null;
  }
  return (
    <>
      <UpdateStanding update={update} />
      <CheckProblem update={update} />
      {update.security === undefined ? null : (
        <p className="needs-fixing">
          <output>
            {t("update.securityFix", {
              version: update.security.fixedIn,
              summary: update.security.summary.replace(/\.$/u, ""),
            })}
          </output>
        </p>
      )}
      {update.pinnedTag === undefined ? null : (
        <p className="needs-fixing">
          <output>
            {t(
              update.installRoute === "synology" ? "update.pinnedTagSynology" : "update.pinnedTag",
              { tag: update.pinnedTag },
            )}
          </output>
        </p>
      )}
      {update.command === undefined ? null : (
        <RouteSteps
          command={update.command}
          isCommandExact={update.installDirectory !== undefined}
          installRoute={update.installRoute}
          version={update.version}
        />
      )}
      {update.digest === undefined ? null : <p>{t("update.digest", { digest: update.digest })}</p>}
      {update.composeFile === undefined ? null : (
        <NewerComposeFile file={update.composeFile} installRoute={update.installRoute} />
      )}
    </>
  );
}

/**
 * What the last reading of the release record found wrong, and when one last succeeded (D462
 * §10.9), so an admin knows how old what the page says is; nothing while the last one held.
 */
function CheckProblem(props: { readonly update: Update }): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { update } = props;
  if (update.problem === undefined) {
    return null;
  }
  return (
    <StatusNote
      told={{
        kind: "problem",
        text: `${t("update.checkFailed", { problem: update.problem.replace(/\.$/u, "") })} ${
          update.checkedAt > 0
            ? t("update.lastSucceeded", { at: dateTimeText(update.checkedAt, i18n.language) })
            : t("update.noneSucceeded")
        }`,
      }}
    />
  );
}

/**
 * A newer compose file than the one that started the server, and what it brings (D461 §3): shown
 * whether or not a newer release is, since pulling the images leaves the file as it was. The server
 * hands it over filled in with this household's values, to copy and paste over the old one, a copy
 * of which is kept (D462 §4, §10.5).
 */
function NewerComposeFile(props: {
  readonly file: NonNullable<Update["composeFile"]>;
  readonly installRoute: InstallRoute;
}): JSX.Element {
  const { t } = useTranslation();
  const { file, installRoute } = props;
  return (
    <>
      <p>{t("update.composeFileNewer", { version: file.version, newest: file.newest })}</p>
      <ul>
        {file.brings.map((brings) => (
          <li key={brings}>{brings}</li>
        ))}
      </ul>
      {file.file === "" ? (
        <p>{t("update.composeFileTake")}</p>
      ) : (
        <>
          <p>{t("update.composeFileKeepCopy")}</p>
          <p>{t(pasteStepOf(installRoute))}</p>
          <p>
            <CopyButton
              text={file.file}
              label={t("update.copy")}
              copiedNote={t("update.copied")}
              refusedNote={t("update.copyRefused")}
              isNoteSpaced
            />
          </p>
          <pre>
            <code>{file.file}</code>
          </pre>
        </>
      )}
    </>
  );
}

/** The step that takes a pasted compose file, in the way's own words (D462 §4). */
function pasteStepOf(
  installRoute: InstallRoute,
): "update.composeFilePasteOMV" | "update.composeFilePasteSynology" | "update.composeFilePaste" {
  if (installRoute === "omv") {
    return "update.composeFilePasteOMV";
  }
  return installRoute === "synology"
    ? "update.composeFilePasteSynology"
    : "update.composeFilePaste";
}

/**
 * The steps of the way the server was installed; every way's, each saying which it is for, while the
 * server does not know (D450 §2). The script's command names the server's folder when the server
 * knows it; when not, a step says how to name it, with the command written out for one.
 */
function RouteSteps(props: {
  readonly command: string;
  readonly isCommandExact: boolean;
  readonly installRoute: InstallRoute;
  readonly version: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { command, installRoute } = props;
  const isRouteUnknown = installRoute === undefined;
  const commandInExampleFolder = command + " -s -- --dir " + exampleFolder;
  return (
    <>
      {isRouteUnknown ? <p>{t("update.scriptIf")}</p> : null}
      {installRoute !== undefined && installRoute !== "script" ? null : (
        <ol>
          <li>{t("update.step1")}</li>
          <li>
            {t("update.step2")}
            <pre>
              <code>{command}</code>
            </pre>
          </li>
          {props.isCommandExact ? null : (
            <li>
              {t("update.step3", { folder: exampleFolder })}
              <pre>
                <code>{commandInExampleFolder}</code>
              </pre>
            </li>
          )}
        </ol>
      )}
      {isRouteUnknown ? <p>{t("update.composeIf")}</p> : null}
      {installRoute === "script" ? null : (
        <ComposeSteps installRoute={installRoute} version={props.version} />
      )}
    </>
  );
}

/**
 * How a server run from a compose file updates (D450 §2, D462 §3): its images follow the latest
 * release, so pulling them and starting again takes the new one, by the NAS's own buttons or at a
 * prompt. Synology's Build can keep the image it has, so the page says what to do while the old
 * version still runs (D462 §10.1). The update may bring a newer compose file, offered here after it
 * (D462 §10.4).
 */
function ComposeSteps(props: {
  readonly installRoute: Exclude<InstallRoute, "script">;
  readonly version: string;
}): JSX.Element {
  const { t } = useTranslation();
  const { installRoute } = props;
  const omv = <li key="omv">{t("update.composeOMV")}</li>;
  const synology = <li key="synology">{t("update.composeSynology")}</li>;
  const isWindows = installRoute === "windows";
  const docker = (
    <li key="docker">
      {t(isWindows ? "update.composeDockerWindows" : "update.composeDocker")}
      <pre>
        <code>{isWindows ? composeUpdateCommandWindows : composeUpdateCommand}</code>
      </pre>
    </li>
  );
  const ways = {
    omv: [omv, docker],
    synology: [synology],
    portainer: [docker],
    casaos: [docker],
    docker: [docker],
    mac: [docker],
    windows: [docker],
  };
  return (
    <>
      <p>{t("update.composeIntro")}</p>
      <ul>{installRoute === undefined ? [omv, synology, docker] : ways[installRoute]}</ul>
      {installRoute === "synology" || installRoute === undefined ? (
        <p>{t("update.composeSynologyStill", { version: props.version })}</p>
      ) : null}
      <p>{t("update.composeMayBringFile")}</p>
    </>
  );
}

/**
 * The System page's Updates section (D450 §2): the version the server runs and a newer one, with how
 * to update it. Shown once read, and not at all while it is not.
 */
export function UpdateSystem(): JSX.Element | null {
  const { t } = useTranslation();
  const update = useUpdate(true);
  if (update.state !== "loaded" || update.value === undefined) {
    return null;
  }
  return (
    <section aria-labelledby="system-update">
      <h2 id="system-update">{t("update.settingsHeading")}</h2>
      <HowToUpdateView update={update.value} />
    </section>
  );
}

/** The version the server runs, and the newer one when there is, or why none is known. */
function UpdateStanding(props: { readonly update: Update }): JSX.Element {
  const { t } = useTranslation();
  const { update } = props;
  let known = t("update.nothingKnown");
  if (update.version === "dev") {
    known = t("update.developmentBuild");
  } else if (update.latest !== undefined) {
    known = t("update.available", { latest: update.latest });
  } else if (update.heldBack !== undefined) {
    // Held back until the discovery is updated (D586 §4): the suggested service's is the project's
    // to do, a household's own discovery its own. No command is offered for it.
    known = t(update.heldBack.isSuggested ? "update.heldBackHosted" : "update.heldBackOwn", {
      version: update.heldBack.version,
      discovery: hostOf(update.heldBack.issuer),
    });
  } else if (update.checkedAt > 0) {
    known = t("update.latestKnown");
  }
  return (
    <p>
      {t("update.runs", { version: update.version })} {known}
    </p>
  );
}

/** The host an issuer names, as a person reads it; the issuer itself when it is no URL. */
function hostOf(issuer: string): string {
  return URL.canParse(issuer) ? new URL(issuer).host : issuer;
}

/** The setting Checking turns on and off: whether the server looks for a newer release itself. */
const checkingKey = "shouldCheckForUpdates";

/** Checking's Switch over the setting as loaded, saving at once, with "Saved" or the refusal. */
function CheckingSwitch(props: { readonly loaded: readonly Setting[] }): JSX.Element | null {
  const { t } = useTranslation();
  const changes = useSettingChanges(props.loaded);
  const setting = changes.settings.find((each) => each.key === checkingKey);
  if (setting === undefined) {
    return null;
  }
  return (
    <>
      <Switch
        label={t("update.checkingSwitch")}
        status={setting.value === null ? t("settings.unanswered") : undefined}
        isOn={setting.value === true}
        onSwitch={(isOn) => {
          changes.save(checkingKey, isOn);
        }}
      />
      <StatusNote
        told={shownSaveTold(
          t,
          changes.problems.get(checkingKey) ?? "",
          changes.saved.has(checkingKey),
        )}
      />
    </>
  );
}

/**
 * Checking (pages-spec-3), moved here from Settings: whether the server checks for updates by
 * itself, the setting shouldCheckForUpdates, a question until an admin answers it (D184).
 */
export function UpdateChecking(): JSX.Element {
  const { t } = useTranslation();
  const settings = useServerSettings();
  return (
    <Section heading={t("update.checkingHeading")}>
      <Loaded resource={settings} render={(loaded) => <CheckingSwitch loaded={loaded} />} />
    </Section>
  );
}
