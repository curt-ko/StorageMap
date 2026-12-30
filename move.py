#!/usr/bin/env python3
"""依照雲端清單（queue.json）搬移或複製資料夾。
順序：複製 → 逐檔核對內容 → 全部一致才把原本的移到垃圾桶。任何一步失敗，原本的都不動。"""
import concurrent.futures as cf, ctypes, fcntl, hashlib, json, os, queue as Q, re, shutil, subprocess, sys, tempfile, threading, time
import scan

MARGIN = 10e9            # 目的硬碟至少留這麼多
MAC_MIN = 30e9
HERE = os.path.dirname(os.path.abspath(__file__))
BORN = time.time()


def stale():
    """程式檔案被更新過（裝了新版）：讓這次先停，Mac 1 分鐘內用新版接著做"""
    try:
        return any(os.path.getmtime(os.path.join(HERE, n)) > BORN for n in ("move.py", "scan.py", "health.py"))
    except OSError:
        return False           # 傳雲端時 Mac 至少留這麼多
TMP = ".搬移中"
KEEP = {"Desktop", "Documents", "Downloads", "Movies", "Music", "Pictures", "Public", "Library",
        "Applications", "StorageMap", "桌面", "文件", "下載項目"}
ST, LAST = {"jobs": {}}, [0]


class Wait(Exception):
    """現在不能做，之後自動再試"""


class Stop(Exception):
    """需要使用者處理"""


NET = {"ok": 0, "q": None, "qt": 0, "run": None, "ask": 0}


