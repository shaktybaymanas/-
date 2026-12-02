"""Download free exact 3D models for every car in data/models3d.json ahead of time (needs internet).

    runtime\\python.exe fetch_models.py            all catalog cars
    runtime\\python.exe fetch_models.py camry f10  only cars whose id contains one of the words

The site does the same automatically when a car is opened; this script is for a computer that will
show the project without internet (for example at the defence).
"""

from pathlib import Path
import sys

import car3d
import model_library

ROOT = Path(__file__).resolve().parent


def main(filters: list[str]) -> int:
    cache = ROOT / "instance"
    entries = [entry for entry in car3d.catalog()["models"]
               if not filters or any(word.lower() in entry["id"] for word in filters)]
    found = 0
    for entry in entries:
        name = f"{entry['make']} {entry['model']} {entry['generation']}"
        if model_library.stored(entry["id"]):
            print(f"есть      {name}")
            found += 1
            continue
        want = model_library.wanted({**entry, "key": entry["id"]}, make_aliases=car3d.catalog()["make_aliases"])
        try:
            saved = model_library.fetch(want, cache, report=lambda **state: print(
                f"\r  {state.get('state')} {state.get('done', 0) // 1048576} МБ", end="", flush=True))
            print(f"\rскачана   {name}: {saved['credit']['title']} ({saved['credit']['license']})")
            found += 1
        except model_library.LibraryError as error:
            print(f"\rнет       {name}: {error.code}")
            if error.code == "offline":
                print("Нет интернета: проверьте подключение и запустите ещё раз.")
                return 1
    print(f"Готово: {found} из {len(entries)} машин с точной 3D-моделью.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
