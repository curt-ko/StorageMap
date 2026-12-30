// 把用到的 Master Icons 寫進 src/icons.js（網頁是單一檔案，不在瀏覽器載入套件）。
// 左邊是程式裡的名稱，右邊是 Master Icons 的圖示。新增圖示：加一行 import 和一行對照，再跑 npm run build。
import { writeFileSync, readFileSync } from 'node:fs';
import {
  renderSvg, ArrowLeftRight, Check, CheckCircle, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, Cloud, Copy, Dashboard,
  ExternalLink, Folder, HeartPulse, FolderDown, FolderOpen, Grid, HardDrive, Home, InfoCircle, Laptop, List, MoreHorizontal, PanelLeft, Refresh,
  Search, Settings, Smartphone, SortDescending, Star, Trash, Upload, Unlink, X,
} from '@master/icons';

const CORNER = 'soft', SIZES = [16, 20, 24];
const map = {
  finder: ExternalLink, laptop: Laptop, disk: HardDrive, cloud: Cloud, clock: Clock, star: Star, swap: ArrowLeftRight, search: Search,
  x: X, right: ChevronRight, left: ChevronLeft, down: ChevronDown, up: ChevronUp, grid: Grid, list: List, map: Dashboard,
  sort: SortDescending, move: FolderDown, copy: Copy, info: InfoCircle, more: MoreHorizontal, side: PanelLeft, check: Check,
  folder: Folder, open: FolderOpen, sel: CheckCircle, phone: Smartphone, trash: Trash, rel: Refresh, home: Home, gear: Settings, share: Upload, unlink: Unlink, pulse: HeartPulse,
};
const out = {}, sw = {};
for (const [k, icon] of Object.entries(map)) {
  if (!icon) throw new Error('找不到圖示：' + k);
  out[k] = SIZES.map(size => {
    const svg = renderSvg(icon, { size, corner: CORNER }), w = /stroke-width="([\d.]+)"/.exec(svg)[1];
    if (sw[size] && sw[size] !== w) throw new Error('線寬不一致：' + k);
    sw[size] = w;
    return svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  });
}
writeFileSync(new URL('src/icons.js', import.meta.url), `/* Master Icons（https://icons.master.co）由 icons.mjs 產生，不要直接改。授權見網頁最上方 */
const MI=${JSON.stringify(out)},MW=${JSON.stringify(sw)};
/* z：顯示尺寸。16／20／24 各有自己的圖，其他尺寸取最接近的；不要用 CSS 改寬高或線寬 */
const ic=(n,z=20,c="i")=>{const o=z<18?16:z<22?20:24;return'<svg class="'+c+'" width="'+z+'" height="'+z+'" viewBox="0 0 '+o+" "+o+'" fill="none" stroke="currentColor" stroke-width="'+MW[o]+'" stroke-linecap="round" stroke-linejoin="round" stroke-miterlimit="3" focusable="false" aria-hidden="true">'+MI[n][o===16?0:o===20?1:2]+"</svg>"};
`);
const dir = new URL('node_modules/@master/icons/', import.meta.url), rd = f => readFileSync(new URL(f, dir), 'utf8').trim();
writeFileSync(new URL('src/icons-license.txt', import.meta.url), 'Icons: Master Icons (https://icons.master.co)\n\n' + rd('LICENSE') + '\n\nSome drawings are adapted from Hugeicons Free:\n\n' + rd('licenses/hugeicons-MIT.txt') + '\n');
