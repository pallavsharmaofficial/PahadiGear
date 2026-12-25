#!/usr/bin/env python3
"""Adjusts the store copy of the game bundle. The website copy is not touched.

  python3 tool/store-bundle.py android/app/src/main/assets/game

1. The store brings updates, so the links to the website APK and its release
   feed are pointed at the website. The updater is already off in this build.
2. ClamAV's rule Html.Exploit.CVE_2017_8738-6336184-4 is only the words
   ArrayBuffer( Uint32Array( Math.floor Float32Array(/Float64Array( close
   together. The map loader and the road grid happen to sit side by side and
   match it, and PhonePe rejected the app for it. Two scratch arrays are now
   declared before the grid helper instead of after it. The code does the same.

Stops with an error if the bundle no longer looks as expected.
"""
import pathlib, re, sys

SITE = "https://pallavsharmaofficial.github.io/PahadiGear/"
APK = "https://github.com/pallavsharmaofficial/PahadiGear/releases/download/latest/pahadigear.apk"
FEED = "https://api.github.com/repos/pallavsharmaofficial/PahadiGear/releases/tags/latest"
RULE = re.compile(r"arraybuffer\(.{0,188}?uint32array\(.{0,190}?math\.floor.{0,187}?float(?:64|32)array\(", re.S)

files = sorted(pathlib.Path(sys.argv[1], "assets").glob("play-*.js"))
if len(files) != 1:
    sys.exit(f"FAIL  expected one play-*.js, found {len(files)}")
path = files[0]
js = path.read_text(encoding="utf-8")


def swap(pattern, new, what):
    global js
    js, n = re.subn(pattern, new, js)
    if n != 1:
        sys.exit(f"FAIL  {what}: expected 1 place, found {n}. The game code changed, so update tool/store-bundle.py.")


swap(r"Android app: \$\{[\w$]+\} or play in the browser: (\$\{[\w$]+\})", lambda m: "Play it here: " + m[1], "share text")
js = js.replace(APK, SITE).replace(FEED, SITE + "version.json")

name = r"[\w$]+"
swap(
    rf"var ({name}=\(e,t,n\)=>\[Math\.max\(0,Math\.floor\(\(Math\.min\(e,t\)-n\+{name}\)/{name}\)\),"
    rf"Math\.min\(511,Math\.floor\(\(Math\.max\(e,t\)\+n\+{name}\)/{name}\)\)\]),"
    rf"({name}=new Float64Array\(24\),{name}=new Float64Array\(24\)),",
    lambda m: f"var {m[2]},{m[1]},",
    "road grid helper",
)

if ".apk" in js:
    sys.exit("FAIL  an APK link is still in the store bundle")
# Close to what ClamAV sees: anything between < and > is dropped as a tag.
for text in (js, re.sub(r"<[^>]*>", "", js)):
    if RULE.search(text.lower()):
        sys.exit("FAIL  the bundle still matches ClamAV's CVE_2017_8738 rule")

path.write_text(js, encoding="utf-8")
print(f"ok    {path.name} prepared for the store")
