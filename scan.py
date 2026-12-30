#!/usr/bin/env python3
"""儲存地圖：掃描 Mac、接過的外接硬碟、Google 雲端的檔名和大小，把目錄放到你自己的雲端硬碟，
再依照你在網頁上排的清單搬檔案（move.py）。掃描本身只讀取。"""
import base64, collections, concurrent.futures, fcntl, glob, hashlib, json, os, plistlib, shutil, subprocess, sys, time, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
HOME = os.path.expanduser("~")
FORCE = "force" in sys.argv
SKIP = {"$RECYCLE.BIN", "System Volume Information", "node_modules", "Library", "Applications", "Applications (Parallels)"}
LEAF = (".app", ".photoslibrary", ".lrdata", ".lrcat-data", ".bundle", ".musiclibrary", ".tvlibrary", ".fcpbundle")
NOGO = (".photoslibrary", ".musiclibrary", ".tvlibrary")      # 需要另外授權，不讀
DUP_MIN = 1                 # 除了空檔案，全部比對
NEAR_MIN = 100 * 1024       # 同名但大小略有不同（差 10% 以內）：可能是不同版本
DEPTH = 5
SYS_EVERY = 6 * 3600
REMIND = 14 * 86400         # 硬碟多久沒接上就提醒：每兩週接一次，確認檔案沒壞、目錄是新的
REMIND_JOB = 86400          # 有排好的工作在等這顆硬碟：隔天就提醒
REMIND_AGAIN = 3 * 86400    # 提醒過還沒接，隔 3 天再提醒        # 系統和 App 的大小多久重算一次


def gdrive():
    g = sorted(glob.glob(HOME + "/Library/CloudStorage/GoogleDrive-*"))
    for p in g:
        for n in ("我的雲端硬碟", "My Drive"):
            if os.path.isdir(os.path.join(p, n)):
                return os.path.join(p, n)
    return os.path.join(HOME, "Library/CloudStorage/GoogleDrive/我的雲端硬碟")


MAC = {"id": "mac", "name": "Mac", "path": HOME, "kind": "mac"}
CLOUD = {"id": "cloud", "name": "Google 雲端", "path": gdrive(), "kind": "cloud"}
LOCS = [MAC, CLOUD]           # 外接硬碟由 refresh() 自動加進來
ON = set()                    # 現在接上的外接硬碟
OUT = os.environ.get("SM_OUT") or HERE
BOX = "_儲存地圖"           # 雲端硬碟裡放目錄和搬移清單的資料夾


def box():
    """雲端硬碟裡的資料夾；雲端硬碟沒開就回傳 None"""
    root = [x for x in LOCS if x["kind"] == "cloud"][0]["path"]
    if not os.path.isdir(root):
        return None
    p = os.path.join(root, BOX)
    try:
        os.makedirs(p, exist_ok=True)
        return p
    except OSError:
        return None


def push(name, text):
    """直接改寫同一個檔案（不換新檔），雲端才不會出現重複的檔案"""
    b = box()
    if b:
        try:
            with open(os.path.join(b, name), "w", encoding="utf-8", errors="replace") as f:
                f.write(text)
        except OSError as e:
            print("雲端寫入失敗：", e)


