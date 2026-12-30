#!/usr/bin/env python3
"""硬碟健康：SMART 狀態、每天寫入多少、哪些程式一直在寫。

固態硬碟（SSD）的壽命主要被「寫入」消耗，所以這裡記錄：
- 每顆硬碟每天被寫入多少（macOS 的磁碟統計，不需要管理員權限）
- 每個 App 寫了多少（macOS 給每個程式的寫入計數；系統程式看不到，算在「系統」）
- SMART 健康資料：有裝 smartmontools 就讀磨損程度、通電時數、溫度；沒裝只有 diskutil 的「正常／故障」
全部只讀，不改任何設定。"""
import ctypes, json, os, plistlib, re, shutil, subprocess, sys, time

import scan

EVERY = 60              # 多久取樣一次（秒）
SMART_EVERY = 6 * 3600  # SMART 多久讀一次（接上新硬碟會馬上讀）
SV = 2                  # 讀法改版時重讀 SMART
KEEP = 35               # 每天的紀錄保留幾天
FILE = "health.json"
DBG = {}


def day(t=None):
    return time.strftime("%Y-%m-%d", time.localtime(t))


# ---------- 每個程式寫了多少 ----------

class RU(ctypes.Structure):     # rusage_info_v2（後面多留空間）
    _fields_ = [("uuid", ctypes.c_uint8 * 16)] + [(n, ctypes.c_uint64) for n in (
        "user", "system", "idle_w", "int_w", "pageins", "wired", "resident", "footprint", "start", "exit",
        "c_user", "c_system", "c_idle_w", "c_int_w", "c_pageins", "c_elapsed", "read", "written")] + [("pad", ctypes.c_uint64 * 32)]


LIB = None


def lib():
    global LIB
    if LIB is None:
        LIB = ctypes.CDLL("/usr/lib/libproc.dylib")
        LIB.mach_absolute_time.restype = ctypes.c_uint64
    return LIB


def ticks_ns():
    class TB(ctypes.Structure):
        _fields_ = [("numer", ctypes.c_uint32), ("denom", ctypes.c_uint32)]
    tb = TB()
    lib().mach_timebase_info(ctypes.byref(tb))
    return tb.numer / tb.denom


NICE = {"com.apple.Virtualization.VirtualMachine": "虛擬機器", "fileproviderd": "雲端檔案同步（fileproviderd）",
        "bird": "iCloud 雲碟", "cloudd": "iCloud 雲碟", "mds_stores": "Spotlight 索引", "mds": "Spotlight 索引",
        "mdworker_shared": "Spotlight 索引", "photoanalysisd": "照片分析", "mediaanalysisd": "照片分析",
        "backupd": "時光機器", "softwareupdated": "系統更新", "cfprefsd": "系統偏好設定（cfprefsd）"}


def app_name(pid):
    n = raw_name(pid)
    return NICE.get(n, n)


def raw_name(pid):
    """程式的名字：在 App 裡面的用 App 的名字（Chrome 的小幫手都算 Chrome）"""
    if pid == os.getpid():
        return "儲存地圖"
    b = ctypes.create_string_buffer(4096)
    if lib().proc_pidpath(pid, b, 4096) > 0:
        p = b.value.decode("utf-8", "replace")
        m = re.search(r"/([^/]+)\.app/", p)
        if m:
            return m.group(1)
        n = os.path.basename(p)
        if n:
            return n
    b = ctypes.create_string_buffer(256)
    lib().proc_name(pid, b, 256)
    return b.value.decode("utf-8", "replace") or "pid %d" % pid


def procs():
    """{pid: (開始時間, 已寫入位元組)}，只有自己的程式讀得到"""
    L = lib()
    n = L.proc_listallpids(None, 0)
    buf = (ctypes.c_int * (n + 256))()
    n = L.proc_listallpids(buf, ctypes.sizeof(buf))
    out, ru = {}, RU()
    for pid in buf[:max(0, n)]:
        if pid > 0 and L.proc_pid_rusage(pid, 2, ctypes.byref(ru)) == 0:
            out[pid] = (ru.start, ru.written)
    return out


# ---------- 每顆硬碟寫了多少 ----------

