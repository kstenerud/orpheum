// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { BusyGroup } from "./busy-group.tsx";
import { useRequest } from "./use-request.ts";
import { idempotent } from "./idempotent.ts";
import "./title.css";

import { languageName, type components } from "@orpheum/sdk";
import { use, useEffect, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { camelKey } from "./catalogue-key.ts";
import { clockText } from "./date-time-text.ts";
import { TitlePeople } from "./credits.tsx";
import { channelsText } from "./tracks-note.tsx";
import { useBackgroundChangesPoller } from "./polling.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import { throwIfRefused } from "./problem.ts";
import { identifiedCorrectlyAction, identifiedIncorrectlyAction } from "./match-correction.tsx";
import { rescanAction } from "./rescan-action.tsx";
import {
  MoreActions,
  type MoreAction,
  type MoreChoice,
  type MoreSubmenu,
} from "./more-actions.tsx";
import { IsAdminContext } from "./warning-sign.tsx";
import { StatusNotes } from "./status-cues.tsx";
import { isPictureAlone, Poster, WideArt } from "./poster.tsx";
import { GenreLinks, TitleHead } from "./title-head.tsx";
import { Link } from "./link.tsx";
import { fromTheStart, resumes, type Route } from "./router.ts";
import { noteEpisodeReached } from "./episode-reached.ts";
import { i18n } from "./i18n.ts";
import { UpTrail, useLibraryContext } from "./up-trail.tsx";
import {
  episodePageUpward,
  libraryCrumb,
  parentOf,
  seasonOfEpisode,
  titleCrumb,
  type LibraryContext,
  type Upward,
} from "./upward.ts";
import { IconButton } from "./icon-button.tsx";
import { NextIcon, PlayIcon, PreviousIcon } from "./player-icons.tsx";
import { usePageInterest } from "./page-interest.ts";
import { useServices } from "./services.tsx";
import { useResource } from "./use-resource.ts";
import { watchingOf } from "./watching.ts";
import { firstPlayableFile } from "./first-playable.ts";
import { readTitle, titleKey } from "./item-detail.ts";
import { Loaded } from "./loaded.tsx";
import { rememberedInTheSession, useRemembered } from "./remembered.ts";
import {
  markWatchedLabel,
  MarkingNotes,
  useWatchedMarking,
  WatchedRowMark,
  type WatchedMarking,
} from "./watched-mark.tsx";

// Where they were before a screen that shows no title used them: a title's page loads with the player
// (later-screens.tsx), and they do not (the audit of 2026-10-25, W1).
export { firstPlayableFile, Loaded };

/** A title's detail, as the server sends it. */
export type TitleDetail = components["schemas"]["ItemBody"];
type Stream = components["schemas"]["StreamBody"];
type EpisodePlace = components["schemas"]["EpisodePlaceBody"];
type NextUp = components["schemas"]["NextUpBody"];

/** A stream in a line: its kind, codec, language and channels, where it has them. */
export function StreamLine(props: { readonly stream: Stream }): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const { stream } = props;
  const codec = stream.codec ?? "";
  const language =
    stream.language === undefined || stream.language === ""
      ? ""
      : languageName(stream.language, i18n.language);
  switch (stream.kind) {
    case "video":
      return <li>{t("title.streamVideo", { codec })}</li>;
    case "audio": {
      const channels =
        stream.channelCount === undefined
          ? ""
          : t("title.channels", { count: stream.channelCount });
      return <li>{t("title.streamAudio", { codec, language, channels })}</li>;
    }
    case "subtitle":
      return <li>{t("title.streamSubtitle", { codec, language })}</li>;
    default:
      return null;
  }
}

/** The episode after one, as the server's up-next says it (GET /files/{id}/up-next). */

/**
 * A title's page, a film's, an episode's or an extra's, as the owner laid it out
 * (plans/info-page-revamp.md, 2026-11-26), in the title template (title-head.tsx): its backdrop
 * behind its first screen; its picture, a check on it once watched; beside it its name, its year and
 * length alone, and the actions row: an episode's Previous, Play or Resume (the owner, 2026-10-29:
 * "Play is the page's first button, not its last"), Start over when resuming, an episode's Next, and
 * the "…" of what is rarely used, Mark as watched first; under them what it is about, whole; then its
 * extras, its parts; then a fold, closed, for the rest: its cast and crew, its genres and sound, and
 * its versions' technical detail. Play plays the first version's first file (firstPlayableFile), the
 * one its page warms up.
 */
