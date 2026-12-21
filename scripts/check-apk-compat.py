#!/usr/bin/env python3
"""Validate release APKs for modern Android compatibility (Android 15-17+).

Checks performed on every APK passed on the command line:
  * package name, versionName and versionCode match the expected release
  * minSdk / targetSdk / compileSdk values are sane (minSdk 24, targetSdk >= 35,
    compileSdk >= 37 so the build is made against Android 17)
  * hardened manifest attributes are in place (no debuggable app, backups
    disabled, cleartext traffic disabled, network security config present)
  * every 64-bit native library (arm64-v8a, x86_64) is ELF64 with PT_LOAD
    segments aligned to 16 KB (required on 16 KB page-size devices shipping
    with Android 15+ / Android 17); 32-bit libraries (armeabi-v7a, x86) are
    checked as ELF32 with 4 KB alignment
  * an APK Signing Block v2 signature is present and its signer certificate
    matches the pinned release certificate SHA-256

Only the Python standard library is used so the script runs on CI runners and
Termux alike.

Usage:
  python3 scripts/check-apk-compat.py [--version X.Y.Z] [--version-code N] APK...
"""

from __future__ import annotations

import argparse
import hashlib
import struct
import sys
import zipfile
from pathlib import Path

EXPECTED_PACKAGE = "app.openbotmobile.mobile"
EXPECTED_CERT_SHA256 = "86214ba845c21d69299bddb0ca2238c5fc25641d138a5777cc0e6c227c9bf73f"
APK_SIG_BLOCK_MAGIC = b"APK Sig Block 42"
APK_SIGNATURE_SCHEME_V2_ID = 0x7109871A
PAGE_SIZE_4KB = 0x1000
PAGE_SIZE_16KB = 0x4000
# ABI -> (ELF class, required PT_LOAD alignment, label)
ABI_REQUIREMENTS = {
    "arm64-v8a": (2, PAGE_SIZE_16KB, "ELF64/16 KB"),
    "x86_64": (2, PAGE_SIZE_16KB, "ELF64/16 KB"),
    "armeabi-v7a": (1, PAGE_SIZE_4KB, "ELF32/4 KB"),
    "x86": (1, PAGE_SIZE_4KB, "ELF32/4 KB"),
}

# ResXMLTree value types
TYPE_REFERENCE = 0x01
TYPE_STRING = 0x03
TYPE_INT_DEC = 0x10
TYPE_INT_HEX = 0x11
TYPE_INT_BOOLEAN = 0x12


def parse_string_pool(data: bytes, off: int) -> list[str]:
    _typ, header_size, _size = struct.unpack_from("<HHI", data, off)
    count, _style_count, flags, strings_start, _styles_start = struct.unpack_from("<IIIII", data, off + 8)
    offsets = struct.unpack_from(f"<{count}I", data, off + header_size)
    utf8 = bool(flags & 0x100)
    base = off + strings_start
    strings: list[str] = []
    for rel in offsets:
        p = base + rel
        if utf8:
            # UTF-16 length (1 or 2 bytes), then UTF-8 byte length (1 or 2 bytes).
            first = data[p]
            p += 2 if first & 0x80 else 1
            second = data[p]
            if second & 0x80:
                n = ((second & 0x7F) << 8) | data[p + 1]
                p += 2
            else:
                n = second
                p += 1
            strings.append(data[p : p + n].decode("utf-8", "replace"))
        else:
            n = struct.unpack_from("<H", data, p)[0]
            p += 2
            if n & 0x8000:
                n = ((n & 0x7FFF) << 16) | struct.unpack_from("<H", data, p)[0]
                p += 2
            strings.append(data[p : p + 2 * n].decode("utf-16le", "replace"))
    return strings


def attr_value(strings: list[str], raw: int, value_type: int, value_data: int):
    if value_type == TYPE_STRING and value_data < len(strings):
        return strings[value_data]
    if value_type == TYPE_INT_BOOLEAN:
        return value_data != 0
    if value_type in (TYPE_INT_DEC, TYPE_INT_HEX):
        signed = value_data if value_data < 0x80000000 else value_data - 0x100000000
        return signed
    if value_type == TYPE_REFERENCE:
        return f"@0x{value_data:08x}"
    if raw != 0xFFFFFFFF and raw < len(strings):
        return strings[raw]
    return value_data


