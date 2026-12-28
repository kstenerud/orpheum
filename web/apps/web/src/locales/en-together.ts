// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's Watch Together part: the viewer's page (together) and the host's
 * screen (watchTogether), kept apart so the catalogue fits in one read (en.ts).
 */
export const enTogether = {
  together: {
    // A person as every place in a session shows them (person-chip.tsx, session-store.ts's shownName).
    person: {
      // This tab's person, where another in the session has the same name (D740 §7).
      you: "{{name}} (you)",
      // Another person, where another in the session has the same name: by the device they joined
      // on, "Chrome on Android" (D742 §3).
      onDevice: "{{name}} ({{device}})",
    },
    // The session sheet's switch for the face over the film of whoever talks (D798).
    showWhoIsTalking: "Show who's talking",
    joinHeading: "Watch together",
    joinExplain:
      "You were invited to watch together. Choose the name the others will see you by, then join.",
    joinAsExplain:
      "You were invited to watch together. You'll join as {{name}}, the name the others will see.",
    joinWaitingExplain: "You were invited to watch together.",
    noLink: "This address has no invitation in it. Open the link you were given.",
    // A dead end, Decline or the OK after a session ends, where no site is named to go to (D807 §4).
    pageCanClose: "There is nothing more here. You can close this page.",
    checkingLink: "Checking your invitation…",
    // A link whose place is on another device already: moving it ends it there (D867 §5, §12).
    moveHereExplain:
      "You're in this session on another device. Move your place here? It ends there, and you keep your name.",
    moveHere: "Move here",
    // The link of a session the person hosts, opened signed in: offered to host it here (D867 §12).
    ownSession: "This is your own session. You can host it from here.",
    // Asking the server for the person's sessions failed: asked again by its button.
    askAgain: "Try again",
    cannotFollow:
      "This browser cannot keep in step with the others. On an iPhone or iPad, update to iOS 17.1 or later, then open the link again.",
    name: "Your name",
    join: "Join",
    // Under Join: not joining, which leaves for the product's site (the owner, 2026-12-20; D807).
    decline: "Decline",
    leaveOtherToJoin: "Leave {{host}}'s session to join this one?",
    leaveOtherConsequence: "The others in it watch on without you.",
    leaveOwnToJoin: "Leave your own session to join this one?",
    // Leaving one's own session open to others closes it, its guests removed (D771 §9).
    leaveOwnConsequence: "It closes, and your guests are removed.",
    leaveAndJoin: "Leave and join",
    stayInOther: "Don't join",
    viewerHeading: "Watching together",
    stage: "The film",
    waitsForAFilm: "Waiting for the host to start a film.",
    // Under a guest's film where their link gives no play and pause (D774 §7).
    hostControls: "The host controls the film for everyone.",
    invitedBy: "{{host}} invited you to watch together.",
    invitedBySomeone: "You were invited to watch together.",
    tapToContinue: "Tap to continue",
    volumeButtons: "Use your phone's volume buttons for the film.",
    leave: "Leave",
    // A guest's leaving, asked first wherever they can (P18; together-leave.tsx).
    leaveQuestion: "Leave Watch Together?",
    leaveConsequence: "You can't undo this. The others keep watching.",
    connecting: "Connecting…",
    cannotKeepUp:
      "{{name}}'s connection carries about {{link}}, and even the lowest quality needs {{lowest}}: their film will keep pausing.",
    cannotKeepUpUnmeasured:
      "Even the lowest quality, {{lowest}}, is too much for {{name}}'s connection: their film will keep pausing.",
    reconnecting: "Connection lost. Reconnecting…",
    // Before who is here, each drawn by their chip and name (together-news.tsx).
    here: "Here:",
    // A person whose connection was lost, their status after their name (D867 §1).
    withStatus: "{{name}} ({{status}})",
    status: {
      needsTap: "{{name}}: needs to tap the page to start",
      loading: "{{name}}: loading the film",
      catchingUp: "{{name}}: catching up",
      buffering: "{{name}}: waiting for the film to load",
      suspended: "{{name}}: paused on their device",
      watching: "{{name}}: watching",
    },
    someone: "Someone",
    debug: {
      heading: "Devices in the session",
      device: "{{name}}: device {{id}} ({{role}})",
      leading: "▶ leading",
      thisDevice: "this device",
      line: "{{state}} · leader {{leader}} · why {{why}} · this device {{device}}",
      leader: "device {{id}} ({{name}})",
      none: "none",
    },
    cameIn: "{{name}} joined",
    // Another person's new status, popped up for a few seconds in their talking circle over the film
    // (status-pop-ups.ts, D867 §3): "Gran · Connection lost".
    popUp: {
      line: "{{name}} · {{status}}",
      poor: "Connection poor",
      lost: "Connection lost",
      // Their device says its voice sends, and none of it has come for a few seconds (D867 §12).
      unheard: "Can't hear them",
      back: "Back",
      left: "Left",
    },
    // Said to the guests as the host moves the session to another of their devices (D740 §4), the
    // film's place as it moved after the dot, where a film is on.
    hostMoved: "{{name}} moved to {{device}}",
    hostMovedAt: "{{name}} moved to {{device}} · {{position}}",
    hostMovedUnnamed: "{{name}} moved to another device",
    hostMovedUnnamedAt: "{{name}} moved to another device · {{position}}",
    // A connection one of a person's devices judges poor: its voice breaking up or its film stalling
    // (D740 §10).
    link: {
      // Under their name in the session's panel, after their status: "Watching · Connection poor"
      // (D867 §1).
      poorDetail: "{{detail}} · Connection poor",
      // Told once, over the film, to the person whose connection it is alone; again only after it was
      // fine for a minute.
      yoursPoor: "Your connection is poor",
    },
    voice: {
      label: "Voice",
      talk: "Talk",
      headphones: "Use headphones, so the film does not reach your microphone.",
      earpiece: "To hear the video while the microphone is on, please connect your headphones.",
      ok: "OK",
      tapToHear: "Tap to hear everyone's voices",
      starting: "Asking for your microphone…",
      stopTalking: "Stop talking",
      talking: "The others hear you.",
      personVolume: "{{name}}'s voice",
      // The one slider between everyone's voices and the film, on this device alone (D768).
      balance: "Voices ↔ Film",
      balanceFilm: "Film",
      balanceVoices: "Voices",
      // In a person's ⋮: how loud their voice plays for you alone (D768 §4, D867 §10).
      voiceLoudness: "Voice loudness",
      connecting: "Voice: connecting…",
      connectingTo: "Voice: connecting to {{names, list}}…",
      connectedTo: "Voice: hearing {{names, list}}",
      failure: {
        refused:
          "Your microphone was not allowed. Allow it for this site in the browser's settings. On a phone, the browser app itself must also be allowed the microphone, in the phone's settings (Apps, then the browser, then Permissions). Then press Talk again.",
        none: "No microphone was found. Connect one, then press Talk again.",
        busy: "Your microphone is in use by another app, or could not start. Close that app, then press Talk again.",
        unsupported:
          "This page cannot use a microphone. Voice needs the https:// address, in a browser that supports it.",
        failed: "Your microphone could not start. Press Talk to try again.",
      },
    },
    // What failed, said before "This is a bug, and has been logged." where the core refused a
    // hello whose version it speaks (D675 §10).
    couldNotConnect: "Watch Together could not connect.",
    over: {
      hostEnded: "The host ended the session.",
      idle: "The session was closed because nothing had happened in it for hours.",
      ejected: "The host removed you from the session.",
      movedAway: "Your place in this session moved to another device, so it ended here.",
      left: "You left the session.",
      gone: "This session is over.",
      uploadFull: "The host's connection can't carry everyone right now.",
      // Refused for its protocol version where no reload mends it, and D586's message gave no
      // words of its own to say which side to update (D675 §10–11).
      versionMismatch:
        "This page and the server are different versions, and one of them needs updating.",
      // Its hello refused for a key: a bug, reported (D675 §10, §12).
      unknownKey: "Watch Together could not connect. This is a bug, and has been logged.",
      takenBack: "Control was taken back.",
      replaced: "Another device took over.",
      stopped: "Casting stopped.",
      receiverGone: "The device that played was gone too long.",
      joinAgain: "Join again",
    },
    // A guest's pop-up as their host ends the session (together-ended.tsx, the playback batch's
    // board 38); theFilm names a film whose title the guest cannot read, signed in to nothing, and
    // ok is a guest by link's one button, which leaves for where every dead end goes (D778 §4).
    ended: {
      heading: "{{host}} ended the session",
      watchedUpTo: "You watched {{film}} together up to {{position}}.",
      theFilm: "the film",
      keepWatching: "Keep watching on your own",
      close: "Close",
      ok: "OK",
      // A guest by link alone whose place moved to another device takes it back here (D867 §12).
      takeBack: "Take back",
      // Take back's answer where the place is gone: left by the device holding it, or the session over.
      takeBackGone: "Your place there is gone: it was left, or the session ended.",
    },
    // Said on the home page a signed-in guest is taken to as their session ends (notice.ts); sent
    // away for the host's connection (uploadFull), they stay on the session's page with Join again.
    overNotice: {
      hostEnded: "The host ended the Watch Together session.",
      idle: "The Watch Together session was closed because nothing had happened in it for hours.",
      ejected: "The host removed you from the Watch Together session.",
      movedAway:
        "Your place in the Watch Together session moved to another device, so it ended here.",
      left: "You left the Watch Together session.",
      gone: "The Watch Together session is over.",
      // Said to the host whose page lost its session while it was away, the server knowing it no more:
      // a restart of the server, all but always (D875 §15). Beside it, Play the film again.
      restarted: "The server restarted, so your Watch Together session ended.",
      versionMismatch:
        "This page and the server are different versions, and one of them needs updating.",
      unknownKey: "Watch Together could not connect. This is a bug, and has been logged.",
      // A signed-in guest's session gone without a word to their page: a restart of the server.
      notThere: "The Watch Together session is no longer there.",
      // Said to the host's other pages as they end the session on one (D389 §1).
      endedElsewhere: "The Watch Together session was ended on another of your devices.",
      // Said to the host's page as they move the session to another of their devices (D442 §2).
      movedElsewhere: "You moved the Watch Together session to another of your devices.",
      // The same, by the device's name, the page staying where it is (D740 §4).
      nowHostingOn: "Now hosting on {{device}}.",
      takenBack: "Control was taken back, so the Watch Together session ended here.",
      replaced: "Another device took over the Watch Together session.",
      stopped: "Casting stopped, so the Watch Together session ended here.",
      receiverGone:
        "The device that played was gone too long, so the Watch Together session ended.",
    },
    event: {
      played: "{{name}} played from {{at}}",
      paused: "{{name}} paused at {{at}}",
      seeked: "{{name}} jumped from {{from}} to {{to}}",
      changedItem: "{{name}} put on a film",
      stopped: "{{name}} stopped the film",
      waitingFor: "Waiting for {{name}}'s player at {{at}}",
      leaderPlays: "{{name}}'s screen plays from {{at}}",
      everyoneLeft: "Everyone's screen left; paused at {{at}}",
      everyoneLeftWhilePlaying:
        "Everyone's screen left; held at {{at}}, and plays on when a screen is back",
      resumedOnReturn: "{{name}}'s screen is back; playing on from {{at}}",
      changedRate: "{{name}} changed the speed",
    },
  },
  watchTogether: {
    heading: "Watch Together",
    // Under Watching with, before a session is on (D867 §11).
    explain: "What you play, plays for them too.",
    cannotHost:
      "This browser cannot keep in step with a group, so it cannot host one. On an iPhone or iPad, update to iOS 17.1 or later.",
    mayNotHost: "Your role may not host Watch Together. An administrator can change that.",
    over: "That session is over.",
    // The session the person hosts on another of their devices (D442).
    onElsewhere: "Your session is on, on another of your devices.",
    onElsewhereNamed: "Now hosting on {{device}}.",
    // A signed-in guest's seat on another of their devices, every page of this one in its place
    // (D867 §14), in a guest by link's words (D871 §10): moveHereExplain where the device is not
    // known, these where it is, and, its place moved from here, over.movedAway or movedAwayNamed.
    moveHereExplainNamed:
      "You're in this session on {{device}}. Move your place here? It ends there, and you keep your name.",
    movedAwayNamed: "Your place in this session moved to {{device}}, so it ended here.",
    // Asked where moving the place here ends casts (D867 §7, casts-ending.ts).
    moveHereQuestion: "Move your place here?",
    // Makes this device the host's of the session hosted on another of theirs (D740 §4).
    hostHere: "Host from here",
    // The session moved away from this device, taken back asking nothing (D867 §13).
    takeBack: "Take back",
    // Asked at a Watch Together press on a device the person's session is not on (D867 §14).
    sessionOn: "You have a session on {{device}}.",
    sessionOnUnnamed: "You have a session on another of your devices.",
    hostHereMoves: "Host from here moves it to this device.",
    // The seat's Use it here, where taking the seat ends casts (D867 §7, §14, casts-ending.ts).
    hostHereQuestion: "Host from here?",
    hostHereConsequence: "Some casts from {{device}} can't follow the session here, and end.",
    hostHereConsequenceUnnamed:
      "Some casts from your other device can't follow the session here, and end.",
    // The decline, which leaves the session where it is and this device with none (D867 §14).
    notNow: "Not now",
    // The one cast a move ends (D867 §14): a device sends at most one (D337 §6).
    castEnds: "Casting to {{receiver}} ends.",
    // An AirPlay cast is the browser's own, which the server cannot see (D867 §7, §14).
    airPlayEnds: "If it casts by AirPlay there, that cast ends.",
    // After Take back, the AirPlay cast the move away ended, cast again by one press (D867 §14).
    airPlayAgain: "Cast to AirPlay again",
    googleCastAgain: "Cast to {{receiver}} again",
    nothingPlays: "Nothing is playing",
    backToTheFilm: "Back to the film",
    makeLinkHeading: "Invite someone",
    // The invite's dialog (D740's slice 5): who the link is for; a link gives no control (D752 §7).
    inviteHeading: "Invite someone to watch with you",
    whoFor: "Who is it for?",
    // The field's name inside a sentence, as "Enter who it is for".
    whoForName: "who it is for",
    noteHint: "Only you see this. It names their link, so you can tell links apart.",
    // Said where no session is on yet, and making the link starts it.
    startsTheSession:
      "Your session starts when you make the link. Cancel leaves Watch together off.",
    makeLink: "Make link",
    issued: "The link for {{note}}",
    qrLabel: "QR code for {{note}}'s link",
    scanOrSend: "Scan the code with their phone, or send them the link any way you like.",
    // On a phone, beside them: the code shown to them, or the link sent (D740's slice 5).
    scanOrSendPhone: "Let them scan the code, or send them the link.",
    copyLink: "Copy link",
    copyRefused: "This browser would not copy it; select the link below instead.",
    share: "Share…",
    showTheLink: "Show the link",
    // A link admits its person as often as it is opened, until the session ends (D867 §4).
    worksUntilEnd:
      "It brings {{note}} in, on whichever device they open it, until the session ends.",
    inviteAnother: "Invite someone else",
    people: "People",
    nobody: "No one is invited yet.",
    member: "{{name}} ({{note}})",
    eject: "Remove",
    ejectQuestion: "Remove {{name}} from the session?",
    ejectConsequence: "{{name}} leaves the session and can't come back by their link.",
    ejectConfirm: "Remove them",
    showLink: "Show invite link",
    waitingLink: "A link for {{note}}, not used yet",
    withdraw: "Withdraw",
    withdrawQuestion: "Withdraw this link?",
    withdrawConsequence: "No one can join by this link.",
    withdrawConfirm: "Withdraw it",
    // A person's status, in their row and wherever they are listed (person-status.ts, D867 §1):
    // "Away" is no longer said.
    status: {
      // Connected, with no player of theirs saying anything: nothing plays, or a voice alone.
      here: "Here",
      watching: "Watching",
      paused: "Paused",
      loading: "Loading",
      catchingUp: "Catching up",
      // The last device of their own went without their leaving, in whole minutes since.
      lost: "Connection lost · {{minutes}} min",
    },
    // The session's panel (session-panel.tsx, D740's slice 6).
    panel: {
      yourSound: "Your sound",
      you: "You",
      host: "Host",
      // How long ago its link was made, in whole minutes.
      notHereYetJustMade: "Not here yet · link made just now",
      notHereYetMade: "Not here yet · link made {{minutes}} min ago",
      // A guest's one switch on the host's row of them: every right, off at every join (R24, D752 §7).
      canControl: "Can control",
      // Told a guest as the host gives them control.
      canNowControl: "You can now control playback",
      options: "Options for {{name}}",
      // A guest's word of whose session it is.
      guestLead: "{{host}}'s session. They choose what plays.",
      // What a guest's own row says they may do, by their link's rights.
      youMay: {
        both: "Can play, pause and move the position for everyone",
        playPause: "Can play and pause for everyone",
        seek: "Can move the position for everyone",
        none: "Watches only",
      },
    },
    end: "End session for everyone",
    endQuestion: "End the session for everyone?",
    endConsequence: "Everyone's screen goes black and their links stop working.",
    endConfirm: "End it",
  },
} as const;
