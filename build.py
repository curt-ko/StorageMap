"""把 src/ 組成兩份網頁：雲端版 index.html、手機 App 的 storage-map-app/index.html（內容相同，只差 App 用的標頭）"""
import os,datetime
H=os.path.dirname(os.path.abspath(__file__));r=lambda n:open(os.path.join(H,n),encoding="utf-8").read()
PWA='''<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme:light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme:dark)">
<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="drive-192.png"><link rel="apple-touch-icon" href="drive-apple.png">
'''
V=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime("%Y.%m.%d %H:%M")
def page(x):
    return '<!DOCTYPE html>\n<!--\n'+r("src/icons-license.txt")+'-->\n<html lang="zh-Hant"><head><meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<title>儲存地圖</title>\n'+x+'<style>\n'+r("src/style.css")+'</style></head><body>\n<div id="app"></div><nav id="tabs" aria-label="主要頁面"></nav>\n<div id="mask" hidden></div><div id="menu" role="menu" hidden></div>\n<dialog id="dlg"><div id="dc"></div></dialog><div id="toast" role="status" aria-live="polite" hidden></div>\n<noscript><p style="padding:24px;font:16px system-ui">儲存地圖需要開啟 JavaScript 才能使用。</p></noscript>\n<script>\n'+r("src/icons.js")+r("src/app.js").replace("__BUILD__",V)+'</script></body></html>\n'
for n,x in(("index.html",""),("storage-map-app/index.html",PWA)):
    open(os.path.join(H,n),"w",encoding="utf-8").write(page(x));print(n,len(page(x)))