def parse_manifest_axml(data: bytes) -> dict[str, dict[str, object]]:
    """Return attributes for <manifest>, <uses-sdk> and <application>."""
    if len(data) < 8 or struct.unpack_from("<H", data, 0)[0] != 0x0003:
        raise ValueError("not a binary AndroidManifest.xml")
    _ftype, file_header, _fsize = struct.unpack_from("<HHI", data, 0)
    off = file_header
    strings: list[str] = []
    wanted = {"manifest", "uses-sdk", "application"}
    result: dict[str, dict[str, object]] = {}
    while off + 8 <= len(data):
        ctype, header_size, chunk_size = struct.unpack_from("<HHI", data, off)
        if chunk_size < 8:
            break
        if ctype == 0x0001:
            strings = parse_string_pool(data, off)
        elif ctype == 0x0102:
            name_idx = struct.unpack_from("<I", data, off + 20)[0]
            name = strings[name_idx] if name_idx < len(strings) else ""
            if name in wanted:
                attr_start, attr_size, attr_count = struct.unpack_from("<HHH", data, off + 24)
                attrs: dict[str, object] = {}
                base = off + header_size + attr_start
                for i in range(attr_count):
                    a = base + i * attr_size
                    _ns, aname, raw, _vsize, _res0, vtype, vdata = struct.unpack_from("<IIIHBBI", data, a)
                    key = strings[aname] if aname < len(strings) else f"attr_{aname}"
                    attrs[key] = attr_value(strings, raw, vtype, vdata)
                result.setdefault(name, {}).update(attrs)
        off += chunk_size
    return result


def elf_load_alignments(data: bytes) -> tuple[int, list[int]]:
    """Return (ELF class, PT_LOAD alignments) for an ELF image."""
    if len(data) < 52 or data[:4] != b"\x7fELF":
        raise ValueError("not an ELF file")
    elf_class = data[4]
    if elf_class == 2:  # ELF64
        phoff = struct.unpack_from("<Q", data, 0x20)[0]
        phentsize, phnum = struct.unpack_from("<HH", data, 0x36)
        align_fmt, align_off = "<Q", 48
    elif elf_class == 1:  # ELF32
        phoff = struct.unpack_from("<I", data, 0x1C)[0]
        phentsize, phnum = struct.unpack_from("<HH", data, 0x2A)
        align_fmt, align_off = "<I", 28
    else:
        raise ValueError("unknown ELF class")
    alignments: list[int] = []
    for i in range(phnum):
        a = phoff + i * phentsize
        p_type = struct.unpack_from("<I", data, a)[0]
        if p_type == 1:  # PT_LOAD
            alignments.append(struct.unpack_from(align_fmt, data, a + align_off)[0])
    return elf_class, alignments


def extract_v2_cert_sha256(apk_bytes: bytes) -> str | None:
    """Return the SHA-256 of the first signer certificate in the APK Signature Scheme v2 block."""
    magic_at = apk_bytes.rfind(APK_SIG_BLOCK_MAGIC)
    if magic_at < 24:
        return None
    block_size = struct.unpack_from("<Q", apk_bytes, magic_at - 8)[0]
    start = magic_at + 8 - block_size
    if start < 0 or struct.unpack_from("<Q", apk_bytes, start)[0] != block_size:
        return None
    pos = start + 8
    pairs_end = magic_at - 8
    while pos + 12 <= pairs_end:
        pair_len = struct.unpack_from("<Q", apk_bytes, pos)[0]
        pair_id = struct.unpack_from("<I", apk_bytes, pos + 8)[0]
        value = apk_bytes[pos + 12 : pos + 8 + pair_len]
        pos += 8 + pair_len
        if pair_id != APK_SIGNATURE_SCHEME_V2_ID or len(value) < 8:
            continue
        signers_len = struct.unpack_from("<I", value, 0)[0]
        if signers_len < 8 or 4 + signers_len > len(value):
            return None
        signer_len = struct.unpack_from("<I", value, 4)[0]
        if 8 + signer_len > 4 + signers_len:
            return None
        signer = value[8 : 8 + signer_len]
        signed_data_len = struct.unpack_from("<I", signer, 0)[0]
        signed_data = signer[4 : 4 + signed_data_len]
        digests_len = struct.unpack_from("<I", signed_data, 0)[0]
        certs_off = 4 + digests_len
        certs_len = struct.unpack_from("<I", signed_data, certs_off)[0]
        cert_len = struct.unpack_from("<I", signed_data, certs_off + 4)[0]
        cert = signed_data[certs_off + 8 : certs_off + 8 + cert_len]
        if not cert:
            return None
        return hashlib.sha256(cert).hexdigest()
    return None


