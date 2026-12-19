# LoreStudio for the desktop

LoreStudio as a desktop app. Releases offer it for **macOS on Apple silicon** and **Windows x64**; the build also
makes Linux (built and smoke-tested in CI, not yet tried by hand) and Intel Macs (untested),
not published until they've been tried.
It's the same web app the Docker image serves, in its own window, over its own copy of the
backend. Python, WeasyPrint's
libraries, spaCy and its English model, and pandoc are all inside the app. Only Ollama, for
the AI features, is installed separately.

## Build it

The app is built on the platform it's for. Installers land in `build/desktop/out/`:

| Platform | Command | Needs | Makes |
|---|---|---|---|
| macOS (Apple silicon or Intel) | `just desktop` | Rust, Node, uv, `brew install pango` | `LoreStudio_<version>_macos-<arch>.dmg` (about 140 MB) |
| Linux, from any machine with Docker | `just desktop-linux` | Docker | `.AppImage` (about 240 MB) and `.deb` (about 190 MB), for the machine's architecture |
| Windows | `python desktop/build.py` | Rust, Node, uv, MSYS2 with `mingw-w64-ucrt-x86_64-pango`, and `LORESTUDIO_LIBS` set to MSYS2's `ucrt64\bin` | `…_windows-x64-setup.exe` |
| On GitHub | Actions › Desktop apps › Run workflow, or publish a release | | By hand: the platforms picked under `targets` (`tested` is macOS arm64, Windows x64 and Linux x64), as artifacts. A release: what `RELEASED` in `desktop.yml` lists (macOS arm64 and Windows x64), attached to it |

`just desktop --version 2026.10.3` stamps a release's version. Without one, the build is a
development build ("dev"). `just desktop-backend` rebuilds only the frozen backend, and
`just desktop-smoke` runs it with no window (below).

## Installing a downloaded build

1. Open `LoreStudio.dmg` and drag **LoreStudio** onto **Applications**.
2. Open LoreStudio. macOS says it can't verify the app, because LoreStudio isn't signed
   with an Apple Developer ID. Click **Done**.
3. Open **System Settings → Privacy & Security**. Scroll down to the Security section, where
   it says "LoreStudio" was blocked, then click **Open Anyway** and confirm with your password
   or Touch ID.
4. LoreStudio opens, and from then on it opens like any other app. A new version
   downloaded by hand asks once again; one installed from inside the app (below) does not.

If you're comfortable in Terminal, `xattr -dr com.apple.quarantine /Applications/LoreStudio.app`
does the same as step 3.

**On Windows**, run the setup `.exe`. SmartScreen may say "Windows protected your PC", because
the app isn't signed with a code-signing certificate. Click **More info**, then **Run anyway**.

**On Linux**, either make the AppImage executable and run it
(`chmod +x LoreStudio_*.AppImage && ./LoreStudio_*.AppImage`), or install the `.deb`
(`sudo apt install ./LoreStudio_*.deb`) on Debian and Ubuntu.

Your stories live outside the app, so installing a new version over an old one keeps them.
They're in `~/Library/Application Support/app.lorestudio.desktop` on macOS,
`%APPDATA%\app.lorestudio.desktop` on Windows, and `~/.local/share/app.lorestudio.desktop`
on Linux.

## Signing and notarizing the macOS app

`desktop.yml` signs the macOS app with an Apple Developer ID and notarizes it when the
secrets below exist, and builds the ad-hoc-signed app described above when they don't: one
workflow, the secrets decide. You need a paid Apple Developer Program membership.

