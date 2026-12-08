"""Find and download a free, exact 3D model of a real car.

The site runs on the user's own computer, so this module uses that computer's internet once per car:

1. Search: the public Sketchfab search API (no login) returns downloadable models for "Toyota Camry 70".
2. Choose: candidates are scored by name (model, generation, years), quality (polygons, file size)
   and likes. Wrecks, toys, low-poly, parts and car packs are skipped.
3. Download: the Objaverse 1.0 dataset on Hugging Face (allenai/objaverse, no login) mirrors the .glb
   files of Creative Commons Sketchfab models. The uid -> file map (object-paths.json.gz) is downloaded
   once and kept as a compact sorted index in the instance folder.

Downloaded files live in static/models/auto/<key>.glb with <key>.json next to it: the title, the
author, the licence and the link that the site shows under the car (Creative Commons attribution).
"""

from __future__ import annotations

import gzip
import json
import math
import os
from pathlib import Path
import re
import threading
import time
from typing import Callable
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent
AUTO_DIRECTORY = ROOT / "static" / "models" / "auto"
SKETCHFAB_API = os.environ.get("ACD_SKETCHFAB_API", "https://api.sketchfab.com/v3").rstrip("/")
OBJAVERSE_BASE = os.environ.get(
    "ACD_OBJAVERSE_BASE", "https://huggingface.co/datasets/allenai/objaverse/resolve/main").rstrip("/")
USER_AGENT = "AI-Car-Doctor/2.1 (student project; 3D model lookup)"
KEY = re.compile(r"[a-z0-9_]{1,80}")
UID = re.compile(r"[0-9a-f]{32}")
OBJECT_PATH = re.compile(r"glbs/(\d{3}-\d{3})/([0-9a-f]{32})\.glb")
INDEX_NAME = "objaverse-index.txt"
INDEX_RECORD = 41  # 32 hex uid + space + "000-123" + newline
MAX_GLB_BYTES = 120 * 1024 * 1024
NOT_FOUND_RETRY_SECONDS = 3 * 24 * 3600
WORD = re.compile(r"[^\W_]+")
JOINED_YEAR = re.compile(r"(?<=[^\W\d_])((?:18[89]\d|19\d\d|20\d\d|2100))\b")

# Names that point to something other than one complete, realistic car.
EXCLUDE = (
    "lowpoly", "low poly", "low-poly", "wreck", "wrecked", "crash", "crashed", "damaged", "destroyed", "burnt",
    "burned", "abandoned", "rusty", "rust", "toy", "lego", "minecraft", "roblox", "cartoon", "stylized",
    "stylised", "voxel", "papercraft", "paper craft", "chibi", "keychain", "interior", "engine", "wheel", "wheels",
    "rim", "rims", "tire", "tyre", "seat", "dashboard", "headlight", "taillight", "logo", "emblem", "badge", "key",
    "pack", "collection", "parts", "chassis", "skeleton", "photogrammetry", "scan", "miniature", "diecast",
    "die cast", "hot wheels", "matchbox", "sketch", "drawing", "blueprint", "concept", "hologram", "wireframe",
    "shell", "body only", "no interior", "gta", "vehicles", "cars", "dash", "steering", "door", "bumper", "hood",
    "exhaust", "spoiler", "mirror", "light", "lights", "kart", "trailer", "cake", "simple", "muffler", "mount",
    "bracket", "bump stop", "fender", "gasket", "filter", "sensor", "panel", "bolt", "part", "деталь",
    "кронштейн", "отбойник", "глушитель", "блокинг", "blocking", "lookalike", "ad",
)
# Modified or special versions: still the right car, but a stock one is better.
MODIFIED = (
    "drift", "rally", "widebody", "wide body", "stance", "liberty walk", "tuning", "tuned", "custom", "rat",
    "lifted", "race", "racing", "gt3", "police", "taxi", "military", "armored", "armoured", "zombie", "snow",
    "dirty", "mud", "rusted", "old", "limo", "limousine", "pickup", "convertible", "cabrio", "coupe",
)
STOP_WORDS = {
    "car", "auto", "машина", "авто", "автомобиль", "көлік", "мой", "моя", "менің", "года", "год", "г", "жыл",
    "the", "and", "с", "и", "на", "в",
}