def check_apk(
    path: Path,
    expected_version: str | None,
    expected_version_code: int | None,
) -> list[str]:
    errors: list[str] = []
    with zipfile.ZipFile(path) as zf:
        names = zf.namelist()
        manifest = parse_manifest_axml(zf.read("AndroidManifest.xml"))
        package = manifest.get("manifest", {}).get("package")
        version_name = manifest.get("manifest", {}).get("versionName")
        version_code = manifest.get("manifest", {}).get("versionCode")
        compile_sdk = manifest.get("manifest", {}).get("compileSdkVersion")
        uses_sdk = manifest.get("uses-sdk", {})
        min_sdk = uses_sdk.get("minSdkVersion")
        target_sdk = uses_sdk.get("targetSdkVersion")
        app = manifest.get("application", {})

        if package != EXPECTED_PACKAGE:
            errors.append(f"package is {package!r}, expected {EXPECTED_PACKAGE!r}")
        if expected_version is not None and version_name != expected_version:
            errors.append(f"versionName is {version_name!r}, expected {expected_version!r}")
        if expected_version_code is not None and version_code != expected_version_code:
            errors.append(f"versionCode is {version_code!r}, expected {expected_version_code!r}")
        if min_sdk != 24:
            errors.append(f"minSdkVersion is {min_sdk!r}, expected 24")
        if not isinstance(target_sdk, int) or target_sdk < 35:
            errors.append(f"targetSdkVersion is {target_sdk!r}, expected >= 35")
        if not isinstance(compile_sdk, int) or compile_sdk < 37:
            errors.append(f"compileSdkVersion is {compile_sdk!r}, expected >= 37 (Android 17)")
        if app.get("debuggable") is True:
            errors.append("android:debuggable is true")
        if app.get("allowBackup") is not False:
            errors.append(f"android:allowBackup is {app.get('allowBackup')!r}, expected false")
        if app.get("usesCleartextTraffic") is not False:
            errors.append(
                f"android:usesCleartextTraffic is {app.get('usesCleartextTraffic')!r}, expected false"
            )
        if not str(app.get("networkSecurityConfig", "")).startswith("@"):
            errors.append("android:networkSecurityConfig is missing")
        if not str(app.get("fullBackupContent", "")).startswith("@"):
            errors.append("android:fullBackupContent is missing")
        if not str(app.get("dataExtractionRules", "")).startswith("@"):
            errors.append("android:dataExtractionRules is missing")

        libs = sorted(n for n in names if n.startswith("lib/") and n.endswith(".so"))
        if not libs:
            errors.append("APK contains no native libraries")
        bad_libs: list[str] = []
        for lib in libs:
            parts = lib.split("/")
            abi = parts[1] if len(parts) > 2 else ""
            requirement = ABI_REQUIREMENTS.get(abi)
            if requirement is None:
                bad_libs.append(f"{lib} (unknown ABI {abi!r})")
                continue
            want_class, want_align, label = requirement
            try:
                elf_class, aligns = elf_load_alignments(zf.read(lib))
            except Exception as exc:  # noqa: BLE001 - report as validation error
                bad_libs.append(f"{lib} ({exc})")
                continue
            if elf_class != want_class:
                bad_libs.append(f"{lib} (ELF class {elf_class}, expected {label})")
            elif not aligns or min(aligns) < want_align:
                shown = ", ".join(hex(a) for a in sorted(set(aligns))) or "none"
                bad_libs.append(f"{lib} (PT_LOAD align {shown}, expected >= {hex(want_align)} {label})")
        if bad_libs:
            errors.append("native libs violate ABI/page-size requirements: " + "; ".join(bad_libs[:8]))

        abis = sorted({n.split("/")[1] for n in libs})
        apk_bytes = path.read_bytes()
        cert_sha256 = extract_v2_cert_sha256(apk_bytes)
        if cert_sha256 is None:
            errors.append("APK Signing Block v2 signature not found")
        elif cert_sha256 != EXPECTED_CERT_SHA256:
            errors.append(f"signer certificate SHA-256 is {cert_sha256}, expected {EXPECTED_CERT_SHA256}")

    summary = (
        f"{path.name}: package={package} versionName={version_name} versionCode={version_code} "
        f"minSdk={min_sdk} targetSdk={target_sdk} compileSdk={compile_sdk} "
        f"abis={','.join(abis)} nativeLibs={len(libs)}"
    )
    print(("OK   " if not errors else "FAIL ") + summary)
    for err in errors:
        print(f"     - {err}", file=sys.stderr)
    return errors


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--version", help="expected versionName, e.g. 0.2.2")
    parser.add_argument("--version-code", type=int, help="expected numeric versionCode")
    parser.add_argument("apks", nargs="+", help="APK files to validate")
    args = parser.parse_args(argv)

    all_errors: list[str] = []
    for apk in args.apks:
        path = Path(apk)
        try:
            all_errors.extend(check_apk(path, args.version, args.version_code))
        except Exception as exc:  # noqa: BLE001 - surface any malformed APK
            print(f"FAIL {path}: {exc}", file=sys.stderr)
            all_errors.append(str(exc))
    if all_errors:
        print(f"\n{len(all_errors)} compatibility check(s) failed", file=sys.stderr)
        return 1
    print("\nAll APK compatibility checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
