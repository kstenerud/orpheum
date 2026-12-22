// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's System page: the server's build, its disks, its outside services'
 * state, the discovery and reachability checks, and offline/unreadable media (kept apart so the
 * catalogue fits in one read, en.ts).
 */
export const enSystem = {
  system: {
    heading: "System",
    contents: "On this page",
    server: "This server",
    build: "Orpheum build",
    commit: "from commit {{commit}}",
    committedAt: "of {{when}}",
    uncommittedChanges: "(built with uncommitted changes)",
    otherBuild:
      "This machine runs a different Orpheum build from the server's. They may not work together as they should: install the same build on both.",
    goVersion: "Go",
    distribution: "Distributor",
    description: "Description",
    release: "Release",
    codename: "Codename",
    kernel: "Kernel",
    platform: "Platform",
    startedAt: "Started",
    // A link opened with a secret the server has no live link for, counted by the server (D778 §2).
    wrongLinkSecrets: "Links that didn't work in the last hour",
    multipathTcpOn:
      "This machine's kernel has MPTCP (Multipath TCP) on. Orpheum opens no MPTCP connection, so the server is not affected; other programs on this machine may be, by a flaw reached through it (CVE-2026-98432). To turn it off, as root: sysctl net.mptcp.enabled=0.",
    addressAtHome: {
      heading: "Address in your home",
      none: "The server does not know its address in your home yet. Open it from a device at home by its address, or set it here.",
      address: "Devices at home reach the server at {{address}}.",
      learned: "Learned from {{device}}, {{at}}.",
      set: "Set by {{name}}, {{at}}.",
      setByRemoved: "Set by an admin, {{at}}.",
      guessed:
        "Guessed from the machine's own network until a device at home opens the server by its address.",
      guessMayBeWrong:
        "This may not be this machine's address: Docker may run in a VM. Set it here.",
      field: "Address",
      save: "Set address",
      refusedNotKept: "This server keeps no address at home, so none can be set here.",
      refusedNotPrivate:
        "That is not an address in a home network. Give the server's IPv4 address in your home, such as 192.168.1.20.",
    },
    certificate: {
      heading: "The certificate for {{name}}",
      expires: "Expires {{at}}; it is renewed a month before.",
      none: "Not obtained yet: the jobs list shows its renewal, and why it failed if it did.",
    },
    disks: "Disks",
    disk: "{{available}} free of {{total}}",
    diskUnmeasured: "could not be measured: {{why}}",
    stuck:
      "Waiting on a disk that does not answer: each ends when its disk answers, and the machine's other work goes on.",
    stuckWork: "{{program}}, reading {{path}}, since {{since}}",
    down: "Not answering",
    outside: "Outside services",
    providerRate:
      "asked at most {{rate}} times a second, at most {{background}} of them for background work;",
    credentials: {
      unknown: "its key or login not tried yet.",
      accepted: "its key or login works.",
      missing: "no key or login is set: an admin can set it in Settings.",
      refused: "it refused its key or login: an admin can change it in Settings.",
    },
    quota: "{{remaining}} of {{allowed}} left today.",
    quotaResets: "The count starts again at {{at}}.",
    waitUntil: "It asked us to wait until {{at}}.",
    stuckProgram: {
      ffmpeg: "FFmpeg",
      ffprobe: "FFprobe",
      node: "The scan",
    },
    findings: "What doctor finds",
    verdict: {
      ok: "OK",
      warn: "Check",
      fail: "Problem",
    },
    action: "What to do: {{action}}",
    node: "Machine: {{node}}",
    awaitingHello: "Not heard from since the server started.",
    notConnectedHint:
      "If it stops each time it starts, its log says why. See Setting up a server: problems seen, and their fixes.",
    unconfined: {
      locked:
        "This machine is locked: part of the sandbox FFmpeg runs in could not be put in force, so it reads no films and runs no FFmpeg.",
      risk: "FFmpeg reads every film this machine serves. A film made to attack FFmpeg could, without the sandbox, read or change anything this machine's Orpheum user can. The safe fix is the kernel's: see Setting up a server: problems seen, and their fixes. If you cannot fix it and trust every file in your libraries, you can run it without the sandbox.",
      allow: "Run without confinement…",
      question: "Run FFmpeg without its sandbox?",
      consequence:
        "This machine then runs FFmpeg without the parts of its sandbox listed above. Your name and the time are recorded. To stop it, stop the machine.",
      allowConfirm: "Accept the risk and run it",
      given: "Runs without confinement: {{by}} accepted the risk on {{at}}.",
    },
    needsUpdate:
      "The media machine needs updating: it runs another version of Orpheum than the server, and its work waits until it is updated.",
    retireNode: "This machine is gone for good…",
    retireNodeQuestion: "Retire this machine?",
    retireNodeConsequence:
      "Its folders leave every library and its waiting work is cancelled; what was watched is kept. If it comes back, it joins as a new machine.",
    retireNodeConfirm: "Retire the machine",
    queue: {
      heading: "Work waiting",
      waiting: "{{count}} waiting",
      oldest: "since {{at}}",
      failed: "{{count}} failed in the last day",
    },
    work: {
      running: "{{running}} of {{slots}} jobs it runs at once are running;",
      waiting: "{{count}} waiting.",
      lastMoved: "Last made progress {{at}}.",
      broken:
        "{{count}} times it held work the server had not given it or had ended: a fault, in it or in the server.",
      givenUpForLosses:
        "Jobs given up after this machine lost their work 5 times in a row: {{count}}.",
    },
    devices: {
      heading: "Disks it reads",
      kind: {
        spinning: "spinning disk;",
        ssd: "solid-state disk;",
        network: "network share;",
        unknown: "disk of unknown kind;",
      },
      readersSet: "{{count}} may read it at once, set for this disk.",
      readersOfKind: "{{count}} may read it at once, as for its kind.",
      readersLabel: "Readers at once",
      readersField: "How many may read this disk at once, from 1 to 64",
      readersWords: "{{count}} at once",
      readersLess: "One fewer",
      readersMore: "One more",
      set: "Set",
      useKinds: "Use its kind's",
    },
    problemReports: {
      heading: "Problem reports",
      what: "What people here reported from the menu or the player, with what their device said and the server's and each machine's recent log. Each is kept for 60 days.",
      none: "No one has reported a problem.",
      made: "{{who}}, {{at}}, version {{version}}",
      someoneGone: "Someone whose account is gone",
      choose:
        "Download it shareable, every name hidden, to post as an issue; or full, every name kept, to read here and not to share.",
      shareable: "Shareable",
      full: "Full",
      includeOther: "In the full report, name the other library's videos too",
      shareableGot:
        "The shareable report: every name it found is hidden, but read it before you post it.",
      fullGot: "The full report: it names your people, videos and folders. Do not share it.",
      save: "Save {{name}}",
      summary: "The report's summary, which fits an issue",
      copySummary: "Copy the summary",
      copied: "Copied.",
      delete: "Delete",
      deleteQuestion: "Delete this report?",
      deleteConsequence: "The report and the logs it holds are deleted for good.",
      deleteConfirm: "Delete the report",
      soundOffset: {
        later: "Suggests file {{id}}'s sound plays {{ms}} ms later, for everyone.",
        earlier: "Suggests file {{id}}'s sound plays {{ms}} ms earlier, for everyone.",
        inStep: "Suggests file {{id}}'s sound plays in step with its picture, for everyone.",
        apply: "Apply to everyone",
        applyQuestion: "Apply this sound timing to everyone?",
        applyConsequence:
          "It replaces file {{id}}'s sound timing for everyone. Anyone who set their own keeps theirs.",
        applyConfirm: "Apply it",
        applied: "Applied: everyone hears the file this way, unless they set their own.",
      },
    },
    backups: {
      heading: "Backups",
      what: "A backup keeps everything that cannot be made again: the database, with what everyone watched and chose, and the server's settings. The media is not in it. The server makes one on its own each day, without the server's keys, and keeps the newest; the backup settings say when and how many.",
      asked: "A backup is on its way: the jobs list shows it, and it appears here once it is made.",
      includeKey: "Put the server's keys in it, to move the server to another machine",
      includeKeyWarning:
        "Whoever has a backup with the keys can read the passwords kept on the server and pass for the server itself. Keep it somewhere safe.",
      make: "Back up now",
      create: "Create backup",
      where:
        "Backups are kept in {{directory}} on the server's machine. A backup on the same disk does not survive that disk: copy them elsewhere.",
      copies:
        "A copy of each backup, with the server's keys, is also written to the backups folder beside the compose file (inside the server it is {{folder}}). Keep that folder as private as the PC.",
      copyFailed:
        "The last copy could not be written to the backups folder: {{reason}}. The backup itself was made.",
      none: "There is no backup yet.",
      list: "The backups kept ({{count}})",
      backup: "{{name}}, {{size}}, made {{at}}",
    },
    resourceUse: {
      heading: "Resource use",
      what: "What the server and each media node used of their machines, measured each minute and kept for a month, beside what they were doing. A node's use counts the FFmpeg it starts. CPU is a share of one core, so a node using four cores shows 400%.",
      none: "Nothing is measured yet: the first figures come a minute after the server starts.",
      hours: "Its hours of the last day ({{count}})",
      core: "The server",
      node: "Media node {{name}}",
      summary: "Since {{since}}: CPU {{cpu}}; memory {{memory}}.",
      hour: "Hour from",
      cpu: "CPU",
      memory: "Memory",
      doing: "Doing",
      cpuUse: "{{percent}}% (busiest minute {{busiest}}%)",
      cpuUnknown: "not yet known",
      memoryUse: "{{held}} held, {{cache}} cached",
      withPeak: "{{use}}, {{peak}} at most",
      plays: "{{count}} playing",
      idle: "idle",
      running: "{{kind}} × {{count}}",
    },
    videos: {
      heading: "The server's own videos",
      where: "Kept on {{node}} in {{folder}}.",
      nowhere: "Not made yet: the first use makes them on a connected node.",
      ready: "{{name}}: made, {{size}}",
      notReady: "{{name}}: not made yet",
      rebuild: "Make them again",
    },
    discovery: {
      heading: "Network",
      movedWhat:
        "Reaching this server from outside the house, through a discovery service, has a page of its own.",
      open: "Open Network",
      what: "A discovery tells your devices where to find this server, so you reach it from outside the house without a VPS of your own in front of it. It passes on addresses, never your films.",
      invitation:
        "None of this works without an account at the discovery, and an account needs an invitation: you need an invitation from whoever runs your Orpheum service. At home, you need none of it.",
      issuer: "The discovery's name",
      connect: "Connect",
      connectHeading: "Connect to a discovery service",
      notLinked:
        "Not linked to an account yet. The server works at home as it is; linked, your household reaches it from away too.",
      connectHint:
        "Connect takes you to the discovery's page, where you approve the link with your account there. That page says when your server is linked.",
      passwordNeeded:
        "Your password on this server is needed once, so you can sign in from away. Enter it and press Connect again.",
      wrongPasswordToLink: "That isn't your password. Nothing was linked.",
      noOrigin:
        "Your browser didn't say which page to come back to. Open this server's page in a browser and press Connect there.",
      onlyAdmins: "Only an admin of this server can link it.",
      linkNotConnected:
        "The server stopped being connected to the discovery while Connect was under way. Press Connect again.",
      linkUnanswered:
        "The discovery didn't answer, so nothing was linked. Try again in a few minutes.",
      linkRefused:
        "The server couldn't start the link. Press Connect again; if this comes back, the server's log says why.",
      linkAnotherWay: "Link another way",
      anotherWay:
        "Type the discovery's name and your password here. Then enter the key the discovery gives you: your account there makes one, or on a discovery of your own, the command orpheum discovery key prints one.",
      connectHere: "Connect here",
      wrongPasswordToConnect: "That isn't your password. The server is not connected.",
      notAnIssuer:
        "That isn't a discovery's name. Type the name it gave you, as in discovery.example.",
      suggestedUnknown:
        "This version of the server doesn't know the keys of {{issuer}} yet, so it can't trust it. Update the server, or connect to another discovery.",
      at: "Connected to {{name}}, at {{issuer}}.",
      atService: "Connected to the Orpheum service, at {{issuer}}.",
      identity: "Its identity is <code>{{identity}}</code>.",
      compareIdentity:
        "{{name}}, at {{issuer}}, shows this identity. Compare it with the one its operator shows you, and connect only if they are the same:",
      identityMatches: "They are the same: connect",
      identityCancel: "Cancel",
      notTheIdentity:
        "That discovery's identity is not the one confirmed. Nothing was connected; ask its operator.",
      rootKeys: "Trusted by the discovery's keys <keys /> (version {{version}}).",
      documentStale:
        "The discovery's addresses expired on {{at}}: this server cannot confirm they are current until the discovery signs them again.",
      documentProblem:
        "The discovery's addresses couldn't be checked for an update; the server keeps the last ones it trusted. Its log says why.",
      realm:
        "People sign in to this server at the discovery's page by the household {{realm}}, with their name and password.",
      state: {
        pending: "Waiting to be claimed.",
        claimed: "Claimed: clients can find this server.",
        grace:
          "The subscription has lapsed; clients can still find this server for a few more days.",
        frozen:
          "Your discovery subscription ended. Devices that already know this server keep working until its address changes. Renew it with your discovery's operator, or run your own discovery to keep reaching this server from outside your home.",
        released:
          "The discovery has let this server go. Leave it, and connect again to start over.",
        disabled: "The discovery has turned this server off. Its operator can say why.",
      },
      claim:
        "To claim this server, sign in at the discovery and enter the code {{code}}. It works until {{until}}.",
      key: "Your account's key",
      keyOfItsOwn: "The discovery's key",
      accountLink: "Go to your Orpheum account",
      fromAnywhere: "Open this server from anywhere, at {{origin}}",
      keyHint:
        "Sign in to your account at the discovery, choose Make a key under Your server, and type the key here, with your own password on this server: it lets you sign in by your household from anywhere. The key works for an hour.",
      keyHintOfItsOwn:
        "Get a key from the discovery, as its guide says, and type it here with your own password on this server: it lets you sign in by your household from anywhere. The key works for an hour.",
      yourPassword: "Your password",
      claimByKey: "Claim",
      wrongPassword: "That isn't your password. Nothing was claimed, and the key still works.",
      wrongKey:
        "The discovery didn't accept that key. Check it, or get a new one from the discovery.",
      notPending: "This server isn't waiting to be claimed.",
      account: "Enrolled with the account {{account}}.",
      removed:
        "Another server was enrolled with this server's account at {{at}}, in its place. Clients no longer find this one through the discovery.",
      reachable: {
        publicIpv4: "Clients can reach it from anywhere, at its public IPv4 address.",
        publicIpv4OtherPort:
          "Clients reach it at its public IPv4 address, on a port some networks block; there, they connect over IPv6 or WebRTC.",
        ipv6: "Clients with IPv6 reach it directly; the rest connect over WebRTC.",
        nowhere:
          "The discovery could not reach it from outside. Clients connect over WebRTC, and at home directly.",
      },
      published: "Published as {{names}}.",
      homePortExposed:
        "Your router forwards the internet to this server's home port, so the server can't tell the house's devices from the internet's, and treats none as at home. Point the router's forward at port {{port}} instead, or remove it.",
      deadEnds:
        "Times in the last week a device found no way to reach this server: {{count}}. Most often the device was on a VPN or a travel eSIM, which can't reach a home server. Giving this machine a public IPv6 address helps the most: devices with IPv6 then reach it directly. Turning on UPnP, NAT-PMP or PCP on the home router helps devices without.",
      deadEndCauses: "Why, as each device judged it: {{causes}}.",
      deadEndCause: {
        noIpv6:
          "{{count}} on a network that seemed to have no IPv6, while this server had no IPv4 way in",
        secureUnfinished:
          "{{count}} where the server answered but the secure connection never completed in the device's browser",
        unknown: "{{count}} where the device couldn't tell why",
        none: "{{count}} from a device too old to say why",
        other: "{{count}} for another reason",
      },
      heartbeat: "Last told the discovery its addresses at {{at}}.",
      copyRefused:
        "A copy of this server tried to start from {{from}} at {{at}}, and was refused: this one serves.",
      stoodAside:
        "Another copy of this server serves. This one stopped asking at {{at}} and serves only at home. Asking again takes over only once the other copy has stopped.",
      rekeyEquivocated:
        "This server's key was changed twice from the same old key. One of the changes was not made here: the old key may have been copied.",
      askAgain: "Ask again",
      problem: "The last call to the discovery failed: {{problem}}",
      clientOrigin: "Links to this server open at {{origin}}.",
      homeAddressWaiting:
        "This server's home address is being set up: its certificate usually comes within a few minutes of the claim. Until it does, the discovery's page at home reaches the server the long way, and you can't administer through it; this server's own page, at its address on your home network, works meanwhile.",
      fingerprint:
        "This server's fingerprint is <code>{{fingerprint}}</code>. A device that opens one of its links checks it reached this server and no other; to check by eye, compare the first and last groups.",
      deprecated:
        "The discovery stops speaking this server's protocol on {{date}}. Update the server before then.",
      portMapping: {
        opened: "The home router opened the server's port:",
        none: "The home router did not open the server's port. Turn on UPnP, NAT-PMP or PCP on it, or forward the port by hand.",
        mapping: "{{external}} reaches {{internal}}, by {{method}}.",
        method: { pcp: "PCP", natpmp: "NAT-PMP", upnp: "UPnP" },
        problems: "What the router said",
      },
      paths: {
        heading: "How clients' WebRTC connections reached the server since it started:",
        path: {
          directIpv6: "directly over IPv6: {{count}}",
          directIpv4: "directly over IPv4: {{count}}",
          punchedIpv6: "through the router's firewall over IPv6: {{count}}",
          punchedIpv4: "through the router's NAT over IPv4: {{count}}",
          hairpinnedIpv4:
            "out through the provider and back over IPv4, one address at both ends, not across the house's network: {{count}}",
          relayed: "through a relay: {{count}}",
          failed: "failed to connect: {{count}}",
        },
      },
      houseNetworks: {
        heading:
          "The discovery recognises devices at home by your home's IPv6 networks, and offers them this server's address at home:",
        learnt:
          "{{network}}, learnt from the device at {{device}}, which reached this server directly at home at {{at}}",
        configured:
          "{{network}}, named in the config. It goes stale when your provider moves the prefix; devices that reach this server directly at home teach it the new one.",
      },
      leave: "Leave the discovery",
      leaveQuestion: "Leave the discovery?",
      leaveConsequence: "Clients outside the house will no longer find this server through it.",
      leaveConfirm: "Leave",
      rekey: {
        button: "Change this server's key",
        what: "Makes a new identity key for this server and moves its address to it. Devices that know this server follow the change on their next visit. Do this if you think the key was copied.",
        question: "Change the key?",
        consequence: "This can't be undone: the old key stops working at once.",
        confirm: "Change key",
        notSupported:
          "Your discovery service doesn't support changing keys yet. The server keeps its key.",
        refused: "The discovery service refused the change. The server keeps its key.",
        unreached: "The change didn't reach the discovery service. Try again.",
      },
    },
    ownRelay: {
      heading: "Your own relay",
      what: "A relay you run on a machine with a public address, such as a rented server. Devices away from home that can't reach this server directly reach it through your relay, at the rate set in Settings. Run orpheum relay there, then orpheum relay code, and enter its address and the code here.",
      none: "No relay is paired.",
      paired: "Paired with the relay at {{address}} since {{at}}.",
      fingerprint:
        "Its key's fingerprint is <code>{{fingerprint}}</code>; it matches the one orpheum relay code printed.",
      untested: "Not tested yet. Devices are given it once a test passes, within a minute.",
      passed: "Its last test passed at {{at}}: devices away from home are given it.",
      failed:
        "Its last test failed at {{at}}: devices are not given it until a test passes. Check that orpheum relay is running there and that its port 3478 is open to the internet. It's tested again each minute.",
      address: "Relay's address",
      addressHint:
        "Its public IP address, such as 203.0.113.9. Add :port if it pairs on a port other than 443.",
      code: "Pairing code",
      codeHint: "What orpheum relay code printed. It works once, within an hour.",
      pair: "Pair",
      pairAgain: "Pair again",
      pairedNow: "Paired. It's tested now, and given to devices once the test passes.",
      refusedAddress:
        "No relay that printed this code answers at that address. Check the address: an IP address, the relay's own, running the same version of Orpheum as this server.",
      refusedCode:
        "The relay refused that code: it's mistyped, used already, or more than an hour old. Run orpheum relay code on the relay again for a new one.",
      unreached:
        "Nothing answered at that address. Check that orpheum relay is running there and that its pairing port is open.",
      unpair: "Unpair",
      unpairQuestion: "Unpair your own relay?",
      unpairConsequence:
        "Devices away from home are no longer given it. To use it again, pair it with a new code.",
      unpairConfirm: "Unpair",
    },
    network: {
      heading: "The house's network",
      what: "The ports devices at home reach the server on, and the router asked to forward the HTTPS port. The server takes a change when it starts again.",
      httpsPort: "HTTPS port",
      webrtcPort: "WebRTC port (UDP)",
      router: "Router's address",
      routerHint: "Leave it empty if the router doesn't map ports.",
      save: "Save",
      saved: "Saved",
      running: "The server runs on HTTPS port {{httpsPort}} and WebRTC port {{webrtcPort}}.",
      routerRunning: "It asks the router at {{router}} to forward the HTTPS port.",
      noRouter: "It asks no router to forward a port.",
      fellBackHttpsPort:
        "The HTTPS port {{kept}} was taken by something else when the server started, so it runs on {{running}}. Choose a free port, or free that one, then restart.",
      fellBackWebrtcPort:
        "The WebRTC port {{kept}} was taken by something else when the server started, so it runs on {{running}}. Choose a free port, or free that one, then restart.",
      pendingRestart: "The saved settings take effect when the server restarts.",
      pendingScript:
        "The saved settings take effect when the install script runs next, which restarts the server.",
      restart: "Restart the server",
      restartQuestion: "Restart the server?",
      restartConsequence:
        "Playback stops for everyone for a moment, and this page reconnects once the server is up.",
      restartConfirm: "Restart",
      restarting: "The server is restarting.",
      refusedHttpsPort:
        "The server cannot take that HTTPS port: give one from 1 to 65535 that nothing else on the machine uses.",
      refusedWebrtcPort:
        "The server cannot take that WebRTC port: give one from 1 to 65535 that nothing else on the machine uses.",
      refusedRouter:
        "That is not a router address the server can use: give its address in the house, such as 192.168.1.1, or leave it empty.",
    },
    reachability: {
      heading: "Reached from outside",
      what: "Checks the way a browser outside the house reaches the server: its public name, through the VPS and the tunnel, and the voice relay's port.",
      check: "Check now",
      checkedAt: "Checked {{at}}.",
      points: "{{name}} points at {{addresses}}.",
      hop: {
        https: "HTTPS to {{name}}",
        relayUdp: "The voice relay over UDP",
        relayTcp: "The voice relay over TCP",
      },
      outcome: {
        reached: "{{hop}}: reached this server.",
        notChecked: "{{hop}}: not set up in the config, so not checked.",
        nameUnresolved: "{{hop}}: the name has no address. Check its DNS records.",
        notAnswering:
          "{{hop}}: nothing answered. Check that the VPS is up, that it forwards the port, and that the tunnel is connected.",
        certificateRefused:
          "{{hop}}: something answered, but not with a certificate for the name. The certificate may not have been issued yet.",
        anotherServer:
          "{{hop}}: another server answered for the name. Check where its DNS records point.",
      },
      detail: "The cause: {{detail}}",
    },
    offline: "Offline",
    offlineRoot: "{{node}}: {{path}}, in {{library}}: offline since {{since}}",
    offlineDisk: "What was mounted at {{node}}: {{path}}, in {{library}}: missing since {{since}}",
    offlineHelp:
      "Nothing of theirs is removed until they come back or you say they are gone for good.",
    offlineWhere: "Libraries",
    waiting: "Waiting for you",
    waitingExplain:
      "A scan found files gone and holds back removing them until you say they are: a disk that is not mounted looks the same. Everything else in the folder plays meanwhile. If the files should be there, put them back and scan again.",
    waitingRoot:
      "{{node}}: {{path}}, in {{library}}: its scan of {{since}} would remove {{count}} files, because {{reason}}.",
    waitingMore: "and {{count}} more",
    waitingRemove: "Remove these {{count}} files",
    waitingRemoveQuestion: "Remove these {{count}} files?",
    waitingRemoveConsequence: "They leave the library; a scan finds them again if they come back.",
    waitingRemoveConfirm: "Remove them",
    unread: "Could not be read",
    unreadWhere: "in {{library}}, on {{node}}:",
    unreadWhy: "{{text}}. It belongs to user {{owner}} and group {{group}}, with mode {{mode}}.",
    unreadFix:
      "The node reads as user {{uid}} and group {{gid}}. On the machine that holds it, give it to that user (chown -R {{uid}}:{{gid}}) or let everyone read it (chmod -R a+rX), then scan the library again.",
    unreadDamaged:
      "The node could open it, but FFmpeg could not read what is in it: the file looks damaged, or is in a format FFmpeg cannot read. Replace it, or take it out of the folder, then scan the library again.",
    unreadOther:
      "Check that the disk or share it is on is connected and working, then scan the library again.",
    unreadFixUnknownNode:
      "Make it readable to the user the node runs as, which its System entry shows once it connects, then scan the library again.",
    silentSince: "Not answering. Last heard from at {{at}}.",
    ffmpeg: "FFmpeg",
    runsAs: "Runs as",
    uidGid: "user {{uid}}, group {{gid}}",
    lastHeard: "Last heard from",
    hardware: "Hardware encoding",
    encodesWith: "Video is encoded on the GPU, with {{encoder}}.",
    noGPU: "No GPU was found, so video is encoded on the processor, with x264.",
    gpuUnused:
      "This machine has a GPU, but no hardware encoder works on it, so video is encoded on the processor, with x264. The trials below say why.",
    encodeSpeed: "It converts video at {{percent}}% of the speed it plays.",
    tooSlowToEncode:
      "That is too slow to convert a film while it plays, so films on this machine play only on devices that play them as they are. Devices that need a film converted are told this server can't convert it fast enough.",
    gpuDevices: "What it sees",
    seesNothing: "No GPU device.",
    seesNothingWhy: "If this machine has a GPU, it has not been handed to Orpheum.",
    seesNothingGuide: "How to hand it over",
    driver: "(driver {{driver}})",
    canOpen: "— Orpheum on this machine may open it.",
    cannotOpen: "— Orpheum on this machine may not open it: {{why}}",
    trials:
      "What worked when Orpheum started on this machine (each tried in the sandbox a real encode runs in)",
    card: {
      label: "Card for VAAPI",
      automatic: "Automatic: the first card that works",
      notFound: "{{card}}, which this machine no longer has",
      inUse: "VAAPI encodes on {{card}}.",
      noneInUse: "VAAPI encodes on no card here.",
      choosingAgain:
        "Orpheum on this machine is starting again to try the card chosen. Reload the page in a minute to see what it found.",
      namedFailed:
        "The card chosen for VAAPI, {{card}}, did not work, so video is encoded on the processor, with x264. Its trial below says why; choose Automatic to use any card that works.",
      trialOn: "on",
    },
    trialWorked: "works",
    trialFailed: "did not work: {{why}}",
    encoder: {
      h264Nvenc: "NVIDIA NVENC",
      h264Vaapi: "VAAPI",
      vaapiOnMaker: "VAAPI on the {{maker}} card ({{driver}}, {{card}})",
      vaapiOnDriver: "VAAPI on the card {{card}} (driver {{driver}})",
      vaapiOnCard: "VAAPI on {{card}}",
      x264: "x264, on the processor",
      copy: "copied, not encoded",
      unknown: "not recorded",
    },
    preparedUsage:
      "Films' chunks: {{used}} of a {{budget}} budget; the disk is {{percent}}% full, its limit {{limit}}%.",
  },
} as const;
