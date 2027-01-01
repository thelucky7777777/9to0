const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'scripts/game.js'), 'utf8');
function assert(ok, message) { if (!ok) throw new Error(message); }

// Exercise the actual deterministic draft helper and pathway data from production source.
const helperStart = src.indexOf('function nextSeed(seed) {');
const helperEnd = src.indexOf('function makeOwnedCard', helperStart);
assert(helperStart >= 0 && helperEnd > helperStart, 'seeded shuffle and draft helper exist');
const helperContext = {};
vm.runInNewContext(`${src.slice(helperStart, helperEnd)}; globalThis.buildDraftOffer = buildDraftOffer;`, helperContext);
const pathStart = src.indexOf('const PATHWAYS = {');
const pathEnd = src.indexOf('\nconst ACT_BOSS_POOLS =', pathStart);
assert(pathStart >= 0 && pathEnd > pathStart, 'pathway data exists');
const pathContext = {};
vm.runInNewContext(`${src.slice(pathStart, pathEnd)}; globalThis.PATHWAYS = PATHWAYS;`, pathContext);
for (const id of ['seer', 'sailor', 'monster']) {
  const pathway = pathContext.PATHWAYS[id];
  for (const rule of pathway.rules) {
    const offer = helperContext.buildDraftOffer(pathway.pool, 123456, rule.keyword);
    assert(offer.length === 3, `${id}/${rule.id}: three reward options`);
    assert(offer[0].kw === rule.keyword, `${id}/${rule.id}: first offer matches selected rule keyword`);
    assert(new Set(offer.map(card => card.kw)).size === 3, `${id}/${rule.id}: options cover three distinct keywords`);
  }
}

// Verify the current three-act enemy curve remains strictly progressive; do not rebalance blindly without run data.
const actStart = src.indexOf('const ACT_BOSS_POOLS =');
const actEnd = src.indexOf('function App()', actStart);
assert(actStart >= 0 && actEnd > actStart, 'act encounter definitions exist');
const actContext = {};
vm.runInNewContext(`${src.slice(actStart, actEnd)}; globalThis.buildActMap = buildActMap;`, actContext);
const curve = [1,2,3].map(act => {
  const map = actContext.buildActMap(act);
  return {
    act,
    normalHp: map.floors[0].nodes[0].hp,
    eliteHp: map.floors[3].nodes.find(node => node.type === 'elite').hp,
    bossHp: map.floors[4].nodes.find(node => node.type === 'boss').hp,
    normalDamage: map.floors[0].nodes[0].intents[0].dmg
  };
});
assert(curve[0].normalHp < curve[1].normalHp && curve[1].normalHp < curve[2].normalHp, 'normal enemy health rises across acts');
assert(curve[0].eliteHp < curve[1].eliteHp && curve[1].eliteHp < curve[2].eliteHp, 'elite enemy health rises across acts');
assert(curve[0].bossHp < curve[1].bossHp && curve[1].bossHp < curve[2].bossHp, 'boss health rises across acts');
assert(curve[0].normalDamage < curve[1].normalDamage && curve[1].normalDamage < curve[2].normalDamage, 'normal enemy attack rises across acts');

