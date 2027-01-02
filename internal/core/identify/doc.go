// SPDX-License-Identifier: AGPL-3.0-or-later

// Package identify matches titles to provider metadata: the filename parser, NFO read, the TMDB
// client, ranked match candidates, the ambiguous-match chooser, and per-field overrides. Several
// works of the file's name are settled by a guess, marked as one until a person confirms or
// corrects it (D301); anything else unsettled is never guessed. A fetched response is stored and
// never refetched except by a person or the rolling refresh (D213); re-deriving a title reads only
// stored input. What it owes a provider is derived from persistent.db by its sweeps, never read
// from job history (D231 §3).
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//
//   - It reveals no secret: only a provider client may, and the TMDB client is
//     internal/core/providers/tmdb. Enforced by the forbidigo rule tagged [reveal], whose path
//     allowlist does not hold this package.
//
//   - Errors from the provider are wrapped where they enter. Enforced by wrapcheck, which is
//     scoped to this package.
//
//   - The filename parser is a pure function of a path, tested against a corpus that includes
//     non-Latin names, and no expression uses an ASCII-only class (D49). The corpus's names are our
//     own, none copied from another project's tests (D306 §1). A year ending a series' folder's
//     name, not in brackets, is part of the name where a name beneath the folder carries on past it
//     ("Iron Ledger 1992/Iron Ledger 1992 - The Iron Ledger Story (2020) S01/…"). A series' folder
//     with no year takes one from a name beneath it of the same work (D513 §2).
//     TestParsePath_ACorpusOfNames, TestParsePath_NoExpressionUsesAnASCIIOnlyClass,
//     TestParsePath_OurCorpusOfFilms, TestParsePath_OurCorpusOfEpisodes,
//     TestParseEpisodePath_OurCorpusOfASeriesLibrary,
//     TestParsePath_AYearEndingASeriesFolderIsPartOfItsNameWhereANameBeneathCarriesOn,
//     TestParsePath_ASeriesFolderWithNoYearTakesOneFromANameBeneathIt.
//
//   - Whether two names name the same work is textindex.SameWork's answer, and nothing else's: a
//     candidate against the file, a film's name and year, a series' folder against the series
//     filed, an extra's name against its folder (D232).
//     TestPass_ASeriesWhoseFoldersSpellItsNameTwoWaysIsOneSeries,
//     TestPass_ANewFolderSpellingAFiledSeriesNameAnotherWayJoinsIt,
//     TestPass_AFilmSpelledAnotherWayWithItsYearIsTheSameFilm,
//     TestMatch_ACandidateIsNamedAsTheFileIsByTheOneIdentityFold.
//
//   - An NFO's locked fields become overrides and the rest is the title's source; its watch
//     counts are not read (D182, D183). TestParseNFO_AKodiMovieWithItsCorrectionsLocked.
//
//   - A library asked for "TMDB only, ignore NFO files" reads none: not their values, ids or
//     locked fields (D183 §2). TestPass_ATMDBOnlyLibraryIgnoresNFOFiles.
//
//   - The pass reads only stored observations and reaches the same titles when run again (D182).
//     TestPass_RunningAgainChangesNothing. Run again over a library nothing changed in, it writes
//     no row (D303, DL9), nor gives a special no number places a new title, nor marks again an
//     episode its name placed as a guess; so a rescan's read of what its files say completes.
//     TestPass_AgainOverAnUnchangedLibraryWritesNothing,
//     TestPass_AgainOverAnUnchangedMatchedLibraryWritesNothing,
//     TestPass_AgainOverAnUnchangedLibraryWithAnUnnumberedSpecialWritesNothing,
//     TestPass_AgainOverAnUnchangedLibraryWithAnEpisodePlacedByItsNameWritesNothing,
//     TestRescan_ALibraryWithAnEpisodePlacedByItsNameIsMatchedAgain. So does a pass over
//     a random library, however its names parse, through renames, removals and NFO changes, and it
//     makes a title for a file at a path at most once (D303, M10).
//     TestPass_OverRandomLibrariesAgainWritesNothingAndMakesNoTitleEachPass.
//
//   - A person every film or series crediting them shares is named and pictured by the newest of
//     their responses: the later fetched, or at once the later item's, recorded as the person's
//     named_by_item_id; an older response leaves them alone, and an item's credits are the same
//     whatever name and picture their people have. So films whose responses name or picture a person
//     differently settle, filed twice (the owner, 2026-11-13).
//     TestPass_APersonTwoResponsesPictureDifferentlySettles,
//     TestPass_FilmsCreditingPeopleDifferentlySettleOnTheNewestResponse,
//     TestPass_SeriesCreditingAPersonDifferentlySettleOnTheNewestResponse,
//     TestPass_ARefreshedResponsePicturesThePersonItCredits.
//
//   - No live title is left with no version: one a file left is merged into the file's title, and
//     none is made for a file that stays where it is (D173; the store's invariant "every live title
//     has a version"). TestPass_ATitleAFileLeftIsMergedIntoItsNewOneAndNoneIsMadeForAFileThatStays,
//     TestPass_AnEpisodeRenumberedByItsNFOLeavesNoEmptyTitleAtItsNewPlace. A title the pass made and
//     gave no file is a fault, logged.
//
//   - A title's kind is how the pass files it: an extra with no film is a film, and a film a film
//     comes to own is an extra (D162). TestPass_AConfirmedFilmFiledAsAnExtraTakesTheKindExtra.
//
//   - A video stored unread by its listing is filed from its path at once, and keeps its title once
//     read; one whose read finds a file stored before ends in that file's title, the one its path
//     gave it merged in (D304 §1, §5). TestPass_AFilmIsATitleFromItsListingAndKeepsItOnceRead,
//     TestPass_AFilmMovedToAnotherDiskEndsInItsOldTitle.
//
//   - A film whose NFO is gone is identified from its path again.
//     TestPass_AFilmWhoseNFOIsDeletedIsIdentifiedFromItsPathAgain.
//
//   - A pass reads its library in a constant number of statements (snapshot.go), compares before
//     it writes, and runs in a read transaction until it must write: over an unchanged library it
//     runs the same statements at twice the size and takes no writer (D303, DL7, DL9, DL11).
//     TestPass_OverAnUnchangedLibraryRunsTheSameStatementsAtTwiceItsSizeAndTakesNoWriter. What it
//     writes from the snapshot is what a pass reading each row as it goes writes (D303, M9).
//     TestPass_FromTheSnapshotWritesWhatAPassReadingAsItGoesWrites.
//
//   - A pass that would write files its library in batches of whole filing units (units.go), each
//     one write that changes no more than its budget of rows but for the unit it ends with, and
//     reads the library again when anyone else committed since it read: filed in batches, a library
//     is as filed whole (D304 §2; D303, M1). TestPass_AFirstImportIsFiledInBatchesOfWholeUnitsWithinTheirBudget,
//     TestPass_AWriteBetweenItsBatchesHasThePassReadAgainAndFileEverything,
//     TestPass_OverRandomLibrariesAgainWritesNothingAndMakesNoTitleEachPass.
//
//   - A series' match or refresh does not run its library's pass: it marks the library as owing
//     one, and the owed passes' sweep runs each such library's pass once, however many marked it
//     (D303, DL14). TestMatch_SeriesMatchesInOneLibraryAreFollowedByOnePass.
//
//   - Films, versions, extras by containment and episodes in their series' aired order come from
//     the paths and NFO files (D155, D162, D96). TestPass_TheDevLibrarysFilms,
//     TestPass_ASeriesFromItsFoldersAndItsTvshowNFO.
//
//   - An extra is one by a vocabulary folder in its title's folder, or by being named for that
//     title with a vocabulary suffix; a suffix alone, or at a library root, makes none. It is filed
//     `extra`, with its type, its owner and the evidence (D162, D163).
//     TestPass_AFileNamedForItsFoldersTitleWithASuffixIsAnExtra, TestPass_TheDevLibrarysFilms.
//
//   - A renamed or moved file is identified again from its new path, unless a person confirmed
//     its match (D208 §1). TestPass_ARenamedFileIsIdentifiedAgainUnlessConfirmed.
//
//   - A title with no live files left follows them to another library, found by provider id
//     (D208 §2). TestPass_ATitleFollowsItsFilesToAnotherLibrary. Deleting a library deletes no
//     item (D363 §10); its film, listed by no library, is its title again when another covers its
//     file, named by the same provider id by its NFO or by a match, with its history (D231 §7).
//     TestPass_ADeletedLibrarysFilmThatReappearsElsewhereBringsItsTitleBack,
//     TestMatch_ADeletedLibrarysFilmMatchedAgainElsewhereBringsItsTitleBack. A deleted library's
//     series comes back the same way, by its tvshow.nfo's provider id or by a match, and each
//     episode with it as its file reappears; a matched series' episodes it did not have join it.
//     TestPass_ADeletedLibrarysSeriesThatReappearsElsewhereComesBack,
//     TestMatch_ADeletedLibrarysSeriesMatchedAgainElsewhereComesBack.
//
//   - A video moved between libraries of one kind, by a library made inside another, its folder
//     retired or given to another, is the same item: its match, when it was added, each person's
//     mark and position stay, and only its filing library changes (D671 §7). Moved to a library of
//     another kind it is filed anew as that kind's, and each person's watched mark of the old kind's
//     item, which no library of that kind owns any more, is carried to the new one, with one carried
//     play, where they have no mark of their own; a position is the file's (D363 §10).
//     TestPass_AVideoMovedBetweenLibrariesOfOneKindIsTheSameItem,
//     TestPass_AVideoMovedToALibraryOfAnotherKindCarriesWhatWasWatched.
//
//   - A place is one library's, the one whose folder lies deepest above it (D671 §1): a file at
//     places of two libraries of one kind is filed once, and each library owning a place of it lists
//     that title; a library of another kind gives it its own item. The owning library's settings
//     read the place: its kind and whether it reads NFO files (D671 §5). Of a file's places, the one that
//     says most about it on disk speaks for it (D664 §1–2, §5): its NFO, name, folder and images
//     scored, a tie going to the shortest path, then byte order, then the lower node. The library
//     owning that place files it, D664 §4's tie-break gone with places of one library alone (D671
//     §4), and adopts its title when that moves; the speaker
//     names it, and takes what it lacks, an NFO or an image of a kind, from its other places (§3).
//     The doctor names a file at several places and warns when their NFO files disagree (D363 §9).
//     TestPass_ThePlaceIsTheInnerLibrarysAloneWhateverItsKind,
//     TestPass_ThePlaceIsReadByTheNFOSettingOfTheLibraryOwningIt,
//     TestPass_OfTwoPlacesScoringAlikeThePathFirstInByteOrderSpeaks,
//     TestPass_TheLibraryCoveringThePlaceThatSpeaksFilesTheFile,
//     TestPass_AnNFOAddedBesideTheOtherPlaceMovesTheFilingToItsLibrary,
//     TestPass_APlaceThatMakesTheFileAnExtraDoesNotSpeak.
//
//   - A provider id in hand skips the search; a single result matching the name and year is
//     accepted (D172). The one result may also be a year off, or a name the file's begins with word
//     by word in its year, each tier asked only when the one before found none (the owner,
//     2026-10-13). TestMatch_AYearOffOrASubtitleStillFindsTheOneWork,
//     TestMatch_AProviderIDInHandSkipsTheSearch,
//     TestMatch_ASingleResultMatchingNameAndYearIsAcceptedAndReplayedFromTheStoredResponse.
//
//   - Several of the file's name in a tier, or one for a film with no year, are settled by a guess:
//     the oldest with no year, the most voted in the year, and a year off never; the guess keeps its
//     candidates and is marked until a person chooses, whose choice clears it and drops a series'
//     season listings, so its episodes are the chosen series' (D301).
//     TestMatch_SeveralOfOneNameAreSettledByAGuessMarkedAsOne,
//     TestSeries_OfSeveralByItsNameTheOldestIsGuessedAndAPersonCorrectsIt. A series' with no year
//     are ranked in a film's no-year order below but for runtimes: votes by ten times, then its
//     original name, then the oldest (D513 §1).
//     TestSeries_WithNoYearTheWellKnownIsGuessedOverAnOlderNamesake. A film's candidates are
//     ranked otherwise (settle_film.go, D365, D412). A year in its name admits a year either side;
//     those whose runtime fits one of its files' lengths, within the larger of 3 minutes and 3% of
//     it, come first, then the rest, an unknown runtime ranking with a contradicted one (D412 §2);
//     within each, the named year before a year off, then the most voted; several all a year off,
//     none fitting, stay a person's choice. With no year, the well-known first (D412): the most
//     voted by ten times or more, then a close fit over a longer cut's (a file up to 30% longer, 50%
//     where its name says Extended, Director's Cut, Special Edition or Unrated) over the rest, then
//     one whose original name is the file's over one so named only in translation, then the oldest.
//     TestMatch_AFilmsCandidateWhoseRuntimeFitsTheFileIsTaken,
//     TestMatch_AFilmsCandidatesAreRankedFitsThenTheRest,
//     TestMatch_AFilmsYearAdmitsAYearEitherSideItsOwnFirst,
//     TestMatch_AFilmWithNoYearTakesTheOldestOfThoseThatFitBest,
//     TestMatch_AFilmWithNoYearIsNotTakenByAnUnknownRuntimeOverTheOldest,
//     TestMatch_AFilmWithNoYearTakesTheMostVotedOnlyByAWideMargin,
//     TestMatch_AFilmWithNoYearFitsALongerCut,
//     TestMatch_AFilmWithNoYearPrefersItsOriginalNameButKeepsATranslatedOne. Each admitted
//     candidate's runtime is read from its details where several are admitted and a file's length
//     is known, kept with the candidates in cache.db and not fetched again while kept; the one
//     taken is stored from the details read; and the log says each one's year, runtime, votes and
//     fit, and the one taken (runtimes.go, D365 §4, §5). TestMatch_AFilmsCandidateWhoseRuntimeFitsTheFileIsTaken,
//     TestRescan_AKeptCandidatesRuntimeIsNotFetchedAgain,
//     TestMatch_AFilmsChoiceAmongItsCandidatesIsLogged. With none of the file's
//     name, a work under another name is guessed: the one candidate of the file's year, or with no
//     year the older of the one or two found (D307 §1). TestMatch_AWorkUnderAnotherNameIsGuessed.
//     Anything else unsettled is ambiguous with its results kept, never guessed.
//     TestMatch_AnUnsettledSearchIsNeverGuessed.
//
//   - An unnumbered episode in no specials or extras folder, and not named as bonus material, is
//     placed by its name in the one episode of every season its series lists that is named so, or
//     nearly, every season being fetched for it, and marked a guess (D307 §2). A person's
//     confirmation of that place sticks: a pass placing it there leaves it unmarked, and only
//     another place is a new guess (D401).
//     TestSeries_AnUnnumberedEpisodeIsPlacedByItsNameAcrossEverySeason,
//     TestSeries_AConfirmedPlacementByNameStaysUnmarkedThroughLaterPasses,
//     TestSeries_APlacementByNameAtAnotherPlaceAfterConfirmingIsANewGuess.
//     A film or series left ambiguous that its kept results now settle, or whose kept results
//     cache.db lost, is owed its first match again, and a person's choice never is.
//     TestMatch_AnAmbiguousFilmTheRulesNowSettleIsMatchedAgain.
//
//   - A pass re-derives a matched title from its stored response and never calls a provider;
//     a title its provider found nothing for is not searched again (D170, D182) until the search
//     rules change: each "not found" records searchRulesVersion, and a sweep returns to its first
//     match, a few at a time, one found so under an older version or none (D513 §5).
//     TestMatch_ASingleResultMatchingNameAndYearIsAcceptedAndReplayedFromTheStoredResponse,
//     TestMatch_NothingFoundIsRecordedAndNotSearchedAgain,
//     TestMatch_AFilmFoundToMatchNothingIsSearchedAgainWhenTheSearchRulesChange.
//
//   - An override survives a match and every re-derivation (D183).
//     TestMatch_AnOverrideSurvivesTheMatchAndReDerivation.
//
//   - A person's choice of match is confirmed, over any NFO and every later pass, and replaces
//     the ids an earlier match recorded; an ambiguous title whose kept results cache.db lost is
//     searched once more (D172). TestChooser_AChosenMatchIsPermanent,
//     TestChooser_AChoiceWinsOverTheNFOAndReplacesAnEarlierOne,
//     TestChooser_SearchesAgainWhenTheCacheLostTheCandidates. A guess a person confirms as it stands,
//     "Identified correctly", is theirs in the same way and no longer marked a guess (D301 §4).
//     TestChooser_AGuessConfirmedIsAPersonsMatch.
//
//   - A person's override holds until it is removed, then the field follows its source (D183).
//     TestChooser_AnOverrideHoldsUntilItIsRemoved.
//
//   - In a series library every video is an episode: a marker, "Show - 01 - Its Name" or an "E01"
//     numbers it, and anything else, or in a specials or extras folder, is a special of season 0 in
//     the series its outermost folder names; a folder named for one episode names no series of its
//     own (the owner, 2026-10-13). TestPass_ASeriesLibraryFilesEveryVideoAsAnEpisodeOrASpecialNeverAFilm.
//     A placement its path now contradicts, in a series no one matched or confirmed, is filed again
//     though the file never moved. TestPass_EpisodesAnOlderReadingSplitIntoSeriesOfTheirOwnComeTogether.
//
//   - For shows, the series is what is matched, ambiguous and chosen; an episode is never
//     searched, and takes its values from its series' season listing, one fetch a season; a new
//     episode missing from a listing fetched before it arrived fetches that listing again (D209).
//     TestSeries_AMatchedSeriesNamesItsEpisodesFromOneSeasonListing,
//     TestSeries_ANewEpisodeFetchesItsSeasonAgain, TestSeries_OfSeveralByItsNameTheOldestIsGuessedAndAPersonCorrectsIt,
//     TestSeries_AYearOrAnIDSettlesTheSearch.
//
//   - A series' other orderings are its provider's episode groups (episode-orderings.md §3): the
//     list of them comes with its own record, no request of its own, stored as the part
//     episode_groups, each group an ordering "tmdb:<group id>" with its kind, label and listed
//     count; a group's contents are fetched only once a person chose it, once, stored as
//     episode_group/<id>, and place the series' episodes as the group does (its part's order the
//     group, its own order plus one the number), its parts' names the groups'; an episode it leaves
//     out has no place in it; every pass of the library keeps them placed from what is stored, as
//     episodes come and go, writing only what changed (D170, D96, D303).
//     TestOrderings_AChosenEpisodeGroupPlacesTheSeriesEpisodesAsTheGroupDoes.
//
//   - What should have been fetched and was not is filled in by a sweep, passively, a few at a time
//     (missingFetchesPerSweep) and behind other work, through the queue's back-off and giving up; a
//     series whose fetch gave up waits for a person, and nothing stored is fetched again (D335 §1,
//     §3). Its first kinds: a series' list of episode groups, fetched before its record carried
//     one, and a group a person chose that is not fetched.
//     TestOrderings_ASeriesFetchedBeforeItsGroupsWereHasThemFilledInByTheSweep.
//
//   - In an other library every video is a title of its own of the kind other, never an extra, an
//     episode or another's version: named by its file without its date, or by its NFO file, and
//     identified from them alone; it is never owed a match, no person can choose one, and no
//     provider's id is kept for it (D349 §3, §10). It is dated by its container's recorded time,
//     else a date in its file's or a folder's name, else the file's time, or by a person's
//     correction, each said as such; a move keeps its title, named and dated again, and a pass
//     again writes nothing; a change of locale keys its file's name again (D349 §4).
//     TestPass_AnOtherLibraryFilesEachVideoAsATitleOfItsOwnNeverMatched,
//     TestPass_AnOtherVideosNFOWithAProviderIDNamesItAndKeepsNoID,
//     TestPass_AnOtherVideoMovedStaysItsTitleAndAPassAgainWritesNothing,
//     TestChooser_AnOtherVideosDateIsCorrectedAndItIsNeverMatched,
//     TestOtherName_IsTheFilesNameWithoutItsDate,
//     TestRefreshSortAndSearchKeys_KeysAnOtherVideosFileNameInTheNewLocale.
//
//   - A series renamed by its match keeps the new episodes its folders name.
//     TestSeries_AnEpisodeAddedAfterTheSeriesWasRenamedJoinsIt.
//
//   - A provider's episode ids never find a film, nor its film ids an episode.
//     Enforced by claimTitleByProviderID's kind filter; review.
//
//   - Every name the pass writes is folded for search and given a sort key in the sortLocale,
//     through writeText alone (D47, D48). TestPass_NamesAreSortedAndFoundInEveryScript.
//
//   - A sort key is the name's without its leading article, or the NFO's sort title as written,
//     made by sortKeyOf alone, so a scan and a rekey cannot differ (D402).
//     TestPass_AFilmSortsWithoutItsLeadingArticleAndAnNFOSortTitleWins,
//     TestRefreshSortAndSearchKeys_AKeyMadeWithTheArticleIsMadeAgainWithout.
//
//   - An NFO, every provider's answer and a person's override are cleaned where they enter,
//     so every name the pass writes is clean (principles §22, D211 §2). TestPass_ANameIsStoredClean,
//     TestMatch_AProvidersTextIsCleanWhereItEnters, TestChooser_AnOverrideIsCleanWhereItEnters.
//
//   - A change of sortLocale re-keys every name from what is stored, with no scan (A4); so does a
//     build that collates or folds a name otherwise, at its start, key by key and fold by fold
//     (D47, D48). TestRefreshSortAndSearchKeys_ALocaleChangeTakesEffectWithoutAScan,
//     TestKeepSortAndSearchKeysCurrent_KeysEveryNameAtStartAndOnEveryChange,
//     TestRefreshSortAndSearchKeys_AKeyOrFoldAnotherBuildMadeIsMadeAgain.
//
//   - One work found as two titles in a library becomes one, the other a tombstone pointing at it
//     (D173). TestMatch_ASecondTitleForTheSameWorkJoinsTheFirst.
//
//   - Images are found here and held by the artwork service: this package never imports
//     internal/core/artwork nor writes the artwork table, and reports what it found to whatever
//     follows the pass, which the server's wiring hands to the artwork service (schema.md, "Who
//     writes each table"). TestArch_EachTableHasOneWritingPackage; the import, review.
//
//   - The images a matched item's source names are reported by every pass and by the match
//     itself (D212); a rematch reports the new work's images, so the earlier work's go (D223 §9).
//     TestPass_ReportsTheImagesAMatchNamesOnEveryPass, TestChoose_ARematchReportsTheNewWorksImages.
//
//   - Images beside the media are matched to their film, series or episode by Kodi's and
//     Jellyfin's names and found in every library at once, and each pass reports all it found, so
//     one no longer found goes; every image a provider names is reported, and which are owed where
//     the library prefers the images beside the media is the artwork service's to say (D215).
//     TestPass_ImagesBesideTheMediaAreFoundByTheirConventionalNames,
//     TestPass_AnImageNoLongerBesideTheMediaIsNoLongerReported,
//     TestPass_ReportsEveryImageTheProviderNamesBesideThoseBesideTheMedia.
//
//   - A film its NFO identified in a library of NFO files first, then a provider, keeps its
//     NFO's details and match, and is owed the provider's answer for its images alone, once, by
//     the NFO's id or its IMDb id; every pass offers that answer's images while the NFO still
//     names its work, and drops it when the NFO names another (D849).
//     TestMatch_AFilmItsNFOIdentifiedIsOwedItsProvidersImagesByTheNFOsID,
//     TestMatch_AnNFOEditedToAnotherWorkHasItsImagesAskedForAgain,
//     TestPass_NoProviderImagesAreOwedWithoutAnIDOrInALibraryOfNFOFilesAlone.
//
//   - A person's refresh, and the recheck of a missing image, ask for the item's missing images
//     again through the ImageRetrier the wiring sets (D213 §1, §2); a recheck is queued by the
//     refresh sweep from the artwork's refusal, never held as a job dated ahead (D231 §3).
//     TestRefresh_ARefreshThatLooksAgainAsksForTheItemsImagesAgain,
//     TestRefresher_ARecheckIsARefreshThatAsksForTheImagesAgainDerivedBySweep.
//
//   - A film or series is owed its first match until it has an answer: matched, "not found", or
//     a failure of its own; each sweep queues it again whatever became of an earlier job, so one
//     lost with cache.db, cancelled, or parked while its host was down is not lost (D231 §3,
//     replacing D170's "once per item"). The pass reports the same, from the same queries.
//     TestRefresher_AFirstMatchIsOwedUntilTheItemHasAnAnswerHoweverOftenItsJobIsLost.
//
//   - A fetch that fails through the item's own fault, its last attempt included, is a fact in
//     persistent.db (fetch_failure) with its reason and time: the sweeps pass the item over, the
//     identification list and its page show it, and a person's refresh, "try again", clears it,
//     as a fetch that succeeds does (D231 §4, §10).
//     TestRecordFailure_AnItemsOwnFailureIsShownPassedOverAndClearedByAPersonsRefresh.
//     A fetch an earlier start gave up for an unknown cause has its failure cleared at the next
//     start, so the sweeps fetch it once more (D511 §4).
//     TestMatcher_AFetchAnEarlierStartGaveUpForAnUnknownCauseIsSweptAgain.
//
//   - A fetch fails for good only for a cause known to be the item's, an id its provider does not
//     have; a job's own arguments or a rematch's ids it cannot read say nothing of the item, and
//     are tried again (D508 §2). TestHandle_AFetchWhoseArgumentsCannotBeReadIsTriedAgain,
//     TestRescan_ARematchWhoseIdsCannotBeReadIsTriedAgain.
//
//   - A person's refresh is a fact (refresh_request), not a job: the refresh sweep queues it until
//     a fetch that read it succeeds or fails, and whichever fetch of the item runs does what it
//     asked, images included, so a request lost with cache.db or merged into a rolling refresh
//     still happens (D231 §4). TestHandle_APersonsRefreshIsAFactWhicheverFetchRunsDoesAndAnswers.
//
//   - A refresh fetches the source an item follows again — a series with each season it keeps,
//     an episode through its series — takes the provider's values under a person's overrides, and
//     keeps our copy of an item the provider dropped (D213 §2, §4).
//     TestRefresh_TakesTheProvidersNewValuesAndKeepsAPersonsOverride,
//     TestRefresh_AnItemGoneFromItsProviderKeepsOurCopy,
//     TestRefresh_ASeriesFetchesItsRecordAndEachSeasonItKeeps.
//
//   - The rolling refresh queues an item once its data is older than its provider's setting,
//     somewhere in the period's last quarter by its id, never with the setting at 0, and never an
//     item with a failure of its own; a person's refresh is queued whenever asked (D213 §3).
//     TestRefresher_SweepQueuesWhatIsDueSpreadOverTheLastQuarterOfThePeriod.
//
//   - An admin's rescan, of every library, of one, whatever it holds, or of one film, series,
//     episode or other video, is of one kind, D392's full one: it reads its scope's files again,
//     changed on disk or not, and only once that scan is over matches each film and series in it
//     again, as one never matched: from the name, year and ids its files and NFOs give, read as a
//     pass reads them with its match set aside (files_say.go), never the name its old match stored
//     (D357 §1, §2, D535 §3–§5). An episode, an other video and a library of other videos are read
//     again and matched in nothing; an extra is refused.
//     TestRescan_ScansThenRematchesFromTheFilesNameAndYear, TestRescan_EveryLibraryWhateverItHolds,
//     TestRescan_OneItemRescansItsFilesAndRematchesIt,
//     TestRescan_ALibraryOfOtherVideosIsScannedAndNothingMatched,
//     TestRescan_AnEpisodeOrOtherVideoIsScannedAloneAndAnExtraIsRefused,
//     TestRescan_AFullRescanReadsItsFilesAgainChangedOnDiskOrNot (internal/core/library).
//
//   - A rescan leaves alone a match a person chose and every field a person edited, and matches
//     again a guess no one confirmed (D357 §3). TestRescan_LeavesAPersonsChoiceAndEditedFieldsAlone,
//     TestRescan_RematchesAnUnconfirmedGuess.
//
//   - A rescan's different answer replaces the old one without review: the old match's ids go but
//     those the files give, a series' old season listings with them, and the answer is marked a guess
//     where it is one, else cleared of one; a search that no longer settles leaves the item as a
//     first match would, named from its files again (D357 §4).
//     TestRescan_ADifferentMatchReplacesTheOld, TestRescan_ASeriesIsMatchedAgainAndItsEpisodesFollow,
//     TestRescan_AFilmItsSearchNoLongerSettlesIsNamedFromItsFileAgain. The item keeps its title and
//     its files, so what a person watched, kept by file, stays theirs.
//     TestRescan_WhatAPersonWatchedSurvivesAChangedMatch.
//
//   - A rescan is kept as a scan is, in cache.db (rescan, rematch), one a scope at a time: a second
//     press while one runs over the same scope, or over the library a film is in, adds nothing
//     (D357 §5). Its matches are the fetch_metadata jobs of its items, whichever runs reading the
//     rematch, queued by the rescans' sweep. TestRescan_ASecondPressWhileOneRunsAddsNothing.
//     A fetch reads its item's rematch only while a rescan runs, counted in memory from cache.db at
//     first need and then by the rescans' start and end, so a restart counts those it finds.
//     TestRescan_AFetchReadsNoRematchWhileNoRescanRuns, TestRescan_ARescanFoundAtStartIsReadByItsFetches.
//     The count's lock is let go on every way out, a panic's too, which the rescans' sweep survives
//     (guard.Call), so its next round does not wait on it for good (2026-12-11).
//     TestRescan_AnEndThatPanickedLeavesTheNextEndFreeToRun.
//
//   - A library whose pass panics, in IdentifyAll or IdentifyOwed, fails alone, logged with its stack
//     as a failed pass is, and the libraries after it are identified (guard.Call, 2026-12-11).
//     TestIdentifyOwed_ALibraryWhosePassPanicsFailsAloneAndTheNextIsIdentified.
//
//   - Each match a rescan changes is logged with the item, its old match, its new one and the rule
//     that settled it, and each rescan's totals when it ends (D357 §6).
//     TestRescan_LogsEachChangedMatchAndTheRunsTotals.
//
//   - A rescan whose library changes each time the sweep reads it waits, logging the write that
//     changed it, for rescanWaitsBeforeGivingUp sweeps in a row, then gives up: it ends, logged as
//     an error with that write, which names the item it was filing (the owner, 2026-11-13).
//     TestRescan_ALibraryThatKeepsChangingIsLoggedWithTheWriteThatChangesIt,
//     TestRescan_ALibraryThatNeverStopsChangingGivesUpWithTheWriteThatChangesIt.
//
//   - A full rescan (FullRescan), of the same three scopes, has its scan read every file in its scope
//     again, changed on disk or not, which throws out what the differences touch
//     (internal/core/library), asks again for the images each film and series it lists is missing or
//     was refused, which the pass at its end queues, and matches each again as a rescan does; it is
//     its scope's one rescan, so a press of either while it runs adds nothing (D392 §1, §2, §4, §6).
//     TestRescan_AFullRescanReadsItsFilesAgainAndAsksAgainForMissingImages.
//
//   - Every rescan, discarding or not, forgets as it starts the attempts to gather information given
//     up on in its scope: its films', series' and episodes' failures to be fetched, and its files'
//     failed loudness measurements, picture timelines, repeat measurements and whole-file hashes, a
//     timeline's keyframes kept; it asks the subtitles to forget their texts' failures, the trickplay
//     its files' failed scrub-bar pictures (in cache.db) and the recorder its subjects' failures of
//     unknown cause (GivenUpForgetters). What succeeded stays, a scan forgets nothing, and a device's
//     own_picture_given_up stays (D535 §8). The forgetters of what FFmpeg failed at (FFmpegOfFiles,
//     SubtitleText, Trickplay) are the ones a node's new FFmpeg forgets its files' failures by
//     (ForgetFFmpegFailuresOfFiles, ForgetFFmpegFailuresInOwnWrites, D535 §9; internal/core/nodes).
//     TestRescan_ALibrarysRescanForgetsEveryAttemptGivenUpOnAndKeepsWhatSucceeded,
//     TestRescan_AVideoPagesRescanForgetsOnlyItsOwnAttemptsGivenUpOn, TestScan_ForgetsNoAttemptGivenUpOn,
//     TestRescan_ForgetsTheTrickplaysThatFailedOfItsFiles (internal/core/api).
//
//   - A discarding rescan throws out, besides, every row the app made in its scope, successes too, and
//     keeps only what a person did (D535 §10): as it starts, in the same write, its items' guesses
//     (guessed_match) and, each by the package that keeps it (MadeDiscarders), its files' whole-file
//     hashes and every device's give-up of their own pictures; the rest as each file is read again
//     (internal/core/library) or each film and series matched again (discardMade), a library of
//     other videos' every video though it matches none. store.PersistentTablesInADiscard and
//     store.CacheTablesInADiscard say which of every table, TestDiscard_EveryTableSaysWhatADiscardDoesWithIt
//     failing on one that says nothing.
//     TestRescan_ADiscardingRescanThrowsOutWhatTheAppMadeAndKeepsWhatAPersonDid,
//     TestRescan_ADiscardingRescanOfOtherVideosThrowsOutWhatWasFetchedOfEach.
//
//   - A film is dated by its source's release date, a series by its first air date (an NFO's
//     premiered or aired, a provider's), the year alone where no day is known or the resolved year,
//     a person's included, is another; one with no year has no date (D366 §1).
//     TestPass_AFilmAndASeriesAreDatedByTheirSourcesDayElseTheirYear,
//     TestMatch_AFilmIsDatedByItsProvidersReleaseDate.
//
//   - A filing report draws its files and their sidecars with facttree, and lists fewer of its files,
//     saying so, rather than pass its bound (D919 §3–4). Enforced by
//     TestMarkdownWithin_ListsFewerFilesToKeepWithinTheBound and
//     TestNamesApart_NamesEachByWhatItDoesNotShare.
//
// # Read before changing
//
//   - D170: one source per title, fetched once; a refetch is a person's act or, since D213, the
//     rolling refresh.
//   - D172: an ambiguous match is never guessed; D301 settles several of one name by a guess.
//   - D182: metadata is a stack of layers; re-derivation reads only stored input.
//   - D183: an override is an override wherever its value came from.
//   - D209: for shows, the series is what is identified.
//   - D365: a film's candidates ranked by how their runtimes fit its files, then year, then votes.
//   - D412: with no year, a film's well-known candidate is the likely one.
//   - D213: a dead image checked once, the rolling refresh, and nothing deleted upstream.
//   - D335: what should have been fetched and was not is filled in by the sweeps; a refetch that
//     replaces is a person's act.
//   - docs/contributors/design/plans/episode-orderings.md: a series' orderings.
//   - D231 §3, §4: work derived from persistent.db by sweeps; an item's own failure and a person's
//     refresh are facts, not job rows.
//   - D357: an admin's rescan, which matches again what a person did not set.
//   - D392: its full rescan, every file read again first.
//   - D141: NFO lock markers.
//   - docs/contributors/design/plans/identification.md.
//
// # Where to change
//
//   - filename.go: the filename parser, and its corpus in filename_test.go; nfo.go: the NFO
//     reader.
//   - pass.go, load.go, titles.go, episodes.go, extras.go: the identification pass; evidence.go: what a
//     stored match says to it; text.go: how the pass writes a name, and sortkeys.go: keying and
//     folding every name again when the sort locale, the collation or the fold changes;
//     localart.go: the images beside the media; artwork.go: what the pass reports of the images
//     it found, for the artwork service; vocabulary.go: the schema's closed sets.
//   - provider.go: the provider interface; cleaned.go: cleaning every provider answer where it
//     enters. match.go: the matcher and the fetch_metadata job's handler; settle.go: how a search's
//     candidates settle a match, by which rule, and settle_film.go a film's (D365); runtimes.go:
//     reading a film's candidates' runtimes, and the log of how they settled it; match_series.go: a series' match
//     and its season listings. series.go: a series in the pass. refresh.go: a person's refresh, the
//     rolling refresh, and the fetch sweeps (first matches, requests, rechecks). orderings.go: a
//     series' episode groups as orderings, fetched and derived; missing.go: the sweep that fills in
//     what should have been fetched (D335).
//   - chooser.go: what a person does — list, choose, override. The TMDB client is
//     internal/core/providers/tmdb.
//   - identifytest/: the fake TMDB that this package's tests and the API's share. The tests that
//     drive a library through it are package identify_test (identifytest imports identify);
//     export_test.go names what they read of the package's own.
//   - rescan.go: an admin's rescans, their sweep and their jobs (D357); rematch.go: a rescan's
//     match of one film or series; files_say.go: what a library's files say each is, its match set
//     aside.
//   - unread.go's RetireVersionInto: a version another row was found to be retired into its title
//     (D304 §5, D363 §2); series_return.go: a series found again by a provider id its files give (D208 §2).
package identify