**What it does** (`desktop/macsign.py`, called by `build.py` after the backend is copied in):
every binary in the app (the frozen backend's libraries, Python, pandoc) is signed with the
hardened runtime and the entitlements in `src-tauri/entitlements.plist`
(`allow-unsigned-executable-memory` and `disable-library-validation`, which the frozen Python
needs), then the app, then it is notarized and stapled; the `.dmg` is signed, notarized and
stapled too. Tauri's own signing is switched off for this build, because the backend is added
after Tauri finishes and would break its signature.

**Repository secrets** (Settings › Secrets and variables › Actions):

| Secret | What |
|---|---|
| `APPLE_CERTIFICATE` | The Developer ID Application certificate and its private key, as a base64 `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | The password you gave the `.p12` when exporting it |
| `APPLE_SIGNING_IDENTITY` | The certificate's name, e.g. `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_API_KEY_CONTENT` | The whole text of the App Store Connect `.p8` key file |
| `APPLE_API_KEY` | That key's Key ID |
| `APPLE_API_ISSUER` | Your Issuer ID |

With the first three the app is signed; with all six it is notarized as well (and Gatekeeper
stops warning). Without `APPLE_CERTIFICATE` nothing changes.

**The certificate as base64 `.p12`:**

1. In developer.apple.com › Certificates, create a **Developer ID Application** certificate
   (upload a certificate signing request from Keychain Access › Certificate Assistant) and
   install the downloaded `.cer` by double-clicking it.
2. In Keychain Access › My Certificates, select the certificate (with its private key under
   it) and **File › Export Items…** as a `.p12`, with a password.
3. `base64 -i certificate.p12 | pbcopy` and paste it as `APPLE_CERTIFICATE`.
   `security find-identity -v -p codesigning` prints the name for `APPLE_SIGNING_IDENTITY`.

**The App Store Connect API key:** in appstoreconnect.apple.com › Users and Access ›
Integrations › App Store Connect API, create a key with the **Developer** role. Note the
**Issuer ID** (top of the page) and the **Key ID**, and download the `.p8` (once only).
`APPLE_API_KEY_CONTENT` is the file's text, including its `BEGIN`/`END PRIVATE KEY` lines.

**Verify a build** (unzip the `.app.tar.gz`, or mount the `.dmg`):

```bash
codesign --verify --deep --strict --verbose=2 LoreStudio.app   # silent or "valid on disk"
codesign -dv --entitlements - LoreStudio.app                    # Authority = Developer ID, flags=runtime
spctl -a -vv LoreStudio.app                                     # accepted, source=Notarized Developer ID
xcrun stapler validate LoreStudio.app                           # The validate action worked!
xcrun stapler validate LoreStudio_*.dmg
```

If notarization fails, the workflow log has the submission id: run
`xcrun notarytool log <id> --key AuthKey.p8 --key-id <key id> --issuer <issuer id>` to see
which file Apple rejected (usually a binary the signing missed).

**Windows** has no signing step. When one is added it needs a code-signing certificate (an
OV/EV certificate, or Azure Trusted Signing), its secrets mapped to env in the same way
(`HAVE_…` flag, then an `if:` on it), and Tauri's `bundle.windows.signCommand` (or
`certificateThumbprint`) in the build config so the setup `.exe` is signed before the updater
signature is made.

## Updating

When a new release is out, **Settings › About and updates** (and a line in the logo menu) says
so, after **Check now** or the daily check if it's switched on under Automatic work.
**Install and restart** downloads the new app, checks its signature, replaces this one and
opens it again. Your stories and settings stay in the data folder, and the database is copied
to `backups/` before the new version upgrades it.

The app is told about a release only once its desktop build is attached to it, a few minutes
after the release is published. Downloading the new `.dmg` and dragging it over the old app
works too.

## How it fits together

| Piece | Where | What it does |
|---|---|---|
| The shell | `src-tauri/src/main.rs` | Tauri 2. Starts the backend, shows `splash/` until it answers, signs the window in, routes downloads and new windows |
| The backend's entry | `backend/lorestudio_desktop.py` | Sets up the data folder, secrets, fonts and bundled libraries, then serves the API and the web app on `127.0.0.1` |
| The freeze | `backend/lorestudio-backend.spec` | PyInstaller, as a folder (one file would unpack itself on every launch) |
| The build | `build.py` (`just desktop`, CI's `desktop.yml`) | Web app, pandoc for the platform, freeze, Tauri, the installers |
| Linux builder | `linux.Dockerfile` (`just desktop-linux`) | Ubuntu 22.04 with Tauri's and Pango's libraries, as CI's runner |

### The shell and the backend

- **One copy at a time.** Opening LoreStudio while it's running brings its window forward. A second copy would start a second backend on the same database.
- **Data:** the database, uploads and backups live in the app's data folder (listed under "Installing a downloaded build" above).
- **The backend's output** goes to `backend.log` in that folder, from the latest launch. If the backend stops before it's ready, the starting page says so at once and names the file. (On Windows the app has no console, so without the file the backend would have no stdout at all, and uvicorn's logging won't start without one.)
- **Port:** the app keeps the same `127.0.0.1` port from launch to launch, stored in `.port` in that folder. The window's storage (theme, panel layout, the unsaved-draft buffer) belongs to its address, so a new port would start it empty.
- **Exports** open a Save dialog, starting in Downloads under the name the app gave the file. Cancelling it cancels the export.
- **Updates:** the app's pages may call one shell command, `install_update`, and only from the backend's own address. The permission is granted at start, once the port is known. The command uses Tauri's updater: it reads `latest.json` from the latest release, downloads that platform's app, checks it against the public key in `tauri.conf.json`, puts it in place, stops the backend and restarts.
- **Signing in:**
  - Each launch makes a random key and gives it to the backend in an environment variable, so it never shows in `ps`.
  - The window opens `/desktop/open?key=…` once, which signs it in as the local admin.
  - The admin password is random and kept in the data folder; nobody types it.
- **Quitting:**
  - The shell asks the backend to stop with `POST /desktop/quit`, which needs the launch key. Windows has no SIGTERM, so every platform uses this.
  - The backend shuts down and folds SQLite's write-ahead log into `lorestudio.db`. If it doesn't stop within 10 seconds, the shell ends it.
  - If the shell dies without asking, the backend notices and stops itself the same way. On macOS and Linux it sees it has been handed to a new parent; on Windows it waits on the shell's process handle.

### Libraries and tools inside the bundle

- **WeasyPrint's libraries** (Pango, HarfBuzz, fontconfig, GLib) are copied from the build machine: Homebrew on macOS, MSYS2's UCRT64 on Windows, the distribution's packages on Linux.
  - PyInstaller copies each one with everything it links to, set to load from inside the bundle.
  - WeasyPrint asks for them by bare name, so the entry script points those names at the bundled copies. On Windows it also adds the bundle to the DLL search path.
- **The interface fonts** are part of the web app (`frontend/src/fonts/`, from `just fonts`), so the window needs no network for them.
- **PDF fonts** come from the computer's own font folders, through a fontconfig file the backend writes at start. Its serif, sans and mono lists name what each platform usually has; the PDF uses Georgia on macOS and DejaVu Serif on a plain Ubuntu.
- **HarfBuzz on macOS:** Pillow carries an older copy under the same name. The spec replaces it with Homebrew's, so WeasyPrint's font subsetting loads. On Ubuntu 22.04 HarfBuzz is too old for subsetting, and WeasyPrint uses fontTools instead.
- **On macOS the backend is copied in with `ditto`, not as a Tauri resource:** Tauri copies a symlink as a second file, and two copies of one library must never load into one process. Windows and Linux use Tauri's resources; Windows builds have no symlinks, and Linux resolves a library by its name, so it never loads a second copy.
- **pandoc** is the official standalone build for each platform, which links only to the system's own libraries.

## Releases and the update key

A published release runs `desktop.yml`. Each platform's job builds the installers and, with
the `TAURI_SIGNING_PRIVATE_KEY` secret, signs what the updater installs: on macOS the app as
`LoreStudio_<version>_macos-arm64.app.tar.gz`, elsewhere the setup `.exe` or the AppImage.
A last job gathers every platform into `latest.json` and attaches it to the release.

The key pair was made with `npx tauri signer generate`. Its public half is in
`src-tauri/tauri.conf.json`; the private half is the repository secret, with a copy in
`~/.tauri/lorestudio-updater.key` on the machine that made it. **Keep a copy somewhere safe.**
Installed apps accept only updates signed with it: with a new key, everyone has to download
the next version by hand once.

## Checking a build

`just desktop-smoke` (`smoke.py`) runs the frozen backend as the shell does, on a fresh data
folder and with only the system's own paths: it waits for it to answer, exports the demo story
in every format and runs spaCy (`backend/check_exports.py`), then asks it to quit and checks
the database was checkpointed. CI runs it on every platform after building. By hand:

```bash
# The frozen backend on its own, with no Homebrew in sight:
env -i HOME=$HOME PATH=/usr/bin:/bin LORESTUDIO_DESKTOP_KEY=$(openssl rand -hex 32) \
  build/desktop/dist/lorestudio-backend/lorestudio-backend --port 18091 --data-dir /tmp/ls-desktop
python3 desktop/backend/check_exports.py 18091 /tmp/ls-desktop   # exports and spaCy
```

To try an update without a release, build two versions under another identifier (its own
data folder), in another Cargo folder (an app running from the usual one is left alone), and
point the updater at a local server:

```bash
cat > /tmp/uptest.json <<'JSON'
{"identifier": "app.lorestudio.desktop.uptest",
 "plugins": {"updater": {"endpoints": ["http://127.0.0.1:8899/latest.json"],
                         "dangerousInsecureTransportProtocol": true}}}
JSON
export CARGO_TARGET_DIR=/tmp/ls-target LORESTUDIO_TAURI_CONFIG=/tmp/uptest.json
export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/lorestudio-updater.key)"
python3 desktop/build.py --version 2026.10.0   # install this one; then build the next:
python3 desktop/build.py --version 2026.10.9   # → build/desktop/update/macos-arm64.json
```

Write `latest.json` from that entry with the `url` on `http://127.0.0.1:8899/`, serve
`build/desktop/out/` there (`python3 -m http.server 8899`), and set the older app's
`update_check` row in `app_settings` to `{"latest": "2026.10.9", "desktop_ready": true}`.

