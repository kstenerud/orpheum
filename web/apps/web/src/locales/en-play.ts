// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's play part: the player's screen, what plays and why, its failures and its
 * menus (play), added as the first module that asks for one loads (play-words.ts), never with the
 * first page (home-imports.test.ts holds it).
 */
export const enPlay = {
  skipped: {
    summary: "Part of the film was skipped",
    told: "Skipped {{stretches}}: the server could not make it.",
    forAdmin: "FFmpeg failed on it each time the server tried; the server's log says why.",
    cannotGoOn: "The film cannot go on",
    cannotGoOnTold:
      "The server could not make the film from {{from}} on, and found nothing it could make within the next two minutes or before the end, so the film stops here.",
  },
  upNext: {
    offer: "Up next: {{place}} · {{name}}",
    countdown: "Plays in {{seconds}} s",
    countdownSaid: "Plays in {{seconds}} seconds",
    playNow: "Play now",
    stillWatching: "Still watching?",
    continue: "Continue",
    stop: "Stop",
    settingHeading: "Playing",
    autoplay: "Play the next episode automatically",
    autoplayText:
      "As an episode ends, its Up next counts down and plays the next one. Any press stops the count.",
  },
  playerControls: {
    play: "Play",
    pause: "Pause",
    paused: "Paused",
    gettingReady: "Getting ready to play",
    back: "Back 10 s",
    forward: "Forward 10 s",
    previous: "Previous episode",
    next: "Next episode",
    skipIntro: "Skip intro",
    skipRecap: "Skip recap",
    skipPreview: "Skip preview",
    skipCredits: "Skip credits",
    where: "Where the film stands",
    endsAt: "Ends: {{time}}",
    mute: "Mute",
    unmute: "Sound on",
    seekedForward: "+{{seconds}}",
    seekedBack: "−{{seconds}}",
    volume: "Volume",
    filmVolume: "The film's volume",
    volumeLevel: "Volume {{percent}} %",
    fullScreen: "Full screen",
    leaveFullScreen: "Leave full screen",
    settings: "Settings",
    pressPlayToStart: "Paused — press Play to start.",
    // A control a Watch Together guest may not use, greyed, saying whose it is (D740's slice 8).
    onlyTheirs: "{{control}} ({{name}} only)",
    onlyTheHosts: "{{control}} (the host only)",
  },
  play: {
    directFailed: "This browser could not play the original file: {{reason}}.",
    cannotConvert: "This file can't be converted for this device.",
    ladderFailed: "The film could not play: {{reason}}.",
    lowerQualityStarting:
      "Your connection could not keep up, so this moves to a lower quality: {{height}}p, {{rate}}.",
    ladderStarting: "Starting at {{height}}p, {{rate}}. The quality follows your connection.",
    ladderPlaying: "Playing at {{height}}p, {{rate}}. The quality follows your connection.",
    tracks: {
      heading: "Tracks:",
      video: "Video: {{line}}",
      audio: "Sound: {{line}}",
      original: "{{what}} (original)",
      transcoded: "{{what}} (transcoded from {{from}})",
      transcodedBoosted: "{{what}} (transcoded from {{from}}, dialogue boost)",
      channels: {
        mono: "mono",
        stereo: "stereo",
        surround51: "5.1",
        surround71: "7.1",
        other: "{{count}} channels",
      },
    },
    lowerQuality:
      "Playing a lower quality for your connection: {{height}}p, {{rate}}. It goes back up when the connection allows.",
    // The owner's words, 2026-11-17 (D506 §3).
    tooSlowAtLowest:
      "Your connection isn't fast enough for even the lowest quality playback. The player will keep trying.",
    failure: {
      hlsUnsupported: "this browser cannot play streamed video",
      aborted: "loading it was stopped",
      network: "it could not be fetched from the server",
      decode: "this browser could not decode it",
      unsupported: "this browser does not play its format",
      tooBusy:
        "the server cannot make this quality as fast as it plays while it makes others for other viewers; try again in a while",
      cannotMake:
        "the server failed on this part of the film each time it tried to make it, and would fail the same way again",
      diskFull:
        "there is no room on the server, its disk too full to prepare this video. An admin has been told",
      unknown: "the browser gave no reason",
    },
    boost: "Dialogue boost",
    soundRange: {
      menu: "Dynamic range",
      full: "Full range",
      light: "Light compression",
      night: "Night mode",
    },
    level: {
      switch: "Level loudness",
      added: "{{db}} dB",
      measuring: "Its loudness is being measured, {{wait}}; until then it plays as it is.",
      waitingToMeasure:
        "Its loudness is waiting to be measured, {{wait}}; until then it plays as it is.",
      deviceVolume:
        "This device sets its own volume, so only a sound converted after measuring is levelled here.",
    },
    startOver: "Start over",
    playOriginal: "Play the original file",
    originalWaitsForTheLink: "Plays {{height}}p until the link carries the original file",
    originalMovedTo: "Plays the original file, which the link now carries",
    quality: {
      heading: {
        wifi: "Quality on Wi-Fi",
        mobile: "Quality on mobile data",
        unknown: "Quality",
      },
      automatic: "Automatic",
      perHour: "{{gb}} GB per hour",
    },
    soundOffset: {
      inStep: "Sound on this device: in step with the picture",
      laterBy: "Sound on this device: {{ms}} ms later",
      earlierBy: "Sound on this device: {{ms}} ms earlier",
      earlier: "Sound {{ms}} ms earlier",
      later: "Sound {{ms}} ms later",
      row: "Sound on this device",
      field: "Sound on this device, in ms: more is later, less is earlier",
      unit: "ms",
      cannotEarlier:
        "This film plays as its own file, whose sound cannot be played earlier here; a streamed copy's can.",
      timing: "Sound timing",
      thisDevice: "This device",
      thisDeviceEarlier: "This device earlier",
      thisDeviceLater: "This device later",
      deviceInStep: "Sound plays in step with the picture on this device",
      deviceLater: "Sound plays {{ms}} ms later on this device",
      deviceEarlier: "Sound plays {{ms}} ms earlier on this device",
      thatDeviceInStep: "Sound plays in step with the picture on that device",
      thatDeviceLaterBy: "Sound plays {{ms}} ms later on that device",
      thatDeviceEarlierBy: "Sound plays {{ms}} ms earlier on that device",
      thisFile: "This file",
      thisFileField: "This file, in ms: more is later, less is earlier",
      thisFileEarlier: "This file earlier",
      thisFileLater: "This file later",
      fileLater: "Sound plays {{ms}} ms later in this file",
      fileEarlier: "Sound plays {{ms}} ms earlier in this file",
      fileNotKept: "Your timing for this file was not kept: {{problem}}",
      makeEveryones: "Make it everyone's",
      everyonesNotKept: "It was not made everyone's: {{problem}}",
      tellTheAdmin: "Tell the admin",
    },
    forTesters: {
      open: "For testers",
      heading: "For testers",
    },
    bare: {
      open: "Play in a bare player",
      back: "Back to the player",
    },
    frameTiming: {
      waiting: "Picture timing: measuring…",
      unknown: "Picture timing: this browser does not say.",
      timed:
        "Picture timing: on screen {{displayAfterMs}} ms after it is ready, {{behindSoundMs}} ms behind the sound ({{frames}} frames).",
    },
    positionNotKept: "Where you are is no longer being kept for next time. {{reason}}",
    reopening: "Server restarted. Reopening where you were…",
    audio: {
      label: "Sound",
      menu: "Sound track",
      unknownLanguage: "Unknown language",
      commentary: "commentary",
      described: "described for the blind and partially sighted",
    },
    subtitles: {
      label: "Subtitles",
      off: "Off",
      unknownLanguage: "Unknown language",
      forced: "forced",
      hearingImpaired: "for the deaf and hard of hearing",
      timing: "Subtitle timing",
      timingField: "Subtitle timing, in seconds: more is later, less is earlier",
      unit: "s",
      earlier: "Subtitles earlier",
      later: "Subtitles later",
      showLater: "Subtitles show {{seconds}} s later",
      showEarlier: "Subtitles show {{seconds}} s earlier",
      failed: "The subtitles could not be shown: {{reason}}.",
      fetched: "downloaded, unverified",
      style: "Subtitle style",
      styleAutomatic: "Automatic",
      styleSimple: "Simple",
      styleFull: "Full",
    },
    findSubtitles: {
      open: "Find subtitles…",
      heading: "Find subtitles",
      language: "Language",
      search: "Search OpenSubtitles",
      allowance: "{{remaining}} of {{allowed}} downloads left today.",
      unverified:
        "Downloaded subtitles aren't checked against the sound, so one can run early or late, or be timed for a different cut. If it is, Subtitle timing shifts it.",
      none: "OpenSubtitles has no {{language}} subtitles for this video.",
      noneForThisFile: "OpenSubtitles has no {{language}} subtitles made for this exact file.",
      fileHashOnly:
        "This video isn't identified yet, so only subtitles made for this exact file were searched for. Once it is identified, a search also finds those made for other copies of it.",
      madeForThisFile: "made for this very file",
      machineTranslated: "machine-translated",
      downloads: "downloads: {{count}}",
      fetch: "Download",
      quotaSpent: "Today's downloads are spent; they start again at {{when}}.",
      nothingToSearchBy:
        "This file is not identified yet, so there is nothing to ask OpenSubtitles by. Identify it first, or scan it again.",
      reason: {
        noLogin: "No OpenSubtitles account is set up. An admin can add one in Settings.",
        loginRefused:
          "OpenSubtitles refused the account's login. An admin can change it in Settings.",
        notConfigured: "This server does not download subtitles.",
        unavailable: "OpenSubtitles is not answering right now. Try again later.",
        unavailableSince: "OpenSubtitles has not been answering{{since}}{{next}}.",
        unreadable: "That subtitle could not be read, so it was not kept. Choose another.",
        unknown: "OpenSubtitles could not be reached.",
      },
    },
  },
  // The one Play button (D740 §1, §5; the handoff's boards 1, 2, 4 and 7).
  playButton: {
    resumeAt: "Resume at {{at}}",
    startOverForEveryone: "Start over for everyone",
    openRemote: "Open remote",
    playForEveryone: "Play for everyone",
    onThisDevice: "on this device",
    // On a television (D740's boards 41 and 44).
    onThisTelevision: "on this TV",
    onDevice: "on {{name}}",
    together: "{{where}} · together",
    // While this tab hosts a session someone has joined: who watches with its person (D740 §1, board 1).
    with: "{{where}} · with {{names, list}}",
    change: "Play {{where}}. Change",
  },
};
