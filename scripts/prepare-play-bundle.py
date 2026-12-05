"""Update the generated Capacitor project for an API 36 Play release."""
from pathlib import Path
import re
import sys


def replace_setting(filename, pattern, replacement):
    path = Path("android") / filename
    value = path.read_text(encoding="utf-8")
    updated, count = re.subn(pattern, replacement, value)
    if count != 1:
        raise SystemExit(f"Expected one match in {path}: {pattern}")
    path.write_text(updated, encoding="utf-8")


version_code = int(sys.argv[1])
if not 1 <= version_code <= 2_100_000_000:
    raise SystemExit("Invalid Play version code")

replace_setting("variables.gradle", r"compileSdkVersion = \d+", "compileSdkVersion = 36")
replace_setting("variables.gradle", r"targetSdkVersion = \d+", "targetSdkVersion = 36")
replace_setting("app/build.gradle", r"\bversionCode \d+", f"versionCode {version_code}")
replace_setting("build.gradle", r"com\.android\.tools\.build:gradle:[\d.]+", "com.android.tools.build:gradle:8.10.1")
replace_setting("gradle/wrapper/gradle-wrapper.properties", r"gradle-[\d.]+-all\.zip", "gradle-8.11.1-all.zip")
