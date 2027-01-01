// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { languageName } from "@orpheum/sdk/subtitle-track";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { timeText } from "./date-time-text.ts";
import { arrivalMark } from "./focus-navigation.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { ApiProblem, providerProblemText } from "./problem.ts";
import { RequestWait } from "./request-wait.tsx";
import { ActionChooser, currentLabelOf } from "./route-chooser.tsx";
import type { ActionChoice } from "./route-chooser-model.ts";
import { useSubtitleFinding, type SubtitleOffer } from "./subtitle-finding.ts";
import { StatusNote } from "./status-note.tsx";

/** A subtitle OpenSubtitles can give, unverified, as the server lists it (D224). */
type SubtitleCandidate = components["schemas"]["SubtitleCandidateBody"];

/** The languages a person can ask for, as OpenSubtitles names them (BCP 47). */
const searchLanguages: readonly string[] = [
  "ar",
  "cs",
  "da",
  "de",
  "el",
  "en",
  "es",
  "fi",
  "fr",
  "he",
  "hu",
  "it",
  "ja",
  "ko",
  "nl",
  "no",
  "pl",
  "pt",
  "pt-BR",
  "ro",
  "ru",
  "sv",
  "tr",
  "uk",
  "zh-CN",
  "zh-TW",
];

/** The language a search starts with: the viewer's own when it can be asked for, else English. */
export function startingLanguage(viewerLanguage: string): string {
  const exact = searchLanguages.find((tag) => tag.toLowerCase() === viewerLanguage.toLowerCase());
  const primary = viewerLanguage.split("-")[0]?.toLowerCase() ?? "";
  return exact ?? searchLanguages.find((tag) => tag === primary) ?? "en";
}

/** Why a search or fetch failed, in words a person can act on (D224 §4). */
function subtitleProblemText(
  t: ReturnType<typeof useTranslation>["t"],
  cause: unknown,
  viewerLanguage: string,
): string {
  if (cause instanceof ApiProblem) {
    const quotaExhausted = cause.withCode("quotaExhausted");
    if (quotaExhausted !== undefined) {
      const downloadsResetAt = quotaExhausted.detail?.downloadsResetAtMs;
      const resetTime =
        downloadsResetAt === undefined ? "" : timeText(downloadsResetAt, viewerLanguage);
      return t("play.findSubtitles.quotaSpent", { when: resetTime });
    }
    if (cause.code === "conflict") {
      return t("play.findSubtitles.nothingToSearchBy");
    }
  }
  return providerProblemText(t, cause, "play.findSubtitles.reason");
}

/**
 * Finds a subtitle a file lacks (D224): the person picks a language, sees what OpenSubtitles has,
 * those made for this very file first, each labelled unverified, with the downloads left today,
 * and fetches one. Nothing is fetched until they choose.
 */
export function FindSubtitles(props: {
  readonly fileId: number;
  readonly onFetched: () => void;
  /** Whether it opens at once, on its language and search: the player's 💬 asked for it (D407 §8). */
  readonly isOpenAtOnce?: boolean;
  /** The headers it asks by: a Watch Together guest's membership's; undefined, the sign-in. */
  readonly headers?: Readonly<Record<string, string>> | undefined;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(props.isOpenAtOnce === true);
  const [language, setLanguage] = useState(() => startingLanguage(i18n.language));
  // One request at a time, and why it failed when it did (D224 §4).
  const finding = useSubtitleFinding(
    props.fileId,
    (cause) => subtitleProblemText(t, cause, i18n.language),
    props.headers,
  );
  const { requestState } = finding;
  const { isBusy, problem } = requestState;
  const fetched = (): void => {
    setIsOpen(false);
    props.onFetched();
  };
  const offered = useSubtitleOffer(finding, language, fetched);
  const { offer, clearOffer, search, spent, closeSpent, choose } = offered;
  if (!isOpen) {
    return <FindSubtitlesButton onOpen={setIsOpen} />;
  }
  return (
    <section className="subtitle-search" aria-labelledby="subtitle-search-heading">
      <h2 id="subtitle-search-heading">{t("play.findSubtitles.heading")}</h2>
      <LanguagePicker
        language={language}
        onPicked={(picked) => {
          setLanguage(picked);
          clearOffer();
        }}
      />{" "}
      <button type="button" onClick={search} disabled={isBusy}>
        {t("play.findSubtitles.search")}
      </button>
      <RequestWait requestState={requestState} provider="OpenSubtitles" />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
      {offer === undefined ? null : (
        <CandidateList offer={offer} language={language} isBusy={isBusy} onChoose={choose} />
      )}
      {spent === undefined ? null : (
        <QuotaSpentDialog
          resetAtMs={spent.resetAtMs}
          hasAccount={offer?.allowance.hasAccount ?? true}
          onClose={closeSpent}
        />
      )}
    </section>
  );
}

/** The closed finder: the button that opens it. */
function FindSubtitlesButton(props: { readonly onOpen: (isOpen: true) => void }): JSX.Element {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => {
        props.onOpen(true);
      }}
    >
      {t("play.findSubtitles.open")}
    </button>
  );
}

/**
 * A search in a language, what it offered, and a download chosen from it; a download past the day's few sets the
 * spent pop-up, with when they start again, and turns each Download off (D917).
 */
