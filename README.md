# 儲存地圖

**看清楚每個檔案放在哪裡，再一鍵搬到該去的地方。** 把 Mac、外接硬碟和 Google 雲端硬碟畫成一張容量地圖：哪個資料夾最佔空間、哪些東西只有一份、哪些在別的位置有備份，一眼就知道。在電腦或手機上排好搬移，Mac 會在背景照順序做完。

*A storage map for macOS: see what's taking space across your Mac, external drives and Google Drive, find files that have no backup, and queue verified moves from your desktop or phone. UI is in Traditional Chinese.*

<p align="center"><img src="storage-map-app/drive-512.png" width="128" alt="儲存地圖圖示"></p>

## 功能

| 功能 | 說明 |
|---|---|
| 容量地圖 | 每個位置一張卡：剩多少、最大的幾個資料夾各佔容量條的一段，滑到名稱對應那段會亮起來 |
| 備份狀態 | 每個資料夾標出「已備份／部分備份／沒有備份」，以及在哪幾個位置找得到（用檔名和大小比對） |
| 搬移、複製、刪除 | 拖到左邊的位置、右鍵選單或底部動作列；拖曳放開、刪除前都會先確認 |
| 安全的搬移 | 先複製、逐檔核對內容，全部一致才把原本的移到垃圾桶；任何一步失敗原本的都不動，從不永久刪除 |
| 處理進度 | 速度、剩餘時間、目前檔案；可以取消、停止、重試。Dock 上的圖示下面有進度條 |
| 搜尋、最近修改、重複檔案 | 四個位置一起找，硬碟沒接上也找得到舊目錄 |
| 手機版 | 裝到主畫面，在外面也能看進度、排搬移；Mac 回家後接著做 |
| 硬碟健康 | 每顆硬碟剩多少壽命、溫度、每天被寫入多少，照目前用量大約還能用多久；列出哪些 App 一直在寫這台 Mac 的硬碟，以及可以怎麼減少 |
| 提醒 | 硬碟太久沒接上 Mac 會提醒你接上確認 |

電腦版和手機版各自照使用情境設計：電腦有側邊欄、工具列、拖曳和鍵盤操作；手機是大字、單手可及的分頁列。支援深色模式，以及系統的「減少透明度」「增加對比」「減少動態效果」。

## 怎麼運作

```
Mac（scan.py、move.py，背景每分鐘執行）
  ├─ 掃描各位置 → 目錄壓縮後寫進 Google 雲端硬碟的「_儲存地圖」資料夾（沒變就不重送）
  ├─ 硬碟健康（health.py）→ 每分鐘記錄各硬碟和各 App 的寫入量，讀 SMART
  └─ 讀排好的工作 → 搬移、核對、丟垃圾桶 → 回報進度
Google Apps Script（Code.gs 網頁版、Api.gs 手機連線）
  └─ 只讀寫「_儲存地圖」資料夾；手機連線要有 Mac 產生的金鑰
網頁（src/ → index.html）：電腦用 Mac App 或瀏覽器，手機裝成 PWA（storage-map-app/）
```

## 系統需求

- macOS 14 以上，Python 3（`xcode-select --install`）
- 要用雲端版和手機版：Google 雲端硬碟電腦版、一個 Google Apps Script 專案、一個放靜態網頁的地方（例如 Vercel）

## 安裝

```bash
git clone https://github.com/curt-ko/StorageMap.git
cd StorageMap
zsh install.sh          # 裝背景掃描和搬移，第一次會請你給「完全取用磁碟」權限
zsh install.sh finder   # 網頁上的「在 Finder 中開啟」
zsh install.sh dock     # Mac App：自己的視窗，Dock 圖示下面有搬移進度條
brew install smartmontools   # 選用：硬碟健康頁才看得到磨損程度、通電時數和溫度
```

外接硬碟不用設定：接上 Mac 就會自動出現，用的是硬碟本身的名字。接過的硬碟會記住（存在 `drives.json`），拔掉後還是看得到上次的目錄，排好的搬移也會等它接上再做。光碟映像、網路磁碟和時光機器備份不會列進來。

**雲端版和手機版（選用）**

1. 在 Google Apps Script 建兩個專案，分別貼上 `Code.gs`（部署成網頁）和 `Api.gs`（部署成任何人都能呼叫的網頁應用程式；沒有金鑰一律拒絕）。
2. `zsh install.sh url <Code.gs 的網址>`
3. 把 `storage-map-app/` 部署到靜態網站，再執行 `zsh install.sh app <手機版網址> <Api.gs 的網址>`，會產生連線金鑰。
4. 用手機打開雲端版，按「安裝手機 App」。

改了介面（`src/`）之後執行 `npm install && npm run build` 重新產生 `index.html`。

## 移除

```bash
zsh install.sh remove
```

目錄資料留在 `~/StorageMap`，不需要可以自己刪掉。

## 隱私

目錄和硬碟健康紀錄（包括哪些 App 寫了多少）只存在你自己的 Mac 和你自己的 Google 雲端硬碟。手機版只連到你自己部署的 Apps Script，沒有正確金鑰一律拒絕。不收集任何資料。

## 授權

MIT License。圖示來自 [Master Icons](https://icons.master.co)，授權見 `src/icons-license.txt`。
