// 平衡模擬：node tests/balance.js [每途徑局數=300]
// 以假的 React 直接操作真正的 game.js 介面。腳本策略固定：受威脅時先防禦，否則先攻擊；
// 能晉升就晉升；獎勵拿第一張；不用塔羅會、黑市與精煉。數字只適合比較相對強弱。
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
const script = new vm.Script(fs.readFileSync(process.env.GAME || path.join(root, 'game.js'), 'utf8'));
const NAMES = ['占卜家', '水手', '怪物'];
const ONLY = process.env.ONLY;

function makeGame(seed) {
  let slots = [], hook = 0, App, tree;
  const React = {
    Fragment: 'fragment',
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children: children.length > 1 ? children : children[0] } };
    },
    useState(init) {
      const i = hook++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      return [slots[i], v => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }];
    },
    useEffect() { hook++; },
    useMemo(fn) { hook++; return fn(); }
  };
  let r = seed >>> 0;
  const random = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const now = Math.floor(random() * 4294967296);
  const math = Object.create(Math); math.random = random;
  class FakeDate extends Date { static now() { return now; } }
  const store = new Map();
  const sandbox = {
    React, Math: math, Date: FakeDate, console, setTimeout() {}, clearTimeout() {},
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
    document: { body: { classList: { add() {}, remove() {} } }, getElementById: () => ({}) },
    window: { setTimeout() {}, clearTimeout() {}, addEventListener() {}, alert() {} },
    ReactDOM: { createRoot: () => ({ render(el) { App = el.type; } }) }
  };
  script.runInNewContext(sandbox);
  const render = () => { hook = 0; tree = App(); };
  render();
  return { get tree() { return tree; }, click(n) { n.props.onClick({ preventDefault() {}, stopPropagation() {} }); render(); } };
}

const text = n => n == null || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(text).join('') : typeof n === 'object' ? text(n.props.children) : String(n);
function find(n, pred, out = []) {
  if (!n || typeof n !== 'object') return out;
  if (Array.isArray(n)) { n.forEach(x => find(x, pred, out)); return out; }
  if (pred(n)) out.push(n);
  find(n.props.children, pred, out);
  return out;
}
const cls = name => n => (` ${n.props.className || ''} `).includes(` ${name} `);
const buttons = t => find(t, n => n.type === 'button' && !n.props.disabled);

function play(pathway, seed) {
  const g = makeGame(seed);
  const button = re => buttons(g.tree).find(b => re.test(text(b)));
  for (const i of [pathway, 0, 1]) g.click(find(find(g.tree, cls('grid-3'))[0], n => n.type === 'button')[i]);
  g.click(button(new RegExp('選擇' + NAMES[pathway])));
  let where = '';
  for (let step = 0; step < 3000; step++) {
    const all = text(g.tree);
    if (all.includes('靈性潰散')) return where;
    if (all.includes('三幕通關')) return 'win';
    const m = all.match(/第 (\d) 幕分岔靈界地圖（第 (\d)/);
    if (m) where = `a${m[1]}f${m[2]}`;
    const end = button(/結束回合/);
    if (end) {
      const hand = find(g.tree, cls('hand'))[0];
      const cards = find(hand, n => n.type === 'button' && cls('card')(n) && !n.props.disabled && !cls('whisper')(n));
      const attack = cards.find(c => text(c).includes('敵方生命 -'));
      const need = /預估生命損失 [1-9]/.test(all);
      const guard = cards.find(c => text(c).includes('我方護盾 +'));
      g.click((need && guard) || attack || cards[0] || end);
      continue;
    }
    const title = find(g.tree, n => n.type === 'h2').map(text).join();
    const gold = find(g.tree, n => cls('panel')(n) && cls('gold')(n));
    if (title.includes('戰利品')) { g.click(find(gold, n => cls('card')(n) && n.props.role === 'button')[0]); continue; }
    if (title.includes('塔羅會據點')) { g.click(button(/散會並|返回地圖/)); continue; }
    if (title.includes('暗巷黑市')) { g.click(button(/^離開/)); continue; }
    if (title.includes('庇護所')) { g.click(button(/晉升儀式/) || button(/休息/)); continue; }
    const choice = find(find(gold, cls('grid-2')), n => n.type === 'button' && !n.props.disabled)[0];
    if (choice) { g.click(choice); continue; }
    const nodes = buttons(g.tree).filter(cls('node-btn'));
    if (!nodes.length) return 'stuck';
    g.click(['庇護所', '靈界事件', '黑市'].map(k => nodes.find(n => text(n).includes(k))).find(Boolean) || nodes[0]);
  }
  return 'stuck';
}

const N = Number(process.argv[2]) || 300;
NAMES.forEach((name, p) => {
  if (ONLY && ONLY !== String(p)) return;
  const res = {};
  for (let i = 0; i < N; i++) { const r = play(p, (p + 1) * 100003 + i * 7919); res[r] = (res[r] || 0) + 1; }
  console.log(`${name}\t通關 ${((res.win || 0) / N * 100).toFixed(1)}%（每 30 局約 ${((res.win || 0) / N * 30).toFixed(1)}）`, JSON.stringify(res));
});
