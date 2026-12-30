# Installing Orpheum

Orpheum is a free and open source media server you run at home. It plays your own films and
series to browsers, phones and TVs in your household.

## Private beta

Orpheum is currently in private beta. You can still use it if you want, but there will be no
support outside of those invited to the private beta. This is because the list of things to fix is
still huge, but enough of it works for testing in a few real households to make sense.

A public beta will likely begin somewhere between Q4 2026 and Q1 2027.

## If something goes wrong

[setup-problems.md](setup-problems.md) lists the problems other installs have met, and their fixes.

## What you need

- **A Linux machine with Docker Engine and its compose plugin**, with Docker run as root, the way
  Docker's own packages install it ("rootful" Docker). Rootless Docker works after
  [one change](setup-problems.md#the-installer-says-rootless-docker-its-userland-proxy-hides-each-devices-address).
  OpenMediaVault and a Synology NAS both work, and this guide has a section for each.
- **A 64-bit processor**: a 64-bit PC (amd64, which `uname -m` shows as `x86_64`) or a 64-bit ARM
  board such as a Raspberry Pi 4 or 5 (arm64, shown as `aarch64`). Every release from `v0.3.2` runs
  on both; `v0.3.0` ran on amd64 only. Nothing 32-bit can run it.
- **Your films and series in folders that machine can read.**

A Mac or a Windows PC with Docker Desktop can run it too, to try it or for a small household: on a
Mac, a current Docker Desktop or OrbStack; on Windows, Docker Desktop on WSL 2
([a Mac or Windows](#quick-start-a-mac-or-windows)). These are not yet supported as the Linux
routes are. A NAS or a Linux machine that stays on is the better home: a computer that sleeps
serves nothing.

Orpheum runs as two containers from one image:

- the **core**: the server, with its web pages and its API;
- the **node**: the part that reads your media and runs FFmpeg.

A third container, `orpheum-folders`, prepares the data folder at each start and then stops.

Hardware encoding, through Intel Quick Sync or AMD's VAAPI, works on amd64 only. An ARM board
encodes in software.

## Before you start

Run these at a terminal on the machine. Each one says what you should see.

1. `uname -m` prints `x86_64` or `aarch64`. Anything else, such as `armv7l` or `i686`, cannot run
   Orpheum.
2. `docker version` prints a **Client** section and a **Server** section. If it says
   `Cannot connect to the Docker daemon`, Docker is not running: start it with
   `sudo systemctl start docker`. If it says `permission denied`, your own user is not in the
   `docker` group: run Docker's commands as root, with `sudo` in front (`sudo docker version`).
3. `docker compose version` prints `Docker Compose version v2.…` or newer. If it says
   `'compose' is not a docker command`, install the compose plugin (the package
   `docker-compose-plugin`).
4. `docker info --format '{{.SecurityOptions}}'` does not include `rootless`. If it does, make
   [the rootless change](setup-problems.md#the-installer-says-rootless-docker-its-userland-proxy-hides-each-devices-address)
   first.

The project names no minimum version of Docker or Compose.

On OpenMediaVault and on a Synology you may have no terminal. There:

- **OpenMediaVault**: if **Services** has **Compose**, Docker and its compose plugin are installed.
  If it does not, the [OpenMediaVault section](#openmediavault) installs them.
- **Synology**: **Package Center** shows whether Container Manager is installed.
  [Check your Synology first](#check-your-synology-first) says how to tell whether your model can
  run it, and what to do when it cannot.

## Quick start

These are the shortest routes. Each links to its full steps below, which also say what to expect
and what to do when a step fails.

### Quick start: the install script

At a terminal on the machine, as a user in the `docker` group or as root:

```sh
curl -fsSL https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-install.sh | sh -s -- --media /path/to/films
```

It asks for the first admin at the terminal. The full steps, and how to read the script before you
run it, are in [The install script](#the-install-script).

### Quick start: OpenMediaVault

1. If **Services** has no **Compose**,
   [install it](#install-compose-only-if-services-has-no-compose).
2. In **Services > Compose > Settings**, set the **Shared folder** under **Compose Files**, and
   apply ([where its files go](#tell-compose-where-its-files-go)).
3. Make an `appdata` shared folder whose **File system** starts with `/dev/`, never a pool
   ([shared folders](#make-the-shared-folders)), and note its **Absolute Path**.
4. Note the media folder's **Absolute Path**. The server runs as user 1000, most often the first
   user made in **Users > Users**; for another, see [the user](#choose-the-user-the-server-runs-as).
5. **Services > Compose > Files**, **Add**, name it `orpheum`, and paste the whole of
   [`orpheum-omv.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-omv.yaml)
   into **File**.
6. Tick **Show environment file**, and paste your values into **Environment**:

   ```sh
   PATH_TO_APPDATA=/srv/dev-disk-by-uuid-1234abcd-…/appdata
   ORPHEUM_MEDIA=/srv/dev-disk-by-uuid-1234abcd-…/Media
   TIME_ZONE_VALUE=Europe/Berlin
   ```

7. **Save**, select `orpheum`, and press **Up**.
8. Open the link in `orpheum-core`'s log in a browser at home ([the first admin](#the-first-admin)).

The full steps are in [OpenMediaVault](#openmediavault).

### Quick start: Synology

**Note**: Unconfirmed. Please verify and send a report. The [full steps](#synology) explain each
of these for someone new to a Synology's settings, and say
[what to do if you get stuck](#if-you-get-stuck).

1. Check that your model and DSM can run Container Manager
   ([check your Synology first](#check-your-synology-first)).
2. Read your media folder's path and make a folder for the server
   ([steps 1 and 2](#install-it-on-the-synology)).
3. Read your user's uid and gid with `id` over SSH ([step 3](#install-it-on-the-synology)).
4. **Container Manager → Project → Create**, and paste
   [`orpheum-synology.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-synology.yaml).
   Change these three lines under `# Yours` to your own:

   ```yaml
   media: &media /volume1/video
   user: &user "1026:100"
   time-zone: &timezone Europe/Berlin
   ```

5. Finish the wizard with **Start the project once it is created** ticked.
6. Open the link in `orpheum-core`'s log in a browser at home ([the first admin](#the-first-admin)).

The full steps are in [Synology](#synology).

### Quick start: any Linux machine with Docker

Type this at a terminal, as the user who will own the server's data (not root).

**Notes**:

- The paths `/srv/appdata` and `/srv/media`, and the time zone `Europe/Berlin`, are examples. Use
  values that match your actual machine.
- Run the `docker` lines with `sudo` in front if your user is not in the `docker` group.

```sh
mkdir -p ~/orpheum-compose && cd ~/orpheum-compose
curl -fL -o compose.yaml https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-docker.yaml
cat > .env <<EOF
PATH_TO_APPDATA=/srv/appdata
ORPHEUM_MEDIA=/srv/media
APPUSER_PUID=$(id -u)
APPUSER_PGID=$(id -g)
TIME_ZONE_VALUE=Europe/Berlin
EOF
docker compose up -d
docker logs orpheum-core 2>&1 | grep -E "to finish setting up|no one can sign in"
```

The last line prints the link that makes you the server's first admin: open it in a browser at home
([the first admin](#the-first-admin)). The full steps are in
[On any machine with Docker](#on-any-machine-with-docker).

### Quick start: a Mac or Windows

A Mac or a Windows PC suits trying Orpheum, or a small household. A NAS or a Linux machine that
stays on is the better home for it: Docker runs in a virtual machine on a Mac and on Windows, and
a computer that sleeps serves nothing.

1. Install Docker: on Windows, [WSL first, then Docker Desktop](#on-windows); on a Mac,
   [a current Docker Desktop or OrbStack](#on-a-mac).
2. Make a folder, `orpheum`, in your home folder, and save the compose file in it as
   `compose.yaml`:
   [`orpheum-mac.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-mac.yaml)
   on a Mac,
   [`orpheum-windows.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-windows.yaml)
   on Windows.
3. Beside it, make a text file named `.env` naming your media folder (and, on a Mac, a folder for
   the server's data). The sections below show it.
4. In a terminal in that folder, run `docker compose up -d`. Allow it through the firewall if
   Windows asks.
5. Make yourself the [first admin](#the-first-admin) with the code the server prints:
   `docker compose logs orpheum-core`.

The full steps are in [On a Mac](#on-a-mac) and [On Windows](#on-windows).

### After any of them

If you were invited to the Orpheum service, the whole way is:

1. Open the invitation link and make your account, choosing your household's name
   ([your account](#your-account-at-orpheumcc)). You can do this at any time before step 5.
2. Install the server, by one of the routes above.
3. Make yourself its [first admin](#the-first-admin), by opening the link the server prints.
4. Add a [library](#your-first-library) of your films or series.
5. [Connect the server to your account](#connect-it-to-your-account), with a key from your account's
   page.
6. [Watch](#watching), at home or away.

Without an invitation, do steps 2 to 4 and watch at home.

## One compose file

There are two ways to install Orpheum:

- **A compose file**, described here: you paste it into OpenMediaVault, a Synology's Container
  Manager, Portainer or another compose tool, or save it in a folder, then fill in a few values and
  start it. Each start writes the server's settings from those values. Nothing else is installed on
  the machine.
- **[The install script](#the-install-script)**: one command at a terminal. It finds the machine's
  address, starts the server and asks for the first admin at the terminal.

Each release comes with a compose file for each kind of machine:

- on OpenMediaVault, [`orpheum-omv.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-omv.yaml);
- on a Synology, [`orpheum-synology.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-synology.yaml);
- on a Mac, [`orpheum-mac.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-mac.yaml);
- on Windows, [`orpheum-windows.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-windows.yaml);
- on any other machine with Docker, [`orpheum-docker.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-docker.yaml).

The links always give the latest release's files, which were tested with that release. Each link
downloads the file; open it in a text editor to copy it.

Each file has a line that tells the server how it was installed. The server's **Update** page uses
it to show only the update steps for your kind of machine. The Synology file also has its values
written in it, under `# Yours` ([the Synology compose file](#the-synology-compose-file)); the others
read them from variables. The Mac's and Windows's files also publish the server's ports, as Docker
runs in a virtual machine there, and the Windows file keeps the server's data in a Docker volume
and has no `PATH_TO_APPDATA` ([On Windows](#on-windows)).

### The variables

The first two are required: compose refuses to start without them.

| Variable | What it is | Default |
| --- | --- | --- |
| `PATH_TO_APPDATA` | the folder that holds each app's data; Orpheum keeps its own in `orpheum/` inside it. It holds the server's database, so put it on a local disk: not on a network share (NFS, SMB), and not on a mergerfs pool mounted with `cache.files=off`, as OpenMediaVault's mergerfs plugin mounts its pools ([why](setup-problems.md#the-cores-log-says-disk-io-error-5386)) | required |
| `ORPHEUM_MEDIA` | the full path, on the machine, of the folder that holds your films and series. A path that does not exist stops the start, and the error names it | required |
| `ORPHEUM_MEDIA_2`, `ORPHEUM_MEDIA_3`, `ORPHEUM_MEDIA_4` | the full paths of more folders of films and series | none |
| `ORPHEUM_TAG` | the version to run, such as `vX.Y.Z` from the [release list](https://github.com/kstenerud/orpheum/releases) | `latest`: each new release, when you pull it |
| `APPUSER_PUID`, `APPUSER_PGID` | the user and group the server runs as. They own its data, and must be able to read the media. `id -u` and `id -g` print them for your own user | 1000, 100. 100 is the `users` group on OpenMediaVault and on a Synology; elsewhere, set your own |
| `TIME_ZONE_VALUE` | the server's time zone, such as `Europe/Berlin` | UTC |
| `ORPHEUM_HTTP_PORT` | the port a browser at home opens it on: `http://<address>:8440` | 8440 |
| `ORPHEUM_THIS_MACHINE_PORT` | the port a browser on the machine itself opens it on, `http://127.0.0.1:8441`, which counts as at home ([when admin is refused](#the-first-admin)) | 8441 |
| `ORPHEUM_NAME` | the name the media node has in the server's pages | orpheum |
| `RENDER_GID` | the number of the render group, for a GPU ([hardware encoding](#hardware-encoding)) | none |

The media folders, unlike the other variables, may be on a mergerfs pool or a network share.

Inside the containers, each media folder has the same path as on the machine. With
`ORPHEUM_MEDIA=/srv/media`, a library's folder is `/srv/media/Films`. A media variable left unset is
no folder, and the server does not show it.

### What happens at each start

At every start, the core writes its deployment into `PATH_TO_APPDATA/orpheum` from these variables.
To change a value, change the variable and start the server again; its database, people, libraries
and keys are kept. The file `values.toml` there is rewritten from the variables at every start, so
an edit to it is lost.

Every other setting belongs to the server: it is kept in its database and changed on its pages. The
house's network is on the **Network** page, under **Connection details**, in **The house's network**:

- the HTTPS port that devices at home reach it on (8444);
- the WebRTC port (UDP, 8444 too);
- your router's address, which the server uses to ask the router to forward the HTTPS port, so
  that devices away from home can reach it.

A change there takes effect when the server starts again, which the page offers to do. If a port
does not open at the start, the server falls back to 8444 and the page says so: no setting there
can lock you out. The HTTP port is set in the compose file for the same reason.

The machine's address at home is not set anywhere. The server learns it from the first browser that
opens it at home, and the setup page asks for it if the server cannot tell. Give the machine a fixed
address with a reservation in your router.

### On any machine with Docker

1. Make a folder for the compose file, and change to it:
   `mkdir -p ~/orpheum-compose && cd ~/orpheum-compose`.
2. Download [`orpheum-docker.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-docker.yaml)
   into it as `compose.yaml`:
   `curl -fL -o compose.yaml https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-docker.yaml`.
3. Find your user's numbers. `id -u` prints the user's number, often `1000`. `id -g` prints its
   group's number: often `1000` on Debian, Ubuntu and Fedora. The default, `100`, suits only
   OpenMediaVault and Synology, so use the number `id -g` prints.
4. Make a file named `.env` beside `compose.yaml`, with your own folders, numbers and time zone:

   ```sh
   PATH_TO_APPDATA=/srv/appdata
   ORPHEUM_MEDIA=/srv/media
   APPUSER_PUID=1000
   APPUSER_PGID=1000
   TIME_ZONE_VALUE=Europe/Berlin
   ```

5. Start it: `docker compose up -d`. The first time, it downloads the image. Then it waits at
   `orpheum-core Waiting` for up to a minute or two, while the core starts; that is normal. You
   should then see `orpheum-core` and `orpheum-node` as **Healthy** or **Started**.
6. Check that it is running: `docker compose ps` lists `orpheum-core` and `orpheum-node` as
   `healthy` (`health: starting` for their first minute). If `up` ended with
   `orpheum-core is unhealthy`, read the core's log, `docker logs orpheum-core`, and look up its
   last `ERROR` line in
   [setup-problems.md](setup-problems.md#up-says-container-orpheum-core-is-unhealthy).
7. Make the [first admin](#the-first-admin).

The user that runs `docker` here is you, at the terminal. It must be root (or use `sudo`) or be in
the `docker` group. The server itself runs as `APPUSER_PUID`, which needs no Docker access.

To update, follow the server's **Update** page: in the same folder, run
`docker compose pull && docker compose up -d`.

### On a Mac

Docker runs in a virtual machine on a Mac, so the Mac's file publishes the server's ports rather
than sharing the machine's network.

1. **Install Docker.** Install a current
   [Docker Desktop](https://www.docker.com/products/docker-desktop/) or
   [OrbStack](https://orbstack.dev/), and start it once: its icon appears in the menu bar. An old
   Docker Desktop (2.x, from 2020) cannot start the server: its log ends at
   `pthread_create failed: Operation not permitted`. Update it. Both need an administrator to
   install them. On an account without those rights, one beta tester ran the server with
   [colima](https://github.com/abiosoft/colima) and the Docker command-line tools, all in the
   account's own folder; we have not tested that ourselves.
2. **Make the folders.** Open **Terminal** and make a folder for the compose file and one for the
   server's data, and download the file:

   ```sh
   mkdir -p ~/orpheum ~/orpheum-data && cd ~/orpheum
   curl -fL -o compose.yaml https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-mac.yaml
   touch .env && open -e .env
   ```

3. **Write the `.env` file** that TextEdit opens, with your own user name, media folder and time
   zone, and save it:

   ```sh
   PATH_TO_APPDATA=/Users/anna/orpheum-data
   ORPHEUM_MEDIA=/Users/anna/Movies
   TIME_ZONE_VALUE=Europe/Berlin
   ```

   Write each folder in full, from `/Users`, not with `~`. A folder on an external disk is under
   `/Volumes`, such as `/Volumes/Media/Films`. `ORPHEUM_MEDIA_2` to `ORPHEUM_MEDIA_4` are more
   media folders, and may be left out. If macOS asks whether Docker may read a folder in
   **Documents**, **Desktop** or **Downloads**, or on an external disk, allow it.
4. **Start it**: `docker compose up -d`. The first time, it downloads the image, then waits a
   minute or two at `orpheum-core Waiting`. `docker compose ps` then lists `orpheum-core` and
   `orpheum-node` as `healthy`.
5. **Open it.** Find the Mac's address at home in **System Settings → Network** (or run
   `ipconfig getifaddr en0`), such as `192.168.1.30`, and open `http://192.168.1.30:8440` in a
   browser on the Mac or on a phone at home. Make the [first admin](#the-first-admin) with the code
   in `docker logs orpheum-core`. The links the log prints name Docker's virtual machine, which no
   browser reaches: type the code on the page instead.

**Keep it awake.** A Mac that sleeps serves nothing. In **System Settings → Energy** (on a laptop,
**Battery → Options**), turn on **Prevent automatic sleeping when the display is off**, and keep a
laptop on power. Docker Desktop (or OrbStack) must be running, and set to start at login, for the
server to come back after a restart.

**A Mac encodes in software, whatever its chip.** Docker's virtual machine cannot use the Mac's
video hardware, so [hardware encoding](#hardware-encoding) is never offered there. A film the
device can play as it is plays untouched; one that has to be converted, such as a 4K HEVC film
for a browser that cannot play HEVC, is converted by the processor alone, at 720p at most as the
server is first set, and a 4K film may not keep up.

**From away from home**, your router forwards to the Mac: give the Mac a fixed address in your
router first. The server asks the router itself once you name the router on the **Network** page;
until you do, its log says the router is not known. A router with UPnP and NAT-PMP turned off
answers no such request: make the forward by hand.
A forward made by hand on the router points the outside HTTPS port at the Mac's
port `8445`, never `8444` or `8440`: Docker hands the server every request from one address, so
only the port tells it that a request came from outside.

To update, follow the server's **Update** page: in the same folder, run
`docker compose pull && docker compose up -d`.

### On Windows

Docker runs in WSL 2's virtual machine on Windows. So the Windows file publishes the server's
ports, keeps the server's data in a Docker volume, writes a copy of each backup to a `backups`
folder beside the compose file, and shows your media folders as `/media/1` to `/media/4`. Every
command below is for **Terminal** (PowerShell), run one line at a time.

1. **Install WSL.** Open **Terminal** as administrator (right-click **Start**, **Terminal
   (Admin)**) and run `wsl --install`. Restart Windows when it asks.
2. **Install Docker Desktop.** Install
   [Docker Desktop](https://www.docker.com/products/docker-desktop/) with its default settings
   (**Use WSL 2**), start it, and accept its terms. It is ready when its window says **Engine
   running**.
3. **Make the folder.** In **Terminal**, not as administrator:

   ```powershell
   mkdir $HOME\orpheum
   cd $HOME\orpheum
   curl.exe -fL -o compose.yaml https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-windows.yaml
   notepad .env
   ```

4. **Write the `.env` file.** Say **Yes** when Notepad offers to make it, write your own media
   folder and time zone, and save it:

   ```sh
   ORPHEUM_MEDIA=C:/Users/anna/Videos
   ORPHEUM_MEDIA_2=D:/Films
   TIME_ZONE_VALUE=Europe/Berlin
   ```

   Use forward slashes, `/`. `ORPHEUM_MEDIA_2` to `ORPHEUM_MEDIA_4` are more media folders and may
   be left out. The server shows the first folder as `/media/1`, the second as `/media/2`:
   `C:/Users/anna/Videos/Films` is `/media/1/Films`. Run `dir`: it must list `.env`, not
   `.env.txt`.
5. **Start it**: `docker compose up -d`. The first time it downloads the image, then waits a
   minute or two at `orpheum-core Waiting`. `docker compose ps` then lists `orpheum-core` and
   `orpheum-node` as `healthy`.
6. **Allow it through the firewall.** The first start shows a **Windows Security Alert** for
   **Docker Desktop Backend**. Tick both **Private** and **Public**, and press **Allow access**:
   Windows often counts a home network as public. If the alert was closed, open **Windows Defender
   Firewall with Advanced Security**, then **Inbound Rules**, delete both blocking rules named
   **Docker Desktop Backend**, and make a **New Rule…** for the **Program**
   `C:\Program Files\Docker\Docker\resources\com.docker.backend.exe` that allows the connection on
   every profile.
7. **Open it.** `ipconfig` shows the PC's **IPv4 Address**, such as `192.168.1.30`. Open
   `http://192.168.1.30:8440` on the PC or a phone at home, and make the
   [first admin](#the-first-admin) with the setup code that `docker compose logs orpheum-core`
   shows. Type the code on the page: the links in the log name Docker's virtual machine, which no
   browser reaches.
8. **Keep it awake.** In **Settings → System → Power**, set the PC never to sleep when plugged in.
   In Docker Desktop's **Settings → General**, turn on **Start Docker Desktop when you sign in**.

To update, follow the server's **Update** page: in the same folder, run `docker compose pull`,
then `docker compose up -d`.

**Where the data is.** The server's data is in a Docker volume, `orpheum_data`, not in a folder of
Windows, as the server refuses a Windows folder for its database. A copy of each backup the server
makes is in the `backups` folder beside `compose.yaml`, which nothing of Docker's deletes. The
volume, and with it the server's people, libraries and settings, is deleted by
`docker compose down -v`, by **Clean / Purge data** in Docker Desktop's **Troubleshoot** page, and
by uninstalling Docker Desktop; `docker compose down` alone keeps it. Your media is never in it.

**The `backups` folder holds the server's keys.** Each copy there holds everything, the keys that
open the server's secrets and its certificate among them, so a restore from it brings everything
back. Keep the folder as private as the PC itself: whoever has a copy has the server.

**To put a backup back from the web**, while the server runs: as an admin, open **Updates and
backups** and press **Restore a backup…**. It lists the server's backups and the copies in the
`backups` folder, newest first; a backup made elsewhere goes in that `backups` folder first. Choose
one and press **Use this backup**; the server reads it and asks once, **Restore this backup?**,
saying what it brings back, with your own password (and the backups password, where its keys are
sealed). Press **Restore**: the server keeps a backup of what is there now, restarts with the
chosen one, and the page says which came back. Everyone signs in again.

**To put a backup back** from a terminal, in the compose file's folder, on the same PC or a new one:

1. **On a new PC or after the volume was deleted**, install as in steps 1 to 6, with the
   `backups` folder beside `compose.yaml`, and let it start once. Skip this when the server is
   there already.
2. **Stop it**: `docker compose stop`.
3. **Restore the newest backup in the folder.** Run the first line, which says which backup it
   would put back and changes nothing; then the second, which restores it:

   ```powershell
   docker compose run --rm --no-deps orpheum-core restore --instance /var/lib/orpheum/core --from /backups
   docker compose run --rm --no-deps orpheum-core restore --instance /var/lib/orpheum/core --from /backups --yes
   ```

4. **Start it**: `docker compose up -d`.

**From away from home**, your router forwards to the PC: give the PC a fixed address in your router
first. The server asks the router itself once you name the router on the **Network** page. A
forward made by hand on the router points the outside HTTPS port at the PC's
port `8445`, never `8444` or `8440`: Docker hands the server every request from one address, so
only the port tells it that a request came from outside.

### OpenMediaVault

These steps are for OpenMediaVault 7 or 8, and follow omv-extras' own guides for apps such as
Jellyfin. Everything is done in OpenMediaVault's web interface, except installing omv-extras, which
needs a terminal once.

**First, check:** if **Services** has **Compose**, skip to
[Make the shared folders](#make-the-shared-folders). No terminal is needed at all.

#### Install Compose (only if Services has no Compose)

Compose comes from omv-extras, and omv-extras is installed from a terminal. The web interface's
`admin` user cannot sign in over SSH, so first make a user that can.

1. Open **Services > SSH**. Tick **Enabled** and **Password authentication**, and press **Save**.

   After each change, OpenMediaVault shows a yellow bar asking you to apply it. Press its tick
   (**Apply**) every time, or the change does not take effect.
2. Open **Users > Users** and press **+ (Create)**. Give the user a name and a password (type the
   password yourself; never give it to an AI agent). Under **Groups**, add `_ssh` and `sudo`.
   Press **Save**, then apply.

   This user can also be the one the server runs as, later.
3. On your computer, open a terminal (Windows: **PowerShell**; Mac: **Terminal**) and type
   `ssh <the user>@<the address>`, such as `ssh anna@192.168.1.30`. The address is the one in your
   browser's address bar when you open OpenMediaVault. The first time, it asks whether to trust
   the machine: type `yes`. Then type the password; it does not show as you type.

   You should see a prompt. A warning `Could not chdir to home directory` is harmless:
   OpenMediaVault makes users without a home folder.
4. Type `sudo -v` and the password again. The prompt comes back with no message.

   Do this first because the next command's download progress hides sudo's password prompt, so the
   terminal looks finished while it is waiting for the password.
5. Install omv-extras:

   ```sh
   wget -O - https://github.com/OpenMediaVault-Plugin-Developers/packages/raw/master/install | sudo bash
   ```

   It takes a few minutes and ends at the prompt. (At the machine's own keyboard, signed in as
   root, leave out `sudo`.) Type `exit`.
6. Load OpenMediaVault's page again. **System** now has **omv-extras**.
7. Open **System > omv-extras**, switch on **Docker repo**, and press **Save**.
8. Open **System > Plugins**, select **openmediavault-compose**, and press **Install**. Docker comes
   with it. It also installs openmediavault-sharerootfs: leave that installed.

   **Services** now has **Compose**.

You may turn SSH off again in **Services > SSH** once you no longer need a terminal.

#### Make the shared folders

The server needs a folder for its data (`appdata`), and your media's folder (`Media` here). If you
already have them, check where `appdata` is (step 1) and go on to step 4.

**Put `appdata` on a single disk, not on a mergerfs pool.** It holds the server's database, which
needs a feature (a shared memory map of a file) that a mergerfs pool refuses when it is mounted with
`cache.files=off`, as OpenMediaVault's mergerfs plugin mounts its pools. The core then stops with
`disk I/O error (5386)`
([setup-problems.md](setup-problems.md#the-cores-log-says-disk-io-error-5386)). A pool mounted with
`cache.files=partial`, `auto-full` or `per-process` works. The media folder may be on a disk or a
pool; for media on another NAS, see [Films on another NAS](#films-on-another-nas).

1. Open **Storage > Shared Folders**. If the **Absolute Path** column is hidden, turn it on from the
   column menu at the top right of the table.

   A folder on a disk has a path like `/srv/dev-disk-by-uuid-1234abcd-…/appdata`; one on a mergerfs
   pool has a path like `/srv/mergerfs/<pool>/appdata`.
2. Press **+ (Create)** and name it `appdata`. In **File system**, choose an entry that **starts
   with `/dev/`**, such as `/dev/sdb1`: each is a single disk. **Never choose a pool**: a pool is
   listed by its own name (such as `pool`), not as `/dev/…`. A disk that is part of a pool is fine,
   and which disk it is does not matter. Give its **Relative path** (`appdata/`), and press
   **Save**, then apply. Its **Absolute Path**, `/srv/dev-disk-by-uuid-1234abcd-…/appdata`, is the
   one to use.

   - If every data disk is in a pool, the system disk is still listed (the Compose plugin adds it),
     and works for `appdata`; **Storage > File Systems** shows it with the mount point `/`. A data
     disk is better where it has room: `appdata` holds the database, the images and what the server
     converts for playing, and can grow to several gigabytes.
   - The folder shows through the pool too, as `/srv/mergerfs/<pool>/appdata`. Always use its
     `/srv/dev-disk-by-uuid-…` path.
3. To make the media folder, if you have none, press **+ (Create)**. Name it `Media`, choose a disk
   or a pool, give its **Relative path** (`Media/`), and press **Save**, then apply. A pool's
   folders have paths like `/srv/mergerfs/<pool>/Media`, `<pool>` being the name the pool was given
   when it was made.
4. Write down both paths exactly, capitals included. The `/` the **Absolute Path** column shows at
   the end may stay or go: the server reads `…/Media/` and `…/Media` as the same folder.

If your films are in a folder inside a shared folder (`Storage/Video`, say), OpenMediaVault shows
only the shared folder's path. Find the inner folder's path in one of two ways, capitals included:

- make a shared folder for the inner one too, with that folder's **Relative path**
  (`Storage/Video/`): its **Absolute Path** is then the exact path; or
- over SSH, list what the shared folder holds: `ls /srv/mergerfs/<pool>/Storage` shows `Video` as it
  is spelled, so the path is `/srv/mergerfs/<pool>/Storage/Video`.

#### Tell Compose where its files go

1. Open **Services > Compose > Settings**.
2. Under **Compose Files**, choose a **Shared folder** for the compose files themselves: `appdata`,
   or any other (a pool is fine for these). Press **Save**, then apply.

   Do not skip this. Without it, **Save** in **Services > Compose > Files** fails with
   `500 - Internal Server Error: Please set shared folder for file storage.`

#### Choose the user the server runs as

Any existing user except `root` and `admin` works, your own included, even one in the `sudo` group.
The server sees only its own data folder and your media, so what that user may do elsewhere on the
machine gives the server nothing.

If you would rather keep the server's data apart from everything else that user signs in to or
runs, make a user for apps alone, as omv-extras' guide does: **Users > Users**, **+ (Create)**, name
`appuser`, a password (OpenMediaVault asks for one for every user; type it yourself), **Save**, then
apply.

**Never add the user the server runs as to the `docker` group.**

1. Unless told otherwise, the server runs as user 1000 in group 100. On a machine installed from
   OpenMediaVault's own installer, 1000 is the first user made in **Users > Users**, and 100 is the
   group `users`, which OpenMediaVault puts every user it makes in. With that user, there is
   nothing to set.

   For another user, its number is needed: each later user has the next number, in the order they
   were made, but OpenMediaVault's web interface does not show it. To be certain, sign in over SSH
   ([steps 1 to 3 above](#install-compose-only-if-services-has-no-compose)) and type `id <user>`:
   `id appuser` prints `uid=1001(appuser) gid=100(users) …`. Then add `APPUSER_PUID=1001` to your
   values below.
2. Let it read the media folder. Open **Storage > Shared Folders**, select `Media`, and press
   **Permissions**. Give the user *Read-only* or *Read/Write*, and press **Save**, then apply.
   (This does not apply to media on another NAS: see [Films on another NAS](#films-on-another-nas).)

#### Check the ports

OpenMediaVault's own web interface uses port 80, and 443 when its HTTPS is on; omv-extras' guide
moves it to 8443 to free them. Orpheum uses none of these: its plain page is on 8440 and its HTTPS
on 8444. If something else uses 8440, add `ORPHEUM_HTTP_PORT=` with a free port to your values
below. The HTTPS port is changed later, on the server's **Network** page.

#### Add the compose file

1. Gather your values, your own in place of the examples:

   ```sh
   PATH_TO_APPDATA=/srv/dev-disk-by-uuid-1234abcd-…/appdata
   ORPHEUM_MEDIA=/srv/dev-disk-by-uuid-1234abcd-…/Media
   TIME_ZONE_VALUE=Europe/Berlin
   ```

   `PATH_TO_APPDATA` is the `appdata` path you chose, and `ORPHEUM_MEDIA` the media folder's path,
   capitals included. For a user other than 1000, add `APPUSER_PUID=` with its number.
2. Check that **Services > Compose > Settings** has a **Shared folder** under **Compose Files**
   ([where its files go](#tell-compose-where-its-files-go)): without one, **Save** below fails.
3. Open **Services > Compose > Files** and press **Add** (not *Add from example*). Some versions
   open a small menu first: choose **Add** in it. A form opens.
4. In **Name**, type `orpheum`.
5. Open [`orpheum-omv.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-omv.yaml)
   in a text editor, copy all of it, and paste it into **File**. Paste it; do not type it: the
   editor indents as you type, which breaks the file.
6. Tick **Show environment file**. An **Environment** field appears below **File**.

   Do not skip this. Without it, **Up** fails with
   `required variable PATH_TO_APPDATA is missing a value`.
7. Paste your values from step 1 into **Environment**. They belong to this file alone and change no
   other app.
8. Press **Save**.

Instead of the **Environment** field, the first four values may come from OpenMediaVault's global
environment file (**Services > Compose > Files**, **Edit global environment file**), which every app
reads. If omv-extras' guide set them up there, leave them out of **Environment**. Put each value in
one place or the other, not both. If the global file is empty, leave it empty and use
**Environment**.

#### Start it

1. Select the `orpheum` file and press **Up**.

   The first time, it downloads the image, which takes a minute or so. Then the output stops at
   `Container orpheum-core Waiting` for up to a minute or two, while the core starts. That is
   normal; wait for it to finish.
2. Open **Services > Compose > Containers**. You should see three containers:
   - `orpheum-folders`, which prepared the data folder and stopped: *exited* is right;
   - `orpheum-core` and `orpheum-node`, both *healthy*.

   If **Up** ended with `orpheum-core is unhealthy` or `dependency failed to start`, select
   `orpheum-core` and press **Logs**. Its last `ERROR` line says why; look it up in
   [setup-problems.md](setup-problems.md#up-says-container-orpheum-core-is-unhealthy).
3. Make the [first admin](#the-first-admin). The link is in the core's log: select `orpheum-core`
   and press **Logs**. (The link is also in a file in `appdata`, but only the server's user can read
   it, so the log is easier.)

#### Films on another NAS

If your films are on another NAS, shared over NFS or SMB and mounted on OpenMediaVault by
omv-extras' **remotemount** plugin, the steps above hold, with these differences:

- **Keep `appdata` on a local disk.** It cannot be on the network share: `orpheum-folders` cannot
  change the owner of a folder there, and stops with an error.
- **Mount the share so that its reads give up when the NAS is away.** For NFS, open **Storage >
  Remote Mount**, edit the mount, and set **Options** to the whole of
  `ro,nofail,vers=3,soft,timeo=100,retrans=3,nolock`, in place of what is there; press **Save**,
  then apply. (Leave out `ro` if the server is to write there; it only reads.) A share mounted the
  default way (`hard`, or NFS 4.1 and later) makes the server wait for good whenever the other NAS
  is off or rebooting ([why](setup-problems.md#films-on-a-nas-stop-playing-when-the-nas-is-off-or-system-warns-mounted-to-wait-for-its-server-for-good)),
  and the server's **This machine** page (Server › Diagnostics) warns of it.

  `vers=3` needs NFS version 3 turned on in the other NAS's NFS settings. Where it is off, applying
  the mount fails with `mount.nfs: requested NFS version or transport protocol is not supported`,
  and the mount's folder stays empty.
- **`ORPHEUM_MEDIA` is the mount's path**, under `/srv/remotemount/`, such as
  `/srv/remotemount/<name>/Films`.
- **Shared Folders' Permissions do not decide who can read it.** The mount and the other NAS's own
  permissions do. Check that the server's user can read it, over SSH:
  `sudo -u <the user> ls /srv/remotemount/<name>`. It should list your folders, not
  `Permission denied`.

#### Updating on OpenMediaVault

Follow the server's **Update** page, in the admin's menu:

1. Select the `orpheum` file and press **Pull**, then **Up**.
2. If the update brings a newer compose file, the Update page gives it to you with your values in
   it. Keep a copy of your old file, then edit the `orpheum` file, paste the new one over it, press
   **Save**, and press **Up**.

To stop the server, press **Down**. Its data stays in `appdata/orpheum`.

### Synology

**Note**: Unconfirmed. These steps follow Synology's own help pages and have not yet been followed
on a Synology, so a page on yours may look a little different. Please send a report of
how it went, whether it worked or not.

These steps are for DSM 7.2 or newer, with Container Manager. DSM is the Synology's own system: the
pages you see in a browser when you manage it. Container Manager is Synology's app that runs
programs packaged as *containers*; Orpheum is three of them. You need:

- a computer on the same home network as the Synology;
- the name and password you sign in to DSM with, for a user who is an administrator, as the one you
  set the Synology up with is;
- about half an hour.

The paths below, such as `/volume1/video`, are examples: a Synology names each folder after the
volume it is on and the name you gave it, so read your own before you type them.

#### If you get stuck

Stop at the step that went wrong, and write down what you clicked and what the screen showed (a
screenshot helps). Then:

- look for the words of the message in [setup-problems.md](setup-problems.md), which lists what has
  gone wrong in other installs, and the fix;
- if you were invited to the private beta, ask the person who invited you
  ([private beta](#private-beta)). Outside the beta there is no support yet.

Nobody helping you needs your passwords: you type them yourself, on the page that asks.

#### Check your Synology first

1. **Its model and DSM version.** In DSM, open **Control Panel → Info Center**. The **General** tab
   shows the **Model name**, such as `DS218` or `DS920+`, and the **DSM version**. Write both
   down.
2. **If the DSM version is older than 7.2**, update DSM first (**Control Panel → Update &
   Restore**), then come back here.
3. **Container Manager.** Open **Package Center** and search for `Container Manager`.
   - If it is installed already, go on to [Install it on the Synology](#install-it-on-the-synology).
   - If Package Center offers to install it, install it, then go on to
     [Install it on the Synology](#install-it-on-the-synology). Installing it makes a shared folder
     named `docker`, which step 2 uses.
   - If Package Center does not find it, Synology does not offer it for your model. The models it
     does are listed under **Applied Models** on
     [Synology's page for Container Manager](https://www.synology.com/en-global/dsm/packages/ContainerManager).
     Read the next part.

**A model Synology does not offer Container Manager for.** Synology's table
[What kind of CPU does my NAS have](https://kb.synology.com/en-global/DSM/tutorial/What_kind_of_CPU_does_my_NAS_have)
names your model's processor, and its **CPU Arch** column says whether it is 64-bit:

- **A DS118, DS218, DS218play, DS418, DS418j, DS119j or RS819** (the models with a Realtek RTD1296
  or RTD1293 processor, or a Marvell A3720) can run Orpheum, but Synology does not offer Container
  Manager for them. A community script,
  [ContainerManager_for_all_armv8](https://github.com/007revad/ContainerManager_for_all_armv8),
  installs Synology's own Container Manager package on them. It is unofficial: neither Synology
  nor this project supports it, and this project has not tested it. It needs **DSM 7.2 or newer**.
  It runs over SSH, which [step 3](#install-it-on-the-synology) explains; follow the script's own
  page to run it, and do what that page says to do after it: in **Package Center → Settings → Auto
  Update**, stop Container Manager from updating itself. Then Container Manager is installed: go on
  to [Install it on the Synology](#install-it-on-the-synology). The DS119j has 256 MB of memory
  (Synology's table), and this project does not know whether Orpheum runs in so little.
- **A 32-bit model**, whose **CPU Arch** is `armv7` (such as the DS218j and DS216j), cannot run
  Orpheum at all.
- **Any other model** that Package Center does not offer Container Manager for: ask for help
  ([if you get stuck](#if-you-get-stuck)) before you go on.

**A slow model.** The models with a Realtek RTD1296 processor (those above, and the DS220j and
DS420j, which have the same processor) are slow for video, so know this before you start. Their
processor can send a film unchanged to a device that plays it unchanged, at home, which covers most
films on most devices. What it cannot do is re-encode a film while it plays. A device that cannot
play the film's own format, or a link too slow for the film's own size (often the case away from
home), needs a lighter copy made on the fly, and this processor cannot make one as fast as the film
plays. Such a playback stops to wait, again and again. Choosing a lower quality in the player does
not help, because a lower quality is a re-encode too.

**One protection fewer.** Such a model's system is older too (Linux 4.4), and Orpheum runs on it
with one protection fewer. The **This machine** page (Server › Diagnostics) says so for the media machine: "FFmpeg runs without
part of its sandbox, which this machine's kernel does not offer", and that Landlock, which limits
the files FFmpeg may open, needs Linux 5.13 or newer. DSM cannot provide it, so leave it: films play
as they would with it, and the rest of the sandbox still holds. Other Synology models whose DSM runs
a Linux older than 5.13 lack Landlock too, and This machine says so in the same way: DSM 7.2 runs
Linux 3.10 or 4.4 on most models and 5.10 on the newest
([a table of them](https://github.com/007revad/Synology_Information_Wiki/blob/main/pages/Linux-Kernel-in-each-platform-arch.md),
2026-11-25), so expect the note on any Synology.

#### Install it on the Synology

1. **Your media folder's path.** In **File Station**, right-click the shared folder that holds your
   films and series and choose **Properties**. On the **General** tab, **Location** is its path,
   such as `/volume1/video` or `/volume2/Media`. Write it down exactly, capitals included: you type
   it in step 4.
2. **A folder for the server.** In **File Station**, open the `docker` shared folder, which
   Container Manager made. (If there is none, choose **Create → Create shared folder**, which opens
   **Control Panel → Shared Folder**, and make one named `docker`.) In it, make a folder for Orpheum
   named `orpheum` (**Create → Create folder**). Read its **Location** as in step 1, such as
   `/volume1/docker/orpheum`. The server keeps its data in a folder inside it, `data`, which it
   makes itself.
3. **Your user's numbers.** The server runs as your own Synology user, so the files it writes are
   yours and it reads what you may read. For that it needs the user's two numbers: its *uid* (the
   number DSM knows the user by) and its *gid* (the number of the user's main group). DSM shows them
   only to a command typed over *SSH*, which lets your computer type commands on the Synology. You
   need it for one command, and may turn it off after.
   1. Turn on SSH: **Control Panel → Terminal & SNMP**, the **Terminal** tab, tick **Enable SSH
      service**, and press **Apply**.
   2. Find the Synology's address. It is the one in your browser's address bar when you use DSM,
      without the `:5000` after it, such as `192.168.1.30`. If the address bar shows a name instead
      (such as one ending in `quickconnect.to`), open **Control Panel → Info Center**, the
      **Network** tab, which shows the IP address.
   3. On your computer, open a terminal (Windows: **PowerShell**; Mac: **Terminal**) and type
      `ssh <your user>@<the Synology's address>`, such as `ssh anna@192.168.1.30`, then press
      Enter. The user must be an administrator: SSH lets in no other. The first time, it asks
      whether to trust the machine: type `yes`. Then type the password you sign in to DSM with; it
      does not show as you type.
      - If it says `Connection refused`, or nothing happens for a minute, SSH is not on: check step
        1, and that you pressed **Apply**.
      - If it says `Permission denied`, the password was wrong, or the user is not an
        administrator.
   4. Type `id` and press Enter. It shows something like:

      ```text
      uid=1026(<your user>) gid=100(users) groups=100(users),101(administrators)
      ```

      The number after `uid=` is the uid, here `1026`; the number after `gid=` is the gid, here
      `100`. On most Synologys the first user made has exactly these, 1026 and 100, but use the ones
      yours shows. Write them down.
   5. Type `exit`. You may turn SSH off again, by unticking the box of step 1.

   This user must be able to read the media folder: **Control Panel → Shared Folder**, select it,
   **Edit**, the **Permissions** tab, and give the user itself *Read only* or *Read/Write*, then
   press **OK**.
4. **The project.** A *compose file* is a text file that tells Container Manager which containers
   to run and where their files are. Container Manager calls one, with its folder, a *project*.
   1. Open [`orpheum-synology.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-synology.yaml)
      in your browser: it downloads the file. Open the downloaded file in a text editor (Windows:
      right-click it, **Open with**, **Notepad**; Mac: **TextEdit**), select all of it, and copy
      it.
   2. Open **Container Manager → Project → Create**.
   3. Name it `orpheum`. For **Path**, choose the `orpheum` folder from step 2. For **Source**,
      choose **Create docker-compose.yml**.
   4. Paste [the Synology compose file](#the-synology-compose-file) into the editor.
   5. Near its top, under `# Yours`, change three lines to your own, in the editor:

      ```yaml
      media: &media /volume1/video
      user: &user "1026:100"
      time-zone: &timezone Europe/Berlin
      ```

      - after `&media `, the media folder from step 1;
      - between the quotes after `&user `, the uid from step 3, a colon, then the gid: `"1026:100"`;
      - after `&timezone `, your time zone, such as `Europe/London` or `America/New_York`.

      Change only what follows the `&` word; leave the rest of each line as it is, the space after
      the `&` word and the quotes included. The lines that start with `#` are notes for people, and
      change nothing. With a media folder `/volume2/Media`, a user `1027` in group `100` and the
      time in London, the three lines read:

      ```yaml
      media: &media /volume2/Media
      user: &user "1027:100"
      time-zone: &timezone Europe/London
      ```

   6. Press **Next** past the web portal page. On the last page, leave **Start the project once it
      is created** ticked, and press **Done**.

   The first time, it downloads the image, which takes a few minutes. Then, in **Container Manager
   → Container**, `orpheum-folders` has stopped (that is right: it only prepares the data folder),
   and `orpheum-core` and `orpheum-node` are running.

   If instead it stops with an error that says `bind source path does not exist`, the media folder
   is not as you typed it ([the fix](setup-problems.md#up-says-bind-source-path-does-not-exist-and-names-a-folder)).
   If `orpheum-core` is not running, its log says why: step 6 says where it is.
5. **Keep a copy of the whole file** somewhere of your own: make the same three changes in the
   downloaded file, in your text editor, and save it. When an update brings a newer compose file,
   the server's **Update** page gives it to you, and it keeps only the lines under `# Yours`.
6. Make the [first admin](#the-first-admin). The link to open is in the log: **Container Manager →
   Container**, select `orpheum-core`, **Details**, then the **Log** tab. It is on a line that says
   `to finish setting up, open this link in a browser at home`, and looks like
   `http://192.168.1.30:8440/#code=7kqm-2xhp-9rtw`. It is also in `SETUP-CODE.txt` in the `data`
   folder (`/volume1/docker/orpheum/data`), which File Station can download for you to open. Open
   the link in a browser on your home network, and go on with [the first admin](#the-first-admin).

   If the page does not open from your other devices and DSM's firewall is on (**Control Panel →
   Security → Firewall**), allow port 8440 (TCP) and the HTTPS port, 8444 unless you changed it on
   the **Network** page (TCP and UDP).

To change a value later: **Project**, select `orpheum`, **Action → Stop**, then its **YAML
Configurations**. Change the line, press **Save**, then **Action → Build**, which makes the
containers again with the new value. (**Start** alone starts the containers as they were.) If the
project then shows as stopped, press **Action → Start**.

#### Updating on a Synology

Follow the server's **Update** page, in the admin's menu:

1. **Container Manager → Project**, select `orpheum`, press **Stop**, then **Build**. If the
   project then shows as stopped, press **Action → Start**.
2. If the Update page still says the server runs the old version, Container Manager kept the image
   it had. Under **Image**, select the `orpheum` image, press **Action → Update**, then **Build**
   the project again.
3. If the update brings a newer compose file, the Update page gives it to you with your values from
   `# Yours` filled in. Keep a copy of your old file. Then **Project**, stop `orpheum`, open its
   **YAML Configurations**, paste the new file over it, press **Save**, and press **Build**.

#### The Synology compose file

The file is [`orpheum-synology.yaml`](https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-synology.yaml).
It is the [compose file](#one-compose-file) with the values a Synology needs written under
`# Yours`, so it needs no `.env` file, and it keeps its data in the project's own folder. Open the
downloaded file in a text editor to copy it. The ports are under `# Yours` too; every other setting
in the [variables table](#the-variables) keeps its default.

### If an update broke it

Go back to the version before, which your data still works with:

1. **Pin the version before.** The Update page, or the
   [release list](https://github.com/kstenerud/orpheum/releases) on GitHub, names it, such as
   `vX.Y.Z`.
   - On OpenMediaVault, add `ORPHEUM_TAG=vX.Y.Z` to the file's **Environment**.
   - On any other machine with Docker, add it to the `.env` file.
   - On a Synology, in the project's **YAML Configurations**, write `vX.Y.Z` in place of each
     `${ORPHEUM_TAG:-latest}`: the `image:` lines and the line after `--image-tag`.
2. **Start it again**: **Pull** and **Up** on OpenMediaVault, **Stop** then **Build** on a
   Synology, `docker compose pull`, then `docker compose up -d`, elsewhere.
3. **If it does not start** and the core's log says its database needs a newer release, the update
   had already moved the database on. Before it did, the server kept a copy of it,
   `pre-migrate-v<n>.sqlite`, in `orpheum/core/backups/` in the app data folder
   (`data/core/backups/` in the project's folder on a Synology). Stop the server (**Down**, or
   **Stop**). Then restore the copy from a terminal on the machine, as an administrator, with the
   version before, your app data folder and the user the server runs as:

   ```sh
   docker run --rm --user 1000:100 -v /srv/appdata/orpheum:/var/lib/orpheum \
     -v /srv/appdata/orpheum/run:/run/orpheum ghcr.io/kstenerud/orpheum:vX.Y.Z \
     restore --instance /var/lib/orpheum/core --from /var/lib/orpheum/core/backups/pre-migrate-v<n>.sqlite
   ```

   On a Synology the folder is the project's `data` folder, `/volume1/docker/orpheum/data` (and
   `/volume1/docker/orpheum/data/run` for the second), and `sudo` goes before `docker`. The command
   says what it would do; run it again with `--yes` to restore. Then start the server as in step 2.

   On Windows the data is in Docker's volume, not in a folder, so the compose file runs the
   restore, with the version step 1 pinned: in **Terminal**, in the compose file's folder, run the
   first line, which says what it would do, then the second, which restores:

   ```powershell
   docker compose run --rm --no-deps orpheum-core restore --instance /var/lib/orpheum/core --from /var/lib/orpheum/core/backups/pre-migrate-v<n>.sqlite
   docker compose run --rm --no-deps orpheum-core restore --instance /var/lib/orpheum/core --from /var/lib/orpheum/core/backups/pre-migrate-v<n>.sqlite --yes
   ```

The Update page then says your compose file pins a version. Set it back to `latest` once a newer
release fixes what broke.

### Rotating the key that seals the secrets

The server seals its secrets (the TMDB key, the OpenSubtitles login, the DNS provider token, each
person's Trakt link and own link) under a key of its own. Make it a new one when a copy of the key
may have got out without the database, such as a copy of `secret.key` left on another machine.

A backup made with its keys holds both the key and the secrets it seals. If one is lost, a new key
does not take back what was in it: first replace each secret at its source (a new TMDB key, a new
OpenSubtitles password, a new DNS provider token), sign each Trakt link out on Trakt and link it
again, and make each person's own link again. Then rotate the key.

To rotate it:

1. **Stop the server**: **Stop** (or **Down**) on OpenMediaVault or a Synology,
   `docker compose stop` elsewhere.
2. **Rotate the key.** In the compose file's folder (with `sudo` before `docker` on a Synology):

   ```sh
   docker compose run --rm --no-deps orpheum-core secrets rotate --instance /var/lib/orpheum/core
   ```

   It says how many secrets it sealed again. If it is stopped part way, every secret still opens:
   the server finishes or undoes the rotation at its next start.
3. **Start the server** as before.

A backup made before the rotation still holds the old key, which opens that backup's secrets
alone. Delete the backups you no longer trust.

### Hardware encoding

With an Intel or AMD GPU, the node encodes on it:

1. In the node's part of the compose file, uncomment `devices` and `group_add`.
2. Set `RENDER_GID` to the number of the group that owns the GPU's render node.
   `ls -n /dev/dri/renderD128` shows it (often 105 or 106 on Debian). On OpenMediaVault,
   **Users > Groups** lists `render` with its GID.

The node runs as `APPUSER_PUID`, so it needs that group to open the GPU. Adding the app user to
`render` and `video` in **Users > Users**, as omv-extras' Jellyfin guide does, is not enough on its
own, because a container gets only the groups it is given. Without a GPU, films that need preparing
are encoded in software.

With more than one card, the node encodes with VAAPI on the first one that works. To choose another,
pick it under **Card for VAAPI** in the node's part of the **This machine** page (Server › Diagnostics); the node starts again to
try it. If the card chosen does not work, video is encoded in software and the page says so: choose
**Automatic** to go back to the first card that works.

On a Synology:

- Synology's table
  [What kind of CPU does my NAS have](https://kb.synology.com/en-global/DSM/tutorial/What_kind_of_CPU_does_my_NAS_have)
  names your model's processor. An Intel Celeron or Pentium of the J or N series has Quick Sync.
  An AMD Ryzen, an Intel Atom or Xeon, and every ARM processor have no GPU the node can use, and
  encode in software.
- Over SSH ([Synology, step 3](#install-it-on-the-synology)), `ls /dev/dri` lists `renderD128`
  where DSM gives containers the GPU. Where it says `No such file or directory`, DSM does not, and
  the node encodes in software. Reports say DSM gives none on some recent models, such as the
  DS225+ and DS425+
  ([NAS Compares](https://nascompares.com/2025/09/24/how-to-get-hardware-transcoding-back-on-your-synology-nas/),
  2025-09-24).
- The Synology compose file reads no `.env` file, so write the number itself in place of
  `${RENDER_GID}`, inside the quotes: `- "937"` for a group 937. Left as it is, Compose warns that
  `RENDER_GID` is not set and gives the node an empty group.

## The first admin

On its first start, and on every start until someone is made admin, the core prints a **link** that
makes the first admin. It prints one for each of the machine's addresses on your home network, such
as `http://192.168.1.30:8440/#code=7kqm-2xhp-9rtw`.

1. Find the link. It is in:
   - the core's log, on a short line of its own that says
     `to finish setting up, open this link in a browser at home` and ends with the link, just after
     a warning that says `no one can sign in yet`.
     - OpenMediaVault: **Services > Compose > Containers**, `orpheum-core`, **Logs**.
     - Synology: **Container Manager → Container**, `orpheum-core`, **Details**, **Log**.
     - Elsewhere:
       `docker logs orpheum-core 2>&1 | grep -E "to finish setting up|no one can sign in"`.
   - the file **`SETUP-CODE.txt`** in `PATH_TO_APPDATA/orpheum` (on OpenMediaVault, the `orpheum`
     folder in the `appdata` shared folder). Only the server's user can read it, and it is removed
     once the first admin is made.
   - the output of `docker exec orpheum-core orpheum setup-code --instance /var/lib/orpheum/core`,
     which prints the code and, beneath it, the links.
2. Open the link in a browser **on your home network**. A page titled **Set up this server** opens,
   with the one-time setup code already filled in.
3. Type a name and a password. These are what you sign in to Orpheum with: your own, not the NAS's.
   If the page also asks for this server's address in the house, give the address you opened it at.
4. Press **Create the admin**. You are now the admin.

**To start the new server from a backup instead**, on the same page with the setup code filled in or
typed, press **Restore from a backup…** in step 4. A backup made on another server goes in the new
server's backups folder first (on Windows, the `backups` folder beside `compose.yaml`). The page asks
no name or password: it lists the backups, newest first; choose one and press **Use this backup**,
and the server reads it and asks once, **Restore this backup?** (with the backups password, where
its keys are sealed). Press **Restore**: the server restarts with the backup, and its people,
libraries and settings are back. Sign in as the backup's admin.

An admin can administer the server only from the home network. The server learns the machine's
address there from this first browser.

The link works until someone is made admin. If there is no such line in the log and no file, and no
one is admin yet, restart `orpheum-core`: each start writes them again until an admin exists. If
they are gone because the admin was made, sign in as that admin.

The link carries the code after a `#`, which a browser never sends to the server, so no log of the
server or of a proxy holds it. The code is also printed on its own: three groups of four letters and
digits, such as `7kqm-2xhp-9rtw`. Use it when the link does not work: on a machine that shows no
address on the home network, or one you reach by a different address. Open
`http://<the machine's address>:8440` (or the port `ORPHEUM_HTTP_PORT` names) in a browser on your
home network, and type the code on the page.

The machine's address is the one in your browser's address bar when you open the NAS's own page,
without the port after it. If you open that page at `192.168.1.30:5000`, Orpheum is at
`http://192.168.1.30:8440`.

**If the server refuses admin** because it does not count your browser as at home (a VPN, a second
network), open it on the machine itself instead: `http://127.0.0.1:8441`
(`ORPHEUM_THIS_MACHINE_PORT`). That port is open only on the machine's own loopback, and the server
counts it as home. From another computer, run `ssh -L 8441:127.0.0.1:8441 <the machine>` and open
the same address there.

### Your first library

Once the first admin is made, Orpheum takes you through two pages. You can skip each one.

1. **Add your videos.** It lists the folders inside your media folder and offers to make a library
   of each. Tick the ones you want and check the kind it guessed: **Films**, **Series** or
   **Other**. A folder named Movies, Films or Film is guessed as Films, and one named TV, TV Shows,
   Shows or Series as Series. One press makes each ticked library. A folder the server refuses is
   named with the reason, and the others are made. A library holds one kind, so films and series
   are a library each. Below the offer you can instead make one library of a whole folder.
2. **Watching away from home** says what connecting a discovery gives (watching away from home,
   signing in on a TV by a short code, and the household's other people joining by a link), that
   the server works fully at home without one, and that it takes an account at orpheum.cc, by
   invitation during the beta. **Keep using Orpheum locally** ends the first-time pages. **Connect
   to a discovery service for outside access** opens **Network**, where you connect it
   ([Connect it to your account](#connect-it-to-your-account)); the menu reaches the same page
   later, under **Server**.

Posters, descriptions and cast come from TMDB, and are found with nothing to set: Orpheum carries
its own TMDB key. A key of your own, free from your TMDB account's settings, goes under **Server**,
**Settings**, and is used in its place: should TMDB ever stop answering to Orpheum's key, yours
keeps your server's matching going.

Later, **Server**, **Libraries**, **Create a library** makes more, with the same offer above its
form. The scan finds the films as it goes, and they appear in the libraries as it finds them.

## From a catalogue

[`deploy/catalogue/`](../../deploy/catalogue/README.md) holds the same compose file packaged for
Portainer's app templates and CasaOS's app store. They ask for the same values; the server learns
its address at home, as above.

## From away from home (optional)

At home, devices reach the server directly. To reach it from away, you pair the server with your
Orpheum account at orpheum.cc, from the server's **Network** page (in the menu, under
**Server**), as an admin at home. Devices away from home then sign in at orpheum.cc with your household's name,
and reach the server over WebRTC, with no port to open.

An account needs an invitation. During the closed beta, the project's owner sends them, to about
ten people; the beta opens to the public later.

To reach your server from away without that service, you can run a discovery of your own, and a
relay of your own, on a small VPS. [`deploy/discovery/`](../../deploy/discovery/README.md) is the
guide, under *A household's own discovery* and *Your own relay*.

Your router's address, on the **Network** page under **Connection details**, lets the server ask the
router to forward its HTTPS port, which helps where the router allows it. Where a device and the
server cannot reach each other directly, the service's relay carries the film between them, still
encrypted from one to the other; a direct path is faster, so the forwarded port is worth having.

### Your account at orpheum.cc

1. Open the invitation link you were sent. It opens `account.orpheum.cc`, at **Make your Orpheum
   account**.
2. Type your e-mail address and a password of at least 15 characters. This password is the
   account's own, not the server's.
3. Under **Choose your realm**, type your household's name: the name your household signs in to
   your server by. It is 5 to 32 letters and digits, with hyphens between them, such as `annanas`.
   It is yours alone and cannot be changed, so choose it with care.
4. Press **Make my account**.
5. Open the link in the e-mail the service sends you, within 24 hours. (**Send a new link** on your
   account's page sends another.) An account not verified within 7 days is deleted.

An invitation's link lasts 14 days and makes one account. A link that has lapsed or was used says
"this invitation has expired or was used; ask for a new one". Ask whoever invited you: they can send
another link for the same invitation.

### Connect it to your account

With the server installed and you its admin, on a computer at home:

1. **Connect.** In Orpheum, at `http://<the machine's address>:8440`, open the menu, then under
   **Server**, **Network**, and press **Connect**. If it asks for **Your password**, the one
   you sign in to Orpheum with, type it and press **Connect** again.
2. **Link it.** Your browser goes to `account.orpheum.cc`, at **Link your server**. Sign in to your
   account there if it asks. The page names your server and its fingerprint, which the server's
   Network page shows too. If your account has no household name yet, choose it here (see
   [Your account](#your-account-at-orpheumcc), step 3). Press **Link**.
3. **Done.** The page says **Your server is linked** and stays there. **Go to orpheum.cc** opens
   the page your household signs in at from anywhere
   ([Watching](#watching)).

**Link another way**, on the Network page, is the older way, for a discovery that has no
**Link** page: connect there with your password, make a key on your account's page, and type it
under **Your account's key** (a discovery of your own asks for **The discovery's key**, which
its guide says how to print).

#### Installing again, on the same account

An account holds one server. A server installed afresh (a new NAS, or the same one wiped) is a new
server to the account, even with the same name: connect it as above. **Link your server** says it
takes the place of your account's server, and once linked, the old one is no longer found. Each
device that signed in through orpheum.cc before is told once, at its next sign-in, that the server
has changed, and goes on to the new one. The new server has its own users: sign in with the names
and passwords you gave it.

### Watching

Any device with a current browser can watch: **Chrome or Edge 120, Firefox 140, or Safari 17.1**
(on macOS, iPhone and iPad) or newer. An older one says the browser is too old
([the page is blank](setup-problems.md#the-page-is-blank-or-says-this-browser-is-too-old-for-orpheum)).

- **At home**, open `http://<the machine's address>:8440`. The page notes that plain http turns
  some features off; **Dismiss** hides the note, and the browser remembers it.
- **Anywhere**, open `https://orpheum.cc` and sign in with your **Household**, your **Username** and
  your **Password** on the server. This works once the claim is done.
- **On a TV**, where a password is hard to type, open the same address and choose **Get a code**.
  Scan the code it shows with a phone that is signed in, and tap **Activate**. Or enter the code on
  a signed-in phone or computer under **Devices**, **Activate a device**.

To add someone, open the menu, then under **Server**, **People**, press **Invite someone**: it makes
a link for them. Each person signs in once at home, or through their own link, before signing in by
the household works for them
([why](setup-problems.md#signing-in-by-household-says-the-household-name-or-password-is-wrong-just-after-the-household-was-given-or-changed)).

## The install script

The install script is the other way to install, from a terminal on the machine. Run it as a user in
the `docker` group, or as root: that is the user you are signed in as at the terminal. It needs
`curl`, `ssh-keygen`, `docker` and `awk`, and says which is missing if one is.

Before it runs anything of Orpheum's, it checks that the release it installs is the one Orpheum's
publisher signed, and pulls the image by that release's digest, so an image swapped on the way is
refused.

1. If you want to read the script before running it, download it and open it:

   ```sh
   curl -fsSLO https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-install.sh
   less orpheum-install.sh
   ```

   Then run it with your media folders, one `--media` for each:

   ```sh
   sh orpheum-install.sh --media /path/to/films --media /path/to/shows
   ```

2. Or run it straight from the download:

   ```sh
   curl -fsSL https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-install.sh \
     | sh -s -- --media /path/to/films --media /path/to/shows
   ```

It installs the latest release. To install one version instead, run that version's image's own
script, using its tag, such as `vX.Y.Z` from the
[release list](https://github.com/kstenerud/orpheum/releases); this skips the signature check,
since you name the image yourself:

```sh
docker run --rm ghcr.io/kstenerud/orpheum:vX.Y.Z install-script \
  | sh -s -- --media /path/to/films --media /path/to/shows
```

The script:

- writes the deployment into `~/orpheum` (`--dir` names another folder);
- finds the machine's address and its router itself;
- starts the server;
- reports what the machine has (Landlock, a GPU, IPv6);
- asks at the terminal for the first admin and, optionally, your account's key. With no terminal,
  it prints the setup code instead.

Run again, it updates to the latest release, keeping everything. Media folders are seen inside
the containers at their own paths, so a library names the same path the machine does.
