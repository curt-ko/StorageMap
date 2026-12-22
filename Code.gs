// 儲存地圖（雲端版）。只讀寫你雲端硬碟裡「_儲存地圖」這個資料夾的檔案。
var BOX = '_儲存地圖';

function doGet() {
  var html = read_('index.html') || '<p>請先在 Mac 上打開「儲存地圖」，再重新整理這一頁。</p>';
  return HtmlService.createHtmlOutput(html).setTitle('儲存地圖')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function box_() {
  var it = DriveApp.getRootFolder().getFoldersByName(BOX);
  return it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder(BOX);
}
function file_(name) {
  var it = box_().getFilesByName(name), best = null;
  while (it.hasNext()) {
    var f = it.next();
    if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;
  }
  return best;
}
function read_(name) {
  var f = file_(name);
  return f ? f.getBlob().getDataAsString('UTF-8') : '';
}
function parse_(t, d) { try { return JSON.parse(t) || d; } catch (e) { return d; } }
/* 目錄有兩個來源：Mac 直接送來的（_live）和雲端硬碟同步的，用比較新的 */
function ver_(t) { var m = /^\{"v":(\d+)/.exec(t); return m ? Number(m[1]) : 0; }
function newest_(n) {
  var a = file_(n + '_live.json'), b = file_(n + '.json'), t = function (f) { return f ? f.getBlob().getDataAsString('UTF-8') : ''; };
  if (!a || !b) return t(a || b);
  if (b.getLastUpdated() > a.getLastUpdated()) { var y = t(b), x = t(a); return ver_(x) > ver_(y) ? x : y; }
  return t(a);
}
function getData() { return newest_('data'); }
function getFiles() { return newest_('files'); }
function quota_() {
  try { var q = Drive.About.get({ fields: 'storageQuota' }).storageQuota; return q.limit ? [Number(q.limit), Number(q.usage)] : null; } catch (e) { return null; }
}
function status_() {
  var a = parse_(read_('live.json'), {}), b = parse_(read_('status.json'), { jobs: {} });
  return (a.check || 0) >= (b.check || 0) && a.jobs ? a : b;
}
function getState() {
  return JSON.stringify({ q: parse_(read_('queue.json'), { jobs: [] }), s: status_(), c: quota_() });
}
function edit_(fn) {
  var lock = LockService.getUserLock();
  lock.waitLock(20000);
  try {
    var f = file_('queue.json'), q = { jobs: [] };
    if (f) {
      q = JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{"jobs":[]}');
    }
    q.jobs = fn(q.jobs || [], q);
    var t = JSON.stringify(q, null, 1);
    if (f) f.setContent(t); else box_().createFile('queue.json', t, 'application/json');
  } finally { lock.releaseLock(); }
  return getState();
}
function addJob(text) {
  var j = JSON.parse(text), loc = /^[0-9a-z]{1,12}$/;
  if (!loc.test(j.from) || !loc.test(j.to) || !j.path || !/^[0-9a-z]{6,40}$/.test(j.id)) throw new Error('資料不完整');
  if (('/' + j.path + '/' + (j.dest || '') + '/').indexOf('/../') >= 0) throw new Error('路徑不正確');
  j.created = Date.now();
  return edit_(function (a) {
    if (a.some(function (x) { return x.id === j.id; })) return a;
    return a.concat(j);
  });
}
/* 請 Mac 馬上重新掃描 */
function askScan() { return edit_(function (a, q) { q.scan = Date.now(); return a; }); }
function cancelJob(id) { return edit_(function (a) { return a.filter(function (j) { return j.id !== id; }); }); }
function retryJob(id) { return edit_(function (a) { a.forEach(function (j) { if (j.id === id) j.retry = (j.retry || 0) + 1; }); return a; }); }
function clearJobs(ids) { ids = JSON.parse(ids); return edit_(function (a) { return a.filter(function (j) { return ids.indexOf(j.id) < 0; }); }); }
