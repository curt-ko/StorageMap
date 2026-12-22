// 儲存地圖手機 App 的連線。沒有正確的金鑰一律拒絕；只讀寫「_儲存地圖」資料夾。
var BOX = '_儲存地圖';

function doPost(e) {
  var out;
  try {
    var q = JSON.parse(e.postData.contents), key = (parse_(read_('app.json'), {}).key) || '';
    if (key.length < 30 || !same_(String(q.k || ''), key)) out = { error: 'key' };
    else {
      var f = { getData: getData_, getFiles: getFiles_, getState: getState_, addJob: addJob_, cancelJob: cancelJob_, retryJob: retryJob_, clearJobs: clearJobs_, report: report_, askScan: askScan_, putData: putData_, putFiles: putFiles_ }, a = q.a || [];
      out = Object.prototype.hasOwnProperty.call(f, q.f) ? { r: f[q.f](a[0]) } : { error: '不支援' };
    }
  } catch (x) { out = { error: '雲端處理失敗，稍後再試' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function same_(a, b) {
  var h = function (s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s); }, x = h(a), y = h(b), d = 0;
  for (var i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
function box_() {
  var it = DriveApp.getRootFolder().getFoldersByName(BOX);
  if (!it.hasNext()) throw new Error('no box');
  return it.next();
}
function file_(name) {
  var it = box_().getFilesByName(name), best = null;
  while (it.hasNext()) {
    var f = it.next();
    if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;
  }
  return best;
}
function read_(name) { var f = file_(name); return f ? f.getBlob().getDataAsString('UTF-8') : ''; }
function parse_(t, d) { try { return JSON.parse(t) || d; } catch (e) { return d; } }
/* 目錄有兩個來源：Mac 直接送來的（_live）和雲端硬碟同步的，用比較新的 */
function ver_(t) { var m = /^\{"v":(\d+)/.exec(t); return m ? Number(m[1]) : 0; }
function newest_(n) {
  var a = file_(n + '_live.json'), b = file_(n + '.json'), t = function (f) { return f ? f.getBlob().getDataAsString('UTF-8') : ''; };
  if (!a || !b) return t(a || b);
  if (b.getLastUpdated() > a.getLastUpdated()) { var y = t(b), x = t(a); return ver_(x) > ver_(y) ? x : y; }
  return t(a);
}
function getData_() { return newest_('data'); }
function getFiles_() { return newest_('files'); }
function put_(n, t) {
  if (!ver_(t) || t.length > 30000000) throw new Error('bad');
  JSON.parse(t);
  var f = file_(n);
  if (f) f.setContent(t); else box_().createFile(n, t, 'application/json');
  return 'ok';
}
function putData_(t) { return put_('data_live.json', t); }
function putFiles_(t) { return put_('files_live.json', t); }
function quota_() {
  try { var q = Drive.About.get({ fields: 'storageQuota' }).storageQuota; return q.limit ? [Number(q.limit), Number(q.usage)] : null; } catch (e) { return null; }
}
function status_() {
  var a = parse_(read_('live.json'), {}), b = parse_(read_('status.json'), { jobs: {} });
  return (a.check || 0) >= (b.check || 0) && a.jobs ? a : b;
}
/* Mac 直接回報進度，同時拿回最新的清單 */
function report_(t) {
  var o = JSON.parse(t), f = file_('live.json');
  if (!o.check || typeof o.jobs !== 'object' || t.length > 400000) throw new Error('bad');
  t = JSON.stringify(o);
  if (f) f.setContent(t); else box_().createFile('live.json', t, 'application/json');
  return read_('queue.json') || '{"jobs":[]}';
}
function getState_() {
  return JSON.stringify({ q: parse_(read_('queue.json'), { jobs: [] }), s: status_(), c: quota_() });
}
function edit_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var f = file_('queue.json'), q = f ? JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{"jobs":[]}') : { jobs: [] };
    q.jobs = fn(q.jobs || [], q);
    var t = JSON.stringify(q, null, 1);
    if (f) f.setContent(t); else box_().createFile('queue.json', t, 'application/json');
  } finally { lock.releaseLock(); }
  return getState_();
}
function addJob_(text) {
  var i = JSON.parse(text), loc = /^[0-9a-z]{1,12}$/, s = function (v) { return String(v || '').slice(0, 2000); };
  var j = { id: s(i.id), from: s(i.from), path: s(i.path), to: s(i.to), dest: s(i.dest), mode: ({ copy: 'copy', move: 'move', trash: 'trash' })[i.mode], size: Number(i.size) || 0, created: Date.now() };
  if (!j.mode || j.mode === 'trash' && (j.to !== j.from || j.dest) || !loc.test(j.from) || !loc.test(j.to) || !j.path || !/^[0-9a-z]{6,40}$/.test(j.id) || ('/' + j.path + '/' + j.dest + '/').indexOf('/../') >= 0) throw new Error('bad');
  return edit_(function (a) { return a.length > 200 || a.some(function (x) { return x.id === j.id; }) ? a : a.concat(j); });
}
/* 請 Mac 馬上重新掃描 */
function askScan_() { return edit_(function (a, q) { q.scan = Date.now(); return a; }); }
function cancelJob_(id) { return edit_(function (a) { return a.filter(function (j) { return j.id !== id; }); }); }
function retryJob_(id) { return edit_(function (a) { a.forEach(function (j) { if (j.id === id) j.retry = (j.retry || 0) + 1; }); return a; }); }
function clearJobs_(ids) { ids = JSON.parse(ids); return edit_(function (a) { return a.filter(function (j) { return ids.indexOf(j.id) < 0; }); }); }
