// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { BusyGroup } from "./busy-group.tsx";
import { useFileRetiring } from "./file-retire.ts";
import "./title.css";

import type { components } from "@orpheum/sdk/gen/api";
import { languageName } from "@orpheum/sdk/subtitle-track";
import { use, type JSX } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import { Card } from "./card.tsx";
import { camelKey } from "./catalogue-key.ts";
import { TitleCast } from "./credits.tsx";
import { channelsText } from "./tracks-note.tsx";
import { useBackgroundChangesPoller } from "./polling.ts";
import { ConfirmButton } from "./confirm-button.tsx";
import {
  fileNamesOf,
  identifiedCorrectlyAction,
  identifiedIncorrectlyAction,
} from "./match-correction.tsx";
import { rescanAction } from "./rescan-action.tsx";
import { MoreActions } from "./more-actions.tsx";
import type { MoreAction, MoreChoice, MoreSubmenu } from "./more-actions-model.ts";
import { StatusNotes } from "./status-cues.tsx";
import { Poster, WideArt } from "./poster.tsx";
import { isPictureAlone } from "./poster-model.ts";
import { GenreLinks, TitleHead } from "./title-head.tsx";
import { Link } from "./link.tsx";
import { resumes, type Route } from "./router.ts";
import { useReadAgainAsCastEnds } from "./read-again-as-cast-ends.ts";
import { TitleProgress, TitleStarts } from "./title-starts.tsx";
import { useEpisodeReached } from "./episode-page-reached.ts";
import { i18n } from "./i18n.ts";
import { UpTrail } from "./up-trail.tsx";
import { useLibraryContext } from "./up-trail-hooks.ts";
import {
  episodePageUpward,
  libraryCrumb,
  parentOf,
  titleCrumb,
  type LibraryContext,
  type Upward,
} from "./upward.ts";
import { IconButton } from "./icon-button.tsx";
import { NextIcon, PreviousIcon } from "./player-icons.tsx";
import { usePageInterest } from "./page-interest.ts";
import { useServices } from "./services.ts";
import { useWarmsUp } from "./film-warm-up.ts";
import { firstPlayableFile } from "./first-playable.ts";
import { titleKey } from "./item-detail.ts";
import { useTitleRead } from "./title-read.ts";
import { Loaded } from "./loaded.tsx";
import { rememberedInTheSession, useRemembered } from "./remembered.ts";
import {
  markWatchedLabel,
  MarkingNotes,
  useWatchedMarking,
  WatchedRowMark,
  type WatchedMarking,
} from "./watched-mark.tsx";
import { IsAdminContext } from "./is-admin.ts";
import { lookAgainAction, LookAgainNotes } from "./look-again.tsx";
import { useLookAgain, type LookingAgain } from "./look-again-hooks.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";

// Where they were before a screen that shows no title used them: a title's page loads with the player
// (later-screens.tsx), and they do not (the audit of 2026-10-25, W1).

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
 * behind its first screen; its name above its picture, a check on it once watched; beside it its
 * year and a film's genres, its timing, "21:05 / 1:55:00" or the length alone (D795), and the
 * actions row: an episode's ⏮, Play's ▶, named Resume where it resumes, an episode's ⏭, icons alone
 * as the bar's (the owner, 2026-12-20), and the "…" of what is rarely used, Mark as watched first;
 * under them what it is about, whole; then its extras, its parts; then an episode's aired place,
 * and its cast, folded (D791). Its files' technical detail is an admin's, in the "…"'s File
 * information (R70). Play plays the first version's first file (firstPlayableFile), the one its page
 * warms up.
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
  const lookingAgain = useLookAgain(title.id);
  const started =
    fileId === undefined ? undefined : { fileId, itemId: title.id, resumeMs: resumeMsOf(title) };
  return (
    <article className="title">
      <TitleHead
        backdropSha256={title.art.backdropSha256}
        art={<TitlePicture title={title} />}
        name={title.name}
        facts={<TitleFacts title={title} />}
        notes={<TitleNotes title={title} marking={marking} lookingAgain={lookingAgain} />}
        progress={progressOf(title, started)}
        before={isEpisode ? <SequenceMove to={title.previous} isForward={false} /> : null}
        actions={
          <>
            {started === undefined ? null : <TitleStarts {...started} />}
            {isEpisode ? <SequenceMove to={nextEpisodeOf(title)} isForward /> : null}
          </>
        }
        hasMainAction={fileId !== undefined}
        more={
          <TitleMoreActions
            title={title}
            onMatchCorrected={props.onMatchCorrected}
            onRetireFile={props.onRetireFile}
            lookingAgain={lookingAgain}
            marking={isMarkable ? { ...marking, isWatched } : undefined}
          />
        }
        tagline={title.tagline}
        overview={title.overview}
        isOverviewWhole
      />
      <Extras extras={title.extras ?? []} />
      <TitleKinds title={title} />
      <TitleCast credits={title.credits} />
    </article>
  );
}

