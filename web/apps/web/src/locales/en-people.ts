// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's people part: setting up a server's first admin (setUp), the admin's People
 * page (people), a person's page (person) and the roles (roles), kept apart so the catalogue fits in
 * one read (en.ts).
 */
export const enPeople = {
  setUp: {
    heading: "Set up this server",
    explain:
      "This server has no admin yet. Open the link it printed, which fills the setup code in, or type the code here, and choose the first admin's name and password. The link and the code are in SETUP-CODE.txt in the server's data folder (appdata/orpheum), and in its container's log: on OpenMediaVault, Services > Compose > Containers, orpheum-core, Logs; elsewhere, docker logs orpheum-core.",
    explainInLog:
      "This server has no admin yet. Open the link it printed, which fills the setup code in, or type the code here, and choose the first admin's name and password. The link and the code are in its log: in the compose file's folder, run docker compose logs orpheum-core.",
    explainLinked:
      "This server has no admin yet. The setup code is filled in from the link you opened: choose the first admin's name and password.",
    code: "Setup code",
    adminIsOwn:
      "The admin account is this server's own, separate from any Orpheum account. Its username holds letters, digits, - _ and . only.",
    addressAtHome: "Address at home",
    addressAtHomeHint:
      "The IP address devices at home use to reach this server, for example 192.168.1.20",
    submit: "Create the admin",
    restore: "Restore from a backup…",
    back: "Back",
    wrongCode:
      "That setup code is wrong. Open the link in SETUP-CODE.txt in the server's data folder, or in its container's log (docker logs orpheum-core), which fills the right code in.",
    wrongCodeInLog:
      "That setup code is wrong. Open the link in the server's log (in the compose file's folder, docker compose logs orpheum-core), which fills the right code in.",
    alreadySetUp: "This server already has an admin. Go back and sign in.",
  },
  people: {
    heading: "People",
    nameTaken: "Someone already has that name. Choose another.",
    qrLabel: "{{name}}'s link as a QR code",
    add: "Add a person",
    name: "Name",
    nameRule: "Letters, digits, - _ and . only: what they type to sign in.",
    role: "Role",
    roleUser: "Can watch",
    roleAdmin: "Administrator",
    setUp: "Set up an account",
    password: "Password",
    create: "Add the account",
    invite: "Invite someone",
    inviteExplain:
      "They choose their own name and password from the link. Your note is for you alone, so you can tell who is who once they have.",
    adminNote: "Note",
    adminNoteHint: "Who it is for. Only you see this.",
    makeLink: "Make their link",
    createRole: "Create role",
    createAccount: "Create account",
    inviteSomeone: "Invite someone",
    invitations: "Invitations",
    accounts: "Accounts",
    issuedOn: "Issued {{at}}",
    issuedLabel: "Issued",
    invitationFor: "Invitation for {{note}}",
    invitationEnded: "Its links have ended. Withdraw it, and invite them again.",
    withdraw: "Withdraw",
    withdrawQuestion: "Withdraw this invitation?",
    withdrawConsequence: "Every link sent for it stops working.",
    withdrawConfirm: "Withdraw it",
    registered: "Has a password",
    notRegistered: "Has not used their link yet",
    newLink: "New link",
    newLinkQuestion: "Make {{name}} a new link?",
    newLinkConsequence:
      "Any link sent to {{name}} before keeps working until one of them is used. Using one sets a new password, ends the others and signs {{name}} out everywhere else.",
    newLinkConfirm: "Make a new link",
    issued: "{{name}}'s link: send it to them",
    issuedReset: "{{name}}'s reset password link: send it to them",
  },
  person: {
    devices: "Their devices",
    remove: "Remove {{name}}…",
    removeQuestion: "Remove {{name}}?",
    removeConsequence:
      "{{name}} is signed out everywhere at once, and what they watched, their places in films and their lists are deleted. This cannot be undone.",
    removeConfirm: "Remove them",
    ownLink:
      "The link they were sent leads them back to this server until {{date}}; each visit renews it.",
    revokeOwnLink: "End that link…",
    revokeOwnLinkQuestion: "End {{name}}'s own link?",
    revokeOwnLinkConsequence:
      "The link {{name}} was sent stops leading back to this server. They stay signed in on their devices, and a new link from you gives them another.",
    revokeOwnLinkConfirm: "End it",
    newResetLink: "New reset password link",
    newResetLinkQuestion: "Make {{name}} a reset password link?",
    newResetLinkConsequence:
      "{{name}} follows the link to set a new password, which signs them out everywhere else. Their password works until then.",
    newResetLinkConfirm: "Make a reset link",
    resetLink: "A reset password link is live until {{date}}.",
    ownSignInFailures:
      "Sign-ins to your account with a wrong password since you last signed in: {{count}}. The last was {{at}}, from {{address}}. If that was not you, change your password.",
    signInFailures:
      "Sign-ins as {{name}} with a wrong password since {{name}} last signed in: {{count}}. The last was {{at}}, from {{address}}.",
    cancelResetLink: "Cancel",
    cancelResetLinkQuestion: "End {{name}}'s reset password link?",
    cancelResetLinkConsequence:
      "The reset password link sent to {{name}} stops working. Their password stays as it is.",
    cancelResetLinkConfirm: "End the link",
    renewResetLink: "Renew",
    renewResetLinkQuestion: "Make {{name}} a new reset password link?",
    renewResetLinkConsequence:
      "The reset password link sent to {{name}} stops working, and a new one is made in its place to send them.",
    renewResetLinkConfirm: "Make a new link",
    rename: "Rename",
    renamePassword: "Your password",
    renamePasswordHint:
      "Your sign-in from away is made from your username and password, so a new username needs your password to keep it working.",
    awayKeyDropped:
      "{{name}} can't sign in from away until they sign in once at home, or set a new password from a reset password link.",
  },
  roles: {
    heading: "Roles",
    explain:
      "Each person has one role, their whole access: the libraries they see and play, and what else they may do. A library taken from a role is gone for its people at once.",
    name: "Name",
    newTitle: "New role",
    dialogLabel: "Role",
    create: "Add the role",
    holders: "{{count}} people",
    holdersOne: "1 person",
    notFound: "There is no such role.",
    capabilities: "What its people may do",
    libraries: "The libraries its people see",
    everyLibrary: "Every library: administrators see everything.",
    reachesNoLibrary: "Reaches no library",
    noLibrary:
      "No library is ticked for this role, so its people see no films or series. Tick the libraries they may watch.",
    noLibraryChosen:
      "This role has no library yet, so they will see no films or series until you tick some for it under Roles.",
    delete: "Delete the role",
    deleteQuestion: "Delete this role?",
    deleteConsequence: "No one can be given this role any more.",
    deleteConfirm: "Delete it",
    refused: "That cannot be done: the name is taken, someone holds the role, or it is built in.",
    capability: {
      administer: "Run the server (sees every library)",
      editMetadata: "Fix identification and information",
      hostWatchTogether: "Host Watch Together",
      linkTrakt: "Link their own Trakt account",
    },
  },
};
