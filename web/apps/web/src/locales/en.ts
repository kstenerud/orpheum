// SPDX-License-Identifier: MPL-2.0

import { enDiscovery } from "./en-discovery.ts";
import { enStatus } from "./en-status.ts";
import { enTogether } from "./en-together.ts";
import { enTrakt } from "./en-trakt.ts";
import { enWarning } from "./en-warning.ts";
import { enWatched } from "./en-watched.ts";
import { enOrderings } from "./en-orderings.ts";
import { enNavigation } from "./en-navigation.ts";
import { enUpdate } from "./en-update.ts";
import { enFind } from "./en-find.ts";
import { enAttention } from "./en-attention.ts";

/** The words that are this module's own, the rest coming from the modules it spreads in. */
const enOwn = {
  waits: {
    underAMinute: "less than a minute",
    aMinute: "about a minute",
    minutes: "about {{count}} minutes",
    hours: "about {{count}} hours",
  },
  nav: {
    administerFromHome:
      "You administer this server from home, on its own page or the discovery's page at home.",
    administerFromHomeAt: "You administer this server from home, at",
    identify: "Needs a match",
    libraries: "Libraries",
    settings: "Settings",
    jobs: "Activity",
    failedFiles: "Files with problems",
    system: "This machine",
    network: "Network",
    update: "Updates and backups",
    updatePill: "Update",
    updateWaits: "{{name}}, an update is waiting",
    overview: "Overview",
    attentionCount: "{{count}} issues",
    attentionCountOne: "1 issue",
    users: "People",
    thisDevice: "This device",
    account: "Your account",
    devices: "Devices",
    logoToAbout: "About {{product}}",
    signOut: "Sign out",
    signOutAsked: "Sign out of this device?",
    signOutConsequence: "This device then asks who you are before it plays anything.",
    leaveAsked: "Leave Orpheum?",
    leaveConsequence: "The browser goes back to what it showed before Orpheum.",
    leave: "Leave",
    switchHousehold: "Switch household",
    atHousehold: "at {{household}}",
    admin: "Server",
    develop: "Development",
    uiGallery: "UI gallery",
    diagnostics: "Diagnostics",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    menuWithAttention: "{{does}}, {{attention}}",
    home: "Home",
    accountMenu: "Account",
    own: "You",
    signedInAs: "{{name}}",
    signedInAsOn: "{{name}} on {{device}}",
    realmTitle: "Signed in to the household {{realm}}",
    label: "Main",
    onlyInThisList: "Only in this list",
    moveByKeysHint: "Up and Down move it. OK drops it, Back puts it back.",
    libraryActions: "Move {{name}}",
    move: "Move",
    moveUp: "Move up",
    moveDown: "Move down",
    addToFavorites: "Add to favorites",
    removeFromFavorites: "Remove from favorites",
    orderNotKept: "The order was not kept. {{why}}",
    edit: "Edit",
    editLibraries: "Edit your libraries",
  },
  signIn: {
    heading: "Sign in",
    name: "Username",
    password: "Password",
    submit: "Sign in",
    wrongNameOrPassword: "The username or password is wrong.",
    wrongEmail:
      "The username or password is wrong. This server asks for the username its admin gave you, not an email address.",
    tooManyAttempts: "Too many failed sign-ins. Wait a few minutes and try again.",
    noAdminYet:
      "No one can sign in until the first admin is created with the setup code from the server's log.",
    useCode: "Get a code",
    leaving: "Signed out. Taking you to sign in…",
  },
  problem: {
    signedOut: {
      sessionEnded:
        "This device was signed out: it was removed from your devices, or signed out from another device. Sign in again, or get a code and enter it on another device where you are signed in.",
      sessionExpired: "You were signed out after a long time away. Sign in again.",
      noSession: "You are not signed in. Sign in to continue.",
      signOutUnheard:
        "You are signed out on this device, but the server could not be told, so its session may still work until it expires. To end it now, remove this device from Your account on another device.",
    },
    forbidden: "Only an administrator can do that.",
    notFound: "That is no longer here: it may have been removed. Go back and try again.",
    playbackGone:
      "The server restarted, or ended this playback, so it stopped. Reload the page to carry on from where you were.",
    invalidRequest: "The server could not accept that. Check what was entered and try again.",
    invalidFields:
      "The server did not accept what was entered in {{fields, list}}. Correct what is there and try again.",
    conflict: "That clashes with something that already exists.",
    stale: "Someone changed this meanwhile. Reload and try again.",
    versionMismatch:
      "This page and the server are different versions. Reload the page to get the server's own.",
    unknownKey:
      "This page sent the server something it does not understand. Reload the page to get the server's own.",
    castingHere:
      "That device is casting to this one, so this one cannot cast to it. Stop that cast on it first.",
    otherNetwork:
      "That device is on another network than this one now, so it can't be taken over from here.",
    linkUsed: "This link was already used to make an account. Sign in instead.",
    rateLimited: "Too many attempts. Wait a minute, then try again.",
    quotaExhausted: "Today's allowance for this is used up. Try again tomorrow.",
    providerError: "An outside service did not answer properly. Try again later.",
    nodeSilent:
      "The machine that holds this file is not answering. Check that it is on and connected.",
    fileUnavailable:
      "The file is not where it was. It may have been moved or its disk unplugged; scanning the library again finds it.",
    mediaUnreachable:
      "This cannot be played now: the machine, folder or mount that holds it is missing.",
    mediaReason: {
      nodeAway:
        "This cannot be played now: the server cannot reach {{node}}, the computer the film is on{{since}}. Check that it is on and connected.",
      rootMissing:
        "This cannot be played now: the folder {{path}} on {{node}} is missing{{since}}.",
      diskMissing:
        "This cannot be played now: what was mounted at {{path}} on {{node}} is missing{{since}}.",
      stillReading:
        "This is still being read: {{node}} is reading it now, and it plays as soon as that is done.",
    },
    mediaForViewer: {
      unavailable: "This cannot be played now.",
      stillReading: "This is still being read, and plays as soon as that is done.",
    },
    sinceWhen: ", since {{since}}",
    wait: {
      stillWaiting: "Still waiting for {{provider}}…",
      checking: "Checking whether {{provider}} answers now…",
      askedToWait: "{{provider}} asked us to wait. Trying again in {{seconds}} s…",
    },
    nextCheck: "; it will be checked again at {{at}}",
    preparing: "It is still being prepared. Wait a moment.",
    prepareFailed: "This could not be prepared for this device.",
    cannotConvert:
      "This file can't be converted for this device: it has no picture, or nothing to cut it into pieces by.",
    tooSlowToConvert:
      "This server can't convert this film fast enough to play it here. A device that plays the film as it is can.",
    noRoomToMake:
      "The server cannot make this quality as fast as it plays while it makes others for other viewers. Try again in a while.",
    diskFull: "The server's disk is too full to prepare this video. An admin has been told.",
    migrating: "The server is starting up, or updating. It will answer in a moment.",
    waitingForAStart: "The server is waiting to be started again to finish restoring a backup.",
    checkExpired: "The check of that backup has ended. Choose it again to check it afresh.",
    notABackup: "That file is not a backup of an Orpheum server.",
    newerOrpheum:
      "That backup was made by a newer Orpheum. Update this server first, then restore it.",
    tooOld: "That backup is older than any this Orpheum can restore.",
    unreadable: "That file could not be read. Choose another.",
    noRoom: "The server's disk has no room to restore that backup.",
    keysNotThisBackups:
      "The keys in that backup were sealed for another backup, so they cannot be restored with it.",
    inAnotherSession: "You are in another Watch Together session. Leave it to join this one.",
    placeElsewhere: "You are in this session on another device. Move your place here to join.",
    ownSession: "This is your own Watch Together session. You can host it from here instead.",
    browsingMasked:
      "You are a guest in a Watch Together session. The library opens again when you leave it.",
    setupRequired: "The server has not been set up yet.",
    internal:
      "Something went wrong on the server. Try again; if it keeps happening, the server's log says why.",
    unreachable: "The server could not be reached. Check the connection and try again.",
    notAnswering:
      "The server is not answering: it may be restarting, or the machine it runs on may be off.",
    askingAgain: "This page tries again by itself.",
    unknown:
      "Something went wrong that this app does not expect, which is likely a bug. Try again; the browser's console and the server's log say what happened.",
    providerReason: {
      noKey: "The outside service has no key set up. An admin can set it in Settings.",
      keyRefused: "The outside service refused its key. An admin can change it in Settings.",
      loginRefused:
        "The outside service refused the account's login. An admin can change it in Settings.",
      notConfigured: "This server does not use that outside service.",
      unavailable: "The outside service is not answering right now. Try again later.",
      unavailableSince: "The outside service has not been answering{{since}}{{next}}.",
      unreadable: "The outside service sent something that could not be read. Choose another.",
      notSupported: "The outside service doesn't support that yet.",
      refused: "The outside service refused it.",
      tooLarge: "It is too large for the outside service to take.",
    },
  },
  codeSignIn: {
    heading: "Sign in with a code",
    explain:
      "On a phone or computer where you are signed in, open Devices and enter this code under Activate a device.",
    code: "Code",
    checkCode: "Check code",
    checkExplain:
      "Your other device now shows a check code too. If it is this same code, say so there.",
    renewed: "The last code ended, so here is a new one.",
    signingIn: "Signed in.",
    back: "Sign in with a username and password instead",
  },
  register: {
    heading: "Choose your password",
    resetHeading: "Choose your new password",
    explain: "This link is yours, and works once. Choose the password you will sign in with.",
    explainFor:
      "This link is {{name}}'s, and works once. Choose the password you will sign in with.",
    invitedHeading: "Make your account",
    invitedExplain:
      'This is your invitation link, which lets you make an account in the household "{{household}}". Keep that name: it\'s what you type to reach this server when you sign in.',
    invitedExplainUnnamed:
      "This is your invitation link, which lets you make an account in this household.",
    invitedNoBookmark:
      "Please don't bookmark this page. Once you've created your account and see the main page, you can bookmark safely.",
    name: "Your name",
    nameHint: "Letters, digits, - _ and . only. It's what you type to sign in.",
    nameTaken: "Someone already has that name. Choose another.",
    password: "Password",
    submit: "Set password and sign in",
    noLink: "This address has no registration link in it. Open the link you were given.",
    usedHeading: "You've already registered",
    used: "<signIn>Sign in</signIn>. If you bookmarked this page, bookmark the <signInPage>sign-in page</signInPage> instead.",
  },
  screenNotLoaded: {
    said: "This page could not load.",
    noWorker:
      "No service worker answers this page, and only it brings the server's pages here. Chrome's developer tools may be set to bypass the service worker: untick “Bypass for network” under Application → Service workers, then reload.",
    reload: "Reload",
  },
  clientNotStarted: {
    said: "This page could not start.",
    releasesDiffer:
      "This server and the site that opened it are of different releases. Ask the person who runs your server to update it.",
    recover: "How to fix this",
    next: "Reload to try again. If this comes back, copy what happened and send it to the person who runs your server.",
  },
  whatHappened: {
    copy: "Copy what happened",
    copied: "Copied. Send it to whoever runs your server.",
    refused: "This browser wouldn't copy it: select the text below instead.",
    show: "What happened",
  },
  homeAddress: {
    text: "At home, this server is at",
    qr: "The server's home address, as a QR code",
  },
  account: {
    heading: "Your account",
    yourLinkQr: "Your link, as a QR code",
    deviceName: "The device's name",
    changePassword: "Change password",
    currentPassword: "Current password",
    newPassword: "New password",
    passwordChanged: "Your password is changed. Your other devices stay signed in.",
    wrongPassword: "That is not your current password. Check it and try again.",
    changePasswordOpen: "Change your password",
    notOnThisDevice:
      "This device was activated by a code, so it can watch and host but not change your password, remove devices or activate others. Do that on a device you signed in to with your password.",
  },
  debugTools: {
    heading: "Debug tools",
    show: "Show debug tools on this device",
    hint: "Puts the readouts and controls for testing in a Debug drawer, opened from the window's corner. Only on this device, and only for an admin.",
    drawer: "Debug",
    castLog: "Show cast log on a Chromecast cast to from here",
    linkCap: "Cap this tab's download rate",
    linkCapOff: "No cap",
    linkCapRate: "{{rate}} Mb/s",
    drop: "Drop the connection for {{seconds}} s",
    dropped: "Connection dropped for testing: back in {{seconds}} s",
    throttled: "For testers: throttled to {{rate}} Mb/s.",
    keysHeard: "Keys heard",
    hasTheKeys: "This page has the keys.",
    lacksTheKeys: "This page does not have the keys: the browser keeps them.",
    noKeysHeard: "No key heard since this page opened.",
    keyHeard: "{{key}} ({{code}}, {{keyCode}}): {{outcome}}; focus {{before}} → {{after}}",
    keyOutcome: {
      acted: "the app acted",
      browsers: "left to the browser",
      stopped: "stopped on its way",
    },
    controllersSeen: "Controllers seen",
    noControllerSeen: "No controller seen since this page opened.",
    controllerSeen:
      "Controller {{index}}: {{id}}; mapping {{mapping}}; {{axes}} axes; holding {{held}}",
    noMapping: "none",
    holdsNothing: "nothing",
    padButton: "Controller {{index}}: button {{button}}",
    padStick: "Controller {{index}}: stick {{direction}}",
    padAxis: "Controller {{index}}: axis {{axis}} at {{value}}",
  },
  activate: {
    heading: "Activate a device",
    explain:
      "On the device you want to sign in, a television say, open {{origin}} and choose Get a code. Enter the code it shows here.",
    code: "Code",
    codeHint: "The code on the other screen.",
    deviceName: "Name",
    deviceNameHint: "For example, Living room TV.",
    submit: "Activate",
    noSuchCode:
      "No device is showing that code. Check it, or choose Get a code on the device again: a code lasts ten minutes.",
    tooManyCodes: "Too many codes that did not work. Wait a few minutes and try again.",
    entryWarning:
      "Only enter a code shown on a screen in front of you. A code someone sent you, in a message or on a call, lets their device into your account.",
    checkExplain: "{{device}} now shows a check code. This is the one it should show:",
    asked: "It says it is {{platform}}, and asked for its code {{age}}.",
    justNow: "just now",
    secondsAgo: "{{count}} s ago",
    minutesAgo: "{{count}} min ago",
    askedLongAgo:
      "That was a while ago. Unless you asked for this code on the device in front of you a while ago yourself, say they don't match.",
    checkCode: "Check code",
    warningHeading: "Look at the device's screen yourself.",
    warning:
      "Only say they match if you see this same code on the device's own screen, in front of you. Never go on what someone tells you, on a call or in a message: a code someone else gives you lets their device into your account.",
    match: "Yes, they match",
    noMatch: "They don't match",
    activated: "{{device}} is activated and signed in.",
    notActivated: "Nothing was activated.",
    scannedQuestion:
      "{{device}} asked for a code. Claim it to sign it in as you, or cast to it to sign it in for one cast only, until the cast ends.",
    scannedWarning:
      "Only claim or cast to a device you can see in front of you, whose QR code you scanned yourself. A QR code someone sent you lets their device into your account.",
    scannedClaim: "Claim this device",
    scannedCast: "Cast to this device",
    scannedCancel: "Cancel",
    casting: "Starting the cast on {{device}}…",
    waitingAsGuest: "Signed in for one cast. Waiting for the cast from your phone…",
    notCast:
      "{{device}} did not open in time to take the cast. Choose Get a code on it again, and scan the new code.",
  },
  share: {
    link: "It works once, until {{expires}}.",
    copy: "Copy",
    copied: "Copied.",
    copyRefused: "This browser would not copy it; select the link above instead.",
  },
  about: {
    heading: "About",
    tmdbHeading: "Film and series information",
    tmdbLogo: "The Movie Database (TMDB)",
    tmdbNotice: "This product uses the TMDB API but is not endorsed or certified by TMDB.",
    thanksHeading: "Built on",
    thanksIntro: "{{product}} stands on the work of these projects, with thanks.",
    privacy: "Privacy",
  },
  privacy: {
    heading: "Privacy",
    intro:
      "Orpheum is software you run on your own machine. The project does not run your server, and your server sends the project no account details, no list of what is in your library, and no record of what anyone watches. What it does send, and to whom, is below.",
    sendsHeading: "What a server sends, and to whom",
    sendsTmdb:
      "To find posters and descriptions, your server asks The Movie Database (TMDB) about the titles in your library. TMDB sees those requests; the project does not.",
    sendsOpenSubtitles:
      "Where an administrator has given it an OpenSubtitles login, your server asks OpenSubtitles for a subtitle when someone asks for one, by the title's ids and a fingerprint of the file. OpenSubtitles sees those requests; the project does not.",
    sendsCertificate:
      "Where your server has a name of its own on the internet, it asks Let's Encrypt for that name's HTTPS certificate, and Let's Encrypt sees the name.",
    sendsDiscovery:
      "To be reached from outside your home, your server registers with a discovery service, the project's or one you run yourself: its public key, the addresses it can be reached at, and the version it runs. The discovery service holds the account you make there, what your server registered, and the sign-in records needed to keep the account safe. The pages it serves report their own errors to it while no one is signed in, without the visitor's address. It never sees your library or what you watch.",
    sendsRelay:
      "A relay, where one is used, carries encrypted traffic between your devices and your server. It cannot read it.",
    traktHeading: "Trakt",
    traktOff:
      "Trakt is off unless a person links their own Trakt account in their settings. Nobody can link it for them.",
    traktSends:
      "Once linked, your server sends Trakt every film and episode that person finishes playing, as they play and when they finish, and every one they mark watched or unwatched by hand; marking one unwatched removes its plays from their Trakt history. What they watched before linking is sent only if they choose to send it. Your server reads from Trakt what that person has watched elsewhere and where they stopped partway. It goes directly from your server to Trakt; the project never sees it.",
    traktToken:
      "The person's Trakt token is stored encrypted on your server and nowhere else. Unlinking deletes it, what was read from Trakt and what was not yet sent, and revokes the token at Trakt. What that person watched here stays on your server, each viewing that was sent with the time Trakt holds for it, so that linking again sends none of them twice. Nothing at Trakt is removed.",
    traktKept:
      "This is done so that what a person has watched, and where they stopped, is the same here and at Trakt, and for nothing else. What was read from Trakt is kept on your server until that person unlinks or their account on this server is removed; either deletes it. The project holds none of it, so there is nothing to ask the project to delete.",
    traktAdmin: "An administrator can turn Trakt off for the whole server.",
    traktPolicy: "Trakt's own privacy policy covers what Trakt does with what it receives.",
    questionsHeading: "Questions",
    questions: "Questions go to <issues>the project's issue tracker</issues>.",
  },
  home: {
    heading: "Home",
    newestFilms: "New films",
    newestSeries: "New series",
    noLibrariesAdmin: "Home fills once this server has a library of your films or series.",
    makeLibrary: "Make a library",
  },
  fileBrowser: {
    opened: "{{folder}}, {{count}} items",
    videos: "{{count}} videos",
    notMatched: "Not matched",
    watched: "Watched",
    allWatched: "All watched",
    percentWatched: "{{percent}}% watched",
    more: "More for {{name}}",
    noVideos: "No videos in {{folder}}",
    cantRead: "Orpheum can't read {{folder}}",
    playFromStart: "Play from the start",
    titlePage: "Open its title page",
    showInFiles: "Show in Files",
  },
  browse: {
    libraries: "Libraries",
    sort: "Sort",
    fieldName: "Name",
    fieldFileName: "File name",
    fieldAdded: "Added",
    fieldRecorded: "Recorded",
    fieldReleased: "Released",
    byNameAToZ: "Name, A–Z",
    byNameZToA: "Name, Z–A",
    byFileNameAToZ: "File name, A–Z",
    byFileNameZToA: "File name, Z–A",
    byAddedNewest: "Newest added",
    byAddedOldest: "Oldest added",
    byRecordedNewest: "Newest recorded",
    byRecordedOldest: "Oldest recorded",
    byReleasedNewest: "Newest released",
    byReleasedOldest: "Oldest released",
    alphabet: "Jump to a letter",
    empty: "Nothing here yet. Once a library is scanned, what it holds shows here.",
    noLibrariesAtAll: "No libraries have been made yet. Ask whoever runs this server to make one.",
    noLibraryGiven:
      "You have not been given any library yet, so there is nothing to watch. Ask whoever runs this server to share one with you.",
    year: "{{year}}",
    library: "Library",
    view: "View",
    viewAll: "All",
    viewFolders: "Folders",
  },
  problemReport: {
    open: "Report a problem",
    heading: "Report a problem",
    what: "Say what went wrong and what you were doing. It goes to this household's admin, with what this device says of itself and the server's recent log.",
    words: "What went wrong",
    send: "Send",
    cancel: "Cancel",
    missing: "Say what went wrong",
  },
  filingReport: {
    write: "Report this",
    savedAt:
      "Saved on the server as {{path}}. Edit anything you would rather not post, then post it as an issue.",
    text: "The report, in Markdown",
    copy: "Copy",
    copied: "Copied.",
    count: "Reports of what was filed wrongly: {{count}}",
    what: "Each is a Markdown file on the server, written when an admin asked on a film's or series' page. Nothing is sent unless you send it: read one, then post it as an issue or send it to the developer. Delete it once it is dealt with.",
    delete: "Delete",
    deleteFor: "Delete the report {{name}}",
    deleteQuestion: "Delete this report?",
    deleteConsequence:
      "Its file goes from the server's disk. What it says of the files is not changed.",
    deleteConfirm: "Delete the report",
    tooLarge: "The report is too large to show. It's on the core's filesystem at {{path}}",
  },
  /** Sending a filing or problem report to the project (report-send.tsx, D920). */
  reportSend: {
    open: "Send to the developer",
    openFor: "Send the report {{name}} to the developer",
    heading: "Send to the developer",
    reading: "Getting the report ready…",
    what: "This is exactly what will be sent to {{to}}. People's names, email addresses and public IP addresses are replaced with tags. Everything else is sent as it is.",
    text: "The report as it will be sent, in Markdown",
    send: "Send",
    question: "Send this report to the developer?",
    consequence: "It goes to {{to}} exactly as shown. A report that is sent cannot be taken back.",
    confirm: "Send it",
    provider: "Orpheum's developer",
    sentAs: "Sent. The developer has it as report {{id}}.",
    changed:
      "The report changed since it was shown. Close this and open it again to see what will be sent.",
    providerReason: {
      unknown: "The developer's server did not take the report. Try again later.",
    },
  },
  title: {
    runtime: "{{minutes}} min",
    season: "Season {{season}}",
    seasons: "Seasons",
    seasonEpisodeCount: "episodes: {{count}}",
    genresBetween: ", ",
    version: "Version {{index}}",
    fileInformation: "File information",
    extras: "Extras",
    unidentified: "Not identified yet",
    rescanning: "Rescanning…",
    watchedTimes: "Watched {{count}} times",
    identifiedIncorrectly: "Identified incorrectly",
    identifiedFile: "File: {{name}}",
    identifiedFolder: "Folder: {{name}}",
    identifiedCorrectly: "Identified correctly",
    identifiedCorrectlyExplain:
      "It was identified automatically, as the likeliest. Confirm it is right, and it stays so: no longer marked, and no later scan changes it.",
    confirmMatch: "Confirm",
    streamVideo: "Video: {{codec}}",
    streamAudio: "Sound: {{codec}} {{language}} {{channels}}",
    streamSubtitle: "Subtitles: {{codec}} {{language}}",
    channels: "{{count}} channels",
    episodeLabel: "{{number}}. {{name}}",
    notOnDisk: "not on disk",
    unavailableNow: "Cannot be played now",
    retireFile: "This file is gone for good…",
    retireFileQuestion: "Retire this file?",
    retireFileConsequence:
      "It leaves the library; what was watched is kept, and if it comes back it is found again.",
    retireFileConfirm: "Retire the file",
    specials: "Specials",
    play: "Play",
    previous: "Previous episode",
    next: "Next episode",
    chooseVersion: "Versions",
    playVersion: "Play version {{index}}",
    versionCount: "{{count}} to play",
    factSound: "{{codec}} · {{channels}}",
    synopsisMore: "More",
    synopsisLess: "Less",
    episodeCode: "S{{season}}E{{number}}",
    playEpisode: "Play {{episode}}",
    nextUpUnavailable: "{{episode}}: {{why}}",
  },
  nodes: {
    confined:
      "{{node}}: FFmpeg runs in its sandbox, so a hostile media file can reach only the file being read.",
    unconfined:
      "{{node}}: FFmpeg runs without part of its sandbox, so a hostile media file could reach more of this machine than it should.",
    olderKernel:
      "{{node}}: FFmpeg runs without part of its sandbox, which this machine's kernel does not offer. Films play as they would with it; a newer kernel adds it.",
    needsKernel: {
      landlock: "Landlock (which files FFmpeg may open) needs Linux 5.13 or newer.",
      seccomp:
        "seccomp (which system calls FFmpeg may make) needs a kernel built with seccomp filtering.",
    },
    mechanism: {
      landlock: "Landlock (which files FFmpeg may open)",
      seccomp: "seccomp (which system calls FFmpeg may make)",
    },
    cause: {
      disabledAtBoot:
        "{{mechanism}} is in the kernel but not switched on at boot. Add landlock to the lsm= setting on the kernel command line, then restart the machine.",
      kernelWithout:
        "{{mechanism}} is not in this machine's kernel. A newer kernel has it (5.13 or later for Landlock).",
      blockedByRuntime:
        "The container this runs in blocks {{mechanism}}. Update the container software, or allow it in the container's settings.",
      notLinux: "{{mechanism}} exists only on Linux, and this machine runs another system.",
      architectureUnwritten:
        "{{mechanism}} is not yet written for this machine's kind of processor; it is for x86-64 and ARM64.",
      unexplained:
        "{{mechanism}} is not working here, for a reason the machine could not name. The server's log has its exact answer.",
    },
  },
  posterCard: {
    holdForMore: "Hold OK for more",
  },
  continueWatching: {
    heading: "Continue watching",
    episode: "{{seriesName}} · S{{seasonNumber}}E{{episodeNumber}} · {{episodeName}}",
    episodeInOrdering: "{{seriesName}} · {{place}} · {{episodeName}}",
    watched: "{{percent}}% watched",
  },
  nextUp: {
    heading: "Next up",
  },
  extraType: {
    trailer: "Trailer",
    teaser: "Teaser",
    featurette: "Featurette",
    behindTheScenes: "Behind the scenes",
    deletedScene: "Deleted scene",
    interview: "Interview",
    scene: "Scene",
    short: "Short",
    clip: "Clip",
    unknown: "Extra",
  },
  search: {
    none: "Nothing matches “{{query}}”.",
  },

  files: {
    heading: "What the scanner saw",
    all: "Everything",
    group: "{{filing}} · {{reason}} ({{count}})",
    noReason: "no reason given",
    errorDetail: "Details: {{text}} (owner {{owner}}, group {{group}}, mode {{mode}})",
  },
  filing: {
    listed: "Listed",
    extra: "Extra",
    attached: "Beside a video",
    skipped: "Skipped",
    errored: "Could not be read",
    unidentified: "Not identified",
  },
  identify: {
    heading: "Needs a match",
    ambiguous: "Several matches ({{count}})",
    unidentified: "No match ({{count}})",
    none: "Nothing is waiting.",
    choose: "Choose its match",
    candidates: "Possible matches",
    pick: "This one",
    candidate: "{{name}} ({{year}})",
    originalName: "Originally “{{name}}”",
    refresh: "Look again",
    noneFound: "The search found nothing.",
    notListed: "Not here? Search for another name, or paste its page at TMDB or IMDb.",
    searchName: "Name",
    searchYear: "Year",
    searchYearHint: "When it came out, for example 1999.",
    yearNotOne: "Enter the year as four digits, such as 1999",
    search: "Search",
    enterManually: "Enter manually",
    link: "TMDB or IMDb page",
    linkHint: "Its address, https://www.themoviedb.org/… or https://www.imdb.com/title/tt…",
    useLink: "Use this match",
    linkRefused:
      "That is not a TMDB or IMDb page or id of this kind of work, or TMDB has no such work. Check what was pasted and try again.",
    refreshed: "It will be looked up again shortly.",
    refreshedWaiting:
      "It will be looked up again once {{name}} answers: it has not been answering since {{since}}.",
    providerReason: {
      noKey: "No TMDB key is set up. An admin can set it in Settings.",
      keyRefused: "TMDB refused its key. An admin can change it in Settings.",
      unavailable: "TMDB is not answering right now. Try again later.",
      unavailableSince: "TMDB has not been answering{{since}}{{next}}.",
      unknown: "TMDB could not be reached.",
    },
  },
  settings: {
    heading: "Settings",
    secretSet: "Set, ending in {{lastChars}}",
    secretSetNoLastChars: "Set",
    secretUnset: "Not set",
    secretReentry: "Must be entered again: this server no longer has the key it was sealed with.",
    removeKey: "Remove…",
    removeQuestion: "Remove the {{key}}?",
    removeConsequence: "The server can't use it until it is entered again.",
    removeConfirm: "Remove it",
    job: "How the server behaves.",
    household: "Household",
    sessionIdleExpiryDays: "A sign-in lapses unused after (days)",
    services: "Services",
    servicesJob:
      "The outside services the server reaches, and the keys and passwords it reaches them with. A key is never shown again once saved.",
    tmdb: "TMDB",
    opensubtitles: "OpenSubtitles",
    dns: "Your DNS provider",
    trakt: "Trakt",
    ownServer: "Made by this server",
    madeByServer: "made by this server",
    tmdbOwnKey: "Without a key of yours, Orpheum's own is used.",
    credentials: {
      unknown: "Not tried yet.",
      accepted: "Its key or login works.",
      missing: "Needs a key or login.",
      refused: "It refused the key or login.",
    },
    quota: "{{remaining}} of {{allowed}} left today.",
    quotaResets: "More from {{at}}.",
    waitUntil: "It asked us to wait until {{at}}.",
    advancedLink: "Advanced settings",
    advancedHeading: "Advanced settings",
    advancedJob: "Every setting the server has, by its part.",
    wallQuestion: "Show advanced settings?",
    wallConsequence:
      "These are every setting the server has. A wrong value can stop films playing, or stop the server starting. The ones most people need are on Settings.",
    wallConfirm: "Show advanced settings",
    askEachTime: "Ask me each time",
    askEachTimeHere: "Ask before showing advanced settings in this browser",
    search: "Search settings",
    noneFound: "No setting matches.",
    onlySet: "Only those someone set, even to their default",
    newValue: "New value",
    onNetwork: "The home address and ports are set on Network",
    setOnNetwork: "{{label}}: set on Network",
    networkPage: "Network",
    about: "What {{key}} is for",
    configName: "Its name in the configuration:",
    defaultIs: "The default is {{start}}.",
    useDefault: "Use the default",
    useDefaultFor: "Use the default for {{label}}",
    resetQuestion: "Put {{label}} back to its default?",
    resetConsequence:
      "It goes from {{value}} to {{start}}, its default. Setting it again puts it back.",
    stepperField: "{{label}}, from {{min}} to {{max}}",
    stepperValue: "{{label}}: {{value}}",
    stepperLess: "{{label}}: one less",
    stepperMore: "{{label}}: one more",
    unanswered: "unanswered",
    unansweredLine: "Not answered yet.",
    on: "on",
    off: "off",
    nothing: "nothing",
  },
  shell: {
    notFound: "There is nothing at this address.",
    updateAfterFilm: "A new version of this app is ready: it loads as you leave the film.",
  },
  /** A cast taken on a page waiting for a press, and one that ended first (cast-start.tsx, live.tsx). */
  castStart: {
    television: "Press OK to start",
    touch: "Tap to start",
    pointer: "Click to start",
    stoppedBeforeTaken: "{{device}} stopped casting.",
    // A Chromecast picked in the browser's picker whose session could not start (D875 §14), told on
    // whatever page cast, so here and not in en-cast.ts.
    unreached: "Couldn't reach {{name}}.",
    unreachedChromecast: "Couldn't reach the Chromecast.",
  },
  notice: {
    ok: "OK",
    // Beside OK, where the notice offers a film again: a host's lost with a restart (D875 §15).
    play: "Play",
  },
  moreActions: {
    label: "More actions",
    close: "Close",
  },
  listBox: {
    submenu: {
      entry: "{{name}}: {{value}}",
      back: "Back to {{name}}",
    },
  },
  field: {
    optional: "(optional)",
    missing: "Enter {{label}}",
    showPassword: "Show password",
  },
  common: {
    loading: "Loading…",
    show: "Show",
    noPoster: "No poster",
    saved: "Saved",
  },
} as const;

/**
 * The English catalogue, bundled as the offline floor (D51). Other languages are served by the
 * server once translations exist. Keys name what the text is for, never what it says. The
 * gallery's, the settings pages', a credited person's page's, the devices pages', the player's and
 * the casting pages' words come with their screens' code (gallery-words.ts,
 * settings-words.ts, credits-words.ts, devices-words.ts, play-words.ts, cast-words.ts, now-playing-words.ts), not here. Its
 * type is its parts' together: their keys never overlap.
 */
export const en: typeof enTogether &
  typeof enTrakt &
  typeof enDiscovery &
  typeof enStatus &
  typeof enWarning &
  typeof enWatched &
  typeof enOrderings &
  typeof enNavigation &
  typeof enUpdate &
  typeof enFind &
  typeof enOwn = {
  ...enTogether,
  ...enTrakt,
  ...enDiscovery,
  ...enStatus,
  ...enWarning,
  ...enWatched,
  ...enOrderings,
  ...enNavigation,
  ...enUpdate,
  ...enFind,
  ...enAttention,
  ...enOwn,
};
