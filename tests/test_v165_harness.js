const fs = require('fs');
const path = require('path');
const vm = require('vm');
const projectRoot = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(projectRoot, 'scripts', 'game.js'), 'utf8');
function makeGame(initialStorage = []) {
  let hookSlots = [], hookIndex = 0, App = null, tree = null;
  const React = {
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
  const sandbox = { React, ReactDOM, document, localStorage, window, console, Date, Math, JSON, Object, Array, Number, String, Boolean, Promise, setTimeout, clearTimeout };
  function rerender() { hookIndex=0; tree=App(); }
  vm.runInNewContext(src, sandbox, { timeout:10000 });
  function text(n) {
    if (n==null || typeof n==='boolean') return '';
    if (Array.isArray(n)) return n.map(text).join(' ');
    if (typeof n==='string' || typeof n==='number') return String(n);
    if (typeof n.type==='function') return text(n.type(n.props||{}));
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
function assert(ok,msg){ if(!ok) throw Error(msg); }
function launch(path) {
  const g=makeGame();
  const answerSets={
    seer:['仔細研究筆記中反覆出現的符號','取走「說謊的懷錶」','謹慎銘記每一項知識'],
    sailor:['循著潮濕鹹味尋找海霧盡頭','取走「淨化銀鈴」','凝聚金鎊，為自己保留餘地'],
    monster:['接受骰子落地前的未知','取走「渴血的手套」','大膽呼喚未知的回應']
  }[path];
  for(const a of answerSets) g.click(a);
  const candidate=g.nodes(g.tree,n=>n.type==='button' && String(n.props.className||'').includes('pathway-choice-card')).find(n=>g.text(n).includes(path==='seer'?'占卜家途徑':path==='sailor'?'水手途徑':'怪物途徑'));
  assert(candidate,`${path}: pathway choice exists`);
  candidate.props.onClick(); g.rerender();
  assert(g.text(g.tree).includes(path==='seer'?'占卜家':path==='sailor'?'水手':'怪物'),`${path}: started`);
  const mapText=g.text(g.tree);
  assert(mapText.includes('當前途徑扮演守則'),`${path}: generic rule heading`);
  assert(!mapText.includes('占卜家扮演守則'),`${path}: no stale seer rule heading`);
  g.click('霧港暗哨');
  return g;
}

for (const path of ['seer','sailor','monster']) {
  const g=launch(path);
  const t=g.text(g.tree);
  assert(t.includes('抽牌堆') && t.includes('棄牌堆') && t.includes('手牌'),`${path}: pile counters render`);
  assert(t.includes('預估承受 8 傷害') && t.includes('預估生命損失 8'),`${path}: enemy intent forecast renders`);
  assert(t.includes('敵方生命 -'),`${path}: per-card impact preview renders`);

  // Set a known enemy shield and a deterministic card to verify the preview includes both.
  const combat=g.hookSlots[29];
  combat.enemyBlock=100; combat.fury=path==='sailor'?2:0;
  combat.hand=[{id:'test_card',uid:'test_uid',name:'測試攻擊',cost:1,dmg:13,block:0,kw:path==='seer'?'占卜':path==='sailor'?'雷霆':'命運',desc:'測試'}];
  combat.spirit=3;
  g.rerender();
  const preview=g.text(g.tree);
  assert(preview.includes('敵方生命 -0'),`${path}: enemy shield prevents HP damage in preview`);
  assert(preview.includes('敵方護盾 -'),`${path}: enemy shield reduction appears in preview`);
  const expectedShieldDamage=path==='monster'?20:17;
  assert(preview.includes(`敵方護盾 -${expectedShieldDamage}`),`${path}: relic and pathway damage bonuses are reflected in preview`);

  // Show known player block, and verify the enemy damage forecast updates.
  combat.enemyBlock=0; combat.block=5; combat.hand=[]; g.rerender();
  const guarded=g.text(g.tree);
  assert(guarded.includes('現有護盾可抵擋 5') && guarded.includes('預估生命損失 3'),`${path}: enemy forecast accounts for player shield`);

  // High-madness intent concealment must not leak damage estimates.
  g.hookSlots[17]=70; combat.turn=2; g.rerender();
  const hidden=g.text(g.tree);
  assert(hidden.includes('失控干擾了你的判斷'),`${path}: hidden intent message`);
  assert(!hidden.includes('預估生命損失'),`${path}: hidden intent does not leak forecast`);

  // The madness trial is a survival encounter, so attack previews must not promise enemy HP damage.
  g.hookSlots[17]=45; combat.turn=1; combat.isMadnessTrial=true; combat.enemyBlock=0;
  combat.hand=[{id:'trial_attack',uid:'trial_uid',name:'試煉測試',cost:1,dmg:10,block:0,kw:'測試',desc:'測試'}];
  g.rerender();
  assert(g.text(g.tree).includes('失控試煉中攻擊不造成敵方生命傷害'),`${path}: madness trial preview is accurate`);
}

// Monster-specific Jinx preview: +4 Jinx triggers one passive hit of 4.
const monster=launch('monster');
const mc=monster.hookSlots[29];
mc.enemyBlock=3;
mc.hand=[{id:'test_jinx',uid:'test_jinx_uid',name:'厄運測試',cost:1,dmg:5,block:3,jinx:4,kw:'災厄',desc:'測試'}];
mc.spirit=3;
monster.rerender();
const mt=monster.text(monster.tree);
assert(mt.includes('厄運 +4（觸發 1 次）'),'monster jinx threshold preview');
assert(mt.includes('敵方護盾 -3'),'monster jinx effective shield result');
assert(mt.includes('敵方生命 -8'),'monster jinx preview includes the rebalance passive damage after enemy shield');

// Verify the Monster preview and actual combat both apply the rebalance values.
const actualMonster = launch('monster');
actualMonster.hookSlots[17] = 10;
actualMonster.hookSlots[22] = []; // remove the opening relic so the test isolates pathway math
let actualCombat = actualMonster.hookSlots[29];
actualCombat.enemyHp = 100;
actualCombat.enemyMaxHp = 100;
actualCombat.enemyBlock = 3;
actualCombat.jinx = 0;
actualCombat.hand = [{id:'actual_jinx',uid:'actual_jinx_uid',name:'實戰厄運測試',cost:1,dmg:5,block:0,jinx:4,kw:'災厄',desc:'測試'}];
actualCombat.spirit = 3;
actualMonster.rerender();
let actualText = actualMonster.text(actualMonster.tree);
assert(actualText.includes('敵方生命 -5'), 'actual Jinx card preview shows five health damage after shield');
let actualCardButton = actualMonster.nodes(actualMonster.tree,n=>n.type==='button' && String(n.props.className||'').includes('card') && actualMonster.text(n).includes('實戰厄運測試'))[0];
assert(actualCardButton, 'actual Jinx test card is rendered');
actualCardButton.props.onClick(); actualMonster.rerender();
actualCombat = actualMonster.hookSlots[29];
assert(actualCombat.enemyHp === 95 && actualCombat.enemyBlock === 0 && actualCombat.jinx === 1, 'actual Jinx card deals five HP damage and leaves one Jinx');

// Jinx Burst must cash out the two-point remainder at four damage per point.
actualCombat.enemyHp = 100;
actualCombat.enemyBlock = 0;
actualCombat.jinx = 2;
actualCombat.spirit = 3;
actualCombat.hand = [{id:'actual_burst',uid:'actual_burst_uid',name:'實戰厄運引爆',cost:2,dmg:12,block:0,jinxBurst:true,kw:'厄運',desc:'測試'}];
actualMonster.rerender();
actualText = actualMonster.text(actualMonster.tree);
assert(actualText.includes('敵方生命 -20') && actualText.includes('引爆加傷 +8'), 'Jinx Burst preview includes eight bonus damage');
actualCardButton = actualMonster.nodes(actualMonster.tree,n=>n.type==='button' && String(n.props.className||'').includes('card') && actualMonster.text(n).includes('實戰厄運引爆'))[0];
assert(actualCardButton, 'actual Jinx Burst test card is rendered');
actualCardButton.props.onClick(); actualMonster.rerender();
actualCombat = actualMonster.hookSlots[29];
assert(actualCombat.enemyHp === 80 && actualCombat.jinx === 0, 'actual Jinx Burst deals twenty and consumes the remaining Jinx');

// Saved Sailor/Monster roleplay selections must survive loading.
for (const [pathId, ruleId, ruleName, firstRuleName] of [
  ['sailor', 'sailor_thunder', '雷霆制裁', '風暴連擊'],
  ['monster', 'monster_jinx', '厄運纏身', '命運戲弄']
]) {
  const save = {
    version: 16.6, pathwayId: pathId, resonanceId: 'none', seerRuleId: ruleId,
    seq: 9, hp: 80, maxHp: 80, gold: 50, digestion: 0, knowledge: 0,
    madness: 10, mutation: 0, actedCount: 0, intelRevealed: false,
    rngSeed: 20270116, relics: [], vaultRelics: [],
    activeDeck: [{ id: 'save_test', uid: 'save_test_uid', name: '存檔測試牌', cost: 1, dmg: 1, block: 0 }],
    activeAct: 1, currentFloor: 1, clearedIds: [], combat: null,
    victory: false, gameOver: false, soundEnabled: true, logs: []
  };
  const restored = makeGame([['lotm_act3_save_v16_3', JSON.stringify(save)]]);
  restored.click('繼續上次冒險');
  const selectedRuleButton = restored.nodes(restored.tree, n => n.type === 'button' && restored.text(n).includes(ruleName) && String(n.props.className || '').includes('active'))[0];
  const firstRuleButton = restored.nodes(restored.tree, n => n.type === 'button' && restored.text(n).includes(firstRuleName) && String(n.props.className || '').includes('btn sm'))[0];
  assert(selectedRuleButton, `${pathId}: selected roleplay rule survives save restore`);
  assert(firstRuleButton && !String(firstRuleButton.props.className || '').includes('active'), `${pathId}: restore does not silently fall back to first roleplay rule`);
}

const html = fs.readFileSync(path.join(projectRoot, 'index.html'), 'utf8');
const marker = 'const { useState, useMemo, useEffect } = React;';
const inlineStart = html.indexOf(marker);
const inlineEnd = html.indexOf('</script>', inlineStart);
assert(inlineStart >= 0 && inlineEnd > inlineStart, 'inline game script is present');
assert(html.slice(inlineStart, inlineEnd).trim() === src.trim(), 'index.html inline game script matches scripts/game.js');
assert(html.includes('.intent-detail') && html.includes('.pile-counts') && html.includes('.card-impact'), 'battle UX styles are present');
console.log(JSON.stringify({status:'PASS',paths:['seer','sailor','monster'],checks:['generic rule heading','pile counts','enemy intent health-loss estimate','card effective damage vs enemy shield','pathway and relic damage bonuses','enemy forecast after player block','high-madness intent concealment','monster Jinx passive trigger preview','madness trial damage warning','live monster Jinx math matches preview','Jinx Burst consumes remainder and matches preview','Sailor and Monster roleplay rule selections survive restore','inline script synchronization','battle UX CSS']},null,2));