def put(name, text):
    """目錄直接送到雲端，幾秒就到；送不出去才走雲端硬碟同步"""
    a = load("app.json", {})
    if a.get("api") and a.get("key"):
        try:
            r = subprocess.run(["curl", "-sSL", "--max-time", "60", "-H", "Content-Type: text/plain", "--data-binary", "@-", a["api"]],
                               input=json.dumps({"k": a["key"], "f": {"data.json": "putData", "files.json": "putFiles"}[name], "a": [text]}).encode("utf-8", "replace"),
                               stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            if json.loads(r.stdout.decode("utf8")).get("r") == "ok":
                return
        except (OSError, ValueError, AttributeError):
            pass
    push(name, text)


def zipped(v, text):
    """壓縮後再送（約剩 1/5）。保留空的 files，舊版網頁拿到也不會出錯"""
    import gzip
    z = base64.b64encode(gzip.compress(text.encode("utf-8", "replace"), 6)).decode()
    return '{"v":%d,"files":[],"z":"%s"}' % (v, z)


def save(name, text):
    p = os.path.join(OUT, name)
    with open(p + ".tmp", "w", encoding="utf-8", errors="replace") as f:
        f.write(text)
    os.replace(p + ".tmp", p)


def load(name, default):
    try:
        with open(os.path.join(OUT, name), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


DINFO = {}


def dinfo(p):
    """diskutil 的磁碟資料。同一次接上只問一次（每次都問要 0.1～0.3 秒）"""
    try:
        key = (p, os.stat(p).st_dev)
    except OSError:
        return {}
    if key not in DINFO:
        try:
            r = subprocess.run(["diskutil", "info", "-plist", p], capture_output=True, timeout=15)
            DINFO[key] = plistlib.loads(r.stdout) if r.returncode == 0 else {}
        except Exception:
            DINFO[key] = {}
    return DINFO[key]


def mounted():
    """現在接上的外接硬碟（不含光碟映像、網路磁碟和時光機器備份）"""
    if sys.platform != "darwin":
        return []
    try:
        names = sorted(os.listdir("/Volumes"))
    except OSError:
        return []
    out = []
    for n in names:
        p = os.path.join("/Volumes", n)
        if n.startswith(".") or not os.path.ismount(p) or os.path.realpath(p) == "/" or CLOUD["path"].startswith(p + os.sep):
            continue
        try:
            top = os.listdir(p)
        except OSError:
            top = []
        if "Backups.backupdb" in top or "backup_manifest.plist" in top or any(x.endswith((".backup", ".previous")) for x in top):
            continue
        d = dinfo(p)
        if not d or d.get("BusProtocol") == "Disk Image" or d.get("Internal") and not (d.get("Ejectable") or d.get("Removable") or d.get("RemovableMedia")):
            continue
        out.append({"name": n, "path": p, "uid": d.get("VolumeUUID") or d.get("DiskUUID") or ""})
    return out


def refresh():
    """接過的外接硬碟都記在 drives.json：用磁碟區 UUID 認，硬碟改名或換插槽也認得。
    沒接上的硬碟還是會列出來（顯示上次的目錄、排好的搬移等它接上）"""
    if os.environ.get("SM_LOCS"):           # 測試用
        LOCS[:] = json.loads(os.environ["SM_LOCS"])
        return
    reg, now, on, dirty = load("drives.json", []), mounted(), set(), False
    for m in now:
        hit = next((r for r in reg if m["uid"] and r.get("uid") == m["uid"]), None) or next(
            (r for r in reg if not r.get("uid") and r.get("name") == m["name"] and r["id"] not in on), None)
        if not hit:
            i = "d" + hashlib.sha1((m["uid"] or m["name"]).encode()).hexdigest()[:7]
            while any(r["id"] == i for r in reg) or i in ("mac", "cloud"):
                i = "d" + hashlib.sha1(i.encode()).hexdigest()[:7]
            hit = {"id": i}
            reg.append(hit)
        new = {"name": m["name"], "path": m["path"], "uid": m["uid"] or hit.get("uid", "")}
        if any(hit.get(k) != v for k, v in new.items()):
            hit.update(new)
            dirty = True
        on.add(hit["id"])
    if dirty:
        save("drives.json", json.dumps(reg, ensure_ascii=False, indent=1))
    ON.clear()
    ON.update(on)
    LOCS[:] = [MAC] + [{"id": r["id"], "name": r["name"], "path": r["path"], "kind": "disk"} for r in reg] + [CLOUD]


refresh()


def walk(loc):
    """回傳 [[資料夾, [[檔名, 大小, 時間], …]], …] 和讀不到的資料夾。
    同時讀好幾個資料夾：外接硬碟和雲端硬碟一次讀一個太慢"""
    root, res, bad = loc["path"], [], []
    loc["local"], loc["hid"] = 0, []         # 雲端檔案暫存在 Mac 的大小；沒有列出來的資料夾
    kind = loc["kind"]

    def one(rel, p):
        files, subs, hid, local = [], [], [], 0
        try:
            it = list(os.scandir(p))
        except OSError:
            return rel, None, subs, hid, local
        for e in it:
            n = e.name
            if n.startswith(".") or n == "Icon\r":
                if kind == "mac" and n != ".Trash":
                    hid.append((rel + "/" + n if rel else n, e.path))
                continue
            try:
                if e.is_symlink():
                    continue
                if e.is_dir(follow_symlinks=False):
                    if n == BOX or n.endswith(".搬移中"):
                        continue
                    if n in SKIP and (kind != "mac" or rel == "" or n == "node_modules"):
                        if rel or n == "node_modules":
                            hid.append((rel + "/" + n if rel else n, e.path))
                        continue
                    if n.lower().endswith(NOGO):
                        hid.append((rel + "/" + n if rel else n, e.path))
                        continue
                    subs.append((rel + "/" + n if rel else n, e.path))
                else:
                    s = e.stat(follow_symlinks=False)
                    z = s.st_size if kind == "cloud" else min(s.st_size, s.st_blocks * 512) if kind == "mac" else s.st_size
                    if kind == "cloud":
                        local += s.st_blocks * 512
                    files.append([unicodedata.normalize("NFC", n), z, int(s.st_mtime)])
            except OSError:
                pass
        return rel, files, subs, hid, local

    def got(r):
        rel, files, subs, hid, local = r
        if files is None:
            bad.append(rel or "/")
            return []
        loc["hid"].extend(hid)
        loc["local"] += local
        res.append([unicodedata.normalize("NFC", rel), files])
        return subs

    n = WALKERS.get(kind, 1)
    if n <= 1:                  # 本機和外接硬碟：一個一個讀最快
        stack = [("", root)]
        while stack:
            stack.extend(got(one(*stack.pop())))
        return res, bad
    import queue, threading
    q, lock, left = queue.Queue(), threading.Lock(), [1]
    q.put(("", root))

    def worker():
        while True:
            x = q.get()
            if x is None:
                return
            try:
                r = one(*x)
            except Exception:
                r = (x[0], None, [], [], 0)
            with lock:
                subs = got(r)
                left[0] += len(subs) - 1
                for y in subs:
                    q.put(y)
                if left[0] == 0:
                    for _ in range(n):
                        q.put(None)
    ts = [threading.Thread(target=worker, daemon=True) for _ in range(n)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    return res, bad


WALKERS = {"cloud": 12}     # 雲端硬碟每讀一個資料夾都要等網路，同時讀 12 個


PROBE = {}


def full():
    """有沒有「完全取用磁碟」的權限（沒有就不碰資源庫，免得一直跳詢問）。
    這幾個位置沒有權限時會直接拒絕，不會跳出詢問"""
    for n, f in (("tcc", lambda: open(os.path.join(HOME, "Library/Application Support/com.apple.TCC/TCC.db"), "rb").close()),
                 ("trash", lambda: os.listdir(os.path.join(HOME, ".Trash"))),
                 ("safari", lambda: os.listdir(os.path.join(HOME, "Library/Safari")))):
        try:
            f()
            PROBE[n] = "ok"
        except OSError as e:
            PROBE[n] = e.strerror
    return PROBE["trash"] == "ok" or PROBE["tcc"] == "ok"


def du(path, keep, end, skip=(), seen=None):
    """資料夾實際佔用的空間。回傳 [名字, 大小, [子項目]]，只留前 keep 層、50 MB 以上的"""
    seen = set() if seen is None else seen
    top = [os.path.basename(path), 0, {}]
    try:
        dev = os.lstat(path).st_dev
        if not os.path.isdir(path) or os.path.islink(path):
            top[1] = os.lstat(path).st_blocks * 512
            return [top[0], top[1], []]
    except OSError:
        return [top[0], 0, []]
    stack = [(path, [top])]
    while stack:
        p, chain = stack.pop()
        if time.time() > end:
            break
        try:
            it = list(os.scandir(p))
        except OSError:
            continue
        for e in it:
            try:
                s = e.stat(follow_symlinks=False)
                if e.is_dir(follow_symlinks=False):
                    if e.path in skip or s.st_dev != dev or getattr(s, "st_flags", 0) & 0x40000000:   # 只在雲端的資料夾不打開
                        continue
                    c = chain
                    if len(chain) <= keep:
                        c = chain + [chain[-1][2].setdefault(e.name, [e.name, 0, {}])]
                    stack.append((e.path, c))
                    continue
                if s.st_nlink > 1:
                    if s.st_ino in seen:
                        continue
                    seen.add(s.st_ino)
                z = s.st_blocks * 512
                for x in chain:
                    x[1] += z
                if z >= 5e7 and len(chain) <= keep:
                    chain[-1][2][e.name] = [e.name, z, {}]
            except OSError:
                pass

    def out(x):
        return [unicodedata.normalize("NFC", x[0]), x[1], [out(k) for k in sorted(x[2].values(), key=lambda k: -k[1]) if k[1] >= 5e7][:40]]
    return out(top)


def system(hid):
    """Mac 上不在檔案清單裡的東西各佔多少。只算大小，不提供搬移或刪除"""
    ok, t, res, seen = full(), time.time(), [], set()
    end, lib = t + 240, os.path.join(HOME, "Library")

    def add(name, note, kids):
        kids = sorted([k for k in kids if k[1] >= 1e6], key=lambda k: -k[1])
        z = sum(k[1] for k in kids)
        if z >= 1e6:
            res.append([name, z, note, kids[0][2] if len(kids) == 1 else [k for k in kids if k[1] >= 1e7][:60]])
    isphoto = lambda p: p.lower().endswith(NOGO)

    def hidden(want):
        a = []
        for rel, p in hid:
            if isphoto(p) == want:
                k = du(p, 1, end, (), seen)
                a.append([unicodedata.normalize("NFC", rel), k[1], k[2]])
        return a
    root = lambda p, d, skip=(): du(p, d, end, skip, seen)
    add("應用程式", "裝在這台 Mac 上的 App", [root("/Applications", 1), root(os.path.join(HOME, "Applications"), 1)])
    if ok:
        cs, md = os.path.join(lib, "CloudStorage"), os.path.join(lib, "Mobile Documents")
        add("資源庫", "App 的資料、設定和快取", [root(lib, 3, (cs, md))])
        add("iCloud 雲碟", "已下載到這台 Mac 的部分", [root(md, 2)])
        add("照片和音樂圖庫", "要在「照片」或「音樂」App 裡整理", hidden(True))
        add("垃圾桶", "清空垃圾桶才會釋出", [root(os.path.join(HOME, ".Trash"), 1)])
    add("隱藏的資料夾", "開發工具和程式用的檔案", hidden(False))
    add("共用的系統檔案", "所有使用者共用的程式和資料", [root(p, 2) for p in ("/Library", "/Users/Shared", "/opt", "/usr/local", "/private/var")])
    res.sort(key=lambda x: -x[1])
    return {"f": 2, "t": int(time.time()), "sec": round(time.time() - t, 1), "full": ok, "part": time.time() > end, "g": res}


def online(loc):
    if loc["kind"] == "disk" and not os.environ.get("SM_LOCS"):
        return loc["id"] in ON and os.path.ismount(loc["path"])
    return os.path.isdir(loc["path"])


def build(locs, cats):
    L = len(locs)
    mask, sizes = collections.defaultdict(int), collections.defaultdict(set)
    for i, c in enumerate(cats):
        for _, fs in c:
            for n, s, _t in fs:
                if s >= DUP_MIN:
                    mask[(n.lower(), s)] |= 1 << i
                if s >= NEAR_MIN:
                    sizes[n.lower()].add((s, i))
    totals = [0, 0, 0]
    for (n, s), m in mask.items():
        totals[min(bin(m).count("1"), 3) - 1] += s
    trees, files = [], []
    for i, c in enumerate(cats):
        new = lambda name: [name, 0, 0, 0, 0, [0] * L, {}]
        root = new("")
        dirs, fl = [], []
        for rel, fs in c:
            parts = rel.split("/") if rel else []
            short = []
            for q in parts:
                short.append(q)
                if q.lower().endswith(LEAF) or len(short) == DEPTH:
                    break
            chain, node = [root], root
            for q in short:
                if q not in node[6]:
                    node[6][q] = new(q)
                node = node[6][q]
                chain.append(node)
            di, show = None, not any(q.lower().endswith(LEAF) for q in parts)
            for n, s, t in fs:
                m = mask.get((n.lower(), s), 1 << i) if s >= DUP_MIN else 0
                for x in chain:
                    x[1] += s
                    x[2] += 1
                    if t > x[3]:
                        x[3] = t
                    if m == 1 << i:
                        x[4] += s
                    elif m:
                        for j in range(L):
                            if j != i and m >> j & 1:
                                x[5][j] += s
                if show:            # 每個檔案都列；App 這類套件裡面的不列
                    if di is None:
                        di = len(dirs)
                        dirs.append(rel)
                    row = [di, n, s, m, t]
                    if m == 1 << i and s >= NEAR_MIN:
                        k = 0
                        for z, j in sizes[n.lower()]:
                            if j != i and abs(z - s) <= s * .1:
                                k |= 1 << j
                        if k:
                            row.append(k)
                    fl.append(row)

        def pack(x, d):
            kids = sorted(x[6].values(), key=lambda k: -k[1])
            return [x[0], x[1], x[2], x[3], x[4], x[5], [pack(k, d + 1) for k in kids]]
        trees.append(pack(root, 0))
        files.append({"d": dirs, "f": fl})
    return trees, files, totals


HID = []


def due_at(loc, st):
    """硬碟該接上確認的時間（0 表示不用）"""
    if loc["kind"] != "disk" or not st.get("seen"):
        return 0
    wait = any(j.get("state") == "waiting" and loc["id"] in (j.get("from"), j.get("to")) for j in JOBS)
    if not wait and "days" in st and len(st["days"]) < 2:
        return 0                # 只接過一天的硬碟（例如借來的隨身碟）不提醒
    return int(st["seen"] + (REMIND_JOB if wait else REMIND))


JOBS = []


def jobs():
    """排好的工作和狀態（給提醒判斷有沒有工作在等硬碟）"""
    import move
    q = {j.get("id"): j for j in (move.NET.get("q") or [])}
    JOBS[:] = [dict(q.get(k, {}), state=v.get("state")) for k, v in move.ST["jobs"].items()]


def remind():
    """太久沒接上的硬碟，用 Mac 的通知提醒（白天才提醒）"""
    h = time.localtime().tm_hour
    if not 10 <= h < 22:
        return
    state = load("state.json", {})
    jobs()
    hit = False
    for loc in LOCS:
        st = state.get(loc["id"], {})
        d = due_at(loc, st)
        if st.get("on") or not d or time.time() < d or time.time() - st.get("nag", 0) < REMIND_AGAIN:
            continue
        days = int((time.time() - st["seen"]) / 86400)
        wait = d - st["seen"] < REMIND - 60
        import move
        move.notify("「%s」%s。接上 Mac 幾分鐘，儲存地圖會確認裡面的檔案%s。" % (
            loc["name"], "有排好的搬移在等它" if wait else "已經 %d 天沒接上了" % days, "，並開始搬移" if wait else ""))
        st["nag"], hit = time.time(), True
    if hit:
        save("state.json", json.dumps(state, ensure_ascii=False))


def touched():
    """桌面和下載項目最後變動的時間"""
    t = 0
    for n in ("Desktop", "Downloads"):
        try:
            t = max(t, os.stat(os.path.join(HOME, n)).st_mtime)
        except OSError:
            pass
    return t


def scan(force=()):
    os.makedirs(OUT, exist_ok=True)
    refresh()                   # 剛接上的硬碟馬上加進來
    state, now = load("state.json", {}), time.time()
    cats, meta, changed, due, info = [], [], False, [], {}
    for loc in LOCS:
        st = state.setdefault(loc["id"], {})
        on = online(loc)
        vol = None
        if on and loc["kind"] != "cloud":
            try:
                u = shutil.disk_usage(loc["path"])
                vol = [u.total, u.used, u.free]
            except OSError:
                pass
        moved = vol and st.get("vol") and abs(vol[1] - st["vol"][1]) > 2e6
        stale = now - st.get("scan", 0)
        if loc["kind"] == "mac" and touched() > st.get("scan", 0) and stale > 30:
            moved = stale = 1e9
        if on and (FORCE or loc["id"] in force or not st.get("on") or moved and loc["kind"] == "disk" or stale > {"disk": 3000, "mac": 280}.get(loc["kind"], 600)):
            due.append(loc)
        info[loc["id"]] = (on, vol)

    def timed(x):
        t = time.time()
        return walk(x) + (round(time.time() - t, 1),)
    seen = {}
    if due:                     # 各個位置同時掃描
        print("掃描 %s…" % "、".join(x["name"] for x in due), flush=True)
        with concurrent.futures.ThreadPoolExecutor(4) as p:
            seen = dict(zip([x["id"] for x in due], p.map(timed, due)))
    for loc in LOCS:
        st, (on, vol), err, cat = state[loc["id"]], info[loc["id"]], "", None
        cache = "cache_%s.json" % loc["id"]
        if loc["id"] in seen:
            got, bad, st["sec"] = seen[loc["id"]]
            n = sum(len(f) for _, f in got)
            if n == 0 or "/" in bad:
                err = "沒有讀取權限，顯示的是上次的內容"
            else:
                cat = got
                st["scan"], st["bad"] = time.time(), bad[:20]
                got.sort(key=lambda x: x[0])
                for _, fs in got:
                    fs.sort()
                txt = json.dumps(got, ensure_ascii=False, separators=(",", ":"))
                mine = lambda c: [x for x in c if loc["kind"] != "mac" or (x[0] + "/").split("/")[0] != "StorageMap"]
                same = mine(load(cache, [])) == mine(json.loads(txt.encode("utf-8", "replace").decode("utf-8")))
                if not same:
                    save(cache, txt)
                    changed = True
                print("  %d 個檔案，讀不到的資料夾 %d 個" % (n, len(bad)))
        elif on:
            err = st.get("err", "")
        if vol:
            st["vol"] = vol
            if abs(vol[2] - st.get("shown", 0)) > 1e9:      # 剩餘空間變了 1 GB 以上就更新畫面
                st["shown"], changed = vol[2], True
        if st.get("on") != on or st.get("err") != err:
            changed = True
        st["on"], st["err"] = on, err
        if on or "seen" not in st:
            st["seen"] = time.time() if on else st.get("scan", 0)
            if on:              # 記住接上過哪幾天（最多記 3 天）
                d = time.strftime("%Y-%m-%d")
                st["days"] = (st.get("days", []) + [d])[-3:] if d not in st.get("days", []) else st["days"]
        cats.append(cat)
        meta.append({"id": loc["id"], "name": loc["name"], "kind": loc["kind"], "path": loc["path"], "on": on,
                     "err": err, "scan": st.get("scan", 0), "seen": st.get("seen", 0), "due": due_at(loc, st), "vol": st.get("vol"), "bad": st.get("bad", [])})
    b = box()
    if b:                       # 雲端網頁的畫面
        def text(p):
            try:
                with open(p, encoding="utf-8") as f:
                    return f.read()
            except OSError:
                return ""
        ui = text(os.path.join(HERE, "index.html"))
        if ui and ui != text(os.path.join(b, "index.html")):
            push("index.html", ui)
    app = load("app.json", {})      # 手機 App 的連線設定（install.sh app 產生）
    link = ""
    if app.get("key"):
        raw = json.dumps({"api": app["api"], "key": app["key"]}).encode()
        link = app["web"].rstrip("/") + "/#k=" + base64.urlsafe_b64encode(raw).decode().rstrip("=")
        if b and load(os.path.join(b, "app.json"), {}).get("key") != app["key"]:
            push("app.json", json.dumps({"key": app["key"]}))
    if state.get("link", "") != link:
        state["link"], changed = link, True
    if state.get("fmt") != 4:        # 目錄格式改版（小檔案也比對、標出同名但不同的檔案）
        state["fmt"], changed = 4, True
    for x in LOCS:
        if x["id"] in seen:
            if x["kind"] == "cloud":
                if abs(x["local"] - state.get("local", 0)) > 1e8:
                    changed = True
                state["local"] = x["local"]
            if x["kind"] == "mac":
                HID[:] = x["hid"]
    sysd = load("sys.json", {})
    if sysd.get("g") and state.get("local", 0) > 1e6:      # 雲端暫存隨時在變，用最新的
        sysd["g"] = sorted(sysd["g"] + [["Google 雲端的暫存", state["local"], "雲端檔案留在這台 Mac 的副本", []]], key=lambda x: -x[1])
    if sysd.get("t") != state.get("syst"):
        state["syst"], changed = sysd.get("t"), True
    if b and not app.get("key") and not (os.path.exists(os.path.join(b, "data.json")) and os.path.exists(os.path.join(b, "files.json"))):
        changed = True
    hs = None
    try:                        # 硬碟健康：每分鐘取樣，畫面 15 分鐘更新一次
        import health
        hd = health.sample()
        if hd and hd.get("t", 0) - state.get("ht", 0) > 900:
            state["ht"], changed = hd["t"], True
        hs = health.summary(hd)
    except Exception as e:
        print("硬碟健康：", e)
    if changed or not os.path.exists(os.path.join(OUT, "data.js")):
        cats = [load("cache_%s.json" % x["id"], []) if c is None else c for x, c in zip(LOCS, cats)]
        trees, files, totals = build(LOCS, cats)
        v = int(time.time())
        data = {"v": v, "check": int(time.time()), "locs": meta, "trees": trees, "totals": totals, "app": link, "sys": sysd, "health": hs}
        j = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
        fj = j(files)
        fh = hashlib.sha1(fj.encode("utf-8", "replace")).hexdigest()
        up = [("data.json", None)]
        if fh != state.get("fh") or not os.path.exists(os.path.join(OUT, "files.js")):
            state["fh"], state["fv"] = fh, v           # 檔案清單沒變就不重送（最大的一份）
            save("files.js", 'window.SM_FILES({"v":%d,"files":%s})' % (v, fj))
            ft = '{"v":%d,"files":%s}' % (v, fj)
            up.append(("files.json", ft if os.path.exists(os.path.join(OUT, "nozip")) else zipped(v, ft)))
        data["fv"] = state.get("fv", v)
        dj = j(data)
        save("data.js", "window.SM_DATA(%s)" % dj)
        up[0] = ("data.json", dj)
        with concurrent.futures.ThreadPoolExecutor(2) as p:
            list(p.map(lambda x: put(*x), up))
        save("ping.js", "window.SM_PING(%d,%d)" % (v, int(time.time())))
        state["v"] = v
    else:
        save("ping.js", "window.SM_PING(%d,%d)" % (state.get("v", 0), int(time.time())))
    save("state.json", json.dumps(state, ensure_ascii=False))
    return state.get("v", 0)



def main():
    os.makedirs(OUT, exist_ok=True)
    lock = open(os.path.join(OUT, ".lock"), "w")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        print("已經在執行，這次略過。")
        return
    import move
    begin = time.time()
    move.ST.update(load("status.json", {"jobs": {}}))
    move.queue(True)
    jobs()
    every = {x["id"] for x in LOCS}
    while True:
        x = move.asked()       # 網頁按了重新載入：接上的位置全部重掃
        v = scan(every if x else ())
        if x:
            move.ST["asked"] = x
            move.report(v, wait=True)
        c = move.run(v)
        if c:                  # 有搬動過的位置重新掃描
            move.report(scan(c), wait=True)
        if not move.recent() or time.time() - begin > 1500 or move.stale():
            break
        if not move.asked():
            time.sleep(4)
            move.queue(True)
    full()
    print("權限：", PROBE)
    d = load("sys.json", {})    # 系統和 App 的大小：有空的時候才算
    if sys.platform == "darwin" and (time.time() - d.get("t", 0) > SYS_EVERY or d.get("full") != full() or d.get("f") != 2) and not any(
            x.get("state") in ("copying", "waiting") for x in move.ST["jobs"].values()):
        mac = [x for x in LOCS if x["kind"] == "mac"][0]
        if not HID:
            walk(mac)
            HID[:] = mac["hid"]
        save("sys.json", json.dumps(system(HID), ensure_ascii=False))
        move.report(scan(), wait=True)
    try:
        remind()
    except Exception as e:      # 提醒失敗不影響其他功能
        print("提醒：", e)
    print("完成。")


if __name__ == "__main__":
    main()