function useSubtitleOffer(
  finding: ReturnType<typeof useSubtitleFinding>,
  language: string,
  onFetched: () => void,
): {
  readonly offer: SubtitleOffer | undefined;
  readonly clearOffer: () => void;
  readonly search: () => void;
  readonly spent: { readonly resetAtMs: number | undefined } | undefined;
  readonly closeSpent: () => void;
  readonly choose: (candidate: SubtitleCandidate) => void;
} {
  const [offer, setOffer] = useState<SubtitleOffer | undefined>(undefined);
  const [spent, setSpent] = useState<{ readonly resetAtMs: number | undefined } | undefined>(
    undefined,
  );
  const choose = (candidate: SubtitleCandidate): void => {
    const chosen = { providerFileId: candidate.providerFileId, language };
    finding.fetch(chosen, onFetched, (resetAtMs) => {
      setSpent({ resetAtMs });
      // None are left, as the server said: each Download is off until a search asks again.
      setOffer((listed) =>
        listed === undefined
          ? undefined
          : {
              ...listed,
              allowance: { ...listed.allowance, remainingDownloads: 0, isCountKnown: true },
            },
      );
    });
  };
  const closeSpent = (): void => {
    setSpent(undefined);
  };
  const clearOffer = (): void => {
    setOffer(undefined);
  };
  const search = (): void => {
    finding.search(language, setOffer);
  };
  return { offer, clearOffer, search, spent, closeSpent, choose };
}

/**
 * Today's downloads are spent: a pop-up saying when they start again, and, where the server has no
 * OpenSubtitles account, that one gives more (D917).
 */
function QuotaSpentDialog(props: {
  readonly resetAtMs: number | undefined;
  readonly hasAccount: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const said =
    props.resetAtMs === undefined
      ? t("play.findSubtitles.spent.whenUnsaid")
      : t("play.findSubtitles.spent.when", { when: timeText(props.resetAtMs, i18n.language) });
  return (
    <ModalDialog
      role="alertdialog"
      label={t("play.findSubtitles.spent.heading")}
      heading={t("play.findSubtitles.spent.heading")}
      onClose={props.onClose}
    >
      <p>{said}</p>
      {props.hasAccount ? null : <p>{t("play.findSubtitles.spent.noAccount")}</p>}
      <button type="button" {...arrivalMark} onClick={props.onClose}>
        {t("notice.ok")}
      </button>
    </ModalDialog>
  );
}

/**
 * The language a search asks for, named in the viewer's language: the app's chooser
 * (route-chooser.tsx), which a remote works, where a native select was, which a television's
 * browser does not (the 2026-10-27 widget audit; plans/toolkit.md step 6).
 */
function LanguagePicker(props: {
  readonly language: string;
  readonly onPicked: (language: string) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { onPicked } = props;
  const options = searchLanguages.map((tag): ActionChoice => ({
    key: tag,
    label: languageName(tag, i18n.language),
    isCurrent: tag === props.language,
    onChoose: () => {
      onPicked(tag);
    },
  }));
  return (
    <ActionChooser
      fieldLabel={t("play.findSubtitles.language")}
      current={currentLabelOf(options)}
      options={options}
    />
  );
}

/**
 * The candidates, each unverified, with what each would cost; or, when there are none, what was
 * searched by, since a file not identified yet is searched for by its hash alone.
 */
function CandidateList(props: {
  readonly offer: SubtitleOffer;
  readonly language: string;
  readonly isBusy: boolean;
  readonly onChoose: (candidate: SubtitleCandidate) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const candidates = props.offer.candidates ?? [];
  const { allowance, didAskByIds } = props.offer;
  const languageLabel = languageName(props.language, i18n.language);
  const noCandidatesKey = didAskByIds
    ? "play.findSubtitles.none"
    : "play.findSubtitles.noneForThisFile";
  return (
    <>
      <p>
        {allowance.isCountKnown
          ? t("play.findSubtitles.allowance", {
              remaining: allowance.remainingDownloads,
              allowed: allowance.allowedDownloads,
            })
          : t("play.findSubtitles.allowanceUnknown")}
      </p>
      {allowance.hasAccount ? null : <p>{t("play.findSubtitles.noAccount")}</p>}
      {candidates.length === 0 ? <p>{t(noCandidatesKey, { language: languageLabel })}</p> : null}
      {didAskByIds ? null : <p>{t("play.findSubtitles.fileHashOnly")}</p>}
      <ul className="subtitle-search__candidates">
        {candidates.map((candidate) => (
          <li key={candidate.providerFileId}>
            <span className="subtitle-search__release">{candidate.releaseName}</span>{" "}
            {candidate.isOpensubtitlesHashMatch ? (
              <strong>{t("play.findSubtitles.madeForThisFile")}</strong>
            ) : null}{" "}
            {candidate.isHearingImpaired ? t("play.subtitles.hearingImpaired") : null}{" "}
            {candidate.isMachineTranslated ? t("play.findSubtitles.machineTranslated") : null}{" "}
            {t("play.findSubtitles.downloads", { count: candidate.downloadCount })}{" "}
            <button
              type="button"
              disabled={
                props.isBusy || (allowance.isCountKnown && allowance.remainingDownloads <= 0)
              }
              onClick={() => {
                props.onChoose(candidate);
              }}
            >
              {t("play.findSubtitles.fetch")}
            </button>
          </li>
        ))}
      </ul>
      {candidates.length === 0 ? null : <p>{t("play.findSubtitles.unverified")}</p>}
    </>
  );
}