export function TitleView(props: {
  readonly title: TitleDetail;
  /** Says one file that cannot be read now is gone for good (D241 §5); an admin's. */
  readonly onRetireFile?: (fileId: number) => void;
  /** Told a film's match was corrected, an admin's (D301 §2): the page reads it again. */
  readonly onMatchCorrected?: () => void;
  /** Told it was marked watched or unwatched by hand (D370 §4): the page reads it again. */
  readonly onWatchedChanged?: () => void;
}): JSX.Element {
  const { title } = props;
  const fileId = firstPlayableFile(title);
  const isWatched = title.isWatched === true;
  const marking = useWatchedMarking({ kind: "title", id: title.id }, isWatched, {
    onChanged: props.onWatchedChanged ?? noChange,
    isTraktLinked: title.isTraktLinked === true,
  });
  // An extra is a different work, never marked watched (D370 §2, D162).
  const isMarkable = title.kind !== "extra" && props.onWatchedChanged !== undefined;
  const isEpisode = title.episode !== undefined;
  return (
    <article className="title">
      <TitleHead
        backdropSha256={title.art.backdropSha256}
        art={<TitlePicture title={title} />}
        name={title.name}
        facts={<TitleFacts title={title} />}
        notes={
          <>
            {/* Its check is on its picture, no note of its own (plans/info-page-revamp.md §2). */}
            <StatusNotes subject={{ ...title, isWatched: false }} />
            <TitleStateNotes title={title} />
            <MarkingNotes marking={marking} isTraktWaiting={title.isTraktWaiting} />
          </>
        }
        before={isEpisode ? <SequenceMove to={title.previous} isForward={false} /> : null}
        actions={
          <>
            {fileId === undefined ? null : (
              <PlayActions fileId={fileId} itemId={title.id} resumeMs={resumeMsOf(title)} />
            )}
            {isEpisode ? <SequenceMove to={nextEpisodeOf(title)} isForward /> : null}
          </>
        }
        hasMainAction={fileId !== undefined}
        more={
          <TitleMoreActions
            title={title}
            onMatchCorrected={props.onMatchCorrected}
            marking={isMarkable ? { ...marking, isWatched } : undefined}
          />
        }
        tagline={title.tagline}
        overview={title.overview}
        isOverviewWhole
      />
      <Extras extras={title.extras ?? []} />
      <TitleFold
        title={title}
        {...(props.onRetireFile === undefined ? {} : { onRetireFile: props.onRetireFile })}
      />
    </article>
  );
}

/** What a page told of nothing calls: nothing. */
function noChange(): void {
  // No page to read again.
}

/**
 * The rest of a title's page, under a fold a person opens (plans/info-page-revamp.md §5): its cast
 * and crew; a film's genres and the sound its Play plays, the facts beside its name being its year
 * and length alone; an episode's aired place where its person watches its series in another
 * ordering; and its versions' technical detail.
 */
