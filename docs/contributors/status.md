> **ABOUTME:** The one place that says where each feature stands: its level, what is left, the
> decisions and plans behind it, and what proves it.

# Where each feature stands

This file is the one place that says where each feature stands (the owner, 2027-01-01). Plans
under [design/plans/](design/plans/README.md) say what a feature is and why; they carry no status
of their own and point to their row here. Decisions keep their own dated Status lines. Each row
gives one level: `built`, `partly built`, `designed` (specified and agreed, not built),
`proposed` (written up, not agreed) or `deferred` (decided to do later). A `built` or
`partly built` row names the tests or code that prove it. **To keep it:** a `feat` commit that
moves a feature changes its row in the same commit, or names the row it leaves unchanged in a
`Status-Row: <row id>` trailer. Where the evidence was unclear, the row takes the lower level and
says in Left what is unconfirmed.

## Playback

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `stream-service` | Serving a film to a player: HLS, direct play and remux | partly built | What Cut A left out of the plan | D193; [plans/stream-service.md](design/plans/stream-service.md) | `internal/core/playback/` |
| `transcoding` | Transcoding on the node | partly built | What Cut A left out of the plan | D86, D193; [plans/transcoding.md](design/plans/transcoding.md) | `internal/node/encode/` |
| `chunks` | Chunked encoding, stored and served | partly built | Unconfirmed against every section of the plan | D247; [plans/chunks.md](design/plans/chunks.md) | `internal/core/chunks/`, `internal/node/chunks/` |
| `retire-prepare` | Retiring the prepare step for chunks | built | — | D344; [plans/retire-prepare.md](design/plans/retire-prepare.md) | `internal/core/chunks/` |
| `play-state` | Watched state, resume points and next up | partly built | What Cut A left out of the plan | D81; [plans/play-state.md](design/plans/play-state.md) | `internal/core/library/next_up.go` |
| `up-next` | Up next and "still watching" | partly built | The parts of the plan after D339 | D339; [plans/up-next.md](design/plans/up-next.md) | `web/apps/web/src/up-next.test.tsx`, `web/apps/web/src/still-watching.test.ts` |
| `media-segments` | Intro, credits and recap segments, and skipping them | partly built | Chapters on the scrub bar, settings to skip by themselves, the credits cue on a cast, a person's corrections' API, the black-frame detector, derivation across sibling files, and the acceptance's generated test season | D82; [plans/media-segments.md](design/plans/media-segments.md) | `internal/core/library/segments_test.go`, `internal/core/repeats/`, `web/apps/web/src/segments.test.tsx` |
| `audio-presentation` | Loudness and audio presentation | partly built | What the plan lists beyond loudness levelling | D83, D226; [plans/audio-presentation.md](design/plans/audio-presentation.md) | `internal/core/loudness/loudness_test.go` |
| `audio-switch-and-retiming` | Switching sound tracks and re-timing them | partly built | Unconfirmed that every proposal of the batch is built | [plans/audio-switch-and-retiming-2026-11-01.md](design/plans/audio-switch-and-retiming-2026-11-01.md) | `web/apps/web/src/audio-switch.test.tsx`, `internal/core/chunks/sounds.go` |
| `subtitle-acquisition` | Finding subtitles a file lacks | partly built | Verification and the automatic form | D140, D147, D148, D224, D917; [plans/subtitle-acquisition.md](design/plans/subtitle-acquisition.md) | `web/apps/web/src/subtitle-search.test.tsx` |
| `trickplay` | Thumbnails on the timeline | built | The owner's VQ423 | [plans/trickplay.md](design/plans/trickplay.md) | `internal/core/trickplay/`, `web/apps/web/src/timeline.browser.test.tsx` |
| `upload-budget` | Sharing the upload among streams | partly built | VQ36 | [plans/upload-budget.md](design/plans/upload-budget.md) | `internal/core/playback/upload.go` |
| `start-quality-by-node-speed` | Start quality from the node's measured speed | partly built | The stages after S2 | [plans/start-quality-by-node-speed.md](design/plans/start-quality-by-node-speed.md) | `internal/node/speedtrial/` |
| `player-overlay` | The player's overlay | built | — | D407; [plans/player-overlay.md](design/plans/player-overlay.md) | `web/apps/web/src/player-overlay-state.test.ts`, `web/apps/web/src/player-overlay.test.tsx` |
| `player-back` | Back from the player | built | — | D787; [plans/player-back-2026-12-22.md](design/plans/player-back-2026-12-22.md) | `web/apps/web/src/player-back.test.tsx` |
| `calibrate-display` | Calibrating a display | built | — | D814; [plans/calibrate-display-2026-12-23.md](design/plans/calibrate-display-2026-12-23.md) | `web/apps/web/src/calibrate-display.test.tsx` |
| `bar-revision` | The now-playing bar's revision | built | — | D766; [plans/bar-revision-2026-12-20.md](design/plans/bar-revision-2026-12-20.md) | `web/apps/web/src/bar-plays.test.tsx`, `web/apps/web/src/now-playing.test.tsx` |
| `playback-2026-12-17` | The playback batch of 2026-12-17 | built | — | D740; [plans/playback-2026-12-17.md](design/plans/playback-2026-12-17.md) | `web/apps/web/src/together-people.test.tsx` |
| `playback-tracks` | Choosing where a film's tracks play | partly built | D903 §6 | D903; [plans/playback-tracks-2026-12-31.md](design/plans/playback-tracks-2026-12-31.md) | `web/apps/web/src/playback-target.ts` |
| `playback-redesign-2026-11-07` | The playback redesign of 2026-11-07 | proposed | Unconfirmed: much of it may be superseded by D555 and D752 | D440; [plans/playback-redesign-2026-11-07.md](design/plans/playback-redesign-2026-11-07.md) | — |
| `playback-session` | One playback session per film played | proposed | All of it | [plans/playback-session-2026-12-31.md](design/plans/playback-session-2026-12-31.md) | — |
| `playback-assembled-once` | Playback assembled once | proposed | All of it | D636; [plans/playback-assembled-once.md](design/plans/playback-assembled-once.md) | — |
| `loop-playback` | Playing a film on a loop | proposed | All of it | [plans/loop-playback.md](design/plans/loop-playback.md) | — |
| `offline-download` | Downloading for offline play | designed | All of it | D87; [plans/offline-download.md](design/plans/offline-download.md) | — |
| `playback-survey` | Surveying playback across devices | designed | All of it | [plans/playback-survey.md](design/plans/playback-survey.md), [plans/device-lab.md](design/plans/device-lab.md) | — |