def io_stats():
    """{disk0: 開機以來寫入的位元組}。讀 ioreg 的文字輸出：
    每個 IOBlockStorageDriver 有 Statistics，它底下第一個 BSD Name 就是那顆硬碟"""
    try:
        r = subprocess.run(["ioreg", "-r", "-c", "IOBlockStorageDriver", "-l", "-w0", "-d", "2"], capture_output=True, timeout=20)
        text = r.stdout.decode("utf-8", "replace")
    except Exception as e:
        DBG["io"] = repr(e)[:200]
        return {}
    out, pend = {}, None
    for line in text.splitlines():
        if "+-o" in line and "IOBlockStorageDriver" in line:
            pend = None
            continue
        m = re.search(r'"Statistics" = \{.*?"Bytes \(Write\)"=(\d+)', line)
        if m:
            pend = int(m.group(1))
            continue
        m = re.search(r'"BSD Name" = "(disk\d+)"', line)
        if m and pend is not None:
            out.setdefault(m.group(1), pend)
            pend = None
    if not out:
        DBG["io_txt"] = text[:1500]
    return out


def whole(info):
    """磁碟區所在的實體硬碟（APFS 要往下找真正的硬碟）"""
    for s in info.get("APFSPhysicalStores") or []:
        v = s.get("APFSPhysicalStore") if isinstance(s, dict) else s
        if v:
            return re.match(r"(disk\d+)", v).group(1)
    for k in ("ParentWholeDisk", "DeviceIdentifier"):
        if info.get(k):
            return re.match(r"(disk\d+)", info[k]).group(1)
    return None


# ---------- SMART ----------

def smartctl():
    for p in (shutil.which("smartctl"), "/opt/homebrew/bin/smartctl", "/usr/local/bin/smartctl"):
        if p and os.path.exists(p):
            return p
    return None


WHOLE = {}


def winfo(disk):
    """整顆硬碟的資料（型號、SMART 狀態）"""
    if disk not in WHOLE:
        try:
            r = subprocess.run(["diskutil", "info", "-plist", disk], capture_output=True, timeout=15)
            WHOLE[disk] = plistlib.loads(r.stdout) if r.returncode == 0 else {}
        except Exception:
            WHOLE[disk] = {}
    return WHOLE[disk]


def smart(info, disk):
    w = winfo(disk) if disk else {}
    info = dict(info, **{k: w[k] for k in ("SMARTStatus", "MediaName", "IORegistryEntryName", "SolidState", "TotalSize", "Size", "BusProtocol") if w.get(k) not in (None, "")})
    s = {"status": info.get("SMARTStatus") or "", "model": info.get("MediaName") or info.get("IORegistryEntryName") or "",
         "ssd": bool(info.get("SolidState")), "size": info.get("TotalSize") or info.get("Size") or 0,
         "bus": info.get("BusProtocol") or "", "how": "diskutil"}
    tool = smartctl()
    if not tool or not disk:
        return s
    j = None
    for extra in ([], ["-d", "sntrealtek"], ["-d", "sntjmicron"], ["-d", "sat"]):
        try:
            r = subprocess.run([tool, "-a", "-j"] + extra + ["/dev/" + disk], capture_output=True, timeout=30)
            j = json.loads(r.stdout.decode("utf-8", "replace") or "{}")
        except Exception:
            j = None
        if j and (j.get("nvme_smart_health_information_log") or j.get("ata_smart_attributes") or j.get("smart_status")):
            break
        j = None
        if s["bus"] not in ("USB",):     # 不是 USB 就不用再試轉接盒的模式
            break
    if not j:
        return s
    s["how"] = "smartctl"
    s["model"] = j.get("model_name") or s["model"]
    if "smart_status" in j:
        s["passed"] = bool(j["smart_status"].get("passed"))
    if j.get("power_on_time", {}).get("hours") is not None:
        s["hours"] = j["power_on_time"]["hours"]
    if j.get("temperature", {}).get("current") is not None:
        s["temp"] = j["temperature"]["current"]
    n = j.get("nvme_smart_health_information_log")
    if n:
        s.update(used=n.get("percentage_used"), spare=n.get("available_spare"), spare_min=n.get("available_spare_threshold"),
                 written=(n.get("data_units_written") or 0) * 512000, read=(n.get("data_units_read") or 0) * 512000,
                 media_err=n.get("media_errors", 0), unsafe=n.get("unsafe_shutdowns", 0), warn=n.get("critical_warning", 0),
                 cycles=n.get("power_cycles"))
    a = j.get("ata_smart_attributes", {}).get("table")
    if a:
        by = {x.get("id"): x for x in a}
        for i in (231, 233, 177, 202, 169):          # 各廠牌表示「剩餘壽命」的欄位
            if i in by and 0 <= by[i].get("value", -1) <= 100:
                s["used"] = 100 - by[i]["value"]
                break
        if 241 in by:
            s["written"] = by[241].get("raw", {}).get("value", 0) * 512
        for i in (5, 187, 197, 198):                    # 壞軌、無法修正的錯誤
            if i in by and by[i].get("raw", {}).get("value", 0) > 0:
                s["media_err"] = s.get("media_err", 0) + by[i]["raw"]["value"]
    return s