// Lightweight React harness for testing the real UI and state transitions.
function makeGame(initialStorage = []) {
  let hookSlots = [], hookIndex = 0, App = null, tree = null;
  const React = {
    Fragment: 'fragment',
    createElement(type, props, ...children) {
      const p = { ...(props || {}) };
      if (children.length === 1) p.children = children[0];
      else if (children.length > 1) p.children = children;
      return { type, props: p };
    },
    useState(initial) {
      const idx = hookIndex++;
      if (!(idx in hookSlots)) hookSlots[idx] = typeof initial === 'function' ? initial() : initial;
      const set = value => { hookSlots[idx] = typeof value === 'function' ? value(hookSlots[idx]) : value; };
      return [hookSlots[idx], set];
    },
    useEffect() { hookIndex++; },
    useMemo(fn) { hookIndex++; return fn(); }
  };
  const store = new Map(initialStorage);
  const localStorage = { getItem:k=>store.has(k)?store.get(k):null, setItem:(k,v)=>store.set(k,String(v)), removeItem:k=>store.delete(k) };
  const document = { body:{classList:{add(){},remove(){}}}, getElementById(){return {};} };
  const window = { setTimeout, clearTimeout, addEventListener(){}, AudioContext:null, webkitAudioContext:null };
  const ReactDOM = { createRoot(){ return { render(el){ App=el.type; rerender(); } }; } };
  const sandbox = { React, ReactDOM, document, localStorage, window, console, Date, Math, JSON, Object, Array, Number, String, Boolean, Promise, Set, Map, setTimeout, clearTimeout };
  function rerender() { hookIndex=0; tree=App(); }
  vm.runInNewContext(src, sandbox, { timeout:10000 });
  function text(n) {
    if (n==null || typeof n==='boolean') return '';
    if (Array.isArray(n)) return n.map(text).join(' ');
    if (typeof n==='string' || typeof n==='number') return String(n);
    return text(n.props && n.props.children);
  }
  function nodes(n,pred,out=[]) {
    if (!n) return out;
    if (Array.isArray(n)) { n.forEach(x=>nodes(x,pred,out)); return out; }
    if (typeof n!=='object') return out;
    if (pred(n)) out.push(n);
    nodes(n.props && n.props.children,pred,out);
    return out;
  }
  function click(match) {
    const bs=nodes(tree,n=>n.type==='button');
    const b=bs.find(x=>text(x).includes(match));
    if(!b) throw Error(`button not found: ${match} :: ${bs.map(text).join(' | ')}`);
    if (b.props.disabled) throw Error(`button is disabled: ${match}`);
    b.props.onClick(); rerender();
  }
  return {get tree(){return tree;}, text, nodes, click, rerender, hookSlots, store};
}
function launch(pathwayId) {
  const g = makeGame();
  const answerSets = {
    seer:['仔細研究筆記中反覆出現的符號','取走「說謊的懷錶」','謹慎銘記每一項知識'],
    sailor:['循著潮濕鹹味尋找海霧盡頭','取走「淨化銀鈴」','凝聚金鎊，為自己保留餘地'],
    monster:['接受骰子落地前的未知','取走「渴血的手套」','大膽呼喚未知的回應']
  }[pathwayId];
  for (const answer of answerSets) g.click(answer);
  const choice = g.nodes(g.tree, n => n.type === 'button' && String(n.props.className||'').includes('pathway-choice-card')).find(n => g.text(n).includes(pathwayId === 'seer' ? '占卜家途徑' : pathwayId === 'sailor' ? '水手途徑' : '怪物途徑'));
  assert(choice, `${pathwayId}: pathway choice is available`);
  choice.props.onClick(); g.rerender();
  return g;
}

// Test that the UI exposes the selected-rule direction and the existing deck's keyword count.
const draftGame = launch('seer');
draftGame.hookSlots[9] = 'seer_substitute';
const seerPath = pathContext.PATHWAYS.seer;
const selectedRule = seerPath.rules.find(rule => rule.id === 'seer_substitute');
const visibleOffer = helperContext.buildDraftOffer(seerPath.pool, 22222, selectedRule.keyword).map((card, index) => ({ ...card, uid:`visible_${index}` }));
draftGame.hookSlots[34] = visibleOffer;
draftGame.rerender();
assert(draftGame.text(draftGame.tree).includes('紙人替身'), 'reward UI labels the selected roleplay rule');
assert(draftGame.text(draftGame.tree).includes('同標籤'), 'reward UI displays deck synergy count');
const firstOfferCard = draftGame.nodes(draftGame.tree, node => node.type === 'div' && node.props.role === 'button').find(node => draftGame.text(node).includes(visibleOffer[0].name));
assert(firstOfferCard, 'first reward option is interactable');
firstOfferCard.props.onClick(); draftGame.rerender();
assert(draftGame.hookSlots[24].length === 11 && draftGame.hookSlots[24][10].uid !== visibleOffer[0].uid, 'claiming a reward adds a uniquely owned copy');

// Test market trim transaction, one-use rule, minimum deck size and unique card ownership IDs.
const game = launch('sailor');
const baseDeck = Array.from({length:12}, (_, i) => ({id:`test_${i}`, uid:`test_uid_${i}`, name:`測試卡${i}`, cost:1, dmg:2, block:1, kw:i%3===0?'風暴':i%3===1?'雷霆':'狂暴', desc:'測試卡'}));
game.hookSlots[24] = baseDeck;
game.hookSlots[14] = 60;
game.hookSlots[31] = {nodeId:'test_market', mode:'shop', removalUsed:false, items:[]};
game.rerender();
assert(game.text(game.tree).includes('牌組精簡（35 金鎊）'), 'market trim service renders with 35-gold price');
game.click('牌組精簡');
assert(game.text(game.tree).includes('選擇要移除的卡牌（目前 12 張）'), 'market enters card selection mode');
game.click('測試卡0');
assert(game.hookSlots[24].length === 11, 'exactly one selected card is removed');
assert(game.hookSlots[14] === 25, 'market trim deducts exactly 35 gold');
assert(game.hookSlots[31].removalUsed === true && game.hookSlots[31].mode === 'shop', 'trim marks service used and returns to shop');
const trimButton = game.nodes(game.tree, n => n.type === 'button' && game.text(n).includes('本次已精簡'))[0];
assert(trimButton && trimButton.props.disabled, 'second trim is disabled for the same visit');

