// SPDX-License-Identifier: AGPL-3.0-or-later

// Package encode is how the node encodes a picture and mixes a sound: the H.264 encoder it chose by
// trying each hardware one at startup, its arguments for a chunk's quality, and the stereo mixes of
// a track that a chunk of its sound is made with and its loudness measured as. It runs nothing but
// the encoders' trials; internal/node/chunks runs the encodes and internal/node/readthrough the
// measurements.
//
// # Invariants
//
//   - Imports nothing from internal/core. Enforced by the depguard rule node-boundary and,
//     transitively, TestArch_NodeNeverImportsCore.
//
//   - Starts no process except through internal/node/execx. Enforced by the depguard rule exec-
//     only-in-execx, the forbidigo rules tagged [exec] and [execve], and
//     TestArch_OnlyExecxImportsOsExec.
//
//   - The node tries NVENC, then VAAPI, else encodes with x264 (D663 §1); Quick Sync is never tried,
//     an Intel chip's one path being VAAPI (D663 §2). Each encodes a test picture here, confined as a
//     run of chunks is, with the GPU granted (cut-a §6, D332), each trial kept with FFmpeg's words
//     when it failed, for the System page (D225 §3). Enforced by
//     TestChooseEncoder_TakesTheFirstHardwareEncoderThatWorksConfinedOrX264,
//     TestChooseEncoder_EachTrialSaysWhyItFailedInFFmpegsWords,
//     TestChooseEncoder_AnAMDCardEncodesThroughVAAPIAfterNVENC and
//     TestChooseEncoder_QuickSyncIsNeverTriedSoAnIntelChipWithoutVAAPIEncodesInSoftware.
//
//   - Every candidate is tried; of the GPU candidates that work, NVENC and VAAPI on each card, one is
//     chosen unmeasured, so a node with one starts no slower, and two or more are each measured at
//     the whole pipeline on H.264 8-bit and HEVC 10-bit (MeasuredKinds), each kind within a bound
//     (Measure, speedtrial.MeasureForChoice), each kind's speed and where it was decoded, or why it
//     failed, kept on its trial for the log. The one chosen, however late in the order, decodes the
//     most kinds on its card, leaving the processors free, then is the fastest at its slowest kind
//     (outranks); a kind this FFmpeg cannot make a clip of counts for no candidate, and a failed one
//     is decoded nowhere at no speed; on a tie the order decides (D663 §4). x264 is never measured,
//     and chosen only when no GPU works (the owner, 2026-12-09); nothing is measured against a named
//     card. Enforced by TestChooseEncoder_TwoWorkingGPUsAreMeasuredAndTheFasterChosen,
//     TestChooseEncoder_ACardDecodingBothKindsBeatsAFasterOneDecodingOne,
//     TestChooseEncoder_AmongEqualCardDecodesTheFasterSlowestKindWins,
//     TestChooseEncoder_WithoutTheHEVCClipEveryCandidateIsRankedOnH264Alone,
//     TestChooseEncoder_OneWorkingGPUIsChosenUnmeasured, TestChooseEncoder_X264IsNeverChosenWhileAGPUWorks,
//     TestChooseEncoder_ANamedCardIsNotMeasuredAgainst and
//     TestChooseEncoder_ATieOrEveryMeasureFailingKeepsTheOrder; the log line by
//     TestChooseEncoder_TwoWorkingGPUsAreMeasuredOnAClipAndLogged (cmd/orpheum).
//
//   - VAAPI is tried on each of the node's render nodes in turn, and encodes on the first whose trial
//     passes where it alone works of the GPU candidates (D599 §1); a card an admin named is the only
//     hardware the node encodes on, VAAPI on it when its trial passes and x264 when it fails, never
//     another card or NVENC; every trial still runs, for the System page (D599 §2). An encode on VAAPI
//     opens its card. Enforced by TestChooseEncoder_TriesVAAPIOnEachCardAndTakesTheFirstThatWorks,
//     TestChooseEncoder_ANamedCardIsUsedOrTheNodeEncodesInSoftware and
//     TestQualityArguments_OnVAAPIOpenTheEncodingsCard. NVENC opens its library's first device.
//
//   - The node's encode speed is FFmpeg's own speed for the chosen encoder making the lowest quality,
//     400 kb/s at 360 lines, from a generated 1080p picture, in percent of real time: the last it said,
//     though the trial was cut short, and none when it said none (D457). Enforced by
//     TestMeasureSpeed_IsFFmpegsLastSpeedEncodingTheLowestQuality and
//     TestMeasureSpeed_ATrialCutShortGivesTheSpeedItReachedAndOneThatSaidNoneFails.
//
//   - A quality is 8-bit H.264 with keyframes where its chunks start and nowhere else, IDR pictures
//     on every encoder, its times counted from its first picture (startAtZero). Enforced by
//     TestQualityArguments_OnVAAPIScaleThenUploadWithTheChunksKeyframes and
//     TestQualityArguments_ForcedKeyframesAreIDRsOnNVENC.
//
//   - On VAAPI a quality of a codec FFmpeg decodes through VAAPI may be decoded and scaled on the GPU,
//     the picture kept on the card (the owner, 2026-11-27): decoded by VAAPI on the run's device and
//     scaled by scale_vaapi to the same -2 width, as NV12, with no upload, its rates, keyframes and
//     everything else the same as decoded on the CPU; decoded on the CPU, every encoder's quality is
//     as before, and x264 never decodes on the GPU. Enforced by
//     TestQualityArguments_OnVAAPIDecodedOnTheGPUScaleOnTheCard.
//
//   - NVENC is tried first decoded and scaled on its card, a generated picture uploaded there and
//     scaled by scale_cuda, with the node's kernel cache granted, which the trial fills; where that
//     trial passes NVENC decodes on its card a quality of a codec FFmpeg decodes through NVDEC: by
//     CUDA, scaled by scale_cuda to the same -2 width as NV12, handed to the encoder there with no
//     pixel format, its rates and keyframes those decoded on the CPU; where it fails, or there is no
//     cache, NVENC is tried and encodes as before, the failure kept (D663 §3). A run on the card has
//     its own writable copy of the cache in a folder it writes, never the node's, so scale_cuda's
//     kernel is not compiled at its start (idiosyncrasies.md). Enforced by
//     TestChooseEncoder_NVENCIsTriedOnItsCardWithItsKernelCacheFirst,
//     TestQualityArguments_OnNVENCOnItsCardDecodedOnTheGPUScaleOnTheCard,
//     TestDecodesOnGPU_NVENCOnItsCardDecodesWhatNVDECDecodes and
//     TestKernelCacheCopy_IsTheRunsOwnWritableCopy.
//
//   - A card refusing an encode session, its sessions all open, is known in one place
//     (IsSessionRefused): FFmpeg's NVENC saying OpenEncodeSessionEx failed, whatever the driver's
//     words after it, and nothing else (D663; idiosyncrasies.md). Enforced by
//     TestIsSessionRefused_IsNVENCsOpenEncodeSessionExFailing. An NVENC trial so refused at the
//     node's start is no failure: the card is busy, not broken, and NVENC is taken as working,
//     decoding on the CPU (Trial.IsSessionRefused), so it is not ruled out until a restart. Enforced
//     by TestChooseEncoder_ACardRefusingNVENCsTrialASessionIsBusyNotBroken. A trial so refused is
//     tried again later (TryRefusedAgain, D668): refused again, the choice stands as it was; answered,
//     working on its card or failing for a reason of its own, every working candidate is measured
//     afresh where two or more work, and the choice made again as a start's. Enforced by
//     TestTryRefusedAgain_ATrialRefusedAtTheStartTriedOnceTheCardIsFreeDecodesOnTheCard,
//     TestTryRefusedAgain_RefusedAgainIsUnchangedAndAFailureOfItsOwnIsTheAnswer and
//     TestTryRefusedAgain_ARefusedCardIsMeasuredOnceFreeAndChosenWhenItIsTheBetter.
//
//   - A quality of a picture coded as interlaced fields (Picture.IsInterlaced) begins its filters
//     with execx.Deinterlace, before its times are started at zero and it is scaled, on every encoder;
//     on VAAPI it is filtered on the CPU and uploaded, never scaled on the card, and on NVENC filtered
//     on the CPU (TestQualityArguments_OnNVENCOnItsCardDecodedOnTheGPUScaleOnTheCard). A progressive
//     picture's filters are as before (D645). Enforced by
//     TestQualityArguments_AnInterlacedPictureIsDeinterlacedFirst.
//
//   - A track with a centre has a standard and a boosted stereo mix, one without its one mix, each
//     carrying the track's levelling gain (D217 §3, D226 §4). Enforced by
//     TestMixFilter_ATrackWithACentreHasAStandardAndABoostedMix and
//     TestMixFilter_EachMixOfAMeasuredTrackCarriesItsLevellingGain. The boost's gain is provisional
//     until the listening test sets it (cut-a §6).
//
//   - A sound at its full range is its mix and nothing after it; light compression and night mode
//     each follow the mix, and its gain, with a compressor that looks at no sample ahead, so a
//     run's chunks join as before (D336 §2, §5). Enforced by
//     TestRangeFilter_TheFullRangeAddsNothingAndEachNarrowedRangeItsCompressor and
//     TestArguments_ASoundAtANarrowedRangeIsCompressedAfterItsMix (internal/node/chunks). The
//     compressors' numbers are provisional until a listening test sets them.
//
// # Read before changing
//
//   - cut-a §6 and D332: the encoders and their order. D663: VAAPI before Quick Sync (§1), Quick Sync
//     retired (§2), NVENC on its card (§3), and the measured choice between GPUs that work (§4).
//   - D225 §3: the System page shows what the encoder trials found.
//   - D217 §3 and D226 §4: the mixes, and the gain each carries. D336 §2, §5: a sound's range.
//   - D344: these were the whole-film prepare's, which is retired; chunks use them now.
//
// # Where to change
//
//   - encoder.go: the encoders, their trial and a quality's arguments. mix.go: a track's mixes.
package encode