## Library

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `library-model` | The library's model | partly built | What Cut A left out of the plan | D95–D97, D185; [plans/library-model.md](design/plans/library-model.md) | `internal/store/migrations/0086_baseline.sql` |
| `schema` | The schema | partly built | The tables of features not yet built | D185; [plans/schema.md](design/plans/schema.md) | `internal/store/migrations/0086_baseline.sql` |
| `scanner` | Scanning the library | partly built | What Cut A left out of the plan | [plans/scanner.md](design/plans/scanner.md) | `internal/node/scan/` |
| `identification` | Identifying films and series | partly built | What Cut A left out of the plan | [plans/identification.md](design/plans/identification.md) | `internal/core/identify/` |
| `scenarios` | Library layouts the scanner must read | built | — | [plans/scenarios.md](design/plans/scenarios.md) | `internal/core/library/ingest_test.go` |
| `episode-orderings` | Episode orderings | partly built | Step 7 | D96, D160; [plans/episode-orderings.md](design/plans/episode-orderings.md) | `web/apps/web/src/episode-orderings.test.tsx`, `internal/core/identify/orderings_test.go` |
| `artwork` | Artwork | partly built | Embedded art | D99, D215, D216; [plans/artwork.md](design/plans/artwork.md) | `internal/core/artwork/`, `internal/node/artwork/` |
| `library-browsing` | Browsing the library | partly built | §9.3 | D349; [plans/library-browsing.md](design/plans/library-browsing.md) | `web/apps/web/src/library-browse.test.tsx` |
| `navigation-and-widgets` | The owner's answers on navigation and widgets | partly built | Unconfirmed item by item | [plans/navigation-and-widgets-answers-2026-10-27.md](design/plans/navigation-and-widgets-answers-2026-10-27.md) | `web/apps/web/src/library-browse.test.tsx`, `web/apps/web/src/navigation.test.ts` |
| `info-page-revamp` | The info page's revamp | partly built | The design cycle with the owner | [plans/info-page-revamp.md](design/plans/info-page-revamp.md) | `web/apps/web/src/title-layout.test.tsx` |
| `repoint-library` | Pointing a library at a moved folder | partly built | Unconfirmed against every section of the plan | [plans/repoint-library.md](design/plans/repoint-library.md) | `internal/core/library/repoint_test.go`, `web/apps/web/src/repoint-root.test.tsx` |
| `file-picker` | The file picker | partly built | Slices 3 and 5–9 | D881, D883–D886; [plans/file-picker.md](design/plans/file-picker.md) | `web/apps/web/src/file-picker.test.tsx` |
| `interest-priority` | Work ordered by what people want to watch | built | — | [plans/interest-priority.md](design/plans/interest-priority.md) | `internal/core/interest/`, `internal/core/api/interest_test.go` |
| `jobs-rebuild` | The jobs rebuild | built | — | D231, D233; [plans/jobs-rebuild.md](design/plans/jobs-rebuild.md) | `internal/core/jobs/` |
| `data-timeliness` | Timely library data and work scheduling | deferred | All of it | D329, D636; [plans/data-timeliness.md](design/plans/data-timeliness.md), [plans/work-scheduling.md](design/plans/work-scheduling.md) | — |
| `media-kinds-and-sets` | Media kinds and sets | proposed | All of it | [plans/media-kinds-and-sets.md](design/plans/media-kinds-and-sets.md) | — |
| `rules-engine` | The rules engine | designed | All of it | D75; [plans/rules-engine.md](design/plans/rules-engine.md) | — |
| `external-lists` | External lists | proposed | All of it | [plans/external-lists.md](design/plans/external-lists.md) | — |
| `play-statistics` | Play statistics | proposed | All of it | D149; [plans/play-statistics.md](design/plans/play-statistics.md) | — |