_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()
_index_lock = threading.Lock()


class LibraryError(Exception):
    """A lookup failed for a reason that is shown to the user (offline, not found, bad file)."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(message or code)
        self.code = code


# ----------------------------------------------------------------------------- text helpers

def words(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFKC", str(text or "")).casefold().replace("ё", "е")
    return WORD.findall(JOINED_YEAR.sub(r" \1", normalized))


def contains_phrase(name_words: list[str], phrase: str) -> bool:
    """True when the phrase occurs in the name as whole words; "rav 4" also matches "rav4" and back."""
    phrase_words = words(phrase)
    if not phrase_words:
        return False
    count = len(phrase_words)
    if any(name_words[i:i + count] == phrase_words for i in range(len(name_words) - count + 1)):
        return True
    compact = "".join(phrase_words)
    joined = set(name_words) | {a + b for a, b in zip(name_words, name_words[1:])}
    return compact in joined


def model_years(tokens: list[str]) -> list[int]:
    return [int(token) for token in tokens
            if len(token) == 4 and token.isascii() and token.isdecimal() and 1886 <= int(token) <= 2100]


def slug(*parts: str) -> str:
    return "_".join(words(" ".join(parts)))[:80] or "car"


# ----------------------------------------------------------------------------- what to look for

def wanted(entry: dict, *, make_aliases: dict[str, list[str]]) -> dict:
    """Search queries and name rules for a catalog entry or a free-text car."""
    make = entry.get("make") or ""
    model = entry.get("model") or ""
    generation = entry.get("generation") or ""
    queries = list(entry.get("search") or [])
    if not queries:
        queries = [" ".join(filter(None, (make, model, generation))), " ".join(filter(None, (make, model)))]
    must = list(entry.get("match") or []) or [model]
    codes = [code for code in entry.get("codes") or words(generation) if any(ch.isdigit() for ch in code)]
    other_makes = [alias for name, aliases in make_aliases.items() if name != make for alias in aliases
                   if alias.isascii() and len(alias) > 2]
    return {
        "key": entry["key"],
        "queries": list(dict.fromkeys(q.strip() for q in queries if q and q.strip())),
        "must": [phrase for phrase in must if phrase],
        "avoid": list(entry.get("avoid") or []),
        "make": [alias for alias in make_aliases.get(make, [make]) if alias.isascii()] or [make.casefold()],
        "codes": codes,
        "years": entry.get("years"),
        "other_makes": other_makes,
        "sketchfab": entry.get("sketchfab"),
    }


def free_text_entry(make: str | None, tokens: list[str], make_aliases: dict[str, list[str]], *,
                    year: int | None = None) -> dict | None:
    """Turn "toyota corolla 2019" into a lookup entry. None when the model name is unknown."""
    if not make:
        return None
    make_words = {word for alias in make_aliases.get(make, []) for word in words(alias)}
    year_words = {str(value) for value in model_years(tokens)}
    model_words = [token for token in tokens if token not in make_words and token not in STOP_WORDS
                   and token not in year_words]
    model_words = [token for token in model_words if token.isascii() or len(token) > 1][:4]
    if not model_words or not any(token.isascii() for token in model_words):
        return None  # Cyrillic-only model names do not match Sketchfab titles; the catalog covers popular ones.
    model = " ".join(token for token in model_words if token.isascii())
    suffix = f"_{year}" if year is not None else ""
    key = "q_" + slug(make, model)[:80 - len("q_") - len(suffix)].rstrip("_") + suffix
    query = f"{make} {model}"
    return {
        "key": key,
        "make": make,
        "model": model,
        "search": [f"{query} {year}", query] if year is not None else [query],
        "match": [model],
        "years": [year - 3, year + 3] if year is not None else None,
    }


# ----------------------------------------------------------------------------- choosing a candidate

def candidate_from_result(result: dict) -> dict | None:
    uid = str(result.get("uid") or "")
    if not UID.fullmatch(uid):
        return None
    user = result.get("user") or {}
    license_info = result.get("license")
    if isinstance(license_info, dict):
        license_label = license_info.get("label") or license_info.get("slug") or ""
        license_url = str(license_info.get("url") or "").replace("http://", "https://", 1)
    else:
        license_label = str(license_info or "")
        license_url = ""
    archives = result.get("archives") or {}
    glb = archives.get("glb") or {}
    return {
        "uid": uid,
        "name": str(result.get("name") or "").strip()[:200],
        "author": str(user.get("displayName") or user.get("username") or "").strip()[:120],
        "author_url": str(user.get("profileUrl") or "")[:300],
        "license": license_label[:80],
        "license_url": license_url[:300],
        "url": str(result.get("viewerUrl") or f"https://sketchfab.com/3d-models/{uid}")[:300],
        "faces": int(result.get("faceCount") or glb.get("faceCount") or 0),
        "size": int(glb.get("size") or 0),
        "likes": int(result.get("likeCount") or 0),
        "categories": [str(item.get("slug") or item.get("name") or "") for item in result.get("categories") or []
                       if isinstance(item, dict)],
    }


def score(candidate: dict, want: dict) -> float | None:
    """A higher score is a better match. None means "this is not the car"."""
    name = words(candidate["name"])
    if not name:
        return None
    text = " " + " ".join(name) + " "
    if any(" " + " ".join(words(bad)) + " " in text for bad in EXCLUDE):
        return None
    hits = [phrase for phrase in want["must"] if contains_phrase(name, phrase)]
    if not hits or any(contains_phrase(name, phrase) for phrase in want.get("avoid", ())):
        return None
    has_make = any(contains_phrase(name, alias) for alias in want["make"])
    if not has_make and max(len("".join(words(phrase))) for phrase in hits) <= 3:
        return None  # "RX", "K5" or "ES" alone may be anything without the brand name.
    if not has_make and any(contains_phrase(name, alias) for alias in want["other_makes"]):
        return None  # "Mercedes vs BMW", or the same model name from another brand.
    value = 30.0 + (15 if has_make else 0)
    if has_make and any(contains_phrase(name, alias) for alias in want["other_makes"]):
        value -= 30  # Probably two cars in one scene.
    if any(contains_phrase(name, code) for code in want["codes"]):
        value += 15
    value -= 12 * sum(" " + " ".join(words(word)) + " " in text for word in MODIFIED)
    years = model_years(name)
    if years and want.get("years"):
        start, end = want["years"]
        if not any(start <= year <= end for year in years):
            return None  # another generation of the car
        value += 8
    faces = candidate["faces"]
    if faces and faces < 1000:
        return None  # a picture on a plane, not a model
    if faces:
        if faces < 12_000:
            value -= 25
        elif faces < 40_000:
            value -= 6
        elif faces <= 900_000:
            value += 10
        elif faces > 2_500_000:
            value -= 18
    size = candidate["size"]
    if size > MAX_GLB_BYTES:
        return None
    if size > 60 * 1024 * 1024:
        value -= 18
    elif size > 30 * 1024 * 1024:
        value -= 5
    elif size:
        value += 4
    if "cars-vehicles" in candidate["categories"]:
        value += 4
    value += min(20.0, 4 * math.log1p(max(0, candidate["likes"])))
    return round(value, 2)


def rank(results: list[dict], want: dict) -> list[dict]:
    seen, ranked = set(), []
    for result in results:
        candidate = candidate_from_result(result) if "uid" in result and "faces" not in result else result
        if not candidate or candidate["uid"] in seen:
            continue
        seen.add(candidate["uid"])
        value = score(candidate, want)
        if value is not None:
            ranked.append({**candidate, "score": value})
    return sorted(ranked, key=lambda item: item["score"], reverse=True)


# ----------------------------------------------------------------------------- network

def _open(url: str, timeout: float = 25, headers: dict | None = None):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*", **(headers or {})})
    try:
        return urllib.request.urlopen(request, timeout=timeout)  # noqa: S310 - fixed https hosts
    except urllib.error.HTTPError as error:
        if error.code == 404:
            raise LibraryError("missing", f"{url}: 404") from error
        if error.code in (401, 403):
            raise LibraryError("blocked", f"{url}: {error.code}") from error
        if error.code == 429:
            raise LibraryError("busy", f"{url}: 429") from error
        raise LibraryError("error", f"{url}: HTTP {error.code}") from error
    except TimeoutError as error:
        raise LibraryError("timeout", f"{url}: {error}") from error
    except (urllib.error.URLError, OSError) as error:
        if isinstance(getattr(error, "reason", None), TimeoutError):
            raise LibraryError("timeout", f"{url}: {error}") from error
        raise LibraryError("offline", f"{url}: {error}") from error


def _json(url: str, timeout: float = 25, headers: dict | None = None):
    """GET a JSON document; retries once after a time-out or HTTP 429."""
    for attempt in range(3):
        try:
            with _open(url, timeout, headers) as response:
                return json.load(response)
        except (TimeoutError, OSError) as error:
            if attempt == 2:
                raise LibraryError("timeout", f"{url}: {error}") from error
        except LibraryError as error:
            if error.code not in ("busy", "timeout") or attempt == 2:
                raise
        except ValueError as error:
            raise LibraryError("error", f"{url}: not JSON") from error
        time.sleep(2 * (attempt + 1))
    raise LibraryError("error", url)


def search(query: str) -> list[dict]:
    params = urllib.parse.urlencode({"type": "models", "downloadable": "true", "count": 24, "q": query})
    data = _json(f"{SKETCHFAB_API}/search?{params}", timeout=20)
    results = data.get("results") if isinstance(data, dict) else None
    return [candidate for candidate in map(candidate_from_result, results or []) if candidate]


def _read(response, url: str) -> bytes:
    try:
        return response.read(256 * 1024)
    except (TimeoutError, OSError) as error:
        raise LibraryError("timeout", f"{url}: {error}") from error


def token_path(cache_dir: Path | None = None) -> Path:
    return (cache_dir or ROOT / "instance") / "sketchfab-token.txt"


def get_token(cache_dir: Path | None = None) -> str:
    """Optional free Sketchfab API token: with it any downloadable model can be fetched, not only Objaverse."""
    try:
        token = token_path(cache_dir).read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        return ""
    return token if re.fullmatch(r"[0-9a-f]{32}", token) else ""


def set_token(token: str, cache_dir: Path | None = None) -> str:
    """Check the token with Sketchfab and save it. Returns the account name; raises LibraryError."""
    token = str(token or "").strip().lower()
    path = token_path(cache_dir)
    if not token:
        path.unlink(missing_ok=True)
        return ""
    if not re.fullmatch(r"[0-9a-f]{32}", token):
        raise LibraryError("bad_token", "a Sketchfab API token has 32 letters and digits")
    try:
        me = _json(f"{SKETCHFAB_API}/me", headers={"Authorization": f"Token {token}"})
    except LibraryError as error:
        raise LibraryError("bad_token" if error.code == "blocked" else error.code, str(error)) from error
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(token + "\n", encoding="ascii")
    return str(me.get("displayName") or me.get("username") or "") if isinstance(me, dict) else ""


def sketchfab_glb_url(uid: str, token: str) -> str:
    data = _json(f"{SKETCHFAB_API}/models/{uid}/download", headers={"Authorization": f"Token {token}"})
    url = (data.get("glb") or {}).get("url") if isinstance(data, dict) else None
    if not url:
        raise LibraryError("missing", f"{uid}: no glb archive")
    return url


def _download(url: str, target: Path, progress: Callable[[int, int], None] | None = None,
              limit: int = MAX_GLB_BYTES) -> None:
    partial = target.with_name(target.name + ".part")
    try:
        with _open(url, timeout=60) as response, partial.open("wb") as handle:
            total = int(response.headers.get("Content-Length") or 0)
            done = 0
            while chunk := _read(response, url):
                done += len(chunk)
                if done > limit:
                    raise LibraryError("too_big", f"{url} is larger than {limit} bytes")
                handle.write(chunk)
                if progress:
                    progress(done, total)
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)


# ----------------------------------------------------------------------------- Objaverse index

def build_index(source: Path, target: Path) -> int:
    """Convert object-paths.json.gz into sorted fixed-width lines "uid 000-123" for binary search."""
    with gzip.open(source, "rt", encoding="utf-8") as handle:
        paths = json.load(handle)
    rows = []
    for uid, path in paths.items():
        match = OBJECT_PATH.fullmatch(str(path))
        if match and match.group(2) == uid:
            rows.append(f"{uid} {match.group(1)}\n")
    rows.sort()
    partial = target.with_name(target.name + ".part")
    partial.write_text("".join(rows), encoding="ascii", newline="\n")
    partial.replace(target)
    return len(rows)


def ensure_index(cache_dir: Path, progress: Callable[[int, int], None] | None = None) -> Path:
    index = cache_dir / INDEX_NAME
    if index.is_file() and index.stat().st_size >= INDEX_RECORD:
        return index
    with _index_lock:
        if index.is_file() and index.stat().st_size >= INDEX_RECORD:
            return index
        cache_dir.mkdir(parents=True, exist_ok=True)
        source = cache_dir / "object-paths.json.gz"
        _download(f"{OBJAVERSE_BASE}/object-paths.json.gz", source, progress, limit=400 * 1024 * 1024)
        try:
            build_index(source, index)
        finally:
            source.unlink(missing_ok=True)
    return index


def lookup(index: Path, uid: str) -> str | None:
    """Return the Objaverse folder ("000-123") of a Sketchfab uid, or None."""
    if not UID.fullmatch(uid):
        return None
    size = index.stat().st_size
    count = size // INDEX_RECORD
    with index.open("rb") as handle:
        low, high = 0, count - 1
        target = uid.encode("ascii")
        while low <= high:
            middle = (low + high) // 2
            handle.seek(middle * INDEX_RECORD)
            record = handle.read(INDEX_RECORD)
            key = record[:32]
            if key == target:
                return record[33:40].decode("ascii")
            if key < target:
                low = middle + 1
            else:
                high = middle - 1
    return None


# ----------------------------------------------------------------------------- stored models

def _meta_path(key: str, directory: Path) -> Path:
    if not KEY.fullmatch(key):
        raise ValueError("bad model key")
    return directory / f"{key}.json"


def read_meta(key: str, directory: Path | None = None) -> dict | None:
    directory = directory or AUTO_DIRECTORY
    try:
        path = _meta_path(key, directory)
        return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
    except (ValueError, OSError, json.JSONDecodeError):
        return None


def write_meta(key: str, meta: dict, directory: Path | None = None) -> None:
    directory = directory or AUTO_DIRECTORY
    directory.mkdir(parents=True, exist_ok=True)
    path = _meta_path(key, directory)
    partial = path.with_name(path.name + ".part")
    partial.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    partial.replace(path)


def stored(key: str, directory: Path | None = None) -> dict | None:
    """Public info about a downloaded model, or None when the car has no downloaded model."""
    directory = directory or AUTO_DIRECTORY
    meta = read_meta(key, directory)
    if not meta or meta.get("status") != "ok":
        return None
    glb = directory / f"{key}.glb"
    if not glb.is_file():
        return None
    return {
        "glb": f"models/auto/{key}.glb?v={int(glb.stat().st_mtime)}",
        "credit": {name: meta.get(name, "")
                   for name in ("title", "author", "author_url", "license", "license_url", "url")},
        "flip": bool(meta.get("flip")),
        "choice": int(meta.get("choice", 0)),
        "choices": len(meta.get("candidates") or []),
    }


def library_state(key: str, directory: Path | None = None) -> dict:
    directory = directory or AUTO_DIRECTORY
    meta = read_meta(key, directory) or {}
    state = {"key": key, "status": meta.get("status"), "choice": int(meta.get("choice", 0) or 0),
             "choices": len(meta.get("candidates") or [])}
    state["token"] = bool(get_token())
    if meta.get("status") == "not_found" and (time.time() - float(meta.get("checked", 0)) > NOT_FOUND_RETRY_SECONDS
                                              or (state["token"] and not meta.get("token"))):
        state["status"] = None  # Try again: a model may have been uploaded since, or a token was added.
    state["seen"] = int(meta.get("seen", 0) or 0)
    job = job_status(key)
    if job and job["state"] not in ("done", "failed"):
        state["job"] = job
    return state


def is_glb(path: Path) -> bool:
    with path.open("rb") as handle:
        header = handle.read(12)
    if len(header) < 12 or header[:4] != b"glTF":
        return False
    version = int.from_bytes(header[4:8], "little")
    length = int.from_bytes(header[8:12], "little")
    return version == 2 and length == path.stat().st_size


def set_flip(key: str, flip: bool, directory: Path | None = None) -> dict | None:
    directory = directory or AUTO_DIRECTORY
    meta = read_meta(key, directory)
    if not meta or meta.get("status") != "ok":
        return None
    meta["flip"] = bool(flip)
    write_meta(key, meta, directory)
    return stored(key, directory)


# ----------------------------------------------------------------------------- the lookup job

def pinned_sketchfab_candidate(source: dict, cache_dir: Path) -> dict:
    uid = str(source.get("uid") or "")
    if not UID.fullmatch(uid):
        raise LibraryError("missing", "invalid Sketchfab model ID")
    index = cache_dir / INDEX_NAME
    folder = lookup(index, uid) if index.is_file() else None
    if not folder and not get_token(cache_dir):
        raise LibraryError("sketchfab_auth", "this Sketchfab model requires an authenticated download")
    details = _json(f"{SKETCHFAB_API}/models/{uid}")
    item = candidate_from_result(details) if isinstance(details, dict) else None
    if not item or item["uid"] != uid or not details.get("isDownloadable"):
        raise LibraryError("not_found", "the specified Sketchfab model is no longer downloadable")
    license_info = details.get("license")
    if not isinstance(license_info, dict) or license_info.get("slug") not in {"by", "cc0"}:
        raise LibraryError("not_found", "the license of the specified model has changed")
    return {**item, "path": f"glbs/{folder}/{uid}.glb" if folder else None}


def fetch(want: dict, cache_dir: Path, *, choice: int | None = None, directory: Path | None = None,
          report: Callable[..., None] = lambda **_: None) -> dict:
    """Search, choose and download a model. Returns the stored info; raises LibraryError."""
    directory = directory or AUTO_DIRECTORY
    key = want["key"]
    meta = read_meta(key, directory) or {}
    candidates = meta.get("candidates") if choice is not None else None
    if want.get("sketchfab"):
        report(state="searching")
        candidates = [pinned_sketchfab_candidate(want["sketchfab"], cache_dir)]
    elif not candidates:
        report(state="searching")
        found, errors = [], []
        for query in want["queries"][:3]:
            try:
                found.extend(search(query))
            except LibraryError as error:
                errors.append(error)
        if not found and errors:
            raise errors[0]
        ranked = rank(found, want)
        token = get_token(cache_dir)
        if ranked:
            report(state="indexing", done=0, total=0)
            index = ensure_index(cache_dir, lambda done, total: report(state="indexing", done=done, total=total))
            candidates = []
            for item in ranked:
                folder = lookup(index, item["uid"])
                if folder:
                    candidates.append({**item, "path": f"glbs/{folder}/{item['uid']}.glb"})
                elif token:
                    candidates.append({**item, "path": None})
                if len(candidates) == 6:
                    break
        if not candidates:
            write_meta(key, {"status": "not_found", "checked": time.time(), "queries": want["queries"],
                             "token": bool(token), "seen": len(ranked)}, directory)
            raise LibraryError("not_found", "no free model of this car")
    choice = 0 if choice is None else choice % len(candidates)
    last_error = None
    for offset in range(len(candidates)):
        index = (choice + offset) % len(candidates)
        item = candidates[index]
        target = directory / f"{key}.glb.new"
        directory.mkdir(parents=True, exist_ok=True)
        try:
            report(state="downloading", done=0, total=item.get("size") or 0, title=item["name"])
            token = get_token(cache_dir)
            if not item.get("path") and not token:
                raise LibraryError("missing", "needs a Sketchfab token")
            url = f"{OBJAVERSE_BASE}/{item['path']}" if item.get("path") else sketchfab_glb_url(item["uid"], token)
            _download(url, target,
                      lambda done, total, item=item: report(state="downloading", done=done,
                                                            total=total or item.get("size") or 0,
                                                            title=item["name"]))
            if not is_glb(target):
                raise LibraryError("bad_file", f"{item['uid']} is not a glb file")
        except LibraryError as error:
            target.unlink(missing_ok=True)
            last_error = error
            if error.code == "offline":
                raise
            continue
        target.replace(directory / f"{key}.glb")
        write_meta(key, {
            "status": "ok", "uid": item["uid"], "title": item["name"], "author": item["author"],
            "author_url": item["author_url"], "license": item["license"] or "Creative Commons",
            "license_url": item.get("license_url", ""),
            "url": item["url"], "faces": item["faces"], "size": (directory / f"{key}.glb").stat().st_size,
            "source": "Objaverse 1.0 (allenai/objaverse)" if item.get("path") else "Sketchfab download API",
            "downloaded": time.time(),
            "choice": index, "candidates": candidates, "flip": False, "queries": want["queries"],
        }, directory)
        return stored(key, directory)
    raise last_error or LibraryError("not_found")


def job_status(key: str) -> dict | None:
    with _jobs_lock:
        job = _jobs.get(key)
        return dict(job) if job else None


def start(want: dict, cache_dir: Path, *, choice: int | None = None, directory: Path | None = None) -> dict:
    """Run fetch() in a background thread; the page polls job_status()."""
    directory = directory or AUTO_DIRECTORY
    key = want["key"]
    with _jobs_lock:
        job = _jobs.get(key)
        if job and job["state"] not in ("done", "failed"):
            return dict(job)
        _jobs[key] = {"key": key, "state": "searching", "done": 0, "total": 0, "title": "", "started": time.time()}

    def report(**values):
        with _jobs_lock:
            _jobs[key].update(values)

    def run():
        try:
            result = fetch(want, cache_dir, choice=choice, directory=directory, report=report)
            report(state="done", model=result)
        except LibraryError as error:
            report(state="failed", error=error.code)
        except Exception as error:  # noqa: BLE001 - the page must learn that the job ended
            report(state="failed", error="error", detail=str(error)[:200])

    threading.Thread(target=run, name=f"model-{key}", daemon=True).start()
    return job_status(key)
