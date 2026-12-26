// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's discovery part: the page a discovery's origin opens on, until the server
 * is reached, by a link or a realm sign-in (discovery), kept apart so the catalogue fits in one read
 * (en.ts).
 */
export const enDiscovery = {
  discovery: {
    connecting: "Connecting to the server…",
    plainHttp: {
      note: "This page is open over plain http, so your browser turns off voice in Watch Together, copying links and installing the app. They work at the server's https address, which it has once it's paired with an Orpheum account.",
    },
    workerBypassed:
      "For testers: media won't load while developer tools bypass the service worker.",
    localNetwork: {
      asking:
        "Your browser is asking to reach devices on your network. Allow it, and films play over your home network instead of going out and back. If you're not at home right now, it's fine to choose Block.",
    },
    none: {
      heading: "Which server?",
      text: "Open the link you were sent, or ask the person who runs your server for your link.",
    },
    // Every link that does not work, at the discovery, the registration, the join and the server's
    // proof alike, whatever the cause, which the server does not say (D778 §3).
    notFound: {
      heading: "This link doesn't work",
      text: "It may have ended or been withdrawn, or the server may be unreachable. Ask whoever sent it for a new one.",
    },
    changed: {
      heading: "Your household's server has changed",
      text: "The server your household's name leads to is not the one this browser reached before.",
      since:
        "The server your household's name leads to is not the one this browser reached before. The new one was connected on {{at}}.",
      ifNot:
        "If someone in your household set up a new server, go on. If no one did, stop here and tell whoever runs your server: someone else may have connected theirs to your account.",
      continue: "Go on to the new server",
      cancel: "Stop",
    },
    offline: {
      heading: "Your server isn't connected right now",
      text: "It may be restarting, switched off, or without internet. This page tries again by itself every few seconds.",
      again: "Try again now",
    },
    pathLost: {
      heading: "Waiting for the network",
      text: "The connection to your server was lost. This page keeps trying, and carries on by itself once the network is back.",
      again: "Try again",
    },
    turnedAway: {
      heading: "Too many Orpheum pages are open on your network",
      text: "This server is turning this device away: too many Orpheum pages are open on your network. Close some and try again.",
      again: "Try again",
    },
    keyRefused: {
      heading: "This device needs to sign in again",
      text: "Your server no longer knows this device's sign-in, as when the device was removed from it. Ask the person who runs it for a new link.",
    },
    deadEnd: {
      heading: "Can't reach the server from this network",
      text: "Try your phone's mobile data, or another Wi-Fi. A VPN or a travel eSIM often can't reach a home server: turn it off, or use the phone's own mobile data. If it keeps happening, copy what happened and send it to the person who sent you this link.",
      noIpv6:
        "This network seems to have no IPv6, and your server has no IPv4 way in yet, so it can't be reached from here. Many mobile networks, travel eSIMs and VPNs have no IPv6. Try a Wi-Fi, or turn the VPN off. If it keeps happening, copy what happened and send it to the person who sent you this link.",
      secure: {
        heading: "This browser couldn't finish connecting to the server",
        text: "The server answered, but the secure connection to it never completed in this browser. That can happen in one browser and not in another: try a different browser on this device, such as Chrome or Edge. If it keeps happening, copy what happened and send it to the person who sent you this link.",
      },
    },
    // A reach that failed where the network is not to blame (the owner, 2026-12-21).
    failed: {
      heading: "Something went wrong connecting to the server",
      text: "The server was found, but connecting to it didn't work, and this network isn't to blame. Try again; if it keeps happening, copy what happened and send it to the person who sent you this link.",
      again: "Try again",
    },
    noWorker: {
      heading: "This browser can't play from the server",
      text: "The server was reached, but this browser window can't play from it: a private window, or the browser built into another app, often can't. Open the link in an ordinary window of your browser instead. If it keeps happening, copy what happened and send it to the person who sent you this link.",
      browser: { safari: "Safari", chrome: "Chrome", other: "your browser" },
      inApp: {
        heading: "Open this link in {{browser}}",
        namedApp:
          "This link opened inside {{app}}, and the browser built into it can't play from the server.",
        someApp:
          "This link opened inside another app, and the browser built into it can't play from the server.",
        how: "Copy the link, then open {{browser}} and paste it into the address bar.",
        copy: "Copy link",
        copied: "Copied. Now open {{browser}} and paste it.",
        refused: "This app wouldn't copy it: select the link below and copy it instead.",
        link: "The link",
        menu: 'Or look in this app\'s "…" or share menu for "Open in Safari".',
      },
    },
    realm: {
      heading: "Sign in",
      realm: "Household",
      realmHint: "Ask your admin for the household.",
      name: "Username",
      password: "Password",
      remember: "Remember my household",
      submit: "Sign in",
      wrong:
        "The household, username or password is wrong, or the server can't be reached right now.",
      wrongEmail:
        "The household, username or password is wrong. Your server asks for the username its admin gave you, not an email address.",
      unreached:
        "Your server was found, but can't be reached from this network right now. A VPN or a travel eSIM often can't reach a home server: turn it off, or try the phone's own mobile data or another Wi-Fi. If it keeps happening, copy what happened and send it to whoever runs your server.",
      unreachedNoIpv6:
        "Your server was found, but this network seems to have no IPv6, and your server has no IPv4 way in yet, so it can't be reached from here. Many mobile networks, travel eSIMs and VPNs have no IPv6. Try a Wi-Fi, or turn the VPN off. If it keeps happening, copy what happened and send it to whoever runs your server.",
      unreachedSecure:
        "Your server was found and answered, but the secure connection to it never completed in this browser. That can happen in one browser and not in another: try a different browser on this device, such as Chrome or Edge. If it keeps happening, copy what happened and send it to whoever runs your server.",
      failed:
        "Your server was found, but connecting to it didn't work, and this network isn't to blame. Try again; if it keeps happening, copy what happened and send it to whoever runs your server.",
      turnedAway:
        "This server is turning this device away: too many Orpheum pages are open on your network. Close some and try again.",
      offline:
        "Your server isn't connected right now: it may be restarting, switched off, or without internet. Try again in a moment.",
      again: "Your server couldn't be reached as this device last reached it. Sign in again.",
      keyRefused:
        "This device needs to sign in again: your server no longer knows its sign-in, as when the device was removed from it.",
      atHome: "At home? Use your server's address, such as http://192.168.1.20:8440.",
      orLink: "Or open the link you were sent.",
      useCode: "Get a code",
      install: "How to install your own server",
      adminAccount: "Go to your Orpheum account",
    },
  },
  loader: {
    notConfigured: "This page was served without what it needs to find a server.",
    activate: {
      heading: "Activate a TV",
      whichRealm: "Activate the TV in which household?",
      notSignedIn:
        "This browser is not signed in to a household. Open this link on a phone or computer that is, or sign in here and then activate the TV.",
      copy: "Copy link",
      copied: "Copied.",
      refused: "This browser would not copy it; select the link above instead.",
      signInHere: "Sign in here",
    },
    households: {
      heading: "Your households",
      forget: "Forget",
      forgetNamed: "Forget {{name}}",
      forgetQuestion: "Forget {{name}}?",
      forgetConsequence:
        "This browser will forget {{name}}. You can sign in to it again by its name.",
      forgetConfirm: "Forget it",
      join: "Sign in to another household",
    },
    code: {
      heading: "Sign in with a code",
      scan: "Scan this with a phone where you are signed in, and tap Activate.",
      qr: "QR code that activates this TV",
      explain:
        "Or, on a phone or computer where you are signed in, open Devices and enter this code under Activate a device.",
      code: "Code",
      checkCode: "Check code",
      checkExplain:
        "Your other device now shows a check code too. If it is this same code, say so there.",
      scannedExplain: "Waiting for them to activate it…",
      renewed: "The last code ended, so here is a new one.",
      enteredBy: "Someone in the household {{household}} entered this code.",
      confirm: "Sign this TV in to the household {{household}}?",
      confirmAs: "Sign this TV in to the household {{household}} as {{person}}?",
      join: "Yes, sign in",
      notMine: "No, that's not mine",
      refused: "Nothing was signed in. Go back to ask for a new code.",
      signingIn: "Activated. Opening your server…",
      failed: "No code could be had just now. Go back and try again in a minute.",
      back: "Sign in with a household, name and password instead",
    },
    pathRefused: {
      text: "This page lost its connection to your server, and the server no longer accepts the sign-in it reconnects with. Reload the page; if this comes back, sign in again.",
      reload: "Reload",
      signIn: "Sign in again",
    },
    clientFailed:
      "Your server was reached, but its page did not load. Reload to try again; if it goes on, copy what happened and send it to whoever runs your server.",
    clientFailedBypass:
      "If this browser's developer tools are open, they may be bypassing the service worker that loads it: untick “Bypass for network” under Application → Service workers, then reload.",
    refused:
      "This server's client needs version {{needs}} of the page that reaches it, which serves version {{has}}. Ask the person who runs your server to update it.",
    unrecognised:
      "The site that opened this page is of a release this server's page does not recognise. Ask the person who runs your server to update them both.",
  },
};
