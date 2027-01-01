const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'scripts', 'game.js'), 'utf8');
function assert(ok, message) { if (!ok) throw new Error(message); }

// Extract and evaluate the actual pathway data without changing production source.
const start = src.indexOf('const PATHWAYS = {');
const end = src.indexOf('\nconst ACT_BOSS_POOLS =', start);
assert(start >= 0 && end > start, 'PATHWAYS data block exists');
const pathwayContext = {};
vm.runInNewContext(`${src.slice(start, end)}; globalThis.PATHWAYS = PATHWAYS;`, pathwayContext);
const paths = pathwayContext.PATHWAYS;
for (const id of ['seer', 'sailor', 'monster']) {
  const p = paths[id];
  const types = new Set([...p.starter, ...p.pool].map(c => c.id));
  assert(p.starter.length === 10, `${id}: ten starter cards`);
  assert(p.pool.length === 26, `${id}: 26 reward cards`);
  assert(types.size === 30, `${id}: 30 distinct card templates`);
  assert(p.rules.length === 3, `${id}: three roleplay rules`);
}

// Ensure the rebalance values and their UI descriptions cannot silently drift.
assert(src.includes('const JINX_TRIGGER_SIZE = 3;'), 'Jinx trigger size is three');
assert(src.includes('const JINX_TRIGGER_DAMAGE = 3;'), 'Jinx passive damage is three');
assert(src.includes('const JINX_BURST_MULTIPLIER = 4;'), 'Jinx burst multiplier is four');
assert(src.includes('passiveJinxDamage = jinxTriggered * JINX_TRIGGER_DAMAGE;'), 'preview uses shared passive damage constant');
assert(src.includes('passiveJinxDamage = jinxTriggers * JINX_TRIGGER_DAMAGE;'), 'real combat uses shared passive damage constant');
assert(src.includes('dmg += combat.jinx * (card.jinxBurstMultiplier || JINX_BURST_MULTIPLIER);'), 'real combat uses shared burst multiplier');
assert(src.includes('(cState.jinx || 0) * (card.jinxBurstMultiplier || JINX_BURST_MULTIPLIER)'), 'preview uses shared burst multiplier');

const monster = paths.monster;
const strike = monster.starter.find(c => c.id === 'm_strike');
const dice = monster.pool.find(c => c.id === 'm_dice');
const luckyBreak = monster.pool.find(c => c.id === 'm_lucky_break');
const smallCalamity = monster.pool.find(c => c.id === 'm_calamity');
const fateDebt = monster.pool.find(c => c.id === 'm_fate_debt');
const blackMoon = monster.pool.find(c => c.id === 'm_black_moon');
const burst = monster.pool.find(c => c.id === 'm_burst');
assert(strike.dmg === 5 && strike.jinx === 3, 'Monster starter strike is tuned to five damage and three Jinx');
assert(dice.cost === 0 && dice.dmg === 3 && dice.block === 4 && dice.draw === 1, 'free draw card has moderate attack and block');
assert(luckyBreak.cost === 0 && luckyBreak.block === 5 && luckyBreak.draw === 1, 'free defensive draw is tuned to five block');
assert(smallCalamity.dmg === 10, 'Small Calamity is tuned to ten base damage');
assert(fateDebt.dmg === 14, 'Fate Debt is tuned to fourteen base damage');
assert(blackMoon.dmg === 21 && blackMoon.jinx === 8, 'Black Moon is tuned to twenty-one base damage');
assert(burst.dmg === 12 && burst.jinxBurst && burst.desc.includes('每點額外造成 4 傷'), 'Jinx Burst clearly states four damage per remainder point');

// Save restoration must validate the selected rule against the saved path, not Seer only.
assert(src.includes('const savedPathwayRules = PATHWAYS[savedPathwayId]?.rules || PATHWAYS.seer.rules;'), 'load derives rule list from saved pathway');
assert(src.includes('savedPathwayRules.some(r => r.id === save.seerRuleId)'), 'load validates selected rule against saved pathway');
assert(src.includes('const SAVE_VERSION = 16.8;'), 'save version is advanced to 16.8');

// Check that docs and the entrypoint use the v16.6 change description.
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG_v16.3.md'), 'utf8');
assert(readme.includes('v16.6 三途徑構築平衡'), 'README contains v16.6 section');
assert(changelog.includes('v16.6｜三途徑構築平衡'), 'changelog contains v16.6 section');
console.log(JSON.stringify({
  status: 'PASS',
  pathways: ['seer', 'sailor', 'monster'].map(id => ({ id, starterEntries: paths[id].starter.length, rewardEntries: paths[id].pool.length, uniqueTemplates: new Set([...paths[id].starter, ...paths[id].pool].map(c => c.id)).size, rules: paths[id].rules.length })),
  monsterBalance: ['starter strike', '0-cost draw cards', 'Small Calamity', 'Fate Debt', 'Black Moon', 'Jinx Burst'],
  mechanics: ['3 Jinx -> 3 passive damage', 'remaining Jinx -> 4 damage per point when detonated'],
  saveRestore: 'pathway-specific roleplay rule validation'
}, null, 2));
