"""Build and sign a local release. Does not publish to GitHub."""
import argparse, base64, hashlib, json, os, re, subprocess, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("version")
parser.add_argument("--minimum", default="1.0.0")
parser.add_argument("--force", action="store_true")
parser.add_argument("--note", action="append", default=[])
args = parser.parse_args()


def version(v):
    assert re.fullmatch(r"[0-9]{1,6}(\.[0-9]{1,6}){2}", v)
    return tuple(map(int, v.split(".")))


assert version(args.version) >= version(args.minimum)
key = Path(os.getenv("ANDOWEB_KEY", "~/.config/andoweb/ota.pem")).expanduser()
public = root / "android/app/src/main/res/raw/ota.der"
assert subprocess.check_output(["openssl", "pkey", "-in", key, "-pubout", "-outform", "DER"]) == public.read_bytes()
out = root / "build" / args.version
out.mkdir(exist_ok=True, parents=True)
web = root / "frontend"
dist = out / "dist"
subprocess.run(["npm", "run", "build", "--", "--outDir", dist, "--emptyOutDir"], cwd=web,
               env=dict(os.environ, VITE_VERSION=args.version), check=True)
bundle = out / "bundle.zip"
with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED) as z:
    for path in sorted(dist.rglob("*")):
        if path.is_file():
            z.write(path, path.relative_to(dist))
fields = dict(version=args.version, minSupportedVersion=args.minimum, forceUpdate=args.force,
              minNativeVersion="1.0.0", minWebViewVersion=120, size=bundle.stat().st_size,
              url=f"https://github.com/espitman/andoWeb/releases/download/v{args.version}/bundle.zip",
              sha256=hashlib.sha256(bundle.read_bytes()).hexdigest())
payload = "\n".join([str(v).lower() if isinstance(v,bool) else str(v) for v in fields.values()] + ["\n".join(args.note)]).encode()
signature = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", key], input=payload)
fields.update(changelog=args.note, signature=base64.b64encode(signature).decode())
(out / "manifest.json").write_text(json.dumps(fields, indent=2))
print(out)
