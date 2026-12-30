#!/bin/zsh
# 安裝「儲存地圖」：App 放在 ~/Applications，資料放在 ~/StorageMap。
# 設定雲端網址：zsh install.sh url 網址
# 移除：zsh install.sh remove
set -e
SRC="${0:A:h}"; DST="$HOME/StorageMap"; APP="$HOME/Applications/儲存地圖.app"
ID="com.curt.storagemap"; PL="$HOME/Library/LaunchAgents/$ID.plist"; U="gui/$(id -u)"
# 「在 Finder 開啟」：獨立的小 App，只負責把網頁按的位置交給 Finder
finder() {
  local A="$HOME/Applications/儲存地圖 Finder.app" F="$(mktemp -d)"
  mkdir -p "$DST" "$HOME/Applications"
  cp "$SRC/reveal.py" "$DST/"
  cat > "$F/f.applescript" <<'A'
on open location u
	do shell script "/usr/bin/python3 " & quoted form of ((POSIX path of (path to home folder)) & "StorageMap/reveal.py") & " " & quoted form of u
end open location
on run
end run
A
  rm -rf "$A"; osacompile -o "$A" "$F/f.applescript"; rm -rf "$F"
  local I="$A/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string "com.curt.storagemap.finder" "$I"
  plutil -replace LSUIElement -bool YES "$I"
  plutil -replace CFBundleURLTypes -json '[{"CFBundleURLName":"com.curt.storagemap.finder","CFBundleURLSchemes":["storagemap"]}]' "$I"
  codesign --force --deep -s - "$A" 2>/dev/null || true
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$A"
}
if [[ "$1" == "finder" ]]; then
  finder; open "storagemap://open?l=mac&p="
  echo "好了。剛剛應該有跳出你的個人資料夾，之後在網頁上就能用「在 Finder 中開啟」。"; exit 0
fi
# 「儲存地圖」Mac App（~/Applications/儲存地圖/儲存地圖.app；放在子資料夾，才不會跟背景用的同名 App 撞名）：自己的視窗打開儲存地圖；搬東西時 Dock 圖示下面有進度條
dock() {
  local A="$HOME/Applications/儲存地圖/儲存地圖.app" T="$(mktemp -d)" X="儲存地圖"
  xcrun --find swiftc >/dev/null 2>&1 || { echo "需要先裝開發工具：xcode-select --install，裝好再執行一次"; exit 1; }
  pkill -f "搬移進度.app/Contents/MacOS" 2>/dev/null || true
  pkill -f "Contents/MacOS/StorageMap" 2>/dev/null || true
  rm -rf "$HOME/Applications/搬移進度.app" "$HOME/Applications/Storage Map.app"
  mkdir -p "$DST" "$T/i.iconset" "${A:h}"
  rm -rf "$A"; mkdir -p "$A/Contents/MacOS" "$A/Contents/Resources"
  xcrun swiftc -O "$SRC/progress.swift" -o "$A/Contents/MacOS/StorageMap" || { rm -rf "$T"; echo "建立失敗"; exit 1; }
  for z in 16 32 128 256 512; do
    sips -z $z $z "$SRC/storage-map-app/drive-512.png" --out "$T/i.iconset/icon_${z}x${z}.png" >/dev/null
    sips -z $((z*2)) $((z*2)) "$SRC/storage-map-app/drive-512.png" --out "$T/i.iconset/icon_${z}x${z}@2x.png" >/dev/null
  done
  iconutil -c icns "$T/i.iconset" -o "$A/Contents/Resources/icon.icns"
  cat > "$A/Contents/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.curt.storagemap.progress</string>
<key>CFBundleName</key><string>$X</string>
<key>CFBundleDisplayName</key><string>$X</string>
<key>CFBundleExecutable</key><string>StorageMap</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>2.0</string>
<key>CFBundleVersion</key><string>2</string>
<key>LSMinimumSystemVersion</key><string>11.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>LSHasLocalizedDisplayName</key><true/>
</dict></plist>
P
  for l in zh_TW zh-Hant en Base; do      # Dock 和 Finder 顯示「儲存地圖」
    mkdir -p "$A/Contents/Resources/$l.lproj"
    printf '"CFBundleDisplayName" = "%s";\n"CFBundleName" = "%s";\n' "$X" "$X" > "$A/Contents/Resources/$l.lproj/InfoPlist.strings"
  done
  codesign --force --deep -s - "$A" 2>/dev/null || true
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$A"
  rm -rf "$T"
}
if [[ "$1" == "dock" ]]; then
  dock
  cp "$SRC/scan.py" "$SRC/move.py" "$SRC/health.py" "$DST/"
  open "$HOME/Applications/儲存地圖/儲存地圖.app"
  echo "好了。以後用 Dock 上的「儲存地圖」打開；搬東西時圖示下面有進度條。"; exit 0
