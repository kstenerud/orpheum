// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's restore part (restore-flow.tsx, file-picker.md §9.1), added as the
 * restore's code loads (restore-words.ts), never with the first page.
 */
export const enRestore = {
  restore: {
    picker: "Restore a backup",
    server: "This server",
    use: "Use this backup",
    reading: "Reading the backup…",
    fromElsewhere:
      "A backup from elsewhere: put it in orpheum/core/backups in the app data folder, then open this again.",
    fromElsewhereSynology:
      "A backup from elsewhere: put it in data/core/backups in Orpheum's project folder, then open this again.",
    fromElsewhereWindows:
      "A backup from elsewhere: put it in the copies folder, backups beside the compose file, then open this again.",
    question: "Restore this backup?",
    consequence:
      "What is here now is replaced by the backup as it was then, and everyone is signed out.",
    restore: "Restore",
    file: "File",
    made: "Made",
    size: "Size",
    madeByLabel: "Made by",
    madeBy: {
      self: "This server, by itself",
      admin: "An admin, on this server",
      beforeRestore: "This server, before a restore",
      unknown: "It can't be checked that this server made it",
    },
    keysLabel: "Keys",
    keysSealed: "Inside, sealed with the backups password",
    keysNotSealed: "Not sealed: no backups password is needed",
    keysNone: "None: it holds the database alone",
    bringsBackLabel: "What it brings back",
    bringsBack:
      "Accounts, libraries, settings and what was watched, as they were then: people removed since come back, and roles and passwords are the ones of that day. Never the videos.",
    signedInLabel: "Who is signed in",
    signedIn: "No one: everyone signs in again, and app keys and open invitations end.",
    hereNowLabel: "What's here now",
    hereNow: "Replaced. A backup of it is kept first.",
    happensLabel: "What happens",
    happensRestart: "The server restarts, which stops everyone watching.",
    happensByHand:
      "Nothing starts this server again by itself: once it stops, start it again by hand to finish the restore.",
    comeBackLabel: "While it is down",
    comeBackReach:
      "The backup's settings reach the server at other names or ports than now, so this page may not come back by itself.",
    comeBackCertificate:
      "Restored without the backups password, the server is given a new certificate, so this page may not come back by itself.",
    comeBackOpen: "Once the server is back, open {{address}}.",
    comeBackOpenAgain: "Once the server is back, open its address again.",
    fromAwayLabel: "From away",
    fromAway:
      "The backup's settings have administering from away turned off: you may be locked out until you are at home.",
    accountExists:
      "This server already has an account, so it can't be restored from here. Go back and sign in: an admin restores a backup from Updates and backups.",
    keysPassword: "Backups password",
    keysPasswordHint: "The password the backup's keys were sealed with.",
    withoutKeys: "Restore without the backups password",
    withoutKeysCost:
      "The backup's secrets are not restored: the passwords and keys this server keeps for other services must be entered again.",
    keysNeeded: "Type the backups password, or tick to restore without it.",
    keysWrong: "That isn't the password these keys were sealed with.",
    ownPassword: "Your own password",
    ownPasswordWrong: "That isn't your password.",
    wait: {
      heading: "Restoring the backup",
      restarting: "The server is restarting with the backup. This page waits until it is back.",
      long: "The server has not answered for ten minutes. Look at the server: its log says what it is doing.",
      longAt:
        "The server has not answered here for ten minutes. It may be back at {{address}}: open that. If not, look at the server: its log says what it is doing.",
      restored: "The backup is restored. Everyone signs in again, you too.",
      notRestored:
        "The server from before came back: the backup was not restored, and nothing changed. Why is in Updates and backups once you sign in.",
      waitingForAStart:
        "The server has stopped to restore the backup. Start it again by hand to finish the restore.",
      signIn: "Sign in",
    },
  },
};