## Watch Together

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `watch-together` | Watching together | built | — | D117; [plans/watch-together.md](design/plans/watch-together.md) | `internal/core/together/`, `web/apps/web/src/watch-together.test.tsx` |
| `playing-casting-together-rework` | Playing, casting and watching together, reworked | built | Unconfirmed: the guests' separate pages, which D555 §12 removes, were still in the web app on 2026-12-05 | D555; [plans/playing-casting-together-rework.md](design/plans/playing-casting-together-rework.md) | `web/apps/web/src/play-castee.test.tsx` |
| `own-session-casts` | Casting from a session of one's own | built | — | D771, D841, D842; [plans/own-session-casts-2026-12-24.md](design/plans/own-session-casts-2026-12-24.md) | `web/apps/web/src/together-own.test.tsx` |

## Casting

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `google-cast` | Google Cast | built | VQ304 | [plans/google-cast.md](design/plans/google-cast.md) | `web/apps/web/src/google-cast.test.tsx`, `web/apps/cast-receiver` |
| `airplay` | AirPlay | built | — | [plans/airplay.md](design/plans/airplay.md) | `internal/core/api/airplay_test.go`, `web/apps/web/src/airplay-entry.test.tsx` |
| `cast-to-device` | Casting to a device | built | — | D337, D338; [plans/cast-to-device.md](design/plans/cast-to-device.md) | `web/apps/web/src/cast-to.test.tsx`, `internal/core/together/` |

