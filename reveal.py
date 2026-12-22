#!/usr/bin/env python3
"""把網頁傳來的位置在 Finder 顯示。只會請 Finder 開資料夾或標出檔案，不會執行或打開檔案。"""
import json, os, subprocess, sys, unicodedata
from urllib.parse import parse_qs, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = (".app", ".bundle", ".photoslibrary", ".lrdata", ".lrcat-data", ".fcpbundle", ".musiclibrary", ".tvlibrary", ".pkg",
       ".workflow", ".action", ".prefpane", ".saver", ".plugin", ".framework", ".component", ".kext", ".qlgenerator", ".rtfd",
       ".pages", ".key", ".numbers", ".logicx", ".band", ".imovielibrary", ".scptd", ".xcodeproj", ".playground")


def say(t):
    subprocess.run(["osascript", "-e", "on run a", "-e", 'display notification (item 1 of a) with title "儲存地圖"', "-e", "end run", t])


def roots():
    with open(os.path.join(HERE, "data.js"), encoding="utf-8") as f:
        t = f.read()
    return {x["id"]: x for x in json.loads(t[t.index("(") + 1:t.rindex(")")])["locs"]}


def target(url):
    """回傳（路徑, 名稱）；不合規定就丟 ValueError"""
    u = urlsplit(url)
    if u.scheme != "storagemap" or (u.netloc or u.path.strip("/")) != "open":
        raise ValueError("網址不對")
    q = parse_qs(u.query)
    l = roots().get(q.get("l", [""])[0])
    if not l:
        raise ValueError("不認得的位置")
    parts = [x for x in q.get("p", [""])[0].split("/") if x]
    if any(x in (".", "..") or "\0" in x for x in parts):
        raise ValueError("路徑不正確")
    if not os.path.isdir(l["path"]):
        raise ValueError("「%s」沒接上" % l["name"])
    p = l["path"]
    for x in parts:                     # 檔名可能是 NFC 或 NFD
        c = [x, unicodedata.normalize("NFC", x), unicodedata.normalize("NFD", x)]
        p = next((os.path.join(p, y) for y in c if os.path.lexists(os.path.join(p, y))), os.path.join(p, x))
    return p, parts[-1] if parts else l["name"]


def command(p):
    if os.path.isdir(p) and not os.path.islink(p) and not p.lower().endswith(PKG) and not os.path.isdir(os.path.join(p, "Contents")):
        return ["/usr/bin/open", "-a", "Finder", p]
    return ["/usr/bin/open", "-R", p]


if __name__ == "__main__":
    try:
        p, n = target(sys.argv[1])
        if subprocess.run(command(p), stderr=subprocess.DEVNULL).returncode:
            say("找不到「%s」，可能剛搬走或改名" % n)
    except (ValueError, OSError, IndexError) as e:
        say(str(e) or "打不開")