fi
if [[ "$1" == "url" ]]; then
  [[ "$2" == https://script.google.com/* ]] || { echo "網址不對，應該是 https://script.google.com/ 開頭"; exit 1; }
  mkdir -p "$DST"; print -r -- "$2" > "$DST/url.txt"; open "$2"; echo "好了，以後打開「儲存地圖」會直接開雲端版。"; exit 0
fi
if [[ "$1" == "app" ]]; then
  [[ "$2" == https://* && "$3" == https://script.google.com/macros/s/*/exec ]] || { echo "用法：zsh install.sh app 網頁網址 連線網址"; exit 1; }
  /usr/bin/python3 - "$DST/app.json" "$2" "$3" <<'K'
import json, os, secrets, sys
p, web, api = sys.argv[1:]
try: key = json.load(open(p))["key"]
except Exception: key = secrets.token_urlsafe(32)
with open(p, "w") as f: json.dump({"web": web, "api": api, "key": key}, f)
os.chmod(p, 0o600)
K
  open "$APP"; echo "好了。用手機打開雲端版，按「安裝手機 App」。"; exit 0
fi
if [[ "$1" == "fast" ]]; then      # 只改檢查頻率，不重裝 App（不用重新授權）
  [[ -f "$PL" ]] || { echo "還沒安裝，請先執行：zsh install.sh"; exit 1; }
  plutil -replace StartInterval -integer 60 "$PL"; plutil -replace ThrottleInterval -integer 30 "$PL"
  launchctl bootout "$U/$ID" 2>/dev/null || true
  for i in 1 2 3 4 5; do launchctl bootstrap "$U" "$PL" 2>/dev/null && break; sleep 1; done
  launchctl print "$U/$ID" >/dev/null && echo "好了，現在每 1 分鐘檢查一次。"; exit 0
fi
launchctl bootout "$U/$ID" 2>/dev/null || true
if [[ "$1" == "remove" ]]; then
  rm -f "$PL"; rm -rf "$APP" "$HOME/Applications/儲存地圖 Finder.app"
  echo "已移除 App 和自動更新。目錄資料還在 $DST，不需要可以自己刪掉。"; exit 0
fi
/usr/bin/python3 -c 'import sys; sys.exit(sys.version_info < (3, 7))' || { echo "需要 Python 3：請先執行 xcode-select --install"; exit 1; }
mkdir -p "$DST" "$HOME/Applications" "$HOME/Library/LaunchAgents"
cp "$SRC/scan.py" "$SRC/move.py" "$SRC/health.py" "$SRC/index.html" "$DST/"
T="$(mktemp -d)"
cat > "$T/a.applescript" <<'A'
on run
	set d to (POSIX path of (path to home folder)) & "StorageMap/"
	set q to quoted form of d
	set auto to (do shell script "if [ -e " & q & ".auto ]; then rm -f " & q & ".auto; echo yes; else echo no; fi")
	set page to do shell script "if [ -s " & q & "url.txt ]; then head -1 " & q & "url.txt; else echo file://" & q & "index.html; fi"
	if auto is "no" then
		if (do shell script "[ -e " & q & "data.js ] && echo yes || echo no") is "yes" then do shell script "open " & quoted form of page
	end if
	try
		with timeout of 172800 seconds
			do shell script "/usr/bin/caffeinate -i /usr/bin/python3 " & q & "scan.py > " & q & "last.log 2>&1"
		end timeout
		if auto is "no" then
			if (do shell script "[ -e " & q & ".opened ] && echo yes || echo no") is "no" then do shell script "open " & quoted form of page & "; touch " & q & ".opened"
		end if
	on error m
		if auto is "no" then display alert "儲存地圖更新失敗" message m
	end try
end run
A
rm -rf "$APP"
osacompile -o "$APP" "$T/a.applescript"
I="$APP/Contents/Info.plist"
put() { plutil -replace "$1" -"$2" "$3" "$I"; }
put CFBundleIdentifier string "$ID"
put LSUIElement bool YES
for k in NSDesktopFolderUsageDescription NSDocumentsFolderUsageDescription NSDownloadsFolderUsageDescription NSRemovableVolumesUsageDescription NSFileProviderDomainUsageDescription; do
  put $k string "製作儲存地圖的目錄，並搬移你在清單裡排好的資料夾。"
done
codesign --force --deep -s - "$APP" 2>/dev/null || echo "簽署略過（不影響使用，但可能會重複詢問權限）"
rm -rf "$T" "$DST/.opened"
cat > "$PL" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$ID</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string>
<string>touch "\$HOME/StorageMap/.auto"; exec /usr/bin/open -g "\$HOME/Applications/儲存地圖.app"</string></array>
<key>StartOnMount</key><true/>
<key>StartInterval</key><integer>60</integer>
<key>ThrottleInterval</key><integer>30</integer>
<key>WatchPaths</key><array><string>$HOME/Desktop</string><string>$HOME/Downloads</string></array>
</dict></plist>
P
plutil -lint "$PL" >/dev/null
launchctl bootstrap "$U" "$PL"
echo "安裝完成，正在做第一次掃描。"
echo "接下來 Mac 會問幾次「儲存地圖」能不能取用檔案，請都按「允許」。"
finder || echo "「在 Finder 開啟」沒裝成功，其他功能不受影響"
rm -f "$DST/.auto"; open "$APP"