// Buying a card afterwards must assign a fresh UID, not re-use a template or shop offer ID.
game.hookSlots[14] = 50;
game.hookSlots[31].items = [{id:'market_test', uid:'shop_template_uid', name:'市場測試牌', cost:1, dmg:4, block:0, kw:'風暴', desc:'購買測試', price:10}];
game.rerender();
assert(game.text(game.tree).includes('同標籤') && game.text(game.tree).includes('首次收錄'), 'market card presents matching deck composition details');
game.click('購買');
assert(game.hookSlots[24].length === 12, 'market purchase adds exactly one card');
const purchasedUid = game.hookSlots[24][game.hookSlots[24].length - 1].uid;
assert(purchasedUid !== 'shop_template_uid' && new Set(game.hookSlots[24].map(c=>c.uid)).size === game.hookSlots[24].length, 'newly acquired card has a unique owned UID');

// A deck at the ten-card floor cannot be trimmed further.
game.hookSlots[24] = game.hookSlots[24].slice(0,10);
game.hookSlots[31] = {nodeId:'test_market_2', mode:'shop', removalUsed:false, items:[]};
game.hookSlots[14] = 100;
game.rerender();
const minDeckTrim = game.nodes(game.tree, n => n.type === 'button' && game.text(n).includes('牌組精簡'))[0];
assert(minDeckTrim && minDeckTrim.props.disabled, 'deck trim is disabled at the ten-card minimum');

// Old saves with duplicate card UIDs are normalized during load.
const legacySave = {
  version:16.6, pathwayId:'monster', resonanceId:'none', seerRuleId:'monster_jinx',
  seq:9, hp:70, maxHp:80, gold:40, digestion:0, knowledge:0, madness:10,
  mutation:0, actedCount:0, intelRevealed:false, rngSeed:12345, relics:[], vaultRelics:[],
  activeDeck:[
    {id:'legacy_a',uid:'duplicate_uid',name:'舊牌 A',cost:1,dmg:1,block:0},
    {id:'legacy_b',uid:'duplicate_uid',name:'舊牌 B',cost:1,dmg:1,block:0}
  ],
  activeAct:1,currentFloor:1,clearedIds:[],combat:null,victory:false,gameOver:false,soundEnabled:true,logs:[]
};
const restored = makeGame([['lotm_act3_save_v16_3', JSON.stringify(legacySave)]]);
restored.click('繼續上次冒險');
const restoredUids = restored.hookSlots[24].map(card => card.uid);
assert(new Set(restoredUids).size === 2, 'duplicate UIDs in a legacy save are repaired');

// Confirm the entrypoint keeps the exact same game script and the save version.
assert(src.includes('const SAVE_VERSION = 16.8;'), 'save version is 16.8');
assert(src.includes('combat, eventModal: eventSave, market, sanctuaryOpen'), 'market mode and one-use state are included in autosave');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const marker = 'const { useState, useMemo, useEffect } = React;';
const inlineStart = html.indexOf(marker);
const inlineEnd = html.indexOf('</script>', inlineStart);
assert(inlineStart >= 0 && inlineEnd > inlineStart, 'inline game script exists');
assert(html.slice(inlineStart, inlineEnd).trim() === src.trim(), 'inline game script matches scripts/game.js');

console.log(JSON.stringify({
  status:'PASS',
  checks:[
    'all nine pathway/rule draft combinations guarantee three distinct keywords and prioritize the selected rule',
    'normal, elite and boss health plus normal attack damage rise across the three acts',
    'market trim costs 35 gold and removes exactly one card',
    'market trim is limited to once per visit',
    'deck size cannot be reduced below ten cards',
    'purchased cards receive unique owned UIDs',
    'legacy duplicate UIDs are repaired on load',
    'save version and inline entrypoint synchronization'
  ]
}, null, 2));
