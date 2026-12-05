# Working with Sonarr, Radarr and Bazarr

Sonarr, Radarr and Bazarr can tell the server the moment they add, replace, rename or delete a
video or a subtitle, so it scans just that folder at once instead of at the library's next check.
A library whose folder the server watches needs none of this; one on another NAS, or one checked
on an interval or by hand, does (D619).

Each tool asks the server at `http://<address>:8440/api/v1/libraries/scan-paths`, where `<address>`
is the server's address in your house, the one a browser at home opens it on, and 8440 the plain
HTTP port (`ORPHEUM_HTTP_PORT`). No key or sign-in is needed: the server takes these requests from
your house's network alone.

## Before you start

- **The tool must see your videos at the same paths the server does.** The server matches the path
  a tool sends against its libraries' folders as it sees them. If Sonarr knows a show as
  `/tv/<show>` and the server's library folder is `/media/shows`, nothing matches: give both
  containers the same path for the same folder.
- **The tool must call from an address the server counts as at home**: another machine in the
  house, or, on the server's own machine, a container on the host's network (`network_mode: host`).
  A tool in a container on Docker's own network on the server's machine calls from Docker's
  address, which the server does not count as at home, and gets `404`.
- The server answers `202` to every request it takes, whether or not the paths are in a library,
  so a tool's own test says only that the server was reached. **Needs attention** in the server's
  settings says when a tool's last three requests named no library's folder, and when one asked
  for more scans than the server takes.

## Sonarr and Radarr

1. In Sonarr or Radarr, open **Settings → Connect**, press **+** and choose **Webhook**.
2. Name it `Orpheum`.
3. Tick these triggers, and no others are needed:
   - Sonarr: **On File Import**, **On File Upgrade**, **On Rename**, **On Series Delete**,
     **On Episode File Delete**.
   - Radarr: **On File Import**, **On File Upgrade**, **On Rename**, **On Movie Delete**,
     **On Movie File Delete**.
4. **Webhook URL**: `http://<address>:8440/api/v1/libraries/scan-paths`.
5. **Method**: `POST`. Leave the username, password and headers empty.
6. Press **Test**. A green tick means the server was reached; then **Save**.

## Bazarr

Bazarr's own webhook is a GET, which the server refuses, so Bazarr tells it through its
post-processing command, which runs after each subtitle it saves and names the video the subtitle
is for.

1. In Bazarr, open **Settings → Subtitles**, and under **Post-Processing** turn on **Custom
   Post-Processing**.
2. In **Command**, paste this one line, with your server's address in place of `<address>`:

   ```sh
   sh -c 'jq -nc --arg p "$1" "{paths:[\$p]}" | curl -sS --fail -H "Content-Type: application/json" --data-binary @- http://<address>:8440/api/v1/libraries/scan-paths' sh {{episode}}
   ```

3. **Save**.

`jq` builds the request, so a path with a quote, a space or any other character in it is sent as it
is. The linuxserver.io image of Bazarr (`lscr.io/linuxserver/bazarr`) has both `curl` and `jq`. On
another install, where either is missing, use Bazarr's own Python instead:

```sh
python3 -c 'import json, sys, urllib.request as r; r.urlopen(r.Request(sys.argv[2], json.dumps({"paths": [sys.argv[1]]}).encode(), {"Content-Type": "application/json"}))' {{episode}} http://<address>:8440/api/v1/libraries/scan-paths
```

## Your own scripts

Any program at home can ask the same way, with `Content-Type: application/json` and a list of the
paths that changed, each a file or a folder:

```sh
curl -sS --fail -H "Content-Type: application/json" --data '{"paths":["/media/shows/a"]}' \
  http://<address>:8440/api/v1/libraries/scan-paths
```

A request may name at most 100 paths. One address may make 60 requests a minute and name 600 paths
an hour; past either, the server answers `429` with `Retry-After`, the seconds to wait. A request
from a browser, or from away from home, is answered as an address that does not exist (`404`).
