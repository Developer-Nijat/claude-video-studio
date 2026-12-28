"""Local AI models and tools: downloaded once from their official releases, checked against a pinned SHA-256,
kept in .cache/ (never in git). Everything runs on this computer; no footage leaves it."""

from __future__ import annotations

import hashlib
import shutil
import sys
import urllib.request
import zipfile
from dataclasses import dataclass
from pathlib import Path

from .project import ROOT, StudioError

HOME = ROOT / ".cache" / "ai"
HF = "https://huggingface.co/{repo}/resolve/{rev}/{path}"


@dataclass(frozen=True)
class Item:
    url: str
    sha256: str
    size_mb: int
    licence: str


MODELS = {
    "depth": Item(HF.format(repo="onnx-community/depth-anything-v2-small", rev="4472b7362082ad9968fee890ca0f1e5aca36b93d",
                            path="onnx/model.onnx"),
                  "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c", 99, "Apache-2.0"),
    "matte-fast": Item(HF.format(repo="Xenova/modnet", rev="fa2fa546052fba4c08921230a26cc69a333fca12", path="onnx/model.onnx"),
                       "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9", 26, "Apache-2.0"),
    "matte-fine": Item(HF.format(repo="onnx-community/BiRefNet_lite-ONNX", rev="de15b22ba131738a16dff04aab8bdf8dc32e3ac1",
                                 path="onnx/model.onnx"),
                       "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333", 224, "MIT"),
}


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _download(name: str, item: Item, target: Path) -> Path:
    if target.is_file() and _sha256(target) == item.sha256:
        return target
    target.parent.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix(target.suffix + ".part")
    print(f"  downloading {name} ({item.size_mb} MB, {item.licence}), once...", file=sys.stderr, flush=True)
    try:
        with urllib.request.urlopen(item.url, timeout=60) as r, part.open("wb") as f:
            shutil.copyfileobj(r, f, 1 << 20)
    except OSError as e:
        part.unlink(missing_ok=True)
        raise StudioError(f"could not download {name}: {e}\n  {item.url}") from None
    if _sha256(part) != item.sha256:
        part.unlink()
        raise StudioError(f"{name}: the downloaded file does not match its checksum, deleted")
    part.replace(target)
    return target


def session(name: str):
    """An onnxruntime session of a model (CPU; uses the GPU when a GPU build of onnxruntime is installed)."""
    import onnxruntime as ort
    path = _download(name, MODELS[name], HOME / f"{name}.onnx")
    have = ort.get_available_providers()
    wanted = [p for p in ("CUDAExecutionProvider", "DmlExecutionProvider", "CPUExecutionProvider") if p in have]
    options = ort.SessionOptions()
    options.log_severity_level = 3
    return ort.InferenceSession(str(path), options, providers=wanted)


def tool(name: str, item: Item, keep: tuple[str, ...], strip: int = 0) -> Path:
    """Unpacks the wanted parts of a zipped command line tool and returns its folder. `keep`: file names or
    "folder/" prefixes, after the first `strip` folders of the archive are removed."""
    folder = HOME / name
    done = folder / ".ok"
    if done.is_file() and done.read_text() == item.sha256:
        return folder
    archive = _download(name, item, HOME / f"{name}.zip")
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    with zipfile.ZipFile(archive) as z:
        for info in z.infolist():
            rel = "/".join(info.filename.split("/")[strip:])
            if info.is_dir() or not any(rel == k or (k.endswith("/") and rel.startswith(k)) for k in keep):
                continue
            target = (folder / rel).resolve()
            if not target.is_relative_to(folder.resolve()):
                raise StudioError(f"{name}: unsafe path in the archive: {info.filename}")
            target.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as src, target.open("wb") as dst:
                shutil.copyfileobj(src, dst)
    done.write_text(item.sha256)
    archive.unlink()  # hundreds of MB; the unpacked part is enough
    return folder
