// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's libraries part: the admin's libraries page, its roots, scans and watching,
 * and the new-library form (libraries), kept apart so the catalogue fits in one read (en.ts).
 */
export const enLibraries = {
  welcome: {
    librariesHeading: "Add your videos",
    librariesExplain:
      "Orpheum shows the videos in the folders you give it. Make a library of each folder below, or of a whole folder.",
    wholeFolderHeading: "Or make one library of a whole folder",
    skip: "Skip for now",
    discoveryHeading: "Watching away from home",
    discoveryExplain: "Connecting this server to a discovery gives your household:",
    discoveryAway: "watching away from home,",
    discoveryTv: "signing in a TV by a short code,",
    discoveryInvite: "the household's other people joining by a link you send them.",
    discoveryNotNeeded: "This server works fully at home without one.",
    accountAt:
      "Outside access takes an account at {{discovery}}, which is by invitation while Orpheum is in beta.",
    accountSomewhere:
      "Outside access takes an account at a discovery service, which is by invitation while Orpheum is in beta.",
    keepLocal: "Keep using Orpheum locally",
    connectOutside: "Connect to a discovery service for outside access",
    connectLater: "You can also do this later, from Server → Network.",
  },
  libraries: {
    offerHeading: "Your media folder holds these folders. Make a library of each?",
    offerMake: "Make a library of each ticked folder",
    offerKindOf: "What {{name}} holds",
    offerMade: "Made",
    offerRefused: "\u201c{{name}}\u201d was not made: {{problem}}",
    offerTwoKinds:
      "{{path}} holds both film and series folders. One library of the whole folder takes one kind, so make a library of each folder above instead.",
    heading: "Libraries",
    none: "No libraries yet.",
    toFix: "To fix",
    notFound: "There is no library at this address: it may have been deleted.",
    summaryMovies: "Films",
    summaryShows: "Series",
    summaryOther: "Other videos",
    summaryFolders: "Folders: {{count}}",
    summaryTitles: "Titles: {{count}}",
    summaryWatched: "watched for changes",
    summaryInterval: "checked every {{hours}} hours",
    summaryManual: "scanned when you ask",
    summaryScanning: "scanning now",
    foldersHeading: "Folders",
    scansHeading: "Scans",
    deleteHeading: "Deleting it",
    scan: "Scan now",
    scanAgainAfter: "Scan again when this one ends",
    scanListing: "Scanning… listing the folders.",
    scanReading: "Scanning… {{count}} files found, {{read}} of {{total}} new or changed read.",
    scanThenAgain: "It scans again when this one ends.",
    scanning: "Asked {{count}} roots to scan.",
    scanNotGiven: "{{count}} folders were not scanned: they are not available to the media node.",
    rescan: "Rescan",
    rescanHelp:
      "Reads every file again, changed on disk or not, throws out only what differs from what was kept, asks again for missing images, then matches each film and series again from its files. What a person chose, edited or watched is left alone.",
    rescanEverything: "Rescan everything",
    rescanStarted:
      "Rescanning: every file in it is read again, then each film and series in it is matched again.",
    rescanRunning: "A rescan of it is already running.",
    rescanEverythingStarted: "Rescanning {{count}} libraries.",
    rescanScanning: "Rescanning… scanning first.",
    rescanQuestion: "Do a rescan?",
    rescanAskLibrary: "This is an expensive operation that can take hours.",
    rescanAskItem: "This is an expensive operation.",
    rescanDiscard: "Discard cached data (more expensive)",
    rescanConfirm: "Start the rescan",
    rescanMatching: "Rescanning… {{matched}} of {{count}} films and series matched again.",
    files: "What the scanner saw",
    filing: "{{filing}}: {{count}}",
    outcomeComplete: "scanned",
    // A scan that could not read somewhere, held removals back or left files for later: a
    // follow-up reads the rest without anyone asking (D669 §4).
    outcomePartial: "partly scanned; the rest will be updated automatically in a later scan",
    outcomeUnreadable: "could not be read",
    outcomeWithheld: "removals wait for you",
    watching: "watched for changes",
    watchCauseNetworkFilesystem:
      "Not watched: it is on a network share or a shared drive, whose changes made elsewhere (another machine, or Windows on a WSL drive) this one never hears of.",
    watchCauseWatchLimit:
      "Not watched: it has more folders than this machine lets one user watch (fs.inotify.max_user_watches).",
    watchCauseUnavailable: "Not watched: this machine gave the node no watcher.",
    watchCauseUnreadable: "Not watched: a folder in it could not be read.",
    // The core's own causes, of a folder its node has said nothing of (D671 §11).
    watchCauseNodeNotConnected: "Not watched: {{node}} is not connected.",
    watchCauseNodeHasNotSaid:
      "Not watched yet: {{node}} has not said whether it can watch this folder.",
    watchFallback: "Its periodic scan finds what changes.",
    // What waits for the admin in a folder (D208 §3, D277, D832 §4–5).
    offline: "Offline since {{since}}.",
    offlineDisk: "What was mounted at {{path}} is missing since {{since}}.",
    offlineHelp: "Nothing of it is removed until it comes back or you say it is gone for good.",
    waitingExplain:
      "A scan found files gone and holds back removing them until you say they are: a disk that is not mounted looks the same. Everything else in the folder plays meanwhile. If the files should be there, put them back and scan again.",
    waitingRoot: "Its scan of {{since}} would remove {{count}} files, because {{reason}}.",
    waitingMore: "and {{count}} more",
    waitingRemove: "Remove these {{count}} files",
    waitingRemoveQuestion: "Remove these {{count}} files?",
    waitingRemoveConsequence: "They leave the library; a scan finds them again if they come back.",
    waitingRemoveConfirm: "Remove them",
    unread: "Could not be read",
    unreadWhy: "{{text}}. It belongs to user {{owner}} and group {{group}}, with mode {{mode}}.",
    unreadFix:
      "The node reads as user {{uid}} and group {{gid}}. On the machine that holds it, give it to that user (chown -R {{uid}}:{{gid}}) or let everyone read it (chmod -R a+rX), then scan the library again.",
    unreadDamaged:
      "The node could open it, but FFmpeg could not read what is in it: the file looks damaged, or is in a format FFmpeg cannot read. Replace it, or take it out of the folder, then scan the library again.",
    unreadOther:
      "Check that the disk or share it is on is connected and working, then scan the library again.",
    unreadFixUnknownNode:
      "Make it readable to the user the node runs as, which This machine shows once it connects, then scan the library again.",
    diskMissing: "Nothing is mounted any more at",
    diskGone: "What was mounted here is gone for good",
    diskGoneQuestion: "Is the disk gone for good?",
    diskGoneConsequence: "Every file that was under {{path}} leaves the library.",
    diskGoneConfirm: "Remove its files",
    folderMore: "More for {{place}}",
    retireRoot: "Remove this folder from the library…",
    retireRootHeading: "Remove this folder from the library?",
    retireRootConsequence:
      "What it holds leaves the library and it is never scanned again; what was watched is kept. If the folder only moved, say where it is now instead.",
    repoint: "This folder moved…",
    repointConsequence:
      "Its files move there with what was watched; the next scan reads each again to make sure it is the same.",
    repointWidenConsequence:
      "Its files stay where they are; the next scan reads the new folder and adds what else it holds.",
    repointMoves:
      "{{live}} files and folders move there, with the history of {{removed}} removed ones.",
    repointExample: "{{path}} becomes {{newPath}}",
    repointRootMoves: "{{library}}'s folder {{path}} becomes {{newPath}}",
    repointRetiredRootMoves:
      "{{library}}'s removed folder {{path}} becomes {{newPath}}, and stays removed",
    repointLibraryChange: "{{library}} lists {{gains}} more and {{loses}} fewer",
    repointCrossNode: "They move to another node, which reads each one again.",
    repointLookAlikes:
      "{{count}} more are in a folder spelled alike in another way, which is another folder; they stay.",
    repointRefused: "It cannot move:",
    repointRefusedNothingToMove: "nothing is known in this folder.",
    repointHereAgain: "It's here again, so there is nothing to move.",
    repointRefusedTargetNotReadable: "the new place cannot be read now.",
    repointRefusedTargetHoldsKnown:
      "files are already known at the new place, and a move never merges into them.",
    repointRefusedLibraryWouldNest:
      "a library would have one of its folders inside another of its own.",
    repointRefusedScanInProgress: "a scan of one of the folders is under way; try when it ends.",
    repointRefusedOther: "the server refused it.",
    repointConflicts: "Already known at the new place, {{count}} in all, among them:",
    repointQuestion: "Move this folder to {{place}}?",
    repointWidenQuestion: "Make {{place}} this library's folder?",
    repointConfirm: "Use the new place",
    repointLooksLike:
      "This looks like {{library}}. {{matched}} of the {{known}} names that were in {{folder}} are in here.",
    repointLooksLikePart:
      "This looks like part of {{library}}. {{matched}} of the {{known}} names that were in {{folder}} are in here. Use this folder now, then add the other one to {{library}}.",
    repointOriginalNote: "This is the original folder. Choosing this would have no effect.",
    repointParentNote:
      "This is a parent folder of {{folder}}. Choosing this would expand the library's reach.",
    repointProbablyNotNote:
      "This is probably not the right folder. {{matched}} of the {{known}} things that were in {{folder}} are available from here.",
    repointAboveNote:
      "The parent folder has {{matched}} of the {{known}} things that were in {{folder}}.",
    repointNamesThere: "{{matched}} of the {{known}} names that were in the folder are there.",
    repointNoNamesThere: "None of the {{known}} names that were in the folder are there.",
    repointed: "Now at the new place, with {{count}} files. A scan of it is under way.",
    retireRootConfirm: "Remove the folder",
    delete: "Delete the library…",
    deleteQuestion: "Delete this library?",
    deleteConsequence:
      "Its folders are never scanned again and its films and series leave its lists. Nothing is deleted: what was watched and learned is kept, and a library over the same folders finds them as they were.",
    deleteConfirm: "Delete it",
    createHeading: "Create a library",
    groupWhat: "The library",
    groupSource: "Its source",
    groupScanning: "Scanning",
    name: "Name",
    kind: "What it holds",
    kindMovies: "Films",
    kindShows: "Series",
    kindOther: "Other videos: home movies, concerts, lectures, clips",
    metadataSource: "Where information comes from",
    sourceNfoThenTmdb: "NFO files where there are any, and TMDB for the rest",
    sourceTmdb: "TMDB only; NFO files are ignored",
    sourceNfo: "NFO files only; nothing is fetched",
    sourceOther:
      "Other videos are never looked up online: each is named by its file, or an NFO file beside it, and dated by when it was recorded.",
    changeDetection: "How changes are noticed",
    changesWatch: "Watch the folders",
    changesInterval: "Check every so many hours",
    changesManual: "Only when I ask",
    checkEvery: "Hours between checks",
    checkEveryField: "Hours between checks, from 1 to 168",
    checkEveryWords: "Checked every {{count}} hours",
    checkEveryUnit: "h",
    checkEveryLess: "One hour less",
    checkEveryMore: "One hour more",
    writable: "May the server write beside the media",
    writableHelp:
      "Read-only unless you allow it; while read-only, nothing is saved beside your files.",
    node: "Machine",
    roots: "Folders this library reads",
    rootsHelp:
      "Add at least one, from any machine: a folder its node's configuration lists (node.root_paths), or a folder inside one. Only folders inside those can be chosen; to add one, list it there and restart the node.",
    removeFolder: "Remove",
    removeFolderOf: "Remove {{place}}",
    folderChosen: "Not added: {{path}} is already chosen.",
    folderInsideChosen: "Not added: {{path}} is inside {{covering}}, which is already chosen.",
    machineNotConnected:
      "Nothing was made: {{name}} is not connected. Start it, or remove its folders, and try again.",
    browseInside: "Choose a folder inside one…",
    browseInsideHeading: "Choose a folder for the library",
    browseNotAnswering:
      "This folder is not responding: the disk or share it is on did not answer in time.",
    browseMissing: "This folder is not there any more.",
    browseFailed:
      "This folder cannot be chosen: it could not be read, or it is reached through a link.",
    addRoot: "Add a folder…",
    addRootHeading: "Add a folder to the library",
    repointHeading: "Choose where the folder is now",
    rootAdded: "Added {{path}}. A scan of it is under way.",
    rootInside: "Not added: {{path}} is inside {{covering}}, which this library already reads.",
    rootAlready: "Not added: {{path}} is already one of this library's folders.",
    noNodes:
      "No node has connected since the server started. Start one, and its folders show here.",
    create: "Create and scan",
    rootTaken: "Not added: {{path}} is already a folder of {{library}}.",
    addRootAlready: "This is already one of this library's folders.",
    addRootInside: "This is inside {{covering}}, which this library already reads.",
    addRootTaken: "This is already a folder of {{library}}.",
    addRootHolds: "{{library}} has a folder inside this one. Its videos stay in {{library}}.",
    rootWithin: "It is inside {{path}}, a folder of {{library}}.",
    rootHolds: "Inside it, {{path}} is a folder of {{library}}, which lists what is under that.",
    watchingWithAbove: "Watched for changes, with {{folder}} of {{library}} above it.",
    giveRoot: "Give this folder to another library",
    given: "Gave {{path}} to {{library}}.",
    giveRefused: "Not given: {{library}} already reads {{path}} or a folder above it.",
    changeQuestion: "Go ahead with this change?",
    changeConsequence: "It changes which library lists some videos:",
    changeConfirm: "Go ahead",
    changeLeaves: "{{count}} videos leave {{library}}.",
    changeJoins: "{{count}} videos join {{library}}.",
    changeJoinsReached:
      "{{count}} videos join {{library}}, and everyone who has {{library}} can watch them.",
    changeKind:
      "{{count}} videos go to a library of another kind: each is filed anew as that kind, so its match, a match made by hand and its artwork are made again. What was watched is carried over where it can be.",
    changeInsideOneTitle:
      "This folder is inside the folder of one film or series: that title is then in two libraries, each listing the part it holds.",
  },
};