# ---------- 取樣 ----------

def sample(force=False):
    if sys.platform != "darwin":
        return None
    h = scan.load(FILE, {})
    now = time.time()
    last = h.get("t", 0)
    if not force and now - last < EVERY:
        return h
    days = h.setdefault("days", {})
    today = days.setdefault(day(now), {"apps": {}, "disk": {}})
    # 硬碟寫入：每個位置對應到實體硬碟
    where = {}
    for loc in scan.LOCS:
        if loc["kind"] in ("mac", "disk") and scan.online(loc):
            info = scan.dinfo("/" if loc["kind"] == "mac" else loc["path"])
            d = whole(info)
            if d:
                where[loc["id"]] = (d, info)
    io, prev = io_stats(), h.get("io", {})
    seen = {}
    for lid, (d, _i) in where.items():
        if d in io and d not in seen:
            seen[d] = lid
            p = prev.get(d)
            if p is not None and now - last < 3 * 3600:      # 隔太久的不算（可能是重開機或重新接上）
                delta = io[d] - p if io[d] >= p else io[d]
                today["disk"][lid] = today["disk"].get(lid, 0) + delta
    h["io"] = io
    # 每個程式的寫入
    try:
        cur, ns = procs(), ticks_ns()
        nowt = lib().mach_absolute_time()
    except Exception as e:
        cur, ns, nowt = {}, 1, 0
        h["err"] = str(e)
    old, names = h.get("procs", {}), {}
    for pid, (start, w) in cur.items():
        o = old.get(str(pid))
        if o and o[0] == start:
            delta = w - o[1]
        elif last and (nowt - start) * ns / 1e9 < now - last:   # 上次取樣之後才開的程式：全部算新的
            delta = w
        else:
            delta = 0
        if delta > 0:
            n = names.get(pid) or app_name(pid)
            today["apps"][n] = today["apps"].get(n, 0) + delta
    h["procs"] = {str(p): [s, w] for p, (s, w) in cur.items()}
    # SMART：太久沒讀或剛接上就讀
    sm = h.setdefault("smart", {})
    for lid, (d, info) in where.items():
        x = sm.get(lid, {})
        if force or now - x.get("t", 0) > SMART_EVERY or x.get("disk") != d or x.get("v") != SV or x.get("tool") != bool(smartctl()):
            x = smart(info, d)
            x.update(t=now, disk=d, v=SV, tool=bool(smartctl()))
            hist = sm.get(lid, {}).get("hist", [])
            if x.get("used") is not None or x.get("written"):
                if not hist or hist[-1][0] != day(now):
                    hist.append([day(now), x.get("used"), x.get("written")])
            x["hist"] = hist[-400:]
            sm[lid] = x
    for k in sorted(days)[:-KEEP]:
        del days[k]
    h["dbg"] = DBG
    h["t"], h["tool"] = now, bool(smartctl())
    h.setdefault("since", day(now))
    scan.save(FILE, json.dumps(h, ensure_ascii=False, separators=(",", ":")))
    return h


def summary(h=None):
    """給網頁看的摘要"""
    h = h if h is not None else scan.load(FILE, {})
    if not h.get("t"):
        return None
    ds = sorted(h.get("days", {}))
    last7, last30 = ds[-7:], ds[-30:]
    apps = {}
    for i, d in enumerate(reversed(last30)):
        for n, b in h["days"][d].get("apps", {}).items():
            a = apps.setdefault(NICE.get(n, n), [0, 0])
            a[1] += b
            if i < 7:
                a[0] += b
    top = sorted(([n, a[0], a[1]] for n, a in apps.items() if a[1] > 0), key=lambda x: (-x[1], -x[2]))[:20]
    disks = {}
    for lid, x in h.get("smart", {}).items():
        y = {k: v for k, v in x.items() if k not in ("hist", "disk")}
        y["daily"] = [[d, h["days"][d].get("disk", {}).get(lid, 0)] for d in last30]
        hist = x.get("hist", [])
        if len(hist) >= 2:
            y["hist0"] = hist[0]
        disks[lid] = y
    return {"t": int(h["t"]), "tool": h.get("tool", False), "since": h.get("since"), "days": len(ds),
            "apps": top, "disks": disks}


if __name__ == "__main__":
    s = sample(force=True)
    print(json.dumps(summary(s), ensure_ascii=False, indent=1))
