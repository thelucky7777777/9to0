const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'scripts', 'game.js'), 'utf8');
function assert(ok, message) { if (!ok) throw new Error(message); }

// Test card upgrade calculation using production helpers.
const upStart = src.indexOf('function getCardUpgradeBonus(card) {');
const upEnd = src.indexOf('function distortText(text, madness) {', upStart);
assert(upStart >= 0 && upEnd > upStart, 'card upgrade helpers exist');
const upgradeContext = { JINX_BURST_MULTIPLIER: 4, Math, Number, Object };
vm.runInNewContext(`${src.slice(upStart, upEnd)}; globalThis.upgradeCard = upgradeCard; globalThis.getCardUpgradeBonus = getCardUpgradeBonus; globalThis.describeCardUpgrade = describeCardUpgrade;`, upgradeContext);
const original = {id:'up_test',name:'測試精煉牌',cost:1,dmg:10,block:8,jinx:4,furyGain:1,desc:'測試'};
const improved = upgradeContext.upgradeCard(original);
assert(improved.upgraded === true, 'card is marked upgraded');
assert(improved.dmg === 12 && improved.block === 10 && improved.jinx === 6 && improved.furyGain === 2, 'upgrade improves the card abilities it already has');
assert(upgradeContext.getCardUpgradeBonus(improved) === null, 'an upgraded card cannot be upgraded twice');
const burst = upgradeContext.upgradeCard({id:'burst',name:'厄運引爆',cost:2,dmg:12,jinxBurst:true});
assert(burst.jinxBurstMultiplier === 5 && burst.dmg === 14, 'Jinx Burst upgrades its damage and per-Jinx multiplier');
const shatter = upgradeContext.upgradeCard({id:'shatter',name:'破盾',cost:2,dmg:10,block:4,shatterRatio:0.4});
assert(Math.abs(shatter.shatterRatio - 0.5) < 1e-9, 'shield shatter ratio gains ten percentage points');

// Read boss encounter data and verify their strategic telegraphs.
const bossStart = src.indexOf('const ACT_BOSS_POOLS =');
const bossEnd = src.indexOf('function App()', bossStart);
const bossContext = {};
vm.runInNewContext(`${src.slice(bossStart,bossEnd)}; globalThis.ACT_BOSS_POOLS=ACT_BOSS_POOLS; globalThis.buildActMap=buildActMap;`, bossContext);
const bossChecks = [
  [1, '封港壁壘', 12, ['attack','curse','guard','heavy']],
  [2, '黑曜聖盾', 16, ['guard','curse','heavy']],
  [3, '神性屏障', 26, ['curse','guard','heavy']]
];
for (const [act, label, shield, types] of bossChecks) {
  const map = bossContext.buildActMap(act);
  const boss = map.floors[4].nodes.find(node => node.type === 'boss');
  assert(map.bossMechanic.includes(label) && boss.mechanic.includes(label), `act ${act} boss mechanic is available on map and node`);
  assert(boss.intents.map(intent => intent.type).join(',') === types.join(','), `act ${act} boss intent cycle is distinct and telegraphed`);
  assert(boss.intents.some(intent => intent.type === 'guard' && intent.block === shield), `act ${act} boss has the intended shield phase`);
}

// Minimal React hook harness for the actual application state/UI transitions.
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
  const localStorage = {getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
  const document = {body:{classList:{add(){},remove(){}}},getElementById(){return {};}};
  const window = {setTimeout,clearTimeout,addEventListener(){},AudioContext:null,webkitAudioContext:null};
  const ReactDOM = {createRoot(){return {render(el){App=el.type;rerender();}};}};
  const sandbox = {React,ReactDOM,document,localStorage,window,console,Date,Math,JSON,Object,Array,Number,String,Boolean,Promise,Set,Map,setTimeout,clearTimeout};
  function rerender(){hookIndex=0;tree=App();}
  vm.runInNewContext(src,sandbox,{timeout:10000});
  function text(n){if(n==null||typeof n==='boolean')return '';if(Array.isArray(n))return n.map(text).join(' ');if(typeof n==='string'||typeof n==='number')return String(n);return text(n.props&&n.props.children);}
  function nodes(n,pred,out=[]){if(!n)return out;if(Array.isArray(n)){n.forEach(x=>nodes(x,pred,out));return out;}if(typeof n!=='object')return out;if(pred(n))out.push(n);nodes(n.props&&n.props.children,pred,out);return out;}
  function click(match){const b=nodes(tree,n=>n.type==='button').find(x=>text(x).includes(match));if(!b)throw Error(`button not found: ${match}`);if(b.props.disabled)throw Error(`button disabled: ${match}`);b.props.onClick();rerender();}
  return {get tree(){return tree;},text,nodes,click,rerender,hookSlots,store};
}
function launchSeer(){
  const g=makeGame();
  for(const a of ['仔細研究筆記中反覆出現的符號','取走「說謊的懷錶」','謹慎銘記每一項知識']) g.click(a);
  const choice=g.nodes(g.tree,n=>n.type==='button'&&String(n.props.className||'').includes('pathway-choice-card')).find(n=>g.text(n).includes('占卜家途徑'));
  assert(choice,'seer pathway is selectable');choice.props.onClick();g.rerender();return g;
}

