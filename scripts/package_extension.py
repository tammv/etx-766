"""Đóng gói tiện ích từ cùng một bộ mã nguồn. Bản Firefox dành cho nạp tạm."""
from pathlib import Path
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def package(target):
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    if target == "firefox-test":
        manifest["background"] = {"scripts": [
            "src/utils/constants.js",
            "src/background/dossierEngine.js",
            "src/background/background.js",
        ]}
        manifest["browser_specific_settings"] = {"gecko": {"id": "etx-766-test@local.invalid"}}

    output = ROOT.parent / f"etx-766-{target}-{manifest['version']}.zip"
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", json.dumps(manifest, ensure_ascii=False, indent=2))
        for folder in ("icons", "src"):
            for file in sorted((ROOT / folder).rglob("*")):
                if file.is_file() and file.suffix in {".js", ".css", ".html", ".png"}:
                    archive.write(file, file.relative_to(ROOT).as_posix())
    print(output)


if __name__ == "__main__":
    package("chrome")
    package("firefox-test")