## Devices and clients

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `web-client` | The web client | partly built | What Cut A left out of the plan | [plans/web-client.md](design/plans/web-client.md) | `web/apps/web/src/app.test.tsx` |
| `client-from-core` | The client served by the core | built | — | [plans/client-from-core.md](design/plans/client-from-core.md) | `web/apps/web/src/loader-main.test.tsx` |
| `toolkit` | The interface toolkit | built | — | D408; [plans/toolkit.md](design/plans/toolkit.md) | `web/apps/web/src/popover.browser.test.tsx`, `web/apps/web/src/list-box.test.tsx` |
| `sidebar-navigation` | The navigation rail | built | — | D722; [plans/sidebar-navigation-2026-12-14.md](design/plans/sidebar-navigation-2026-12-14.md) | `web/apps/web/src/navigation-rail.test.tsx` |
| `ui-revamp` | The interface revamp | built | — | D752–D755; [plans/ui-revamp-2026-12-19.md](design/plans/ui-revamp-2026-12-19.md) | `web/apps/web/src/navigation-tabs.test.tsx` |
| `local-devices` | Devices on the local network | partly built | Proof on devices on the same network | D875; [plans/local-devices.md](design/plans/local-devices.md), [plans/local-devices-acceptance.md](design/plans/local-devices-acceptance.md), [plans/local-devices-same-network.md](design/plans/local-devices-same-network.md) | `web/apps/web/src/local-devices.test.ts`, `web/apps/web/src/local-devices-sheet.test.tsx` |
| `tv-device-tests` | Tests on televisions | built | — | [plans/tv-device-tests.md](design/plans/tv-device-tests.md) | `web/apps/web/src/sound-timing.test.tsx` |
| `tv-client` | A television client | designed | All of it | [plans/tv-client.md](design/plans/tv-client.md) | — |
| `mac-app` | The Mac app | partly built | The steps after step 1 | D600, D601; [plans/mac-app.md](design/plans/mac-app.md) | `mac/Tests/OrpheumMenuCoreTests/ServerStateTests.swift` |
| `accessibility` | Accessibility | designed | The mapping made explicit | D50, D55, D90; [plans/accessibility.md](design/plans/accessibility.md) | — |
| `internationalisation` | Internationalisation | partly built | Every language but English | D45–D58; [plans/internationalisation.md](design/plans/internationalisation.md) | `web/apps/web/src/locales/catalogue.test.ts` |
| `api-compatibility` | API compatibility across client versions | designed | Unconfirmed: its CI gate may be in part built | D85; [plans/api-compatibility.md](design/plans/api-compatibility.md) | — |
| `jellyfin-api-shim` | A Jellyfin API adapter | designed | All of it | D18, D105, D106; [plans/jellyfin-api-shim.md](design/plans/jellyfin-api-shim.md) | — |

