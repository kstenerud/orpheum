// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's Watch Together part: the viewer's page (together) and the host's
 * screen (watchTogether), kept apart so the catalogue fits in one read (en.ts).
 */
export const enTogether = {
  together: {
    // A person as every place in a session shows them (person-chip.tsx, together-state.ts's shownName).
    person: {
      // This tab's person, where another in the session has the same name (D740 §7).
      you: "{{name}} (you)",
      // Another person, where another in the session has the same name: by the device they joined
      // on, "Chrome on Android" (D742 §3).
      onDevice: "{{name}} ({{device}})",
    },
    joinHeading: "Watch together",
    joinExplain:
      "You were invited to watch together. Choose the name the others will see you by, then join.",
    joinAsExplain:
      "You were invited to watch together. You'll join as {{name}}, the name the others will see.",
    joinWaitingExplain: "You were invited to watch together.",
    noLink: "This address has no invitation in it. Open the link you were given.",
    checkingLink: "Checking your invitation…",
    // Asking the server for the person's sessions failed: asked again by its button.
    askAgain: "Try again",
    cannotFollow:
      "This browser cannot keep in step with the others. On an iPhone or iPad, update to iOS 17.1 or later, then open the link again.",
    name: "Your name",
    join: "Join",
    leaveOtherToJoin: "Leave {{host}}'s session to join this one?",
    leaveOwnToJoin: "Leave your own session to join this one? It ends for everyone in it.",
    leaveAndJoin: "Leave and join",
    stayInOther: "Don't join",
    // The heading over badLink, as a link opened can no longer be used (board 39).
    usedUpHeading: "This invite can't be used any more",
    badLink:
      "This link does not work: invitations are short-lived, and this one has expired, was used already or was withdrawn, or the session is over. Ask the person who sent it for a new one.",
    viewerHeading: "Watching together",
    stage: "The film",
    waitsForAFilm: "Waiting for the host to start a film.",
    invitedBy: "{{host}} invited you to watch together.",
    invitedBySomeone: "You were invited to watch together.",
    tapToContinue: "Tap to continue",
    volumeButtons: "Use your phone's volume buttons for the film.",
    leave: "Leave",
    connecting: "Connecting…",
    cannotKeepUp:
      "{{name}}'s connection carries about {{link}}, and even the lowest quality needs {{lowest}}: their film will keep pausing.",
    cannotKeepUpUnmeasured:
      "Even the lowest quality, {{lowest}}, is too much for {{name}}'s connection: their film will keep pausing.",
    reconnecting: "Connection lost. Reconnecting…",
    // Before who is here, each drawn by their chip and name (together-news.tsx).
    here: "Here:",
    // A member with no device on the session's page: wandered elsewhere in the app, or their page
    // closed or lost (D372 §9); the roster cannot tell which.
    away: "{{name}} (away)",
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
    hostPlaying: "Watch Together is on: this plays for everyone in your session.",
    cameIn: "{{name}} joined",
    wentOut: "{{name}} left",
    // Said to the guests as the host moves the session to another of their devices (D740 §4), the
    // film's place as it moved after the dot, where a film is on.
    hostMoved: "{{name}} moved to {{device}}",
    hostMovedAt: "{{name}} moved to {{device}} · {{position}}",
    hostMovedUnnamed: "{{name}} moved to another device",
    hostMovedUnnamedAt: "{{name}} moved to another device · {{position}}",
    // A connection one of a person's devices judges poor: its voice breaking up or its film stalling
    // (D740 §10).
    link: {
      // Under their name in the session's panel, after what more is said of them: "Here · Poor connection".
      poorDetail: "{{detail}} · Poor connection",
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
      connecting: "Voice: connecting…",
      alone: "Voice: no one else is here yet.",
      connectingTo: "Voice: connecting to {{names, list}}…",
      browserReason: "The browser said: {{reason}}",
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
      hostEnded: "The host ended the session. You can close this page.",
      idle: "The session was closed because nothing had happened in it for hours. You can close this page.",
      ejected: "The host removed you from the session. You can close this page.",
      movedAway:
        "You joined this session on another device, by a new link from the host, so it ended here. You can close this page.",
      left: "You left the session. You can close this page.",
      gone: "This session is over. You can close this page.",
      uploadFull: "The host's connection can't carry everyone right now.",
      // Refused for its protocol version where no reload mends it, and D586's message gave no
      // words of its own to say which side to update (D675 §10–11).
      versionMismatch:
        "This page and the server are different versions, and one of them needs updating. You can close this page.",
      // Its hello refused for a key: a bug, reported (D675 §10, §12).
      unknownKey:
        "Watch Together could not connect. This is a bug, and has been logged. You can close this page.",
      takenBack: "Control was taken back. You can close this page.",
      replaced: "Another device took over. You can close this page.",
      stopped: "Casting stopped. You can close this page.",
      receiverGone: "The device that played was gone too long. You can close this page.",
      joinAgain: "Join again",
    },
    // A guest's pop-up as their host ends the session (together-ended.tsx, the playback batch's
    // board 38); theFilm names a film whose title the guest cannot read, signed in to nothing.
    ended: {
      heading: "{{host}} ended the session",
      watchedUpTo: "You watched {{film}} together up to {{position}}.",
      theFilm: "the film",
      keepWatching: "Keep watching on your own",
      close: "Close",
    },
    // Said on the home page a signed-in guest is taken to as their session ends (notice.ts); sent
    // away for the host's connection (uploadFull), they stay on the session's page with Join again.
    overNotice: {
      hostEnded: "The host ended the Watch Together session.",
      idle: "The Watch Together session was closed because nothing had happened in it for hours.",
      ejected: "The host removed you from the Watch Together session.",
      movedAway: "You joined the Watch Together session on another device, so it ended here.",
      left: "You left the Watch Together session.",
      gone: "The Watch Together session is over.",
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
    explain:
      "Invite someone, and your session starts as you make their link. While it is on, what you play plays for them too.",
    cannotHost:
      "This browser cannot keep in step with a group, so it cannot host one. On an iPhone or iPad, update to iOS 17.1 or later.",
    mayNotHost: "Your role may not host Watch Together. An administrator can change that.",
    over: "That session is over.",
    // The session the person hosts on another of their devices (D442).
    onElsewhere: "Your session is on, on another of your devices.",
    onElsewhereNamed: "Now hosting on {{device}}.",
    // The session the person joined as a guest, their part in it on another of their devices (D555).
    joinedElsewhere: "You're watching together on another of your devices.",
    joinedElsewhereNamed: "You're watching together on {{device}}.",
    // Takes the person's part as a guest from their other device to this one (D555).
    moveHere: "Move it here",
    // Makes this device the host's of the session hosted on another of theirs (D740 §4).
    hostHere: "Host from here",
    nothingPlays: "Nothing is playing",
    backToTheFilm: "Back to the film",
    stopTheFilm: "Stop the film for everyone",
    castingTo: "Casting to {{name}}.",
    makeLinkHeading: "Invite someone",
    // The invite's dialog (D740's slice 5): who the link is for, and what they may do, folded.
    inviteHeading: "Invite someone to watch with you",
    filmVolume: "Film volume",
    whoFor: "Who is it for?",
    // The field's name inside a sentence, as "Enter who it is for".
    whoForName: "who it is for",
    noteHint: "Only you see this. It names their link, so you can tell links apart.",
    whatTheyCanDo: "What they can do: {{rights, list}}",
    canDo: {
      playPause: "play and pause",
      seek: "move the position",
      next: "put on the next or previous episode",
      none: "only watch",
    },
    // Said where no session is on yet, and making the link starts it.
    startsTheSession:
      "Your session starts when you make the link. Cancel leaves Watch together off.",
    mayPlayPause: "They may play and pause for everyone",
    maySeek: "They may move the position for everyone",
    mayNext: "They may put on the next or previous episode for everyone",
    rights: {
      both: "may play, pause and move the position",
      playPause: "may play and pause",
      seek: "may move the position",
      next: "may put on the next or previous episode",
      none: "watches only",
    },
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
    worksOnce: "It works once, for {{note}}.",
    worksOnceUntil: "It works once, for {{note}}, until {{time}}.",
    inviteAnother: "Invite someone else",
    people: "People",
    nobody: "No one is invited yet.",
    member: "{{name}} ({{note}})",
    eject: "Remove",
    ejectQuestion: "Remove {{name}} from the session?",
    ejectConsequence: "{{name}} leaves the session and can't come back by their link.",
    ejectConfirm: "Remove them",
    relink: "New link",
    relinkExplain:
      "{{name}} stays in until the new link is used. Whoever joins by it takes their place, and the devices they came in on are cut off.",
    showLink: "Show link",
    waitingLink: "A link for {{note}}, not used yet",
    withdraw: "Withdraw",
    withdrawQuestion: "Withdraw this link?",
    withdrawConsequence: "No one can join by this link.",
    withdrawConfirm: "Withdraw it",
    // The session's panel (session-panel.tsx, D740's slice 6).
    panel: {
      playsForEveryone: "Play, pause and moving happen for everyone.",
      slidersHint: "Each slider sets how loud that person is for you only.",
      yourSound: "Your sound",
      you: "You",
      host: "Host",
      here: "Here",
      hereTalking: "Here · talking",
      // A member with no device on the session's page (D372 §9).
      away: "Away",
      notHereYet: "Not here yet",
      // How long ago its link was made, in whole minutes.
      notHereYetJustMade: "Not here yet · link made just now",
      notHereYetMade: "Not here yet · link made {{minutes}} min ago",
      // Where they are, then what they may do: "Here · may play and pause".
      withRights: "{{presence}} · {{rights}}",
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
