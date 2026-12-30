// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { languageName } from "@orpheum/sdk/subtitle-track";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { timeText } from "./date-time-text.ts";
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
  const [offer, setOffer] = useState<SubtitleOffer | undefined>(undefined);
  // One request at a time, and why it failed when it did (D224 §4).
  const finding = useSubtitleFinding(
    props.fileId,
    (cause) => subtitleProblemText(t, cause, i18n.language),
    props.headers,
  );
  const { requestState } = finding;
  const { isBusy, problem } = requestState;
  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t("play.findSubtitles.open")}
      </button>
    );
  }
  const search = (): void => {
    finding.search(language, setOffer);
  };
  const choose = (candidate: SubtitleCandidate): void => {
    const chosen = { providerFileId: candidate.providerFileId, language };
    finding.fetch(chosen, () => {
      setIsOpen(false);
      props.onFetched();
    });
  };
  return (
    <section className="subtitle-search" aria-labelledby="subtitle-search-heading">
      <h2 id="subtitle-search-heading">{t("play.findSubtitles.heading")}</h2>
      <LanguagePicker
        language={language}
        onPicked={(picked) => {
          setLanguage(picked);
          setOffer(undefined);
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
    </section>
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
        {t("play.findSubtitles.allowance", {
          remaining: allowance.remainingDownloads,
          allowed: allowance.allowedDownloads,
        })}
      </p>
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
              disabled={props.isBusy || allowance.remainingDownloads <= 0}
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