## Administration

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `auth` | Accounts, sessions and pairing | partly built | Per-role bandwidth and stream ceilings | D93, D154, D180; [plans/auth.md](design/plans/auth.md) | `internal/core/auth/` |
| `settings` | Settings | built | — | D200–D202; [plans/settings.md](design/plans/settings.md) | `internal/core/settings/` |
| `backup-restore` | Backup and restore | built | — | D77; [plans/backup-restore.md](design/plans/backup-restore.md) | `internal/core/backup/` |
| `web-restore` | Restoring from the web | partly built | Unconfirmed against every section of the plan | D863, D864; [plans/web-restore.md](design/plans/web-restore.md) | `web/apps/web/src/restore-backup.test.tsx`, `internal/core/api/restore_test.go` |
| `migrations` | Schema migrations | built | — | D181, D228, D272; [plans/migrations.md](design/plans/migrations.md) | `internal/store/migrations/`, `internal/store/checkpoint_test.go` |
| `server-and-you` | The server and you pages | built | — | D830–D839; [plans/server-and-you-2026-12-24.md](design/plans/server-and-you-2026-12-24.md) | `web/apps/web/src/network.browser.test.tsx`, `web/apps/web/src/system.test.tsx` |
| `bug-reports` | Problem reports | partly built | Unconfirmed against every section of the plan | D74; [plans/bug-reports.md](design/plans/bug-reports.md) | `internal/core/problemreport/`, `web/apps/web/src/problem-report.test.tsx` |
| `observability` | Observability | designed | Unconfirmed: logging and some measures exist, the plan's whole is not built | D91; [plans/observability.md](design/plans/observability.md) | — |
| `separate-nodes` | Media nodes on other machines | partly built | D894 §2–§5 | D891, D894; [plans/separate-nodes-2026-12-30.md](design/plans/separate-nodes-2026-12-30.md) | `internal/core/nodes/` |
| `setup-simplification` | A simpler setup | proposed | All of it | [plans/setup-simplification-2026-11-19.md](design/plans/setup-simplification-2026-11-19.md) | — |
| `sharing-model` | Sharing with other people | designed | All of it | D76; [plans/sharing-model.md](design/plans/sharing-model.md) | — |
| `parental-controls` | Parental controls, profiles and PINs | designed | All of it; the profiles and PINs plan is proposed | D84; [plans/parental-controls.md](design/plans/parental-controls.md), [plans/profiles-pins-parental-controls.md](design/plans/profiles-pins-parental-controls.md) | — |

## Discovery and Connect

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `discovery-core` | Finding a server from outside the home | partly built | Unconfirmed against every section of the plan | D273, D274; [plans/discovery-core.md](design/plans/discovery-core.md), [plans/remote-access.md](design/plans/remote-access.md) | `internal/core/discovery/` |
| `discovery-mode` | The discovery service's mode | partly built | Unconfirmed against every section of the plan | [plans/discovery-mode.md](design/plans/discovery-mode.md) | `discovery/single` |
| `hosted-relay` | The hosted relay | partly built | Unconfirmed against every section of the plan | [plans/hosted-relay.md](design/plans/hosted-relay.md) | `internal/relay/`, `discovery/relaycred` |
| `household-discovery` | A household's own discovery and relay | partly built | D602 §2–§4, D603, and D604 past R1 | D602–D604; [plans/household-discovery.md](design/plans/household-discovery.md), [plans/household-relay.md](design/plans/household-relay.md) | `internal/core/ownrelay/`, `cmd/orpheum/own_discovery.go`, `cmd/orpheum/relay.go` |
| `webrtc-transport` | WebRTC transport | partly built | Unconfirmed against every section of the plan | [plans/webrtc-transport.md](design/plans/webrtc-transport.md) | `internal/core/rtcapi/`, `web/packages/sdk/src/rtc-transport.ts` |
| `native-media-over-webrtc` | Native media over WebRTC | proposed | All of it | D895; [plans/native-media-over-webrtc-2026-12-30.md](design/plans/native-media-over-webrtc-2026-12-30.md) | — |
| `lan-origin` | A LAN origin | proposed | All of it; D396 is reserved only | [plans/lan-origin-2026-11-01.md](design/plans/lan-origin-2026-11-01.md) | — |

## Integrations

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `trakt` | Trakt | built | Production access, a row of its own | D610, D622, D748; [plans/trakt.md](design/plans/trakt.md) | `internal/core/providers/trakt/scrobble_test.go`, `web/apps/web/src/trakt-card.test.tsx` |
| `trakt-production-access` | Trakt's production access | deferred | All of it | [plans/trakt-production-access.md](design/plans/trakt-production-access.md) | — |
| `integrations-groundwork` | Integrations groundwork and the app-keys read API | proposed | All but D619 step 1 | D619; [plans/integrations-groundwork-proposal-2026-12-05.md](design/plans/integrations-groundwork-proposal-2026-12-05.md), [plans/app-keys-read-api-spec-2026-12-05.md](design/plans/app-keys-read-api-spec-2026-12-05.md) | — |