## Trying a Windows or Linux build

Run the workflow by hand with `targets: tested` and download `lorestudio-windows-x64` and
`lorestudio-linux-x64` from the run. One Windows 11 machine tries both: Linux runs in WSL2,
which shows Linux windows on the Windows desktop (WSLg).

- **Windows:** run the setup `.exe` (More info → Run anyway).
- **Linux in WSL:** `wsl --install -d Ubuntu-24.04` once, then in Ubuntu
  `sudo apt install ./LoreStudio_dev_linux-x64.deb` and open LoreStudio from the Start menu's
  Ubuntu folder, or run the AppImage with `--appimage-extract-and-run` (WSL has no FUSE).

On each, check:

1. The splash, then the library with Learn LoreStudio and Learn Screenplays, already signed in.
2. Export PDF, Word and EPUB: a Save dialog opens in Downloads, and the files open.
3. A character's dialogue analysis runs (spaCy).
4. Opening LoreStudio again brings the open window forward.
5. Quit and reopen: the theme, the panel layout and the stories are still there.
6. After quitting, no `lorestudio-backend` is left running (Task Manager, or `pgrep -a lorestudio`).

## Not done yet

- **No Developer ID yet.** Until the signing secrets exist (above), the app is signed ad hoc, so a downloaded copy is approved once in Privacy & Security (above). The signature must stay valid, which is why the build re-signs the app after copying the backend in: a broken one reads "damaged", with no Open Anyway. With the secrets, the same workflow signs and notarizes it.
- **Tested so far:** macOS on Apple silicon and Windows 11 x64, the whole app by hand. Linux x64: built and smoke-tested in CI; the window is untested (the WSL steps above). Linux arm64: built in Docker, with the backend from inside the AppImage run on a bare Ubuntu 22.04. Intel Macs: untested.
- **Start-up problems** show in `shell.log` (the shell's steps) and `backend.log` (the backend's output) in the data folder.
- **No menu bar items** beyond Tauri's defaults.