// Sanctuary refinement flow: select a card, apply it once, and return to the map.
const g = launchSeer();
const testDeck = Array.from({length:10},(_,i)=>({id:`refine_${i}`,uid:`refine_uid_${i}`,name:`精煉測試牌${i}`,cost:1,dmg:10,block:8,jinx:4,kw:'占卜',desc:'10 傷、8 盾、4 厄運。'}));
g.hookSlots[24]=testDeck;
g.hookSlots[32]={nodeId:'a1_f4_sc',mode:'choose'};
g.rerender();
assert(g.text(g.tree).includes('灰霧庇護所（四選一）'), 'sanctuary exposes four choices');
g.click('精煉卡牌');
assert(g.text(g.tree).includes('灰霧庇護所・卡牌精煉'), 'sanctuary enters refinement mode');
assert(g.text(g.tree).includes('精煉預覽：傷害 +2｜護盾 +2｜厄運 +2'), 'refinement shows the exact stat preview');
g.click('精煉測試牌0');
assert(g.hookSlots[24][0].upgraded === true, 'selected card is refined in the run deck');
assert(g.hookSlots[24][0].dmg === 12 && g.hookSlots[24][0].block === 10 && g.hookSlots[24][0].jinx === 6, 'refined stats are saved into the owned card');
assert(g.hookSlots[32] === null, 'sanctuary closes after applying the refinement');
assert(g.hookSlots[26] === 2, 'sanctuary selection advances the floor once');
g.click('牌組 (');
assert(g.text(g.tree).includes('已精煉') && g.text(g.tree).includes('精煉效果：'), 'the refined card is marked in the deck UI');

// Upgraded card values must be used by the same preview and actual play path.
const combatGame = launchSeer();
combatGame.click('霧港暗哨');
combatGame.hookSlots[22]=[]; // isolate pathway and relic math
const combat = combatGame.hookSlots[29];
combat.enemyHp=100;combat.enemyMaxHp=100;combat.enemyBlock=0;combat.spirit=3;
combat.hand=[{id:'refined_attack',uid:'refined_uid',name:'精煉攻擊',cost:1,dmg:12,block:10,jinx:0,upgraded:true,upgradeText:'傷害 +2｜護盾 +2｜厄運 +2',kw:'占卜',desc:'測試'}];
combatGame.rerender();
assert(combatGame.text(combatGame.tree).includes('敵方生命 -12'), 'card preview uses upgraded damage');
assert(combatGame.text(combatGame.tree).includes('我方護盾 +10'), 'card preview uses upgraded block');
combatGame.click('精煉攻擊');
const after = combatGame.hookSlots[29];
assert(after.enemyHp === 88 && after.block === 10 && after.jinx === 0, 'actual card play uses upgraded values');


// Enter Act 1 boss combat and ensure its mechanic is displayed with the live intent.
const bossUi = launchSeer();
bossUi.hookSlots[26] = 5;
bossUi.hookSlots[28] = bossContext.buildActMap(1);
bossUi.rerender();
bossUi.click('霧港守門人');
assert(bossUi.hookSlots[29].bossMechanic.includes('封港壁壘'), 'boss mechanic is transferred into combat state');
assert(bossUi.text(bossUi.tree).includes('首領機制：封港壁壘'), 'boss mechanic is visible in the boss combat UI');
bossUi.hookSlots[29].turn = 3;
bossUi.rerender();
assert(bossUi.text(bossUi.tree).includes('封港壁壘 (護盾 +12)') || bossUi.text(bossUi.tree).includes('護盾 +12'), 'boss shield intent is clearly telegraphed');