/** The line above the actions row, its timing (D790, D795), where it can be played. */
function progressOf(
  title: TitleDetail,
  started: { readonly resumeMs: number } | undefined,
): JSX.Element | null {
  if (started === undefined) {
    return null;
  }
  return <TitleProgress resumeMs={started.resumeMs} durationMs={title.runtimeMs ?? 0} />;
}

/** What a page told of nothing calls: nothing. */
function noChange(): void {
  // No page to read again.
}

/**
 * An episode's aired place, under its extras (R70), where its person watches its series in another
 * ordering. Not a file's detail, so every person's, on the page.
 */
function TitleKinds(props: { readonly title: TitleDetail }): JSX.Element | null {
  const place = props.title.episode;
  return place?.ordering === undefined ? null : <AiredPlace place={place} />;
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
 * A title's rarely used actions, under its "…": Mark as watched, or unwatched, where it is marked
 * (plans/info-page-revamp.md, "The action buttons"), what it did said among the notes, with its
 * Undo (useWatchedMarking); an admin's "Identified incorrectly" (none for an
 * extra, a work of its film's), its match chosen again only for a film, the one kind of title matched
 * itself (D301 §2), and only where the page is told of a correction; while its match is a guess,
 * "Identified correctly", which confirms it (D301 §4), a film's Look again (D857) and Rescan; then,
 * for everyone, where it has more than one version to play, the choice of which
 * (ui-audit-2026-11-04.md §3); last, an admin's File
 * information, the one place for its files' technical detail (R70).
 */
function TitleMoreActions(props: {
  readonly title: TitleDetail;
  readonly onMatchCorrected: (() => void) | undefined;
  readonly onRetireFile: ((fileId: number) => void) | undefined;
  readonly lookingAgain: LookingAgain;
  /** Its mark by hand, where it is marked, and whether it is watched now. */
  readonly marking: (WatchedMarking & { readonly isWatched: boolean }) | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  const { title, onMatchCorrected, lookingAgain, marking } = props;
  const actions: MoreAction[] = [];
  if (marking !== undefined) {
    actions.push({
      key: "watched",
      label: markWatchedLabel(t, marking.isWatched),
      onChoose: marking.mark,
    });
  }
  if (isAdmin && title.kind !== "extra") {
    actions.push(...identificationActions(t, title, { onMatchCorrected, lookingAgain }));
  }
  const versions = title.versions ?? [];
  if (title.unavailable === undefined && versions.length > 1) {
    actions.push({
      key: "versions",
      label: t("title.chooseVersion"),
      submenu: versionChoices(t, title.id, versions),
    });
  }
  if (isAdmin && title.kind !== "extra" && versions.length > 0) {
    actions.push({
      key: "files",
      label: t("title.fileInformation"),
      dialog: (close) => (
        <FileInformation
          title={title}
          onClose={close}
          retiring={title.unavailable === undefined ? undefined : props.onRetireFile}
        />
      ),
    });
  }
  return <MoreActions actions={actions} />;
}

/**
 * An admin's say on a title's match: wrong, right while a guess, or read again (D301); a film's
 * looked up again at its provider (D857), the one kind of title the server looks up itself.
 */
function identificationActions(
  t: TFunction,
  title: TitleDetail,
  asked: {
    readonly onMatchCorrected: (() => void) | undefined;
    readonly lookingAgain: LookingAgain;
  },
): MoreAction[] {
  const { onMatchCorrected } = asked;
  const isWork = title.kind === "film" && onMatchCorrected !== undefined;
  const onCorrected = onMatchCorrected ?? (() => undefined);
  return [
    identifiedIncorrectlyAction(t, {
      itemId: title.id,
      isWork,
      onCorrected,
      files: fileNamesOf(title.versions ?? []),
    }),
    ...(title.isGuessed === true
      ? [identifiedCorrectlyAction(t, { itemId: title.id, onConfirmed: onCorrected })]
      : []),
    ...(title.kind === "film" ? [lookAgainAction(t, asked.lookingAgain)] : []),
    rescanAction(t, { itemId: title.id, onStarted: onCorrected }),
  ];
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
 * A title's quick details, under its picture (plans/info-page-revamp.md §3, D797): its year,
 * then its genres, "2025 Horror, Thriller" (D795), an episode's its series' (D797); its length is said by the timing line
 * (TitleProgress), its sound an admin's, in File information.
 */
function TitleFacts(props: { readonly title: TitleDetail }): JSX.Element {
  const { title } = props;
  return (
    <>
      {title.year === undefined ? null : <span>{title.year}</span>}
      <GenreLinks genres={title.genres} libraries={title.libraries ?? undefined} />
    </>
  );
}

/** A title's notes: its state, a mark by hand's and a look again's (D857). */
function TitleNotes(props: {
  readonly title: TitleDetail;
  readonly marking: WatchedMarking;
  readonly lookingAgain: LookingAgain;
}): JSX.Element {
  const { title } = props;
  return (
    <>
      {/* Its check is on its picture, no note of its own (plans/info-page-revamp.md §2). */}
      <StatusNotes subject={{ ...title, isWatched: false }} />
      <TitleStateNotes title={title} />
      <MarkingNotes marking={props.marking} isTraktWaiting={title.isTraktWaiting} />
      <LookAgainNotes lookingAgain={props.lookingAgain} />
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
 * A title's File information, an admin's, from its "…" (R70): the sound its Play plays, then each
 * version's files, each its path and streams, and, while the title cannot be played, a way to say a
 * file that cannot be read now is gone for good (D241 §5). Its Play is the actions row's; another
 * version's, the "…"'s.
 */
function FileInformation(props: {
  readonly title: TitleDetail;
  readonly onClose: () => void;
  /** Where given, an admin's retire of each file with a path. */
  readonly retiring: ((fileId: number) => void) | undefined;
}): JSX.Element {
  const { t } = useTranslation();
  const { title, retiring } = props;
  const versions = title.versions ?? [];
  const sound = soundOf(t, title);
  return (
    <ModalDialog
      label={t("title.fileInformation")}
      heading={t("title.fileInformation")}
      onClose={props.onClose}
      isWide
      footer={<DialogClose onClose={props.onClose} />}
    >
      {sound === undefined ? null : <p className="title__sound">{sound}</p>}
      {versions.map((version, index) => (
        <div key={version.id} className="title__version">
          {versions.length === 1 ? null : <h3>{t("title.version", { index: index + 1 })}</h3>}
          {(version.files ?? []).map((file) => (
            <Card key={file.id} padding="roomy" space="2" align="start">
              {file.path === undefined ? null : <code>{file.path}</code>}
              <ul>
                {(file.streams ?? []).map((stream) => (
                  <StreamLine key={stream.id} stream={stream} />
                ))}
              </ul>
              {/* Says a file that cannot be read now is gone (D241 §5). */}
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
            </Card>
          ))}
        </div>
      ))}
    </ModalDialog>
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
 * title is read, under the library's page with none chosen (D722), so a page that cannot be read
 * still has a way up.
 */
export function titleUpward(title: TitleDetail | undefined, context: LibraryContext): Upward {
  if (title === undefined) {
    return { crumbs: [libraryCrumb(undefined, context)], here: "" };
  }
  const libraries = title.libraries ?? undefined;
  const place = title.episode;
  if (place !== undefined) {
    return episodePageUpward(place, libraries, context);
  }
  const library = libraryCrumb(libraries, context);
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
  return parentOf(titleUpward(title, context))?.to ?? { screen: "browse" };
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

/** A title's page, loaded by its id. Opening it warms up its first file (D258 §1). */
export function Title(props: { readonly id: number }): JSX.Element {
  const [loaded, reload] = useTitleRead(props.id, { poller: useBackgroundChangesPoller() });
  // Stop casting keeps the place, which Play then says (D740 §5).
  useReadAgainAsCastEnds(reload);
  const title = useRemembered(titleKey(props.id), loaded, rememberedTitles);
  usePageInterest(props.id);
  const shown = title.state === "loaded" ? title.value : undefined;
  useEpisodeReached(shown);
  const context = useLibraryContext();
  const fileId = shown === undefined ? undefined : firstPlayableFile(shown);
  useWarmsUp(fileId, props.id);
  // A refusal shows the title as the server has it, as success does.
  const retiring = useFileRetiring(() => "");
  const retireFile = (fileId: number): void => {
    retiring.retire(fileId, reload);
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