## Safety and security

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `threat-model` | The threat model and confinement | partly built | The per-platform confinement matrix and signed URLs | [plans/threat-model.md](design/plans/threat-model.md) | `internal/node/confine/` |
| `security-updates` | Security updates | partly built | Part C's timer, once signing exists; the release workflow's step and the paid service's call | [plans/security-updates.md](design/plans/security-updates.md) | `web/apps/web/src/security-update-note.test.tsx` |
| `content-safety` | Content safety | deferred | All but the affordances due at once | D61; [plans/content-safety.md](design/plans/content-safety.md) | — |
| `safety-and-security-view` | A safety and security view | deferred | All of it | [plans/safety-and-security-view.md](design/plans/safety-and-security-view.md) | — |

## Releases and beta

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `cut-a` | Cut A, the first release (shipped 2026-10-21) | built | — | D178, D193; [plans/cut-a.md](design/plans/cut-a.md) | `internal/nodeproto/`, `web/apps/cast-receiver` |
| `closed-beta` | The closed beta and its milestones | partly built | m4's acceptance run and VQ24; b1 and b2's later phases unconfirmed | D313; [plans/closed-beta.md](design/plans/closed-beta.md), [plans/b0.md](design/plans/b0.md), [plans/b1.md](design/plans/b1.md), [plans/b2.md](design/plans/b2.md), [plans/m4.md](design/plans/m4.md) | `internal/core/problemreport/`, `web/apps/web/src/home.test.tsx` |
| `m5` | Milestone 5 | deferred | All of it | D313; [plans/m5.md](design/plans/m5.md) | — |
| `release` | Releasing a version | built | — | [plans/release.md](design/plans/release.md) | `cmd/release-record/main_test.go`, `cmd/orpheum/build_release_test.go` |
| `deployment-ease` | Easier deployment and the public release | partly built | Unconfirmed item by item | D448; [plans/deployment-ease-2026-11-08.md](design/plans/deployment-ease-2026-11-08.md), [plans/public-release-2026-11-08.md](design/plans/public-release-2026-11-08.md) | `cmd/orpheum/released_compose_test.go`, `deploy/omv/compose.yaml` |
| `batch-2026-10-30` | The batch of 2026-10-30 | built | — | [plans/batch-2026-10-30.md](design/plans/batch-2026-10-30.md) | `deploy/release/build.sh` |
| `proposals-2026-12-02` | The proposals of 2026-12-02 | proposed | Each proposal not yet taken | [plans/proposals-2026-12-02.md](design/plans/proposals-2026-12-02.md) | — |
| `inventory-2026-10-27` | The inventory of 2026-10-27 | proposed | Each item not yet taken | [plans/inventory-2026-10-27.md](design/plans/inventory-2026-10-27.md) | — |
| `vq-triage` | The verification queue's triage of 2026-11-03 | designed | Unconfirmed which items are closed | [plans/vq-triage-2026-11-03.md](design/plans/vq-triage-2026-11-03.md) | — |

## Gates and tooling

| Row | Feature | Level | Left | Behind | Proof |
| --- | --- | --- | --- | --- | --- |
| `testing-strategy` | The testing strategy | partly built | The corpus tiers not yet in the repository | D109–D112; [plans/testing-strategy.md](design/plans/testing-strategy.md) | `internal/archtest/` |
| `performance-targets` | Performance targets | designed | The client numbers, which need hardware | D113–D116; [plans/performance-targets.md](design/plans/performance-targets.md) | — |
| `device-lab` | A lab of test devices | designed | All of it | [plans/device-lab.md](design/plans/device-lab.md) | — |
