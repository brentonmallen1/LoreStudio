"""Developer ID signing and notarization of the macOS app (used by build.py, only when asked).

Signing is on when APPLE_SIGNING_IDENTITY is set (the certificate is already in a keychain:
see desktop/README.md); notarization is on as well when APPLE_API_KEY, APPLE_API_ISSUER and
APPLE_API_KEY_PATH are set. Without them build.py keeps its ad-hoc signature.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

ENTITLEMENTS = Path(__file__).resolve().parent / "src-tauri" / "entitlements.plist"
MACHO_MAGIC = {b"\xcf\xfa\xed\xfe", b"\xce\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca"}


def identity() -> str:
    return os.environ.get("APPLE_SIGNING_IDENTITY", "")


def can_notarize() -> bool:
    return bool(identity() and all(os.environ.get(k) for k in ("APPLE_API_KEY", "APPLE_API_ISSUER", "APPLE_API_KEY_PATH")))


def without_apple(env: dict[str, str] | None = None) -> dict[str, str]:
    """The environment with Tauri's own signing switches removed: the backend is copied in after
    Tauri is done, so signing here, once, over the finished app is the only signature that holds."""
    return {k: v for k, v in (env or os.environ).items() if not k.startswith("APPLE_")}


def _run(cmd: list[str]) -> None:
    print(f"\n$ {' '.join(cmd)}", flush=True)
    subprocess.run(cmd, check=True)


def _is_macho(path: Path) -> bool:
    if path.is_symlink() or not path.is_file():
        return False
    with path.open("rb") as f:
        return f.read(4) in MACHO_MAGIC


def _sign(path: Path, entitlements: bool = True) -> None:
    cmd = ["codesign", "--force", "--timestamp", "--options", "runtime", "--sign", identity()]
    if entitlements:
        cmd += ["--entitlements", str(ENTITLEMENTS)]
    _run([*cmd, str(path)])


def sign_app(app: Path) -> None:
    """Sign every binary in the app inside-out with the hardened runtime, then the app itself
    (not --deep: that would sign the nested ones again without their entitlements)."""
    nested = sorted((p for p in app.rglob("*") if _is_macho(p)), key=lambda p: -len(p.parts))
    for path in nested:
        _sign(path)
    _sign(app)
    _run(["codesign", "--verify", "--deep", "--strict", "--verbose=2", str(app)])


def notarize(path: Path) -> None:
    """Send an app (zipped) or a dmg to Apple, wait for the verdict, then staple the ticket."""
    upload = path
    if path.suffix == ".app":
        upload = path.with_suffix(".notarize.zip")
        _run(["ditto", "-c", "-k", "--keepParent", str(path), str(upload)])
    key = ["--key", os.environ["APPLE_API_KEY_PATH"], "--key-id", os.environ["APPLE_API_KEY"]]
    _run(["xcrun", "notarytool", "submit", str(upload), *key, "--issuer", os.environ["APPLE_API_ISSUER"], "--wait"])
    if upload != path:
        upload.unlink()
    _run(["xcrun", "stapler", "staple", str(path)])


def sign_dmg(dmg: Path) -> None:
    _sign(dmg, entitlements=False)