def send(t, sig=None):
    """把進度直接送到雲端（不等雲端硬碟同步），順便拿回最新的清單"""
    a = scan.load("app.json", {})
    if not a.get("api") or not a.get("key"):
        return False
    try:
        r = subprocess.run(["curl", "-sSL", "--max-time", "25", "-H", "Content-Type: text/plain", "--data-binary", "@-", a["api"]],
                           input=json.dumps({"k": a["key"], "f": "report", "a": [t]}).encode(),
                           stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        o = json.loads(json.loads(r.stdout.decode("utf8"))["r"])
        q = o["jobs"]
        NET["ask"] = max(NET["ask"], int(o.get("scan") or 0))
    except (OSError, ValueError, KeyError, TypeError):
        return False
    NET.update(ok=time.time(), q=q, qt=time.time(), sig=sig)
    return True


def post(t, wait=False, sig=None):
    x = NET["run"]
    if x and x.is_alive():
        if not wait:
            return
        x.join(30)
    x = NET["run"] = threading.Thread(target=send, args=(t, sig), daemon=True)
    x.start()
    if wait:
        x.join(30)


DOCK = [0]


def dock():
    """有在搬時，叫出 Dock 上的儲存地圖（只顯示進度條，不開視窗）"""
    if time.time() - DOCK[0] < 60:
        return
    DOCK[0] = time.time()
    a = os.path.join(scan.HOME, "Applications/儲存地圖/儲存地圖.app")
    if not any(x.get("state") in ("copying", "uploading") for x in ST["jobs"].values()) or not os.path.isdir(a):
        return
    try:
        if subprocess.run(["pgrep", "-qf", "Contents/MacOS/StorageMap"]).returncode != 0:
            subprocess.Popen(["open", "-g", a, "--args", "--bg"])
    except OSError:
        pass


def report(v=None, now=True, wait=False):
    if v is not None:
        ST["v"] = v
    if not now and time.time() - LAST[0] < 12:
        return
    sig = json.dumps([ST.get("v"), ST.get("asked"), ST["jobs"]], ensure_ascii=False)
    if wait and NET["run"]:
        NET["run"].join(30)
    if sig == NET.get("sig") and time.time() - NET["ok"] < 20:      # 一樣的內容已經送到了
        return
    LAST[0] = ST["check"] = int(time.time())
    dock()
    t = json.dumps(ST, ensure_ascii=False)
    scan.save("status.json", t)
    post(t, wait, sig)
    if time.time() - NET["ok"] > 90:        # 直接送不出去時，改走雲端硬碟同步
        scan.push("status.json", t)


def rate(st, n, keep):
    """最近一小段時間的平均速度（每秒位元組）"""
    h = st.setdefault("hist", [])
    t = int(time.time())
    if h and (n < h[-1][1] or t - h[-1][0] > 900):
        del h[:]
    if not h or t - h[-1][0] >= keep / 12:
        h.append([t, n])
    while len(h) > 2 and t - h[1][0] >= keep:
        h.pop(0)
    st["rate"] = int((n - h[0][1]) / (t - h[0][0])) if t > h[0][0] else 0


def notify(text):
    if sys.platform == "darwin":
        subprocess.run(["osascript", "-e", "on run a", "-e", 'display notification (item 1 of a) with title "儲存地圖"',
                        "-e", "end run", text], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def loc(i):
    for x in scan.LOCS:
        if x["id"] == i:
            return x
    raise Stop("不認得的位置")


def clean(p):
    q = [x for x in str(p or "").split("/") if x]
    if any(x in (".", "..") or x.startswith(".") for x in q):
        raise Stop("路徑不正確")
    return q


def resolve(root, parts):
    """檔名可能是 NFC 或 NFD，逐層找到實際的名字"""
    import unicodedata as u
    p = root
    for x in parts:
        if not os.path.lexists(os.path.join(p, x)):
            try:
                m = [n for n in os.listdir(p) if u.normalize("NFC", n) == u.normalize("NFC", x)]
            except OSError:
                m = []
            if not m:
                return None
            x = m[0]
        p = os.path.join(p, x)
    return p


UP, DONE = {}, set()
JUNK = re.compile(r"^(~\$.*|\.~.*|~.*\.tmp|.*\.tmp|desktop\.ini|thumbs\.db|icon\r)$", re.I)     # Google 雲端硬碟不會上傳的暫存檔
LIBC = ctypes.CDLL(None, use_errno=True)


def attr(p, k):
    """讀檔案的附加屬性（不另外開程式，幾千個檔案也只要一瞬間）"""
    if sys.platform != "darwin":
        try:
            return os.getxattr(p, "user." + k).decode("utf8", "replace")
        except OSError:
            return ""
    buf = ctypes.create_string_buffer(1024)
    n = LIBC.getxattr(os.fsencode(p), k.encode(), buf, ctypes.c_size_t(1024), ctypes.c_uint32(0), ctypes.c_int(0))
    return buf.raw[:n].decode("utf8", "replace").strip("\0 \n") if n > 0 else ""


def uploaded(p):
    """Google 雲端硬碟傳完才會給正式的編號"""
    v = attr(p, "com.google.drivefs.item-id#S") or attr(p, "com.google.drivefs.item-id")
    return bool(v) and not v.startswith("local")


def pending(key, paths):
    """還沒上傳到 Google 的檔案"""
    ok = UP.setdefault(key, set())
    ok.update(p for p in paths if p not in ok and uploaded(p))
    return [p for p in paths if p not in ok]


EVICT = """function run(a){ObjC.import('Foundation');
var t=ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError($(a[0]),4,null));
var m=$.NSFileManager.defaultManager,r=[];
JSON.parse(t).forEach(function(p){var ok=false,w='macOS 暫時不放';
try{ok=m.evictUbiquitousItemAtURLError($.NSURL.fileURLWithPath($(p)),null)}catch(x){w=String(x)}
r.push(ok?'':w)});return JSON.stringify(r)}"""


def used(p):
    try:
        return os.stat(p).st_blocks * 512
    except OSError:
        return 0


def evict1(part):
    """一批檔案。回傳 [(檔案, 放掉的位元組, 錯誤)]"""
    before, res, why = [used(p) for p in part], [], ""
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(part, f)
    try:
        x = subprocess.run(["osascript", "-l", "JavaScript", "-e", EVICT, f.name], stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
        why = x.stderr.decode("utf8", "replace").strip()[-200:] or "沒有回應（%s）" % x.returncode
        res = json.loads(x.stdout.decode("utf8"))
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        why = why or str(e)[-200:]
    finally:
        os.unlink(f.name)
    if len(res) != len(part):       # 中途斷掉：看實際有沒有放掉
        res = ["" if b and not used(p) else why for p, b in zip(part, before)]
    return [(p, max(0, b - used(p)) if not w else 0, w) for p, b, w in zip(part, before, res)]


def evict(paths, limit=45):
    """請 macOS 把已經在雲端的檔案從這台 Mac 放掉（檔案還在雲端，打開時會再下載）。
    還沒傳完的檔案，系統會拒絕。最多做 limit 秒，剩下的下一輪再做。
    回傳（成功的, 放掉的位元組, 失敗的 {檔案: 原因}）"""
    if not paths or sys.platform != "darwin":
        return [], 0, {}
    good, size, bad, end = [], 0, {}, time.time() + limit
    todo, run = [paths[i:i + 10] for i in range(0, len(paths), 10)], set()
    with cf.ThreadPoolExecutor(6) as pool:
        while todo and time.time() < end or run:
            while todo and len(run) < 6 and time.time() < end:
                run.add(pool.submit(evict1, todo.pop(0)))
            fin, run = cf.wait(run, timeout=2, return_when=cf.FIRST_COMPLETED)
            for f in fin:
                for p, n, w in f.result():
                    if w:
                        bad[p] = w
                    else:
                        good.append(p)
                        size += n
            if time.time() - LAST[0] >= 10:
                report()
    return good, size, bad


def later(no, p):
    """上次沒放成功的，隔 1、2、4…分鐘再試，最多 12 次"""
    n, t = no.get(p) if isinstance(no.get(p), list) else (0, 0)
    return n < 12 and time.time() >= t


def release(job, log, at, save):
    """放掉這項工作裡已經傳完的檔案（大的先放）"""
    ev, no = set(log.setdefault("ev", [])), log.setdefault("evno", {})
    todo = [p for p in at if at[p] and p not in ev and later(no, p) and not JUNK.match(os.path.basename(p)) and uploaded(p)]
    gone = [p for p in todo if not used(p)]         # 早就不在 Mac 上了
    good, size, bad = evict(sorted(set(todo) - set(gone), key=lambda p: -at[p]))
    if gone or good or bad:
        for p, w in bad.items():
            n = no[p][0] + 1 if isinstance(no.get(p), list) else 1
            no[p] = [n, time.time() + 60 * 2 ** min(n - 1, 6)]
            log["evwhy"] = w
        log["ev"] = sorted(ev | set(good) | set(gone))
        log["freed"] = log.get("freed", 0) + size
        save()


def tidy():
    """已經完成、但 Mac 上還留著暫存的雲端工作，補做釋出（從清單清掉的也算）"""
    d = os.path.join(scan.OUT, "jobs")
    for n in sorted(os.listdir(d)) if os.path.isdir(d) else []:
        if not n.endswith(".json") or n in DONE:
            continue
        name, i = "jobs/" + n, n[:-5]
        log = scan.load(name, {})
        if log.get("to") != "cloud" or log.get("tidy"):
            DONE.add(n)
            continue
        if not log.get("fin"):
            continue
        out = resolve(loc("cloud")["path"], log["out"])
        save = lambda: scan.save(name, json.dumps(log, ensure_ascii=False))
        at = {os.path.join(out, r) if r else out: h[0] for r, h in log["files"].items()} if out else {}
        release({"id": i}, log, at, save)
        ev, no = set(log["ev"]), log["evno"]
        log["tidy"] = not [p for p in at if at[p] and p not in ev and (no[p][0] if isinstance(no.get(p), list) else 0) < 12 and not JUNK.match(os.path.basename(p)) and os.path.exists(p)]
        save()
        st = ST["jobs"].get(i)
        if st and freed(log):
            st["msg"] = re.sub("，Mac 已釋出.*", "", st.get("msg", "")) + freed(log)
        if not log["tidy"] and any(later(no, p) for p in at if at[p] and p not in ev and not JUNK.match(os.path.basename(p))):
            return True             # 還有剩，下一輪繼續


def freed(log):
    n = log.get("freed", 0)
    return "，Mac 已釋出 %s" % ("%.1f GB" % (n / 1e9) if n >= 1e9 else "%d MB" % (n / 1e6)) if n >= 1e6 else ""


def listing(src, links=False):
    if not os.path.isdir(src):
        return [("", os.path.getsize(src), os.stat(src).st_mtime_ns)], []
    fl, dirs = [], []

    def err(e):
        raise Wait("讀不到「%s」" % e.filename)
    for d, ds, fs in os.walk(src, onerror=err):
        rel = os.path.relpath(d, src)
        dirs.append("" if rel == "." else rel)
        for n in fs + [x for x in ds if os.path.islink(os.path.join(d, x))]:
            p = os.path.join(d, n)
            if n == ".DS_Store" or n.startswith("._"):
                continue
            if os.path.islink(p):
                if links:
                    continue
                raise Stop("裡面有捷徑（symlink），請手動搬：%s" % n)
            s = os.stat(p)
            fl.append((os.path.relpath(p, src), s.st_size, s.st_mtime_ns))
    return fl, dirs


def md5(p, tick=lambda: None):
    h = hashlib.md5()
    for k in range(6):
        try:
            with open(p, "rb") as f:
                if sys.platform == "darwin":
                    fcntl.fcntl(f, 48, 1)          # F_NOCACHE：從硬碟重新讀，不讀快取
                for c in iter(lambda: f.read(1 << 23), b""):
                    h.update(c)
                    tick()
            return h.hexdigest()
        except FileNotFoundError:
            time.sleep(.5 * (k + 1))
            h = hashlib.md5()
    raise Wait("剛寫好的檔案讀不到：%s" % os.path.basename(p))


def trash(p, root, keep="_搬完可刪除"):
    if sys.platform == "darwin":
        if os.path.exists("/usr/bin/trash"):
            subprocess.run(["/usr/bin/trash", p], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if not os.path.lexists(p):
                return "原本的已移到垃圾桶"
    d = os.path.join(root, keep)
    os.makedirs(d, exist_ok=True)
    t, k = os.path.join(d, os.path.basename(p)), 2
    while os.path.lexists(t):
        t, k = os.path.join(d, "%s_%d" % (os.path.basename(p), k)), k + 1
    os.rename(p, t)
    return "原本的已移到「%s」" % keep


def protected(a, parts):
    if a["kind"] == "mac" and (parts[0] == "Library" or len(parts) == 1 and parts[0] in KEEP):
        raise Stop("這是系統用的資料夾，不能動")
    if a["kind"] == "cloud" and parts[0] == "_儲存地圖":
        raise Stop("這是儲存地圖自己用的資料夾，不能動")


def remove(job, st):
    """刪除＝丟到垃圾桶，從不永久刪除。內容跟網頁上看到的差太多就停下來。"""
    a = loc(job["from"])
    if not scan.online(a):
        raise Wait("等「%s」接上" % a["name"])
    parts = clean(job["path"])
    if not parts:
        raise Stop("不能刪整個硬碟")
    protected(a, parts)
    src = resolve(a["path"], parts)
    if src is None:
        raise Stop("已經不在原本的位置了，可能搬走或刪掉了")
    if os.path.islink(src):
        raise Stop("這是捷徑，請手動刪")
    now = 0
    for r, z, m in (listing(src, links=True)[0]):
        now += z
    want = float(job.get("size") or 0)
    if now > want * 1.05 + 5e7:
        raise Stop("裡面的東西比排刪除時多（當時 %.1f GB，現在 %.1f GB），沒有刪。確認後再刪一次" % (want / 1e9, now / 1e9))
    msg = trash(src, a["path"], "_待刪除")
    if os.path.lexists(src):
        raise Stop("丟不進垃圾桶，東西還在原位")
    if "垃圾桶" in msg:
        msg = {"cloud": "在 Google 雲端硬碟的垃圾桶", "mac": "在 Mac 的垃圾桶"}.get(a["kind"], "在「%s」的垃圾桶" % a["name"])
    else:
        msg = "丟不進垃圾桶，先放到「%s」最外層的「_待刪除」" % a["name"]
    st["msg"] = msg


GDOC = (".gdoc", ".gsheet", ".gslides", ".gform", ".gdraw", ".gmap", ".gsite", ".gjam", ".gtable", ".gscript")


def gdoc(p):
    """Google 文件、試算表這類捷徑檔：雲端硬碟每次讀都可能改它的時間和大小，不算是「被改過」"""
    return p.lower().endswith(GDOC)


def same(a, b):
    """兩份清單 {名字: [大小, 時間]} 是否一樣：時間差 2 秒內算一樣，Google 文件捷徑只看名字"""
    if a.keys() != b.keys():
        return False
    for k, (z, m) in a.items():
        y, n = b[k][:2]
        if not gdoc(k or "") and (z != y or abs(m - n) > 2e9):
            return False
    return True


def copy1(s, t, z, m, tick, halt):
    """複製一個檔案並核對內容。一邊讀一邊寫，不用等對方"""
    c, box, err = hashlib.md5(), Q.Queue(4), []
    over = threading.Event()

    def put(x):
        while not over.is_set():
            try:
                return box.put(x, timeout=.5)
            except Q.Full:
                pass

    def read():
        try:
            with open(s, "rb") as i:
                for k in iter(lambda: i.read(1 << 23), b""):
                    c.update(k)
                    put(k)
                    if over.is_set():
                        return
        except BaseException as e:
            err.append(e)
        put(None)
    if os.path.lexists(t):          # 沒複製完的舊檔先拿掉，避免雲端把它當成已經傳完
        os.remove(t)
    if z <= 1 << 23:
        with open(s, "rb") as i, open(t, "wb") as o:
            k = i.read()
            c.update(k)
            o.write(k)
            o.flush()
            os.fsync(o.fileno())
    else:
        th = threading.Thread(target=read, daemon=True)
        th.start()
        try:
            with open(t, "wb") as o:
                for k in iter(box.get, None):
                    if halt.is_set():
                        raise Wait("先停下來")
                    o.write(k)
                    tick(o.tell(), "copy")
                o.flush()
                os.fsync(o.fileno())
        finally:
            over.set()
            th.join()
        if err:
            raise err[0]
    if md5(t, lambda: tick(z, "check")) != c.hexdigest():
        raise Wait("「%s」核對不一致，會重新複製" % os.path.basename(s))
    n = os.stat(s)
    # 雲端硬碟下載檔案時會改到時間的零頭，差 2 秒內、大小一樣、內容核對過，就當作沒變
    if not gdoc(s) and (n.st_size != z or abs(n.st_mtime_ns - m) > 2e9):
        raise Wait("「%s」在複製時被改過，會重新複製" % os.path.basename(s))
    try:
        os.utime(t, ns=(m, m))
    except OSError:
        pass
    return c.hexdigest()


BIG, ROOM = 64 << 20, [0]
CHK_EVERY = 30      # 每 30 秒確認一次工作還在（沒被停止）


def copies(todo, st, b, base, ok, room=None):
    """同時複製好幾個檔案（大檔一次 2 個，小檔一次 6 個；從雲端下載時 8 個和 16 個）。todo：[(名字, 來源, 目的, 大小, 時間)]"""
    halt, prog, run, i, first = threading.Event(), {}, {}, 0, None
    chk = [time.time()]
    st.setdefault("n", len(todo))
    start = st.get("i", 0)
    count = 0
    # 從 Google 雲端搬出來：每個檔案都要先下載，一次多抓幾個比較快
    cl = [x["path"] for x in scan.LOCS if x["kind"] == "cloud"]
    net = bool(todo) and any(todo[0][1].startswith(p + os.sep) for p in cl)
    most, bigs = (16, 8) if net else (6, 2)
    pool = cf.ThreadPoolExecutor(most)

    def one(r, s, t, z, m):
        def tick(n, act):
            prog[r] = n
            if n and act == "check":
                prog[r] = z
        return copy1(s, t, z, m, tick, halt)
    try:
        while (i < len(todo) and not first) or run:
            while i < len(todo) and not first:
                r, s, t, z, m = todo[i]
                live = [x[3] for x in run.values()]
                if len(live) >= most or z > BIG and sum(x > BIG for x in live) >= bigs:
                    break
                if b["kind"] == "cloud" and shutil.disk_usage(scan.HOME).free < MAC_MIN + z + sum(live):
                    if room and room():
                        continue
                    if not live:
                        first = Wait("等雲端上傳，Mac 空間不夠暫存")
                    break
                run[pool.submit(one, r, s, t, z, m)] = todo[i]
                i += 1
            try:
                side()
            except Exception as e:
                print("順便刪除失敗：", e)
            if not first and stale():
                first = Wait("換新版，1 分鐘內接著搬")
                halt.set()
            if not first and time.time() - chk[0] > CHK_EVERY:     # 網頁上按了「停止」：工作被拿掉了就停下來
                chk[0] = time.time()
                jid = next((k for k, v in ST["jobs"].items() if v is st), None)
                if jid and not alive(jid):
                    first = Stop("你停止了。已經複製過去的留在目的地，原本的沒有動")
                    halt.set()
            if run:
                for f in cf.wait(run, timeout=1, return_when=cf.FIRST_COMPLETED)[0]:
                    r, s, t, z, m = run.pop(f)
                    prog.pop(r, None)
                    try:
                        h = f.result()
                        base += z
                        count += 1
                        ok(r, t, [z, m, h])
                    except BaseException as e:
                        if not first or isinstance(first, Wait) and str(first) == "先停下來":
                            first = e
                        halt.set()
                now = base + sum(list(prog.values()))
                if run:
                    x = max(run.values(), key=lambda v: v[3])
                    st["file"] = os.path.basename(x[0] or x[1])
                    st["act"] = "check" if prog.get(x[0]) == x[3] else "copy"
                st.update(done=now, i=min(start + count + 1, st["n"]))
                if time.time() - LAST[0] >= 8:
                    rate(st, now, 40)
                    report()
    except BaseException:
        halt.set()
        raise
    finally:
        pool.shutdown(wait=True)
    if first:
        raise first


def lost(out, files):
    """已經複製過去，後來卻不見或大小不對的檔案"""
    bad = []
    for r, h in files.items():
        p = os.path.join(out, r) if r else out
        try:
            if os.path.getsize(p) != h[0] and not gdoc(p):     # Google 文件捷徑：大小會自己變，有在就好
                bad.append(r)
        except OSError:
            bad.append(r)
    return bad


def refill(job, st, b, src, out, log, save):
    """把目的地不見的檔案從原本的位置補回去"""
    bad = [r for r in lost(out, log["files"]) if not JUNK.match(os.path.basename(r or out))]
    if not bad:
        return
    if not os.path.exists(out):
        raise Stop("目的地的「%s」不見了，可能被移走或刪掉。原本的沒有動" % os.path.basename(out))
    again = log.setdefault("again", {})
    st.update(hist=[], rate=0, total=sum(log["files"][r][0] for r in bad), n=len(bad), i=0, done=0, state="copying")
    todo = []
    for r in bad:
        z, m = log["files"][r][:2]
        s, t = (os.path.join(src, r), os.path.join(out, r)) if r else (src, out)
        if again.get(r, 0) >= 3:
            raise Stop("「%s」補了 3 次還是不見。原本的沒有動" % os.path.basename(t))
        if not os.path.exists(s) or not gdoc(s) and (os.path.getsize(s) != z or abs(os.stat(s).st_mtime_ns - m) > 2e9):
            raise Stop("「%s」在目的地不見了，原本的也有變動，所以沒有補" % os.path.basename(t))
        os.makedirs(os.path.dirname(t), exist_ok=True)
        todo.append((r, s, t, z, m))

    def ok(r, t, h):
        again[r] = again.get(r, 0) + 1
        UP.get(job["id"], set()).discard(t)
        if t in log.get("ev", []):
            log["ev"].remove(t)
        save()
    copies(todo, st, b, 0, ok)


def do(job, st):
    if job.get("mode") == "trash":
        return remove(job, st)
    if job.get("mode") not in ("move", "copy"):
        raise Stop("不認得的動作")
    a, b = loc(job["from"]), loc(job["to"])
    for x in (a, b):
        if not scan.online(x):
            raise Wait("等「%s」接上" % x["name"])
    parts, dest = clean(job["path"]), clean(job.get("dest"))
    if not parts:
        raise Stop("不能搬整個硬碟")
    protected(a, parts)
    move, done = job.get("mode") == "move", "jobs/%s.json" % job["id"]
    os.makedirs(os.path.join(scan.OUT, "jobs"), exist_ok=True)
    log = scan.load(done, {"files": {}})
    name = parts[-1]
    folder = resolve(b["path"], dest) or os.path.join(b["path"], *dest)
    src, out = resolve(a["path"], parts), os.path.join(folder, name)
    if log.get("trashed"):
        return
    log["to"], log["out"] = b["id"], dest + [name]
    if src is None:
        raise Stop("原本的資料夾不見了，可能已經搬走或改名")
    if not log.get("placed"):
        if (folder + "/").startswith(src + "/"):
            raise Stop("不能搬到自己裡面")
        if resolve(folder, [name]) and not log.get("direct"):
            raise Stop("目的地已經有「%s」，先改名或換位置" % name)
    if a["id"] == b["id"] and not log.get("placed"):
        if not move:
            raise Stop("同一個位置不能複製")
        os.makedirs(folder, exist_ok=True)
        os.rename(src, out)
        st["msg"] = "已移到新位置"
        log["placed"] = log["trashed"] = True
        scan.save(done, json.dumps(log, ensure_ascii=False))
        return
    if not log.get("placed"):
        fl, dirs = listing(src)
        total, got = sum(x[1] for x in fl), 0
        st.update(total=total, state="copying", msg="")
        have = log["files"]
        # 雲端直接複製到最後的位置：傳到一半改資料夾名稱，Google 可能會把還沒傳完的檔案弄丟
        tmp = out if b["kind"] == "cloud" and not os.path.exists(out + TMP) else out + TMP
        if tmp == out and not log.get("direct"):
            log["direct"] = True
            scan.save(done, json.dumps(log, ensure_ascii=False))
        left = sum(z for r, z, m in fl if have.get(r, [0, 0])[:2] != [z, m])
        if b["kind"] != "cloud" and shutil.disk_usage(b["path"]).free < left + MARGIN:
            raise Stop("「%s」空間不夠，還需要 %.0f GB" % (b["name"], (left + MARGIN - shutil.disk_usage(b["path"]).free) / 1e9))
        os.makedirs(folder, exist_ok=True)
        for d in dirs:
            os.makedirs(os.path.join(tmp, d) if d else tmp, exist_ok=True)
        saved = [time.time()]
        todo, got = [], 0
        for r, z, m in fl:
            s, t = (os.path.join(src, r), os.path.join(tmp, r)) if r else (src, tmp)
            h = have.get(r)
            if h and h[:2] == [z, m] and os.path.exists(t) and os.path.getsize(t) == z:
                got += z
            else:
                todo.append((r, s, t, z, m))
        st.update(n=len(fl), i=len(fl) - len(todo), done=got, hist=[], rate=0)
        keep = lambda: scan.save(done, json.dumps(log, ensure_ascii=False))

        def ok(r, t, h):
            have[r] = h
            if time.time() - saved[0] > 10:
                keep()
                saved[0] = time.time()

        def room():                 # 空間不夠時，先放掉已經傳完的
            if time.time() - ROOM[0] < 20 or tmp != out:
                return False
            ROOM[0], x = time.time(), log.get("freed", 0)
            release(job, log, {os.path.join(out, r) if r else out: h[0] for r, h in have.items()}, keep)
            return log.get("freed", 0) > x
        try:
            copies(todo, st, b, got, ok, room)
        finally:
            keep()
        scan.save(done, json.dumps(log, ensure_ascii=False))
        if not same({x[0]: x[1:3] for x in listing(src)[0]}, {x[0]: x[1:3] for x in fl}):
            raise Wait("搬的時候資料夾有變動，會再補齊")
        if tmp != out:
            os.rename(tmp, out)
        log["placed"] = True
        scan.save(done, json.dumps(log, ensure_ascii=False))
    refill(job, st, b, src, out, log, lambda: scan.save(done, json.dumps(log, ensure_ascii=False)))
    if b["kind"] == "cloud":
        if st.get("state") != "uploading":
            st.update(hist=[], rate=0)
        at = {os.path.join(out, r) if r else out: h[0] for r, h in log["files"].items()}
        n = pending(job["id"], [p for p in at if not JUNK.match(os.path.basename(p))])
        st.update(total=sum(at.values()), n=len(at), left=len(n), up=sum(at.values()) - sum(at[p] for p in n),
                  file=os.path.basename(n[0]) if n else "")
        rate(st, st["up"], 600)
        release(job, log, at, lambda: scan.save(done, json.dumps(log, ensure_ascii=False)))
        if n:
            st["state"] = "uploading"
            raise Wait("等雲端上傳完，還有 %d 個檔案" % len(n))
    if move:
        if not alive(job["id"]):
            raise Stop("你取消了。已經複製過去的留著，原本的也沒有刪")
        if b["kind"] == "cloud":        # 丟掉原檔前，不靠先前的紀錄，重新確認一次
            UP.pop(job["id"], None)
            if pending(job["id"], [p for p in at if not JUNK.match(os.path.basename(p))]):
                raise Wait("再確認一次雲端上傳")
        if [r for r in lost(out, log["files"]) if not JUNK.match(os.path.basename(r or out))]:
            raise Wait("目的地有檔案不見，會再補齊")
        now = {r: [z, m] for r, z, m in listing(src)[0]}
        if not same(now, {r: h[:2] for r, h in log["files"].items()}):
            raise Stop("複製完成，但原本的資料夾後來有變動，所以沒有刪")
        st["msg"] = trash(src, a["path"])
        log["trashed"] = True
        scan.save(done, json.dumps(log, ensure_ascii=False))
    else:
        st["msg"] = "已複製，原本的還在"
    st["msg"] += freed(log)
    log["fin"] = True
    DONE.discard(job["id"] + ".json")
    scan.save(done, json.dumps(log, ensure_ascii=False))


def queue(fresh=False):
    if fresh or time.time() - NET["qt"] > 20:
        ST["check"] = int(time.time())
        post(json.dumps(ST, ensure_ascii=False), True)
    if NET["q"] is not None and time.time() - NET["qt"] < 60:
        return NET["q"]
    b = scan.box()
    if b:
        try:
            with open(os.path.join(b, "queue.json"), encoding="utf-8") as f:
                return json.load(f)["jobs"]
        except (OSError, ValueError, KeyError, TypeError):
            pass
    return None


def alive(i):
    """還在清單裡嗎（讀不到清單時當作還在）"""
    q = queue(time.time() - NET["qt"] > 5)
    return q is None or any(str(j.get("id")) == i and not j.get("cancel") for j in q)


def asked():
    """網頁上按了重新載入、還沒處理的時間（毫秒）；沒有就是 0"""
    return NET["ask"] if NET["ask"] > ST.get("asked", 0) else 0


def recent():
    """剛剛有人在用網頁：多等一下，下一次按就能馬上回應"""
    return time.time() * 1000 - NET["ask"] < 300e3


def run(v):
    ST["v"] = v
    changed, end = once(), time.time() + 225      # changed：內容有變動的位置
    while time.time() < end and not asked() and not stale() and (NET.get("more") or any(x.get("state") == "uploading" for x in ST["jobs"].values())):
        time.sleep(1 if NET.get("more") else 4 if recent() else 15)              # 等上傳時持續回報進度
        changed |= once()
    report(wait=True)
    return changed


BUSY = set()     # 正在搬的工作用到的位置
SIDE = set()     # 旁邊順便做完的工作動到的位置
SIDE_T = [0]


def one(j, changed):
    """處理一個工作"""
    st = ST["jobs"].setdefault(j["id"], {"state": "waiting"})
    if st["state"] == "done" or j.get("cancel") or st["state"] == "stopped" and j.get("retry", 0) <= st.get("retry", 0):
        return
    if not alive(j["id"]):      # 排隊時被取消了
        ST["jobs"].pop(j["id"], None)
        return
    st["retry"] = j.get("retry", 0)
    before, where = st["state"], {j.get("from"), j.get("to")} - {None}
    if j.get("mode") != "trash":
        BUSY.clear()
        BUSY.update(where)
    try:
        if before not in ("copying", "uploading") and not st.get("told") and all(scan.online(loc(j[k])) for k in ("from", "to")):
            notify("開始處理「%s」，請先不要拔硬碟" % j["path"].split("/")[-1])
            st["told"] = 1
        do(j, st)
        st.update(state="done", end=int(time.time()))
        for k in ("hist", "rate", "file", "act", "i", "left", "up", "told"):
            st.pop(k, None)
        changed |= where
        notify("「%s」%s。%s" % (j["path"].split("/")[-1], "已刪除" if j.get("mode") == "trash" else "完成", st.get("msg", "")))
    except Wait as e:
        if st["state"] == "copying" or st["state"] == "uploading" and before != "uploading":
            changed |= where
        st.update(msg=str(e), state="uploading" if st["state"] == "uploading" else "waiting")
    except Stop as e:
        st.update(state="stopped", msg=str(e))
        notify("「%s」停下來了：%s" % (str(j.get("path")).split("/")[-1], e))
    except OSError as e:
        st.update(state="waiting", msg="讀寫中斷，會再試一次（%s）" % (e.strerror or e))
        changed |= where
    report()
    if j.get("mode") != "trash":
        BUSY.clear()


def side():
    """大工作進行中，順便把不相干的刪除先做掉（刪除只是丟垃圾桶，很快）"""
    if time.time() - SIDE_T[0] < 10 or not BUSY:
        return
    SIDE_T[0] = time.time()
    for j in queue() or []:
        x = ST["jobs"].get(j.get("id"), {})
        if j.get("mode") != "trash" or x.get("state") in ("done", "stopped") or j.get("cancel"):
            continue
        if not re.fullmatch(r"[0-9a-z]{6,40}", str(j.get("id"))) or {j.get("from"), j.get("to")} & BUSY:
            continue
        one(j, SIDE)


def once():
    q = queue()
    if q is None:
        report()
        return set()
    q = [j for j in q if re.fullmatch(r"[0-9a-z]{6,40}", str(j.get("id")))]
    ids = {j["id"] for j in q}
    ST["jobs"] = {k: x for k, x in ST["jobs"].items() if k in ids}
    changed = set()
    for j in q:
        one(j, changed)
    changed |= SIDE
    SIDE.clear()
    NET["more"] = tidy()
    report()
    return changed
