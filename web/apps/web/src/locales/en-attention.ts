// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's words for what needs an admin, by the page it belongs to (D538 §12): each
 * item's line, as the Overview page, a page's Needs you and the menu's marks say it
 * (attention-lines.ts), kept apart so the catalogue fits in one read (en.ts). The catalogue has no
 * plural forms: a count's line has its own words for one.
 */
export const enAttention = {
  attention: {
    job: "What needs you, and where to fix it.",
    goTo: "Go to {{page}}",
    needsAttention: "{{name}}, needs attention",
    elsewhere: "{{count}} more things need you elsewhere",
    elsewhereOne: "1 more thing needs you elsewhere",
    folderOffline: "{{libraryName}}: the folder {{folder}} on {{nodeName}} is offline.",
    diskOffline: "{{libraryName}}: a disk in the folder {{folder}} is missing.",
    folderWaiting:
      "{{libraryName}}: the scan of {{folder}} waits for you before removing {{count}} files.",
    folderWaitingOne:
      "{{libraryName}}: the scan of {{folder}} waits for you before removing 1 file.",
    unread: "{{libraryName}}: {{count}} files or folders could not be read.",
    unreadOne: "{{libraryName}}: 1 file or folder could not be read.",
    rescanGaveUp:
      "{{libraryName}}: its rescan gave up, because the library changed every time it was read.",
    needsMatch: "{{count}} films and series need you to choose their match.",
    needsMatchOne: "1 film or series needs you to choose its match.",
    seriesReadWrongly: "{{count}} series may have had their file names read wrongly.",
    seriesReadWronglyOne: "1 series may have had its file names read wrongly.",
    filmsWithoutSound: "{{count}} films have no sound track, so they play in silence.",
    filmsWithoutSoundOne: "1 film has no sound track, so it plays in silence.",
    finding: "{{check}}: {{action}}",
    findingUnsaid: "{{check}}",
    workFailing: "{{count}} jobs failed in the last {{hours}} hours.",
    workFailingOne: "1 job failed in the last {{hours}} hours.",
    destinationDown: "{{name}} is not answering.",
    diskFull: "{{nodeName}}'s disk is too full to prepare videos: {{room}}.",
    diskFullFloor: "it has {{free}} GiB free and keeps at least {{floor}} GiB free",
    diskFullPercent: "it is {{percent}}% full, its limit {{limit}}%",
    diskFullUnsaid: "it has not said how full it is",
    certificateMissing: "The certificate for {{name}} has not been obtained.",
    unknownFailures:
      "{{count}} kinds of work failed in a way the server doesn't know how to handle.",
    unknownFailuresOne: "1 kind of work failed in a way the server doesn't know how to handle.",
    failedFiles: "{{count}} files failed since you last looked.",
    failedFilesOne: "1 file failed since you last looked.",
    problemReportNew: "{{count}} new problem reports.",
    problemReportNewOne: "1 new problem report.",
    machineLocked: "{{nodeName}} is locked: it will not run until its confinement is fixed.",
    machineOutdated: "{{nodeName}} runs an older build than the server.",
    machineSilent: "{{nodeName}} has not answered since {{since}}.",
    workStuck: "{{count}} runs on {{nodeName}} are stuck on a disk that does not answer.",
    workStuckOne: "1 run on {{nodeName}} is stuck on a disk that does not answer.",
    tooSlowToConvert:
      "{{nodeName}} is too slow to convert films, so it only plays what needs no converting.",
    wrongLinks: "{{count}} wrong link secrets came in the last hour. Someone may be guessing.",
    wrongLinksOne: "1 wrong link secret came in the last hour. Someone may be guessing.",
    keyRefused: "{{name}} refused its key or login.",
    keyMissing: "{{name}} has no key or login set, so the server can't use it.",
    secretNeedsReentry: "{{name}} must be entered again.",
    updateAvailable: "{{version}} is available.",
    updateWaitsOnDiscovery: "{{version}} is out, and waits until the discovery server is updated.",
    securityFix: "Your version lacks a security fix, in {{version}}.",
    releaseWithdrawn: "Your version, {{version}}, was withdrawn.",
    updateCheckFailed: "The last check for updates failed.",
    composePinned: "Your compose file pins version {{version}}, so it does not update.",
    composeNewer: "A newer compose file is available.",
    backupOld: "The newest backup was made {{since}}. Backups may have stopped.",
    backupCopyFailed:
      "The last backup's copy could not be written to the backups folder. The backup itself was made.",
    stoodAside:
      "Another copy of this server serves. This one stopped asking and serves only at home. Asking again takes over only once the other copy has stopped.",
    copyRefused:
      "A copy of this server tried to start from {{name}} at {{since}}, and was refused.",
    rekeyEquivocated:
      "This server's key was changed twice from the same old key. One of the changes was not made here: the old key may have been copied.",
    addressesExpired: "This server's addresses from away expired at {{since}}.",
    removed: "Another server was linked in this one's place at {{since}}.",
    deadEnds: "{{count}} devices could not reach this server in the last week.",
    deadEndsOne: "1 device could not reach this server in the last week.",
    protocolEnding: "The discovery stops answering this version of the server on {{until}}.",
    homePortExposed:
      "Your router forwards the internet to this server's home port, so no device counts as at home.",
    scansLimited:
      "A program at {{name}} asked for more scans than the server takes, last at {{since}}. The server ignored those requests.",
    scansUnmatched:
      "A program at {{name}} asked to scan folders that are in no library, 3 times in a row. Check that it names the folders as the server's machine sees them.",
    traktNotAnswering:
      "Trakt has not answered since {{since}}. What people finish watching is sent to it once it does.",
    traktAppRefused:
      "Trakt refuses this server's app, so no one can link to Trakt or sync with it until an update of Orpheum carries a new one. Nothing here is lost.",
    traktClockApart:
      "This server's clock is about {{minutes}} minutes off Trakt's. A play sent to Trakt late carries this server's time, so set its clock right.",
  },
};