function TitleFold(props: {
  readonly title: TitleDetail;
  readonly onRetireFile?: (fileId: number) => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { title } = props;
  const sound = soundOf(t, title);
  const place = title.episode;
  return (
    <details className="title__fold">
      <summary>{t("title.fold")}</summary>
      {title.kind === "film" || sound !== undefined ? (
        <p className="title-head__facts">
          {title.kind === "film" ? <GenreLinks genres={title.genres} list="films" /> : null}
          {sound === undefined ? null : <span>{sound}</span>}
        </p>
      ) : null}
      {place?.ordering === undefined ? null : <AiredPlace place={place} />}
      <TitlePeople credits={title.credits} />
      <Versions
        versions={title.versions ?? []}
        isPlayable={title.unavailable === undefined}
        {...(props.onRetireFile === undefined ? {} : { onRetireFile: props.onRetireFile })}
      />
    </details>
  );
}

/**
 * An episode's aired place, the number other sites use, where its person watches its series in
 * another ordering, whose place the trail says; and that the ordering leaves it out, where it does
 * (episode-orderings.md §7 Q8).
 */
function AiredPlace(props: { readonly place: EpisodePlace }): JSX.Element {
  const { t } = useTranslation();
  const { place } = props;
  return (
    <>
      {place.inOrdering === undefined ? <p>{t("ordering.notInThisOrderNote")}</p> : null}
      <p className="title__aired-place">
        {t("ordering.airedPlace", { season: place.seasonNumber, number: place.episodeNumber })}
      </p>
    </>
  );
}

/**
 * An episode's Previous or Next (plans/info-page-revamp.md, "The action buttons"): the "|<" or ">|"
 * that goes to the episode before or after it, the whole series through, as the Play page's do,
 * to its page, playing nothing; in the history in this page's place, as the Play page's moves are.
 * Faint, yet a remote's stop, where there is none: on the series' first episode, and its last, its
 * extras not counted.
 */
function SequenceMove(props: {
  readonly to: NextUp | undefined;
  readonly isForward: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const { to, isForward } = props;
  return (
    <IconButton
      label={isForward ? t("title.next") : t("title.previous")}
      icon={isForward ? <NextIcon /> : <PreviousIcon />}
      isUnavailable={to === undefined}
      onClick={() => {
        if (to !== undefined) {
          navigation.replace({ screen: "title", itemId: to.itemId });
        }
      }}
    />
  );
}

/**
 * The actions row's main one: Play, or, where its person stopped partway, Resume with the point,
 * which plays from there as Play always has (the server's resume position), and Start over, from its
 * start; Play's triangle before its word (plans/info-page-revamp.md).
 */
function PlayActions(props: {
  readonly fileId: number;
  /** The title the page shows, which its file plays as (B0 question 20). */
  readonly itemId: number;
  readonly resumeMs: number;
}): JSX.Element {
  const { t } = useTranslation();
  const { fileId, itemId, resumeMs } = props;
  const isResuming = resumeMs > 0;
  return (
    <>
      <Link to={{ screen: "play", fileId, itemId, start: resumes }} className="title__play">
        <PlayIcon className="title__play-icon" />
        {isResuming
          ? t("title.resumeFrom", { at: clockText(resumeMs, i18n.language) })
          : t("title.play")}
      </Link>
      {isResuming ? (
        <Link
          to={{ screen: "play", fileId, itemId, start: fromTheStart }}
          className="title__action"
        >
          {t("play.startOver")}
        </Link>
      ) : null}
    </>
  );
}

/**
 * A title's rarely used actions, under its "…": Mark as watched, or unwatched, where it is marked
 * (plans/info-page-revamp.md, "The action buttons"), what it did said among the notes, with its
 * Undo (useWatchedMarking); an admin's "Identified incorrectly" (none for an
 * extra, a work of its film's), its match chosen again only for a film, the one kind of title matched
 * itself (D301 §2), and only where the page is told of a correction; while its match is a guess,
 * "Identified correctly", which confirms it (D301 §4); then, for everyone, where it has more than
 * one version to play, the choice of which (ui-audit-2026-11-04.md §3). Its File details are the
 * section below its cast alone, the one place for its technical detail (D418 §5).
 */
function TitleMoreActions(props: {
  readonly title: TitleDetail;
  readonly onMatchCorrected: (() => void) | undefined;
  /** Its mark by hand, where it is marked, and whether it is watched now. */
  readonly marking: (WatchedMarking & { readonly isWatched: boolean }) | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const { title, onMatchCorrected, marking } = props;
  const actions: MoreAction[] = [];
  if (marking !== undefined) {
    actions.push({
      key: "watched",
      label: markWatchedLabel(t, marking.isWatched),
      onChoose: marking.mark,
    });
  }
  if (isAdmin && title.kind !== "extra") {
    const isWork = title.kind === "film" && onMatchCorrected !== undefined;
    const onCorrected = onMatchCorrected ?? (() => undefined);
    actions.push(identifiedIncorrectlyAction(t, { itemId: title.id, isWork, onCorrected }));
    if (title.isGuessed === true) {
      actions.push(identifiedCorrectlyAction(t, { itemId: title.id, onConfirmed: onCorrected }));
    }
    actions.push(rescanAction(t, { itemId: title.id, onStarted: onCorrected }));
  }
  const versions = title.versions ?? [];
  if (title.unavailable === undefined && versions.length > 1) {
    actions.push({
      key: "versions",
      label: t("title.chooseVersion"),
      submenu: versionChoices(t, title.id, versions),
    });
  }
  return <MoreActions actions={actions} />;
}

/**
 * Each version of a title by its number, a Play for each of its files, in the "…"'s own list at its
 * opener (D538 §3: a pop-up chooser, not a dialog); the first, which Play plays, marked as now.
 */
function versionChoices(
  t: TFunction,
  itemId: number,
  versions: readonly components["schemas"]["VersionBody"][],
): MoreSubmenu {
  const choices = versions.flatMap((version, index) =>
    (version.files ?? []).map((file): MoreChoice => ({
      key: String(file.id),
      label: t("title.playVersion", { index: index + 1 }),
      // The title the page shows, which each file plays as (B0 question 20).
      to: { screen: "play", fileId: file.id, itemId, start: resumes },
    })),
  );
  return { value: t("title.versionCount", { count: choices.length }), choices };
}

/**
 * A film's poster, else its list card's still in the "No poster" card (D362 §2); an other video's
 * poster, else its card's 16:9 picture alone, as an episode's still is shown (D496); an episode's
 * still. A 16:9 picture with none to show is the "No poster" card in its shape (D497). Once watched,
 * the check is on it, in its corner, as on a season's row, and "Watched" no separate note
 * (plans/info-page-revamp.md §2).
 */
function TitlePicture(props: { readonly title: TitleDetail }): JSX.Element {
  const { art, kind } = props.title;
  const picture =
    kind !== "episode" && !isPictureAlone({ kind, posterSha256: art.posterSha256 }) ? (
      <Poster sourceSha256={art.posterSha256} stillSha256={art.noPosterStillSha256} />
    ) : (
      <WideArt
        sourceSha256={kind === "episode" ? art.stillSha256 : art.noPosterStillSha256}
        size="landscape-m"
        className="title__still"
        isNoPosterMarked
      />
    );
  return (
    <div className="title__picture">
      {picture}
      {props.title.isWatched === true ? <WatchedRowMark /> : null}
    </div>
  );
}

/**
 * A title's quick details, one line beside its picture (plans/info-page-revamp.md §3): its year and
 * its length, and nothing else; its genres and its sound are under its fold (TitleFold).
 */
function TitleFacts(props: { readonly title: TitleDetail }): JSX.Element {
  const { t } = useTranslation();
  const { title } = props;
  return (
    <>
      {title.year === undefined ? null : <span>{title.year}</span>}
      {title.runtimeMs === undefined ? null : (
        <span>{t("title.runtime", { minutes: Math.round(title.runtimeMs / 60_000) })}</span>
      )}
    </>
  );
}

/** That a title is not identified yet, and that a rescan of it runs, among its notes (D535 §7). */
function TitleStateNotes(props: { readonly title: TitleDetail }): JSX.Element | null {
  const { t } = useTranslation();
  const { title } = props;
  const isUnidentified = title.identificationState === "unidentified";
  const isRescanning = title.isRescanning === true;
  // Watched once is its picture's check; a rewatch is said in words (D610 §4).
  const playCount = title.playCount ?? 0;
  const isRewatched = playCount >= 2;
  if (!isUnidentified && !isRescanning && !isRewatched) {
    return null;
  }
  return (
    <p className="title-head__facts">
      {isUnidentified ? <span>{t("title.unidentified")}</span> : null}
      {isRescanning ? <span>{t("title.rescanning")}</span> : null}
      {isRewatched ? <span>{t("title.watchedTimes", { count: playCount })}</span> : null}
    </p>
  );
}

/**
 * The sound of the file a title's Play plays, its first version's first file: its first audio
 * stream's codec and channels as the player's own sound line names them, "TRUEHD · 7.1", "AAC · mono";
 * undefined where it has none.
 */
function soundOf(t: TFunction, title: TitleDetail): string | undefined {
  const streams = title.versions?.[0]?.files?.[0]?.streams ?? [];
  const audio = streams.find((stream) => stream.kind === "audio" && (stream.codec ?? "") !== "");
  if (audio === undefined) {
    return undefined;
  }
  const name = (audio.codec ?? "").toUpperCase();
  return audio.channelCount === undefined
    ? name
    : t("title.factSound", { codec: name, channels: channelsText(t, audio.channelCount) });
}

/**
 * A title's versions' technical detail, below its cast (R8): each file with its path (for an admin)
 * and its streams, closed until asked for, and, for an admin, a way to say one that cannot be read
 * now is gone for good (D241 §5). Its Play is the actions row's; another version's, the "…"'s.
 */
function Versions(props: {
  readonly versions: readonly components["schemas"]["VersionBody"][];
  readonly isPlayable: boolean;
  readonly onRetireFile?: (fileId: number) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { versions } = props;
  if (versions.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="title-versions">
      <h2 id="title-versions">{t("title.versions")}</h2>
      <VersionsDetail
        versions={versions}
        retiring={
          props.isPlayable || props.onRetireFile === undefined ? undefined : props.onRetireFile
        }
      />
    </section>
  );
}

/** Each version's files, each its path and streams in a closed File details. */
function VersionsDetail(props: {
  readonly versions: readonly components["schemas"]["VersionBody"][];
  /** Where given, an admin's retire of each file with a path. */
  readonly retiring?: ((fileId: number) => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { versions, retiring } = props;
  return (
    <>
      {versions.map((version, index) => (
        <div key={version.id}>
          {versions.length === 1 ? null : <h3>{t("title.version", { index: index + 1 })}</h3>}
          {(version.files ?? []).map((file) => (
            <div key={file.id} className="title__file">
              {/* What the file is, for whoever wants it, kept out of the way (the owner, 2026-10-06). */}
              <details className="title__details">
                <summary>{t("title.fileDetails")}</summary>
                {file.path === undefined ? null : <code>{file.path}</code>}
                <ul>
                  {(file.streams ?? []).map((stream) => (
                    <StreamLine key={stream.id} stream={stream} />
                  ))}
                </ul>
              </details>
              {/* An admin sees the path, and says a file that cannot be read now is gone (D241 §5). */}
              {retiring === undefined || file.path === undefined ? null : (
                <ConfirmButton
                  label={t("title.retireFile")}
                  question={t("title.retireFileQuestion")}
                  consequence={t("title.retireFileConsequence")}
                  confirmLabel={t("title.retireFileConfirm")}
                  onConfirm={() => {
                    retiring(file.id);
                  }}
                />
              )}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

/** A title's extras, each leading to its own page. */
function Extras(props: {
  readonly extras: readonly components["schemas"]["ExtraBody"][];
}): JSX.Element | null {
  const { t } = useTranslation();
  if (props.extras.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="title-extras">
      <h2 id="title-extras">{t("title.extras")}</h2>
      <ul>
        {props.extras.map((extra) => (
          <li key={extra.id}>
            <Link to={{ screen: "title", itemId: extra.id }}>{extra.name}</Link>{" "}
            <span>
              {t(`extraType.${camelKey(extra.extraType)}`, {
                defaultValue: t("extraType.unknown"),
              })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Where a title's page sits (D367 §2): an episode under its series, at its season, under the library
 * it is listed in; an extra under its film; a film or an other video under its library. Before the
 * title is read, under Films, so a page that cannot be read still has a way up.
 */
export function titleUpward(title: TitleDetail | undefined, context: LibraryContext): Upward {
  if (title === undefined) {
    return { crumbs: [libraryCrumb("film", undefined, context)], here: "" };
  }
  const libraries = title.libraries ?? undefined;
  const place = title.episode;
  if (place !== undefined) {
    return episodePageUpward(place, libraries, context);
  }
  const library = libraryCrumb(title.kind === "other" ? "other" : "film", libraries, context);
  const film = title.filmOfExtra;
  return {
    crumbs: film === undefined ? [library] : [library, titleCrumb(film.id, film.name)],
    here: title.name,
  };
}

/** The page above a title's, as titleUpward has it, where nothing is behind it in the history. */
export function titleUp(
  title: TitleDetail | undefined,
  context: LibraryContext = { t: i18n.t, behind: [] },
): Route {
  return parentOf(titleUpward(title, context))?.to ?? { screen: "films" };
}

/** Notes an episode's page shown, which its series' page shows when returned to (D367 §9). */
function useEpisodeReached(title: TitleDetail | undefined): void {
  const place = title?.episode;
  const id = title?.id;
  const seriesId = place?.seriesId;
  const season = place === undefined ? undefined : seasonOfEpisode(place);
  useEffect(() => {
    if (seriesId !== undefined && id !== undefined) {
      noteEpisodeReached(seriesId, { season, episodeId: id });
    }
  }, [seriesId, season, id]);
}

/** The titles' pages this tab has shown. */
const rememberedTitles = rememberedInTheSession<TitleDetail>();

/** An episode's next, whose page its Next goes to, as its own read carries it (D477 §2). */
function nextEpisodeOf(title: TitleDetail): NextUp | undefined {
  return title.upNext?.episode;
}

/**
 * Where a title's Play resumes, its first playable file's resume position as its own read carries
 * it (D477 §3): 0 at its start. The page names its Play by it without waiting on its warm-up.
 */
function resumeMsOf(title: TitleDetail): number {
  return title.versions?.[0]?.files?.[0]?.resumePositionMs ?? 0;
}

/**
 * Warms up fileId, the first file a title's page plays, while the page shows it (D258 §1); its
 * preload is made only where the page's media do not go over WebRTC (D260 §3's revision of
 * 2026-10-28). Its answer readies the start; the page waits on nothing of it (D477 §3). It is asked
 * as itemId, the title the page shows, which the file plays as (B0 question 20).
 */
function useWarmsUp(fileId: number | undefined, itemId: number): void {
  const { api, playableFormats, pathMoves } = useServices();
  useEffect(() => {
    if (fileId !== undefined) {
      const isOverWebrtc = (): boolean => pathMoves?.isOverWebrtc() === true;
      watchingOf(api).warmUp(fileId, playableFormats(), { isOverWebrtc, itemId });
    }
  }, [api, playableFormats, pathMoves, fileId, itemId]);
}

/** A title's page, loaded by its id. Opening it warms up its first file (D258 §1). */
export function Title(props: { readonly id: number }): JSX.Element {
  const { api } = useServices();
  const [loaded, reload] = useResource(
    titleKey(props.id),
    async (signal) => await readTitle(api, props.id, signal),
    { poller: useBackgroundChangesPoller() },
  );
  const title = useRemembered(titleKey(props.id), loaded, rememberedTitles);
  usePageInterest(props.id);
  const shown = title.state === "loaded" ? title.value : undefined;
  useEpisodeReached(shown);
  const context = useLibraryContext();
  const fileId = shown === undefined ? undefined : firstPlayableFile(shown);
  useWarmsUp(fileId, props.id);
  // A refusal shows the title as the server has it, as success does.
  const retiring = useRequest(() => "");
  const retireFile = (fileId: number): void => {
    retiring.runRequest(async (idempotencyKey) => {
      try {
        throwIfRefused(
          await api.POST("/files/{id}/retire", {
            params: { path: { id: fileId } },
            ...idempotent(idempotencyKey),
          }),
        );
      } finally {
        reload();
      }
    });
  };
  return (
    <>
      {/* No trail while unread: an episode's showed Films first, then its series (the owner, 2026-11-28). */}
      {title.state === "loading" ? null : <UpTrail upward={titleUpward(shown, context)} />}
      <BusyGroup isBusy={retiring.isBusy}>
        <Loaded
          resource={title}
          render={(value) => (
            <TitleView
              title={value}
              onRetireFile={retireFile}
              onMatchCorrected={reload}
              onWatchedChanged={reload}
            />
          )}
        />
      </BusyGroup>
    </>
  );
}