// Specialized upgraded effects must agree in preview and live combat resolution.
function launchMonster() {
  const g=makeGame();
  for(const a of ['接受骰子落地前的未知','取走「渴血的手套」','大膽呼喚未知的回應']) g.click(a);
  const choice=g.nodes(g.tree,n=>n.type==='button'&&String(n.props.className||'').includes('pathway-choice-card')).find(n=>g.text(n).includes('怪物途徑'));
  assert(choice,'monster pathway is selectable');choice.props.onClick();g.rerender();g.click('霧港暗哨');return g;
}
const burstGame=launchMonster();
burstGame.hookSlots[22]=[];
let burstCombat=burstGame.hookSlots[29];
burstCombat.enemyHp=100;burstCombat.enemyMaxHp=100;burstCombat.enemyBlock=0;burstCombat.jinx=2;burstCombat.spirit=3;
burstCombat.hand=[{id:'burst_up',uid:'burst_up_uid',name:'強化厄運引爆',cost:2,dmg:14,jinxBurst:true,jinxBurstMultiplier:5,upgraded:true,upgradeText:'每點厄運引爆傷害 +1',kw:'厄運',desc:'測試'}];
burstGame.rerender();
assert(burstGame.text(burstGame.tree).includes('敵方生命 -24'), 'upgraded Jinx Burst preview uses its five-damage multiplier');
burstGame.click('強化厄運引爆');
burstCombat=burstGame.hookSlots[29];
assert(burstCombat.enemyHp===76&&burstCombat.jinx===0,'upgraded Jinx Burst deals the previewed twenty-four damage');

const shatterGame=launchSeer();
shatterGame.click('霧港暗哨');
shatterGame.hookSlots[22]=[];
let shatterCombat=shatterGame.hookSlots[29];
shatterCombat.enemyHp=100;shatterCombat.enemyMaxHp=100;shatterCombat.enemyBlock=20;shatterCombat.spirit=3;
shatterCombat.hand=[{id:'shatter_up',uid:'shatter_up_uid',name:'強化破盾牌',cost:1,dmg:10,block:0,shatterRatio:0.5,upgraded:true,upgradeText:'破盾比例 +10%',kw:'絲線',desc:'測試'}];
shatterGame.rerender();
assert(shatterGame.text(shatterGame.tree).includes('敵方生命 -0')&&shatterGame.text(shatterGame.tree).includes('敵方護盾 -20'), 'upgraded shield-break preview includes shield stripping');
shatterGame.click('強化破盾牌');
shatterCombat=shatterGame.hookSlots[29];
assert(shatterCombat.enemyHp===100&&shatterCombat.enemyBlock===0,'upgraded shield-break effect changes the live enemy shield by the previewed amount');

// A real v16.7 local save using string-form sanctuaryOpen can be resumed in v16.8.
const version167Save={version:16.7,pathwayId:'seer',resonanceId:'none',seerRuleId:'seer_vision',seq:9,hp:52,maxHp:80,gold:25,digestion:0,knowledge:0,madness:12,mutation:0,actedCount:0,intelRevealed:false,rngSeed:456,relics:[],vaultRelics:[],activeDeck:testDeck,activeAct:1,currentFloor:4,clearedIds:[],combat:null,eventModal:null,market:null,sanctuaryOpen:'a1_f4_sc',tarotOpen:false,draftChoices:null,victory:false,gameOver:false,soundEnabled:true,logs:[]};
const resumed=makeGame([['lotm_act3_save_v16_3',JSON.stringify(version167Save)]]);
resumed.click('繼續上次冒險');
assert(resumed.text(resumed.tree).includes('灰霧庇護所（四選一）'),'v16.7 save can resume at its sanctuary');
resumed.click('精煉卡牌');
assert(resumed.text(resumed.tree).includes('灰霧庇護所・卡牌精煉'),'resumed v16.7 deck can use the new refinement service');

// Older saves used a string for sanctuaryOpen; the v16.8 UI still handles that representation.
const legacySanctuary = launchSeer();
legacySanctuary.hookSlots[24]=testDeck;
legacySanctuary.hookSlots[32]='a1_f4_sc';
legacySanctuary.rerender();
assert(legacySanctuary.text(legacySanctuary.tree).includes('灰霧庇護所（四選一）'), 'legacy string sanctuary save opens safely');

// Entrypoint and save version.
assert(src.includes('const SAVE_VERSION = 16.8;'), 'save version is 16.8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const marker='const { useState, useMemo, useEffect } = React;';
const inlineStart=html.indexOf(marker);const inlineEnd=html.indexOf('</script>',inlineStart);
assert(inlineStart>=0&&inlineEnd>inlineStart,'inline game script exists');
assert(html.slice(inlineStart,inlineEnd).trim()===src.trim(),'inline entrypoint matches scripts/game.js');

console.log(JSON.stringify({status:'PASS',checks:[
  'card refinement raises only existing card capabilities and is limited to once per card',
  'Jinx Burst and shield-shatter upgrades change their actual mechanics',
  'all three act bosses expose distinct guard phases and readable mechanic descriptions',
  'boss mechanic and active shield intent appear during live boss combat',
  'sanctuary displays a four-way choice and applies one free refinement',
  'refined card values match combat preview and actual resolution',
  'upgraded Jinx Burst and shield-shatter preview match live combat',
  'a real v16.7 local save resumes at its sanctuary and can use refinement',
  'legacy string-form sanctuary saves remain usable',
  'save version and inline entrypoint synchronization'
]},null,2));
