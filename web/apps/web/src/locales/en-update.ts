// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's update part: the banner an admin sees while a security fix is pending, the
 * Updates and backups page (security-updates.md Part B, K45), kept apart so the
 * catalogue fits in one read (en.ts).
 */
export const enUpdate = {
  update: {
    banner: "A security update is available ({{version}}): {{summary}}.",
    updateNow: "Update now",
    runOnServer: "On the server's machine, run:",

    heading: "Updates and backups",
    updatesHeading: "Updates",
    runs: "This server runs {{version}}.",
    latestKnown: "It is the latest version its discovery knows of.",
    nothingKnown: "Its discovery has said nothing of newer versions yet.",
    developmentBuild: "It is a development build, which hears of no updates.",
    available: "{{latest}} is available.",
    heldBackHosted:
      "{{version}} is out, but {{discovery}} must be upgraded first. The Orpheum project does that, and this clears by itself once it has.",
    heldBackOwn:
      "{{version}} is out, but it needs a newer discovery server than {{discovery}} runs. Update the discovery server on its own machine first, then update this server.",
    securityFix: "Your version lacks a security fix, which {{version}} has: {{summary}}.",
    scriptIf: "If you installed the server with its install script:",
    step1: "Open a terminal on the machine the server runs on, as the user who installed it.",
    step2:
      "Run this command. It fetches the new version, writes the server's setup again and restarts it; your libraries, people and settings are kept. Anything playing stops for a minute.",
    step3:
      "If you installed the server somewhere other than the orpheum folder in your home folder, add -s -- --dir and that folder after sh. For a server in {{folder}}:",
    composeIf:
      "If you run the server from its compose file, as OpenMediaVault's Compose page does:",
    composeIntro: "The server's compose file follows the latest release: pull it and start again.",
    composeOMV:
      "In OpenMediaVault, under Services, Compose, Files: select the server's file, press Pull, then Up.",
    composeSynology:
      "In Synology's Container Manager, under Project: select orpheum, press Stop, then Build.",
    composeSynologyStill:
      "On Synology, if this page still says the server runs {{version}} after that, Container Manager kept the old image: under Image, select orpheum, press Update, then Build the project again.",
    composeDocker: "With Docker, in the compose file's folder, run:",
    composeDockerWindows:
      "In Terminal, in the compose file's folder, run these two commands, one after the other:",
    composeMayBringFile:
      "The update may bring a new compose file. If it does, this page offers it after the update, filled in with your values, to paste over yours.",
    digest: "The new version's image is {{digest}}.",
    composeFileNewer:
      "The server was started from version {{version}} of its compose file. Version {{newest}} is out, and pulling does not change the file. It brings:",
    composeFileKeepCopy:
      "Keep a copy of your old compose file first, in case you need it back. Anything you changed outside its Yours part is not in the new one.",
    composeFilePasteOMV:
      "In OpenMediaVault, under Services, Compose, Files: edit the server's file, paste this over it, save, then press Up.",
    composeFilePasteSynology:
      "In Synology's Container Manager, under Project: stop orpheum, open its YAML, paste this over it, save, then press Build.",
    composeFilePaste:
      "Paste this over your compose file, then, in its folder, run docker compose up -d.",
    copy: "Copy",
    copied: "Copied.",
    copyRefused: "This browser would not copy it. Select the file below and copy it yourself.",
    composeFileTake:
      "To take it, paste the new compose file over the old one, keeping the values in your own part, and start the server again.",
    pinnedTag:
      "Your compose file pins version {{tag}} in place of latest, so pulling takes nothing newer. To follow each release again, set ORPHEUM_TAG to latest, then update.",
    pinnedTagSynology:
      "Your compose file pins version {{tag}} in place of latest, so Build takes nothing newer. To follow each release again, put latest back in place of {{tag}} wherever the file has it, its image lines and the line after --image-tag, then update.",
    // A release the publisher withdrew, on the server that runs it (D852): the banner, then on this
    // page what was found and the publisher's advice, chosen at each withdrawal and never a default
    // (§3), with the restore a way back needs said as a fact, never done for the admin (§5).
    withdrawn: {
      banner: "This server's version, {{version}}, was withdrawn: {{why}}.",
      whatToDo: "What to do",
      found: "This server's version, {{version}}, was withdrawn on {{at}}: {{why}}.",
      wait: "Keep it running for now. A fixed version is on its way, and this page will give the command that installs it.",
      update: "Update to {{latest}}, as the steps below say.",
      updateSoon: "Update to the newer version once this page offers it.",
      back: "Go back to {{back}}.",
      backScript:
        "If you installed the server with its install script, run this on its machine. It installs {{back}} in place of this version:",
      backCompose:
        "If you run the server from its compose file, pin {{back}} as the install guide's If an update broke it says.",
      restoreNeeded:
        "{{back}} can't use the database as this version left it. Before this version changed it, the server kept a copy, {{file}}: restore it as the same part of the install guide says. Whatever was watched, chosen or changed since this version was installed is lost.",
      restoreMaybe:
        "If {{back}} does not start because the database needs a newer version, restore the copy the server kept before this version changed it, as the same part of the install guide says. Whatever was watched, chosen or changed since this version was installed is lost.",
      guide: "If an update broke it, in the install guide",
      stop: "Stop the server until a fixed version is out: run docker compose down in its folder, or press Down in OpenMediaVault, or Stop in Synology's Container Manager. This page will give the command that installs the fix.",
      words: "The Orpheum project says: {{words}}",
    },
    checkNow: "Check now",
    checkedAt: "Checked {{at}}.",
    checkedJustNow: "It was checked under a minute ago. Try again in a minute.",
    nothingToCheck: "This server reads no release record, so there is nothing to check.",
    checkFailed: "The last check for updates failed: {{problem}}.",
    lastSucceeded: "The last one that succeeded was {{at}}.",
    noneSucceeded: "None has succeeded yet.",
    // Backups (D242 §5, K47), from System: the server makes one on its own as often as
    // backupEveryHours says, an hour by default, and never says they are on the same disk (K48).
    backups: {
      heading: "Backups",
      what: "A backup keeps what everyone watched and chose, and the server's settings. Not your media.",
      last: "The newest backup was made {{at}}.",
      old: "The newest backup was made {{at}}, longer ago than the server expects: backups may have stopped. Activity says why a backup failed.",
      none: "There is no backup yet.",
      schedule:
        "The server makes one on its own as often as the setting below says, without the server's keys, and skips one when nothing has changed.",
      make: "Back up now",
      asked: "A backup is on its way: Activity shows it, and it appears here once it is made.",
      stay: "Backups stay on this server. If its disk fails, they go with it: copy them somewhere else too.",
      where: "They are kept in {{directory}} on the server's machine.",
      copies:
        "A copy of each backup, without the server's keys, is also written to the backups folder beside the compose file (inside the server it is {{folder}}). Keep that folder as private as the PC.",
      keysNotCopied:
        "The server's keys are not copied yet: choose a password for them below. Restoring from a copy without them keeps everything else, but the passwords kept on the server must be entered again.",
      keysCopied:
        "The server's keys are copied beside the backups, locked with the password you chose. Restoring from a copy asks for it.",
      keysPassword: "Password for the keys",
      keysPasswordHint:
        "At least 12 characters. Keep it somewhere other than this PC: the server does not keep it, and no one can recover it.",
      keysChoose: "Choose password",
      keysChange: "Change password",
      keysChosen: "Saved. The keys beside the backups now open only with this password.",
      copyFailed:
        "The last copy could not be written to the backups folder: {{reason}}. The backup itself was made.",
      list: "The backups kept ({{count}})",
      backup: "{{name}}, {{size}}, made {{at}}",
      move: "Move to another machine",
      moveWhat: "Makes a backup with the server's keys in it, to restore on the new machine.",
      restore: "Restore a backup…",
      restoreWhat:
        "Puts a backup back in place of what is here now. A backup of what is here is kept first.",
      keysWarning:
        "Whoever has a backup with the keys can read the passwords kept on the server and pass for the server itself. Keep it somewhere safe.",
      create: "Create backup",
    },
    // A page the core refused for its version where no reload mends it (D675 §10–11): which side to
    // update is said in D586's words where the core gives them; these say the rest.
    versionsDiffer:
      "This page and the server are different versions, and one of them needs updating.",
    refusedBug: "This is a bug, and has been logged.",
    // A core's answer naming a side too old, in the page's own words where it knows the verdict and
    // who asked; the core's own words where it does not (D785 §4).
    pageTooOld:
      "This page is older than this server can work with. Reload it to get the server's own.",
    loaderTooOld:
      "The site this server was opened through is older than the server can work with, and needs updating first. Tell the person who runs your server.",
    serverTooOld:
      "This server runs {{release}}, older than this page works with. Ask the person who runs it to update it.",
    // A Cast receiver, refused for its version, ended the cast; casting again loads it afresh (D675
    // §9). With the update words, as a cast can be refused on any page.
    castStopped: "Casting stopped. Cast again.",
    liveCouldNotConnect: "This page could not connect to the server.",
  },
};
