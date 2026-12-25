// SPDX-License-Identifier: AGPL-3.0-or-later

// Package preferences keeps a person's choices, the one place they live (the architecture map's F2
// and F6): the subtitle and audio language last chosen in each work, what was last used in each
// started file, a file's subtitle offset, a file's sound offset, every person's and a person's own
// (D537), and the switches that hold in every file, the dialogue
// boost and autoplay (plans/up-next.md), each device's quality for limited networks (D850 §1) and
// which networks a person said are limited (D769), and whether the person's pages show the tools
// marked as debug tools; and the ordering a person watches each series
// in (D159 §1), which internal/core/library resolves (ViewingOrdering). A choice is worked out
// against a file's tracks when it plays, never copied between files (D230). Playback lists a
// file's tracks and calls it in the transaction that reads them; the API keeps a person's switches
// through it. A device's sound offset is a fact about the device, kept on its row by
// internal/core/auth; a file's adds to it, so both apply to the sound (D537).
//
// # Invariants
//
//   - Imports nothing from internal/node, never os/exec, and no image or media parser. Enforced by
//     the depguard rule core-boundary, and transitively by TestArch_CoreNeverImportsNode and
//     TestArch_CoreNeverExecs.
//   - Opens no file and walks no directory; files are internal/core/instancedir's. Enforced by the
//     forbidigo rule tagged [core-fs].
//   - Imports no database/sql or SQLite driver; it calls internal/store. Enforced by the depguard
//     rule sql-only-in-store and TestArch_OnlyStoreImportsDatabaseSQL.
//   - It is the only package that writes the preference, file_sound_offset and limited_network
//     tables. Enforced by TestArch_EachTableHasOneWritingPackage.
//   - Each device plays at its own quality on a limited network, kept at its scope and gone with it:
//     Data saver's, 1296 kbit/s, until one is chosen for it, 0 for no limit, below 0 refused, and a
//     kept value this build cannot read is the default (D850 §1). A network a person said is limited
//     is kept for them alone, by the network the core saw them on (an IPv4 address whole, an IPv6 one
//     by its /64, "home" from home, through a relay the client's own server-reflexive address, else
//     none), until they say it is not, and goes with them when they are removed (D769, D770); where
//     the core names no network, whether the device's is limited is the device's own (D850 §3). A
//     Google Cast device's quality, and its unnamed network's word, are kept by its person and its
//     name too, and their next cast's receiver starts at them (D850 §5). Enforced by
//     TestLimitedNetworkCapKbps_IsEachDevicesOwnTheDefaultUntilChosen,
//     TestSetNetworkLimited_IsKeptForThePersonUntilForgottenOrRemoved,
//     TestUnnamedNetworkLimited_IsKeptForTheDeviceItWasSaidOf,
//     TestCastDataSaver_IsKeptByThePersonAndTheCastDevicesName,
//     TestPreferences_EachDevicesQualityForLimitedNetworksIsKeptByTheCore,
//     TestGuestReceiver_ACastDevicesDataSaverIsKeptForThePersonsNextCastToItsName,
//     TestPreferences_ANetworkSaidLimitedIsRememberedForThePersonUntilForgotten and
//     TestLimitedNetworkOf_IsTheAddressTheCoreSawOrHomeAndTheClientsOwnThroughARelay (internal/core/api).
//   - A file's sound offset is an admin's alone, every person's; a person keeps none of their own,
//     and an old row of one is read by nothing; 0 leaves no row. A copy's fold gives the file kept
//     every person's where it has none (D537, D754 §3). Enforced by
//     TestSoundOffset_EveryonesHoldsForEveryPersonAndAnOldOwnIsReadByNothing,
//     TestMoveChoicesToCopysFile_MovesEveryonesSoundOffsetWhereTheFileHasNone and
//     TestFileSoundOffset_AnAdminsIsEveryPersonsAndAPersonKeepsNoneOfTheirOwn
//     (internal/core/api).
//   - An admin's look at the files that failed is their own: the time of it, and the rows seen that
//     keep no time (D583 §3). Enforced by
//     TestLookAtFailedFiles_KeepsEachAdminsOwnLookAndTheUndatedRowsSeen.
//   - The last subtitle and audio language a person chose in a series, or among a film's copies,
//     is what its unwatched files start with, an episode added later and a file whose tracks changed
//     included; a started file plays again with what was last used in it, which a choice made
//     elsewhere does not change (D230 §2, §4). Enforced by
//     TestSubtitleChoice_TheLastLanguageChosenFollowsTheSeriesUnwatchedEpisodes and
//     TestAudioChoice_TheLastLanguageChosenFollowsTheSeriesUnwatchedEpisodes (internal/core/api).
//   - A choice is a language, not a track: a file plays its track of that language of the same kind,
//     then of the same title; the language is matched exactly first, then by its primary subtag
//     (en-GB finds en, and en finds en-GB); off follows as off; a file with no track in the
//     language plays without subtitles, or its main sound, and that fallback is not kept as a
//     choice (D230 §3, D24). Enforced by TestMatchingTrack_PrefersTheSameKindThenTheSameTitle,
//     TestWorkTrack_MatchesTheLanguageExactlyFirstThenByItsPrimarySubtag and
//     TestSubtitleChoice_AnUnwatchedEpisodeTakesTheSameKindThenTheSameTitle (internal/core/api).
//   - The style a subtitle track is drawn in, Automatic, Simple or Full, is chosen for a film or a
//     whole series, every file of it, started or not, on every device; a device has a default of its
//     own; a playback says the work's, else its device's, else none, where the client's own default
//     holds (Simple on a television). It is never kept per file nor with a track choice, and a value
//     kept that this build does not know reads as none (D658 §1-§4). Enforced by
//     TestSubtitleStyle_IsChosenForTheFilmOrSeriesWithADefaultForEachDevice (internal/core/api) and
//     TestSubtitleStyle_RefusesAnUnknownStyleAndReadsAnUnknownKeptOneAsNone.
//   - What a started file used is kept by the track and what it is, so a rescan's new stream ids
//     find it again, and one whose track went follows the work again. Enforced by
//     TestSubtitleChoice_IsFoundAgainWhenARescanRewritesTheFilesTracks (internal/core/api).
//   - What a playback used is kept only where the file keeps nothing yet: a choice made in the file
//     stands. Enforced by TestKeepUsed_LeavesAChoiceMadeInTheFile.
//   - The dialogue boost is off until the person turns it on, and autoplay on until they turn it
//     off, in every file (D83, D222; plans/up-next.md). Levelling is no switch, always on (D754 §2),
//     a levelling kept off before ignored. Enforced by
//     TestFilePreferences_TheDialogueBoostIsThePersonsInEveryFile,
//     TestLoudness_LevellingIsAlwaysOnWhateverWasKept and
//     TestPreferences_AutoplayIsOnUntilThePersonTurnsItOff (internal/core/api).
//   - A person's order of libraries is every library they reach and no other, whatever they kept:
//     with nothing kept, by name and all favourites; else as kept, a library they have not placed
//     at the foot of their favourites and one they no longer reach left out. An order is kept
//     whole or refused: one naming a library they do not reach, naming one twice, or with a count
//     of favourites that is not a count of its libraries (D722 §4). Enforced by
//     TestLibraryOrder_IsAlwaysEveryLibraryThePersonReaches,
//     TestSetLibraryOrder_RefusesAnOrderThatIsNotOneOfTheLibrariesReached,
//     TestMyPreferences_TheLibraryOrderIsEveryLibraryThePersonReaches and
//     TestMyPreferences_ALibraryOrderOfLibrariesNotReachedIsRefused (internal/core/api).
//   - The libraries a person leaves out of Home are their own choice, none until made (D366 §5);
//     the libraries once left out of Films and Series, pages D722 took away, leave nothing out of
//     any list where a row of them is still stored. Enforced by
//     TestHome_ALibraryLeftOutOfHomeAddsNothingToItsRows and
//     TestBrowse_LibrariesLeftOutOfFilmsAndSeriesBeforeD722LeaveNothingOut (internal/core/api).
//   - A device's sound range is its own, the full range until chosen on it (D336 §2, §5); a Google
//     Cast device's is kept by its person and its name too, and their next cast's receiver, a new
//     device, starts at it: another person's, or a Cast device of another name, starts at the full
//     range (D602 §1). Enforced by TestSoundRange_IsKeptForTheDeviceItWasChosenOn and
//     TestCastSoundRange_IsKeptByThePersonAndTheCastDevicesName.
//   - A list's sort is kept nowhere here: it lives in the list's address alone (D470 §1), and a
//     library's sort stored before X5 was withdrawn is read by nothing, so a row left is harmless.
//     The rights a host's last Watch Together link gave, kept before a guest's control started off
//     at every join (R24, D752 §7, amending D740 §3), are read by nothing too. Enforced by
//     TestPreferences_AWithdrawnLibrarySortStoredIsHarmless.
//
// # Read before changing
//
//   - D230: the last language chosen in a work follows its unwatched files, worked out at play time.
//   - D616: the subtitle styles; D658: kept for a work and as a device's default, not per file.
//   - D24: what a choice is: a language and kind, off distinct from unset, a fallback never kept.
//   - D219 §1: a choice is kept per person and per file (its §2 to §4 are replaced by D230).
//   - D83, D222: the boost is a person's; D754 §2: levelling is always on, no switch.
//   - plans/up-next.md: autoplay, the next episode played by itself after a countdown.
//   - D537: a file's sound offset, every person's and a person's own.
//   - D336 §2, §5, D598 §3, D602 §1: a device's sound range, and a Google Cast device's by its name.
//   - D769, D850: limited networks, a person's; the quality on them, each device's.
//
// # Where to change
//
//   - preferences.go: what is kept and how a file's starting tracks are worked out from it.
//     keep.go: the writes: a choice, what a started file used, an offset and the switches.
//     libraries.go: the libraries left out of Films and Series, and out of Home.
//     sound_offset.go: a file's sound offset, every person's and a person's own (D537).
//     subtitle_style.go: a work's subtitle style and a device's default (D658).
package preferences
