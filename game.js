const { useState, useMemo, useEffect } = React;
const SAVE_VERSION = 16.8;
const SAVE_KEY = "lotm_act3_save_v16_3";
const META_KEY = "lotm_meta_v16";
const BASE_SPIRIT = 3;
const HAND_SIZE = 5;
const MAX_RELICS = 5;
const JINX_TRIGGER_SIZE = 3;
const JINX_TRIGGER_DAMAGE = 3;
const JINX_BURST_MULTIPLIER = 4;
const JINX_SPENT_CAP = 12;
const MARKET_REMOVE_COST = 35;
const MIN_DECK_SIZE = 10;
const GLITCH_CHARS = ["̷", "̴", "▒", "▓", "※", "§", "‽"];
const RESONANCE_DEFS = {
    none: { id: "none", name: "未共鳴", desc: "尚未建立跨途徑宿命共鳴。" },
    seer: { id: "seer", name: "占卜家共鳴", desc: "每回合首次獲得護盾時額外 +3 盾。" },
    sailor: { id: "sailor", name: "水手共鳴", desc: "每回合首次攻擊附帶 +3 雷霆傷害。" },
    monster: { id: "monster", name: "怪物共鳴", desc: "每回合首次攻擊施加 3 厄運。" }
};
const META_UNLOCKS = [
    { id: "m_gold", name: "塔羅會啟動資金", cost: 3, desc: "新開局額外獲得 +20 金鎊。" },
    { id: "m_calm", name: "灰霧庇佑", cost: 4, desc: "新開局失控度降低 6%（最小 0%）。" },
    { id: "m_discount", name: "黑市門路", cost: 5, desc: "塔羅會與暗巷黑市購卡折價 20%。" },
    { id: "m_relic_high", name: "高階封印庫", cost: 6, desc: "新開局額外獲得 1 知識。" }
];
function readMeta() {
    try {
        const raw = localStorage.getItem(META_KEY);
        if (!raw)
            return { knowledge: 0, wins: 0, runs: 0, unlocks: [] };
        const d = JSON.parse(raw);
        return {
            knowledge: d.knowledge || 0,
            wins: d.wins || 0,
            runs: d.runs || 0,
            unlocks: Array.isArray(d.unlocks) ? d.unlocks : []
        };
    }
    catch (_e) {
        return { knowledge: 0, wins: 0, runs: 0, unlocks: [] };
    }
}
function canResumeGame() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw)
            return false;
        const save = JSON.parse(raw);
        return Number(save.version) >= 16.1 && Array.isArray(save.activeDeck) && save.activeDeck.length > 0;
    }
    catch (_e) {
        return false;
    }
}
const CARD_ARTS = {
    s_paper: "s_paper", s_divine: "s_divine", s_thread: "s_paper",
    w_bolt: "w_bolt", w_gale: "w_gale", w_tide: "w_tide",
    m_shift: "m_shift", m_wheel: "m_wheel", m_burst: "m_wheel",
    whisper_junk: "n_whisper"
};
function cardArtPath(card, pathwayId) {
    const keywordArt = pathwayId === "seer"
        ? (card.kw === "占卜" ? "s_divine" : "s_paper")
        : pathwayId === "sailor" ? (card.kw === "雷霆" ? "w_bolt" : "w_gale")
            : pathwayId === "monster" ? (card.kw === "厄運" ? "m_shift" : "m_wheel")
                : null;
    const art = CARD_ARTS[card.id] || keywordArt;
    return art ? `assets/cards/${art}.webp` : `assets/pathways/${pathwayId}.webp`;
}
function playGameSound(kind, enabled = true) {
    if (!enabled || typeof window === "undefined")
        return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor)
        return;
    try {
        const ctx = new AudioCtor();
        const patterns = {
            attack: [[150, 0.09, "sawtooth"], [85, 0.12, "triangle"]],
            guard: [[520, 0.08, "sine"], [760, 0.12, "sine"]],
            draw: [[420, 0.07, "triangle"], [620, 0.08, "triangle"]],
            turn: [[220, 0.08, "triangle"]],
            reward: [[440, 0.10, "sine"], [660, 0.12, "sine"], [880, 0.16, "sine"]],
            damage: [[110, 0.14, "sawtooth"]]
        };
        const notes = patterns[kind] || patterns.draw;
        notes.forEach((note, index) => {
            const [frequency, duration, type] = note;
            const start = ctx.currentTime + index * 0.075;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(frequency, start);
            gain.gain.setValueAtTime(0.0001, start);
            gain.gain.exponentialRampToValueAtTime(0.075, start + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(start);
            osc.stop(start + duration + 0.02);
        });
        window.setTimeout(() => ctx.close().catch(() => { }), 550);
    }
    catch (_e) { /* 音效失敗不影響遊戲流程 */ }
}
function nextSeed(seed) {
    const s = (seed >>> 0) || 20270116;
    return (Math.imul(s, 1664525) + 1013904223) >>> 0;
}
function seededShuffle(arr, seed) {
    const copy = [...arr];
    let s = (seed >>> 0) || 20270116;
    for (let i = copy.length - 1; i > 0; i--) {
        s = nextSeed(s);
        const j = Math.floor(((s >>> 16) / 65536) * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return { shuffled: copy, seed: s };
}
function buildDraftOffer(pool, seed, preferredKeyword) {
    const groups = new Map();
    pool.forEach(card => {
        const keyword = card.kw || "一般";
        if (!groups.has(keyword))
            groups.set(keyword, []);
        groups.get(keyword).push(card);
    });
    const keywords = [...groups.keys()];
    const orderedKeywords = [];
    if (preferredKeyword && groups.has(preferredKeyword))
        orderedKeywords.push(preferredKeyword);
    const remaining = keywords.filter(keyword => keyword !== preferredKeyword);
    const shuffledKeywords = seededShuffle(remaining, seed + 17).shuffled;
    orderedKeywords.push(...shuffledKeywords);
    const selected = [];
    orderedKeywords.forEach((keyword, index) => {
        if (selected.length >= 3)
            return;
        const group = seededShuffle(groups.get(keyword), seed + 101 + index * 37).shuffled;
        if (group.length)
            selected.push(group[0]);
    });
    if (selected.length < 3) {
        const selectedIds = new Set(selected.map(card => card.id));
        const remainingCards = seededShuffle(pool.filter(card => !selectedIds.has(card.id)), seed + 701).shuffled;
        selected.push(...remainingCards.slice(0, 3 - selected.length));
    }
    return selected.slice(0, 3);
}
function makeOwnedCard(card, prefix = "owned", existing = []) {
    const baseUid = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const used = new Set(existing.map(existingCard => existingCard.uid));
    let uid = baseUid;
    let suffix = 1;
    while (used.has(uid))
        uid = `${baseUid}_${suffix++}`;
    return { ...card, uid };
}
function getCardUpgradeBonus(card) {
    if (!card || card.isWhisper || card.upgraded)
        return null;
    const bonus = {};
    if ((card.dmg || 0) > 0)
        bonus.dmg = Math.max(2, Math.round(card.dmg * 0.12));
    if ((card.block || 0) > 0)
        bonus.block = Math.max(2, Math.round(card.block * 0.12));
    if ((card.jinx || 0) > 0)
        bonus.jinx = 2;
    if ((card.shiftMadness || 0) > 0)
        bonus.shiftMadness = 2;
    if ((card.furyGain || 0) > 0)
        bonus.furyGain = 1;
    if ((card.shatterRatio || 0) > 0)
        bonus.shatterRatio = Math.min(0.75, card.shatterRatio + 0.10) - card.shatterRatio;
    if (card.jinxBurst)
        bonus.jinxBurstMultiplier = 1;
    return Object.keys(bonus).length ? bonus : null;
}
function describeCardUpgrade(bonus) {
    if (!bonus)
        return "無可用精煉效果";
    const labels = [];
    if (bonus.dmg) labels.push(`傷害 +${bonus.dmg}`);
    if (bonus.block) labels.push(`護盾 +${bonus.block}`);
    if (bonus.jinx) labels.push(`厄運 +${bonus.jinx}`);
    if (bonus.shiftMadness) labels.push(`失控轉嫁上限 +${bonus.shiftMadness}%`);
    if (bonus.furyGain) labels.push(`怒意 +${bonus.furyGain}`);
    if (bonus.shatterRatio) labels.push(`破盾比例 +${Math.round(bonus.shatterRatio * 100)}%`);
    if (bonus.jinxBurstMultiplier) labels.push(`每點厄運引爆傷害 +${bonus.jinxBurstMultiplier}`);
    return labels.join("｜");
}
function upgradeCard(card) {
    const bonus = getCardUpgradeBonus(card);
    if (!bonus)
        return null;
    const upgraded = { ...card, upgraded: true, upgradeText: describeCardUpgrade(bonus) };
    ["dmg", "block", "jinx", "shiftMadness", "furyGain", "shatterRatio", "jinxBurstMultiplier"].forEach(key => {
        if (bonus[key])
            upgraded[key] = (Number(card[key]) || (key === "jinxBurstMultiplier" ? JINX_BURST_MULTIPLIER : 0)) + bonus[key];
    });
    return upgraded;
}

const _distortCache = new Map();
function distortText(text, madness) {
    if (madness < 65 || !text)
        return text;
    const bucket = madness >= 85 ? 85 : 65;
    const key = `${bucket}|${text}`;
    if (_distortCache.has(key))
        return _distortCache.get(key);
    const out = text.split("").map((ch, idx) => {
        if (ch === " " || ch === "，" || ch === "。")
            return ch;
        const frac = Math.abs(Math.sin(idx * 12.98 + bucket * 78.23) * 43758.5) % 1;
        return frac < (bucket >= 85 ? 0.25 : 0.12) ? GLITCH_CHARS[idx % GLITCH_CHARS.length] : ch;
    }).join("");
    if (_distortCache.size > 400)
        _distortCache.clear();
    _distortCache.set(key, out);
    return out;
}
const WHISPER_CARD = { id: "whisper_junk", name: "低語", cost: 1, dmg: 0, block: 0, isWhisper: true, desc: "失控產物：花費 1 靈性清除。" };
const RELIC_POOL = [
    { id: "r_blood_glove", name: "渴血的手套", effect: "攻擊倍率 ×1.5", sideEffect: "未出攻擊牌扣 3 生命", mode: "mult", mult: 1.5 },
    { id: "r_liar_watch", name: "說謊的懷錶", effect: "所有攻擊牌 +4 傷害", sideEffect: "失控度上升 +15%", mode: "add", addDmg: 4 },
    { id: "r_nameless_coin", name: "無名者的硬幣", effect: "戰鬥金鎊 +10", sideEffect: "每場開局失控 +3%", mode: "econ", bonusGold: 10 },
    { id: "r_bone_prism", name: "白骨稜鏡", effect: "每張防禦牌額外 +2 盾", sideEffect: "最大生命 -5", mode: "block", addBlock: 2 },
    { id: "r_ash_lantern", name: "灰燼提燈", effect: "所有攻擊牌 +2 傷害", sideEffect: "失控 ≥50 回合末扣 2 血", mode: "add", addDmg: 2 },
    { id: "r_silver_bell", name: "淨化銀鈴", effect: "戰鬥結束失控 -8%", sideEffect: "金鎊獲得 -3", mode: "calm" },
    { id: "r_rust_anchor", name: "鏽蝕船錨", effect: "回合末保留 25% 護盾", sideEffect: "抽牌上限 6 張", mode: "retain" },
    { id: "r_ink_quill", name: "真理羽筆", effect: "攻擊倍率 ×1.25", sideEffect: "起始生命上限 -4", mode: "mult", mult: 1.25 },
    { id: "r_amber_eye", name: "琥珀義眼", effect: "所有攻擊牌 +3 傷害", sideEffect: "每場結束失控 +2%", mode: "add", addDmg: 3 },
    { id: "r_broken_seal", name: "殘缺封印", effect: "攻擊倍率 ×1.2", sideEffect: "結束回合有護盾時失控 +1%", mode: "mult", mult: 1.2 }
];
const PROLOGUE_STEPS = [
    {
        title: "序章一・羅塞爾的筆記",
        desc: "泛黃筆記浮現三段難以解讀的記述。你會如何面對未知？",
        choices: [
            { label: "仔細研究筆記中反覆出現的符號（知識 +1、失控 +2）", knowledge: 1, madness: 2, affinity: { seer: 2 } },
            { label: "循著潮濕鹹味尋找海霧盡頭（金鎊 +10、失控 +4）", gold: 10, madness: 4, affinity: { sailor: 2 } },
            { label: "接受骰子落地前的未知（知識 +2、失控 +6%）", knowledge: 2, madness: 6, affinity: { monster: 2 } }
        ]
    },
    {
        title: "序章二・靈視試探",
        desc: "石台上出現三件散發微弱波動的封印物。你願意承受哪一種代價？",
        choices: [
            { label: "取走「渴血的手套」（攻擊 ×1.5｜失控 +8%）", relicId: "r_blood_glove", madness: 8, affinity: { monster: 2 } },
            { label: "取走「說謊的懷錶」（攻擊 +4｜取得時失控 +15%）", relicId: "r_liar_watch", madness: 0, affinity: { seer: 2 } },
            { label: "取走「淨化銀鈴」（戰後失控 -8%｜知識 +1）", relicId: "r_silver_bell", knowledge: 1, madness: 0, affinity: { sailor: 2 } }
        ]
    },
    {
        title: "序章三・灰霧之上",
        desc: "青銅長桌在灰霧中浮現。當命運要求你付出代價，你會如何回應？",
        choices: [
            { label: "謹慎銘記每一項知識（知識 +2、失控 -4%）", knowledge: 2, madness: -4, affinity: { seer: 2 } },
            { label: "大膽呼喚未知的回應（消化 +15、失控 +8%）", digestion: 15, madness: 8, affinity: { monster: 2 } },
            { label: "凝聚金鎊，為自己保留餘地（金鎊 +25）", gold: 25, madness: 0, affinity: { sailor: 2 } }
        ]
    }
];
const PATHWAY_PROFILES = {
    seer: {
        title: "占卜家途徑", role: "靈視・替身・絲線操縱",
        desc: "擅長預判局勢、運用占卜掌握節奏，並以紙人替身與秘偶絲線建立攻防連動。",
        affinityText: "你的回答較常傾向觀察、知識與謹慎推演。"
    },
    sailor: {
        title: "水手途徑", role: "雷霆・連擊・正面壓制",
        desc: "擅長以連續攻勢累積力量，透過雷霆與潮汐節奏壓制敵人，兼顧直接進攻與防守。",
        affinityText: "你的回答較常傾向行動、資源掌控與穩健應對。"
    },
    monster: {
        title: "怪物途徑", role: "厄運・風險・命運爆發",
        desc: "擅長累積厄運、改變局勢並將風險轉化為爆發傷害，越能掌握不確定性就越危險。",
        affinityText: "你的回答較常傾向直覺、未知與接受代價。"
    }
};

const EVENTS = [
    {
        id: "ev_diary", title: "羅塞爾的殘頁", desc: "夾層裡記載著某條途徑的扮演線索。",
        choices: [
            { label: "細讀並抄錄（知識 +2、失控 +6%）", apply: (s) => ({ ...s, knowledge: s.knowledge + 2, madness: Math.min(100, s.madness + 6) }) },
            { label: "調整心態扮演（消化 +25、金鎊 -8）", apply: (s) => ({ ...s, digestion: s.digestion + 25, gold: Math.max(0, s.gold - 8) }) },
            { label: "燒毀殘頁（失控 -10%）", apply: (s) => ({ ...s, madness: Math.max(0, s.madness - 10) }) }
        ]
    },
    {
        id: "ev_altar", title: "無名封印祭壇", desc: "石台上靜靜躺著一件散發微弱污染的封印物。",
        choices: [
            { label: "帶走封印物（隨機獲得 1 件、失控 +12%）", giveRelic: true, apply: (s) => ({ ...s, madness: Math.min(100, s.madness + 12) }) },
            { label: "觀察祭壇結構（知識 +1、消化 +12）", apply: (s) => ({ ...s, knowledge: s.knowledge + 1, digestion: s.digestion + 12 }) },
            { label: "迅速離去（生命 +8）", apply: (s) => ({ ...s, hp: Math.min(s.maxHp, s.hp + 8) }) }
        ]
    }
];
const PATHWAYS = {
    seer: {
        id: "seer", shortName: "占卜家", role: "控制・靈視與替身",
        actRule: "單場依照選定的扮演守則完成 2 次關鍵操作",
        rules: [
            { id: "seer_vision", name: "靈視先兆", keyword: "占卜", target: 2, desc: "單場打出至少 2 張占卜牌，獎勵消化度。" },
            { id: "seer_substitute", name: "紙人替身", keyword: "替身", target: 2, desc: "單場打出至少 2 張替身牌，獎勵消化度。" },
            { id: "seer_puppet", name: "秘偶操縱", keyword: "絲線", target: 2, desc: "單場打出至少 2 張絲線牌，獎勵消化度。" }
        ],
        seqNames: { 9: "占卜家", 8: "小丑", 7: "魔術師", 6: "無面人", 5: "秘偶大師", 4: "詭法師" },
        ascendCard: { id: "s_ascend", name: "詭秘替身", cost: 1, dmg: 12, block: 12, draw: 1, kw: "替身", desc: "晉升贈禮：12 傷、12 盾並抽 1 張。" },
        starter: [
            { id: "s_thread_bind", name: "絲線束縛", cost: 1, dmg: 7, block: 3, kw: "絲線", desc: "造成 7 傷害並獲得 3 盾。" },
            { id: "s_strike", name: "靈擺敲擊", cost: 1, dmg: 6, block: 0, kw: "占卜", desc: "造成 6 傷害。" },
            { id: "s_strike", name: "靈擺敲擊", cost: 1, dmg: 6, block: 0, kw: "占卜", desc: "造成 6 傷害。" },
            { id: "s_strike", name: "靈擺敲擊", cost: 1, dmg: 6, block: 0, kw: "占卜", desc: "造成 6 傷害。" },
            { id: "s_paper", name: "紙人替身", cost: 1, dmg: 0, block: 6, kw: "替身", desc: "獲得 6 護盾。" },
            { id: "s_paper", name: "紙人替身", cost: 1, dmg: 0, block: 6, kw: "替身", desc: "獲得 6 護盾。" },
            { id: "s_paper", name: "紙人替身", cost: 1, dmg: 0, block: 6, kw: "替身", desc: "獲得 6 護盾。" },
            { id: "s_paper", name: "紙人替身", cost: 1, dmg: 0, block: 6, kw: "替身", desc: "獲得 6 護盾。" },
            { id: "s_thread", name: "靈線牽引", cost: 2, dmg: 11, block: 5, kw: "絲線", desc: "11 傷害與 5 護盾。" },
            { id: "s_divine", name: "占卜預兆", cost: 0, dmg: 0, block: 3, draw: 1, kw: "占卜", desc: "3 護盾並抽 1 張。" }
        ],
        pool: [
            { id: "s_jump", name: "火焰跳躍", cost: 1, dmg: 9, block: 6, kw: "占卜", desc: "9 傷與 6 盾。" },
            { id: "s_puppet", name: "秘偶戲法", cost: 2, dmg: 16, block: 8, kw: "絲線", desc: "16 傷與 8 盾。" },
            { id: "s_miracle", name: "奇蹟改寫", cost: 1, dmg: 7, block: 10, draw: 1, kw: "替身", desc: "10 盾、7 傷並抽 1 張。" },
            { id: "s_glimpse", name: "靈性窺視", cost: 0, dmg: 0, block: 3, draw: 1, kw: "占卜", desc: "獲得 3 盾並抽 1 張。" },
            { id: "s_paper_doll", name: "紙人列陣", cost: 1, dmg: 0, block: 10, kw: "替身", desc: "獲得 10 盾。" },
            { id: "s_mirror_step", name: "鏡面側移", cost: 1, dmg: 5, block: 7, kw: "替身", desc: "造成 5 傷害並獲得 7 盾。" },
            { id: "s_thread_bind", name: "絲線束縛", cost: 1, dmg: 7, block: 3, kw: "絲線", desc: "造成 7 傷害並獲得 3 盾。" },
            { id: "s_spirit_chain", name: "靈界鎖鏈", cost: 2, dmg: 18, block: 0, kw: "絲線", desc: "造成 18 傷害。" },
            { id: "s_fate_sight", name: "命運預讀", cost: 1, dmg: 6, block: 2, draw: 1, kw: "占卜", desc: "造成 6 傷害、獲得 2 盾並抽 1 張。" },
            { id: "s_flame_spear", name: "火焰之矛", cost: 1, dmg: 13, block: 0, kw: "占卜", desc: "造成 13 傷害。" },
            { id: "s_puppet_mark", name: "秘偶標記", cost: 1, dmg: 6, block: 5, kw: "絲線", desc: "造成 6 傷害並獲得 5 盾。" },
            { id: "s_oracle", name: "神諭降臨", cost: 2, dmg: 7, block: 9, draw: 1, kw: "占卜", desc: "造成 7 傷害、獲得 9 盾並抽 1 張。" },
            { id: "s_mirror_break", name: "鏡像破碎", cost: 2, dmg: 21, block: 0, kw: "替身", desc: "造成 21 傷害。" },
            { id: "s_soul_husk", name: "靈魂空殼", cost: 1, dmg: 0, block: 13, kw: "替身", desc: "獲得 13 盾。" },
            { id: "s_spirit_flame", name: "靈性火花", cost: 1, dmg: 8, block: 4, draw: 1, kw: "占卜", desc: "造成 8 傷害、獲得 4 盾並抽 1 張。" },
            { id: "s_thread_pierce", name: "絲線穿刺", cost: 1, dmg: 11, block: 0, kw: "絲線", desc: "造成 11 傷害。" },
            { id: "s_paper_storm", name: "紙人風暴", cost: 2, dmg: 0, block: 17, kw: "替身", desc: "獲得 17 盾。" },
            { id: "s_prophecy", name: "預言回聲", cost: 1, dmg: 5, block: 4, draw: 2, kw: "占卜", desc: "造成 5 傷害、獲得 4 盾並抽 2 張。" },
            { id: "s_marionette", name: "提線木偶", cost: 2, dmg: 15, block: 5, kw: "絲線", desc: "造成 15 傷害並獲得 5 盾。" },
            { id: "s_shadow_doll", name: "影之替身", cost: 1, dmg: 4, block: 9, kw: "替身", desc: "造成 4 傷害並獲得 9 盾。" },
            { id: "s_fog_step", name: "灰霧步伐", cost: 0, dmg: 0, block: 2, draw: 1, kw: "替身", desc: "獲得 2 盾並抽 1 張。" },
            { id: "s_fate_rewrite", name: "命運改寫", cost: 2, dmg: 12, block: 12, draw: 1, kw: "占卜", desc: "造成 12 傷害、獲得 12 盾並抽 1 張。" },
            { id: "s_fools_crown", name: "愚者冠冕", cost: 3, dmg: 27, block: 0, kw: "占卜", desc: "造成 27 傷害。" },
            { id: "s_divine_sight", name: "靈視全開", cost: 1, dmg: 0, block: 5, draw: 2, kw: "占卜", desc: "獲得 5 盾並抽 2 張。" },
            { id: "s_thread_puppet", name: "絲線秘偶", cost: 2, dmg: 13, block: 8, kw: "絲線", desc: "造成 13 傷害並獲得 8 盾。" },
            { id: "s_paper_rebirth", name: "紙人重生", cost: 2, dmg: 0, block: 15, draw: 1, kw: "替身", desc: "獲得 15 盾並抽 1 張。" }
        ]
    },
    sailor: {
        id: "sailor", shortName: "水手", role: "進攻・怒意連擊",
        actRule: "依選定守則完成指定操作",
        rules: [
            { id: "sailor_storm", name: "風暴連擊", keyword: "風暴", target: 2, desc: "單場打出至少 2 張風暴牌，獲得消化度。" },
            { id: "sailor_thunder", name: "雷霆制裁", keyword: "雷霆", target: 2, desc: "單場打出至少 2 張雷霆牌，獲得消化度。" },
            { id: "sailor_rage", name: "怒意奔流", keyword: "狂暴", target: 2, desc: "單場打出至少 2 張狂暴牌，獲得消化度。" }
        ],
        seqNames: { 9: "水手", 8: "暴怒之民", 7: "航海家", 6: "風眷者", 5: "海洋歌者", 4: "災難主祭" },
        ascendCard: { id: "w_ascend", name: "災難雷暴", cost: 2, dmg: 22, block: 6, furyGain: 2, kw: "雷霆", desc: "晉升贈禮：22 傷、6 盾與 +2 怒意。" },
        starter: [
            { id: "w_arc", name: "弧光斬", cost: 1, dmg: 12, block: 0, kw: "雷霆", desc: "造成 12 傷害。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 10, kw: "狂暴", desc: "10 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 10, kw: "狂暴", desc: "10 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 10, kw: "狂暴", desc: "10 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 10, kw: "狂暴", desc: "10 護盾。" },
            { id: "w_bolt", name: "怒濤雷霆", cost: 2, dmg: 14, block: 0, furyGain: 1, kw: "雷霆", desc: "14 傷害，+1 怒意。" },
            { id: "w_gale", name: "狂瀾重擊", cost: 1, dmg: 8, block: 4, furyGain: 1, kw: "風暴", desc: "8 傷、4 盾與 +1 怒意。" }
        ],
        pool: [
            { id: "w_roar", name: "暴風咆哮", cost: 1, dmg: 10, block: 3, furyGain: 1, kw: "風暴", desc: "10 傷、3 盾與 +1 怒意。" },
            { id: "w_thunder", name: "狂雷天降", cost: 2, dmg: 20, block: 0, furyGain: 2, kw: "雷霆", desc: "20 傷與 +2 怒意。" },
            { id: "w_shatter", name: "破浪巨錨", cost: 2, dmg: 13, block: 8, shatterRatio: 0.4, kw: "雷霆", desc: "13 傷、8 盾並破 40% 敵盾。" },
            { id: "w_squall", name: "驟雨連拳", cost: 1, dmg: 8, block: 0, furyGain: 2, kw: "風暴", desc: "8 傷害，獲得 2 怒意。" },
            { id: "w_breaker", name: "碎浪斬", cost: 1, dmg: 11, block: 2, kw: "風暴", desc: "造成 11 傷害並獲得 2 護盾。" },
            { id: "w_thunderclap", name: "雷鳴震懾", cost: 2, dmg: 16, block: 4, furyGain: 1, kw: "雷霆", desc: "16 傷害、4 護盾與 1 怒意。" },
            { id: "w_tidewall", name: "潮牆", cost: 1, dmg: 0, block: 12, kw: "狂暴", desc: "獲得 12 護盾。" },
            { id: "w_surge", name: "海嘯突進", cost: 2, dmg: 18, block: 0, furyGain: 2, kw: "風暴", desc: "18 傷害並獲得 2 怒意。" },
            { id: "w_static", name: "靜電纏身", cost: 0, dmg: 4, block: 3, draw: 1, kw: "雷霆", desc: "4 傷害、3 護盾並抽 1 張。" },
            { id: "w_anchor", name: "沉錨防線", cost: 2, dmg: 0, block: 18, kw: "狂暴", desc: "獲得 18 護盾。" },
            { id: "w_crosswind", name: "交錯風刃", cost: 1, dmg: 9, block: 5, kw: "風暴", desc: "9 傷害並獲得 5 護盾。" },
            { id: "w_chainlight", name: "連鎖閃電", cost: 2, dmg: 19, block: 0, furyGain: 1, kw: "雷霆", desc: "19 傷害並獲得 1 怒意。" },
            { id: "w_backwash", name: "回潮卸力", cost: 1, dmg: 5, block: 9, kw: "狂暴", desc: "5 傷害並獲得 9 護盾。" },
            { id: "w_tempest", name: "風暴眼", cost: 3, dmg: 27, block: 5, kw: "風暴", desc: "27 傷害並獲得 5 護盾。" },
            { id: "w_surgeguard", name: "浪湧護體", cost: 0, dmg: 0, block: 5, draw: 1, kw: "狂暴", desc: "獲得 5 護盾並抽 1 張。" },
            { id: "w_arc", name: "弧光斬", cost: 1, dmg: 12, block: 0, kw: "雷霆", desc: "造成 12 傷害。" },
            { id: "w_whitecap", name: "白沫奔流", cost: 1, dmg: 7, block: 7, kw: "風暴", desc: "7 傷害並獲得 7 護盾。" },
            { id: "w_deepcurrent", name: "深海暗流", cost: 2, dmg: 14, block: 10, kw: "狂暴", desc: "14 傷害並獲得 10 護盾。" },
            { id: "w_overload", name: "雷能過載", cost: 1, dmg: 15, block: 0, furyGain: 2, kw: "雷霆", desc: "15 傷害並獲得 2 怒意。" },
            { id: "w_spray", name: "鹽霧屏障", cost: 1, dmg: 0, block: 9, draw: 1, kw: "狂暴", desc: "獲得 9 護盾並抽 1 張。" },
            { id: "w_torrent", name: "奔流重擊", cost: 2, dmg: 21, block: 3, kw: "風暴", desc: "21 傷害並獲得 3 護盾。" },
            { id: "w_thunderhead", name: "雷雲壓境", cost: 2, dmg: 17, block: 7, kw: "雷霆", desc: "17 傷害並獲得 7 護盾。" },
            { id: "w_seawall", name: "海堤壁壘", cost: 2, dmg: 0, block: 21, kw: "狂暴", desc: "獲得 21 護盾。" },
            { id: "w_galehook", name: "風鉤斷浪", cost: 1, dmg: 10, block: 4, kw: "風暴", desc: "10 傷害並獲得 4 護盾。" },
            { id: "w_stormcall", name: "召雷號角", cost: 0, dmg: 6, block: 0, draw: 1, kw: "雷霆", desc: "6 傷害並抽 1 張。" },
            { id: "w_redline", name: "怒意紅線", cost: 1, dmg: 8, block: 8, furyGain: 1, kw: "狂暴", desc: "8 傷害、8 護盾與 1 怒意。" },
        ]
    },
    monster: {
        id: "monster", shortName: "怪物", role: "運氣・厄運轉嫁",
        actRule: "依選定守則完成指定操作",
        rules: [
            { id: "monster_fate", name: "命運戲弄", keyword: "命運", target: 2, desc: "單場打出至少 2 張命運牌，獲得消化度。" },
            { id: "monster_jinx", name: "厄運纏身", keyword: "厄運", target: 2, desc: "單場打出至少 2 張厄運牌，獲得消化度。" },
            { id: "monster_misfortune", name: "災厄預兆", keyword: "災厄", target: 2, desc: "單場打出至少 2 張災厄牌，獲得消化度。" }
        ],
        seqNames: { 9: "怪物", 8: "機器", 7: "幸運兒", 6: "災禍教士", 5: "贏家", 4: "厄運法師" },
        ascendCard: { id: "m_ascend", name: "命運逆轉", cost: 1, dmg: 14, block: 10, jinx: 8, kw: "命運", desc: "晉升贈禮：14 傷、10 盾與 8 厄運。" },
        starter: [
            { id: "m_bad_omen", name: "不祥預兆", cost: 1, dmg: 5, block: 3, jinx: 4, kw: "災厄", desc: "5 傷、3 盾並施加 4 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 5, block: 0, jinx: 3, kw: "命運", desc: "5 傷並施加 3 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 5, block: 0, jinx: 3, kw: "命運", desc: "5 傷並施加 3 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 5, block: 0, jinx: 3, kw: "命運", desc: "5 傷並施加 3 厄運。" },
            { id: "m_bad_omen", name: "不祥預兆", cost: 1, dmg: 5, block: 3, jinx: 4, kw: "災厄", desc: "5 傷、3 盾並施加 4 厄運。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_shift", name: "厄運轉嫁", cost: 1, dmg: 3, block: 5, jinx: 6, shiftMadness: 6, kw: "厄運", desc: "轉嫁 6% 失控為厄運與 5 盾。" },
            { id: "m_wheel", name: "命運撥輪", cost: 2, dmg: 10, block: 6, jinx: 5, draw: 1, kw: "命運", desc: "10 傷、6 盾、5 厄運並抽 1 張。" }
        ],
        pool: [
            { id: "m_luck", name: "橫財眷顧", cost: 1, dmg: 8, block: 5, jinx: 6, kw: "命運", desc: "8 傷、5 盾與 6 厄運。" },
            { id: "m_burst", name: "厄運引爆", cost: 2, dmg: 12, jinxBurst: true, kw: "厄運", desc: "12 傷；引爆剩餘厄運，每點額外造成 4 傷。再加本場已自動消耗的厄運，每點 1 傷（上限 12）。" },
            { id: "m_dice", name: "雙骰試煉", cost: 0, dmg: 3, block: 4, draw: 1, kw: "命運", desc: "3 傷、4 盾並抽 1 張。" },
            { id: "m_bad_omen", name: "不祥預兆", cost: 1, dmg: 5, block: 3, jinx: 4, kw: "災厄", desc: "5 傷、3 盾並施加 4 厄運。" },
            { id: "m_loaded_die", name: "灌鉛骰子", cost: 1, dmg: 11, block: 0, jinx: 2, kw: "命運", desc: "11 傷害並施加 2 厄運。" },
            { id: "m_black_cat", name: "黑貓掠影", cost: 0, dmg: 3, block: 5, jinx: 2, kw: "厄運", desc: "3 傷、5 盾與 2 厄運。" },
            { id: "m_cursed_coin", name: "詛咒銅幣", cost: 1, dmg: 7, block: 4, jinx: 5, kw: "命運", desc: "7 傷、4 盾並施加 5 厄運。" },
            { id: "m_fate_thread", name: "命運細線", cost: 1, dmg: 6, block: 7, kw: "命運", desc: "6 傷害並獲得 7 護盾。" },
            { id: "m_ill_star", name: "災星臨門", cost: 2, dmg: 14, block: 0, jinx: 7, kw: "災厄", desc: "14 傷害並施加 7 厄運。" },
            { id: "m_turning", name: "轉運時刻", cost: 1, dmg: 4, block: 8, draw: 1, kw: "命運", desc: "4 傷、8 盾並抽 1 張。" },
            { id: "m_omens", name: "厄兆低語", cost: 1, dmg: 0, block: 10, jinx: 4, kw: "災厄", desc: "10 護盾並施加 4 厄運。" },
            { id: "m_rigged", name: "命運作弊", cost: 2, dmg: 16, block: 4, jinx: 4, kw: "命運", desc: "16 傷、4 盾與 4 厄運。" },
            { id: "m_unlucky", name: "厄運纏身", cost: 1, dmg: 8, block: 5, jinx: 3, kw: "厄運", desc: "8 傷、5 盾與 3 厄運。" },
            { id: "m_fallout", name: "災厄回響", cost: 2, dmg: 12, block: 8, jinx: 5, kw: "災厄", desc: "12 傷、8 盾與 5 厄運。" },
            { id: "m_lucky_break", name: "僥倖脫身", cost: 0, dmg: 0, block: 5, draw: 1, kw: "命運", desc: "獲得 5 護盾並抽 1 張。" },
            { id: "m_black_moon", name: "黑月將至", cost: 3, dmg: 21, block: 0, jinx: 8, kw: "災厄", desc: "21 傷害並施加 8 厄運。" },
            { id: "m_fork", name: "命運岔路", cost: 1, dmg: 9, block: 6, kw: "命運", desc: "9 傷害並獲得 6 護盾。" },
            { id: "m_bad_luck", name: "厄運轉輪", cost: 2, dmg: 10, block: 5, jinx: 8, kw: "厄運", desc: "10 傷、5 盾與 8 厄運。" },
            { id: "m_calamity", name: "小型災變", cost: 1, dmg: 10, block: 0, jinx: 3, kw: "災厄", desc: "10 傷害並施加 3 厄運。" },
            { id: "m_second_chance", name: "第二次機會", cost: 1, dmg: 3, block: 10, draw: 1, kw: "命運", desc: "3 傷、10 盾並抽 1 張。" },
            { id: "m_fate_debt", name: "命運負債", cost: 2, dmg: 14, block: 0, jinx: 6, kw: "厄運", desc: "14 傷害並施加 6 厄運。" },
            { id: "m_crow_call", name: "烏鴉報喪", cost: 1, dmg: 7, block: 5, jinx: 4, kw: "災厄", desc: "7 傷、5 盾與 4 厄運。" },
            { id: "m_coin_flip", name: "硬幣兩面", cost: 0, dmg: 6, block: 2, jinx: 2, kw: "命運", desc: "6 傷、2 盾與 2 厄運。" },
            { id: "m_black_thread", name: "黑線纏足", cost: 1, dmg: 4, block: 8, jinx: 5, kw: "厄運", desc: "4 傷、8 盾與 5 厄運。" },
            { id: "m_falling_star", name: "墜落星辰", cost: 2, dmg: 20, block: 0, jinx: 4, kw: "災厄", desc: "20 傷害並施加 4 厄運。" },
            { id: "m_wheelhouse", name: "輪盤庇護", cost: 1, dmg: 0, block: 13, kw: "命運", desc: "獲得 13 護盾。" },
        ]
    }
};
const ACT_BOSS_POOLS = {
    1: [{ id: "b1_gate", title: "霧港守門人", curseShield: 12, hp: 105, gold: 45, digest: 45, mechanic: "封港壁壘：在霧氣侵蝕後建立 12 點護盾，接著施展重斬。", intents: [{ type: "attack", dmg: 13, label: "門衛揮擊" }, { type: "curse", dmg: 9, madness: 8, label: "霧氣侵蝕" }, { type: "guard", block: 12, label: "封港壁壘" }, { type: "heavy", dmg: 20, label: "封港重斬" }] }],
    2: [{ id: "b2_bishop", title: "暗影主教", openShield: 16, hp: 175, gold: 60, digest: 55, mechanic: "黑曜聖盾：開場先築起 16 點護盾，再以詛咒與重擊交替施壓。", intents: [{ type: "guard", block: 16, label: "黑曜聖盾" }, { type: "curse", dmg: 14, madness: 10, label: "異端宣告" }, { type: "heavy", dmg: 28, label: "永夜降臨" }] }],
    3: [{ id: "b3_door", title: "神棄之門", curseShield: 26, hp: 270, gold: 85, digest: 75, mechanic: "神性屏障：每輪在門扉侵蝕後建立 26 點護盾，之後施展終焉重擊。", intents: [{ type: "curse", dmg: 20, madness: 14, label: "門扉侵蝕" }, { type: "guard", block: 26, label: "神性屏障" }, { type: "heavy", dmg: 36, label: "神棄之怒" }] }]
};
function buildActMap(act) {
    const boss = (ACT_BOSS_POOLS[act] || ACT_BOSS_POOLS[1])[0];
    const scale = act === 1 ? 1 : act === 2 ? 1.55 : 2.15;
    const mkCombat = (id, title, isElite = false) => ({
        id, title, type: isElite ? "elite" : "combat",
        hp: Math.round((isElite ? 66 : 42) * scale),
        gold: Math.round((isElite ? 30 : 18) * (act === 1 ? 1 : 1.25)),
        digest: isElite ? 32 : 20,
        intents: isElite
            ? [{ type: "attack", dmg: Math.round(12 * scale), label: "壓制突襲" }, { type: "heavy", dmg: Math.round(17 * scale), label: "破防重擊" }]
            : [{ type: "attack", dmg: Math.round(8 * scale), label: "侵蝕攻擊" }, { type: "curse", dmg: Math.round(6 * scale), madness: 6, label: "低語干擾" }]
    });
    return {
        bossTitle: boss.title, bossIntents: boss.intents, bossMechanic: boss.mechanic, openShield: boss.openShield, curseShield: boss.curseShield,
        floors: [
            { floor: 1, nodes: [mkCombat(`a${act}_f1_a`, "霧港暗哨"), mkCombat(`a${act}_f1_b`, "舊街游靈")] },
            { floor: 2, nodes: [{ id: `a${act}_f2_ev`, title: "靈界奇遇", type: "event" }, mkCombat(`a${act}_f2_c`, "瘋狂信徒")] },
            { floor: 3, nodes: [{ id: `a${act}_f3_mk`, title: "暗巷黑市", type: "market" }, { id: `a${act}_f3_ev`, title: "灰霧低語", type: "event" }] },
            { floor: 4, nodes: [mkCombat(`a${act}_f4_el`, "封印守衛", true), { id: `a${act}_f4_sc`, title: "灰霧庇護所", type: "sanctuary" }] },
            { floor: 5, nodes: [{ ...boss, id: `a${act}_f5_boss`, type: "boss" }] }
        ]
    };
}
function App() {
    const [meta, setMeta] = useState(() => readMeta());
    const [prologueIdx, setPrologueIdx] = useState(0);
    const [prologueDraft, setPrologueDraft] = useState({ relicId: "r_blood_glove", gold: 50, knowledge: 0, madness: 10, digestion: 0, affinity: { seer: 0, sailor: 0, monster: 0 } });
    const [prologuePathwaySelection, setProloguePathwaySelection] = useState(false);
    const [inGame, setInGame] = useState(false);
    const [hasSave, setHasSave] = useState(() => canResumeGame());
    const [soundEnabled, setSoundEnabled] = useState(true);
    const [pathwayId, setPathwayId] = useState("seer");
    const [resonanceId, setResonanceId] = useState("none");
    const [seerRuleId, setSeerRuleId] = useState("seer_vision");
    const [promotionsThisAct, setPromotionsThisAct] = useState(0);
    const [seq, setSeq] = useState(9);
    const [hp, setHp] = useState(80);
    const [maxHp, setMaxHp] = useState(80);
    const [gold, setGold] = useState(50);
    const [digestion, setDigestion] = useState(0);
    const [knowledge, setKnowledge] = useState(0);
    const [madness, setMadness] = useState(10);
    const [mutation, setMutation] = useState(0);
    const [actedCount, setActedCount] = useState(0);
    const [intelRevealed, setIntelRevealed] = useState(false);
    const [rngSeed, setRngSeed] = useState(20270116);
    const [relics, setRelics] = useState([]);
    const [vaultRelics, setVaultRelics] = useState([]);
    const [activeDeck, setActiveDeck] = useState([]);
    const [activeAct, setActiveAct] = useState(1);
    const [currentFloor, setCurrentFloor] = useState(1);
    const [clearedIds, setClearedIds] = useState([]);
    const [actMap, setActMap] = useState(() => buildActMap(1));
    const [combat, setCombat] = useState(null);
    const [eventModal, setEventModal] = useState(null);
    const [market, setMarket] = useState(null);
    const [sanctuaryOpen, setSanctuaryOpen] = useState(null);
    const [tarotOpen, setTarotOpen] = useState(false);
    const [draftChoices, setDraftChoices] = useState(null);
    const [showDeck, setShowDeck] = useState(false);
    const [victory, setVictory] = useState(false);
    const [gameOver, setGameOver] = useState(false);
    const [logs, setLogs] = useState(["[系統] v16.8 啟動：卡牌精煉、首領機制與牌組精簡服務。"]);
    const [openRelicId, setOpenRelicId] = useState(null);
    const activeSeerRule = (PATHWAYS[pathwayId]?.rules || PATHWAYS.seer.rules).find(r => r.id === seerRuleId) || (PATHWAYS[pathwayId]?.rules || PATHWAYS.seer.rules)[0];
    const currentBossNodeId = actMap.floors.find(f => f.floor === 5)?.nodes.find(n => n.type === "boss")?.id;
    const bossDefeated = Boolean(currentBossNodeId && clearedIds.includes(currentBossNodeId));
    const addLog = (tag, msg) => setLogs(prev => [`[${tag}] ${msg}`, ...prev].slice(0, 50));
    const loadGame = () => {
        try {
            const raw = localStorage.getItem(SAVE_KEY);
            if (!raw)
                throw new Error("找不到存檔");
            const save = JSON.parse(raw);
            if (Number(save.version) < 16.1 || !Array.isArray(save.activeDeck) || !save.activeDeck.length)
                throw new Error("存檔版本不相容或牌組資料不完整");
            const act = Math.max(1, Math.min(3, Number(save.activeAct) || 1));
            const savedPathwayId = PATHWAYS[save.pathwayId] ? save.pathwayId : "seer";
            const savedPathwayRules = PATHWAYS[savedPathwayId]?.rules || PATHWAYS.seer.rules;
            setPathwayId(savedPathwayId);
            setResonanceId(RESONANCE_DEFS[save.resonanceId] ? save.resonanceId : "none");
            setSeerRuleId(savedPathwayRules.some(r => r.id === save.seerRuleId) ? save.seerRuleId : savedPathwayRules[0].id);
            setPromotionsThisAct(Math.max(0, Number(save.promotionsThisAct) || 0));
            setSeq(Math.max(4, Math.min(9, Number(save.seq) || 9)));
            setHp(Number(save.hp) || 1);
            setMaxHp(Math.max(1, Number(save.maxHp) || 80));
            setGold(Number(save.gold) || 0);
            setDigestion(Number(save.digestion) || 0);
            setKnowledge(Number(save.knowledge) || 0);
            setMadness(Math.max(0, Math.min(100, Number(save.madness) || 0)));
            setMutation(Number(save.mutation) || 0);
            setActedCount(Number(save.actedCount) || 0);
            setIntelRevealed(Boolean(save.intelRevealed));
            setRngSeed(Number(save.rngSeed) || 20270116);
            setRelics(Array.isArray(save.relics) ? save.relics : []);
            setVaultRelics(Array.isArray(save.vaultRelics) ? save.vaultRelics : []);
            const usedDeckUids = new Set();
            const restoredDeck = save.activeDeck.map((card, index) => {
                const baseUid = String(card.uid || card.id || "card");
                let uid = baseUid;
                if (usedDeckUids.has(uid))
                    uid = `${baseUid}_restored_${index}`;
                while (usedDeckUids.has(uid))
                    uid += "_";
                usedDeckUids.add(uid);
                return { ...card, uid };
            });
            setActiveDeck(restoredDeck);
            setActiveAct(act);
            setCurrentFloor(Math.max(1, Math.min(5, Number(save.currentFloor) || 1)));
            setClearedIds(Array.isArray(save.clearedIds) ? save.clearedIds : []);
            setActMap(buildActMap(act));
            setCombat(save.combat || null);
            const savedEvent = save.eventModal;
            setEventModal(savedEvent ? (() => { const base = EVENTS.find(e => e.id === savedEvent.id); return base ? { ...base, nodeId: savedEvent.nodeId } : null; })() : null);
            setMarket(save.market || null);
            setSanctuaryOpen(save.sanctuaryOpen || null);
            setTarotOpen(Boolean(save.tarotOpen));
            setDraftChoices(Array.isArray(save.draftChoices) ? save.draftChoices : null);
            setVictory(Boolean(save.victory));
            setGameOver(Boolean(save.gameOver));
            setSoundEnabled(save.soundEnabled !== false);
            setLogs(Array.isArray(save.logs) ? [`[存檔] 已還原至${save.combat ? `「${save.combat.title}」第 ${save.combat.turn} 回合` : `第 ${act} 幕・第 ${save.currentFloor || 1} 層`}。`, ...save.logs].slice(0, 50) : ["[存檔] 冒險已還原。"]);
            setInGame(true);
        }
        catch (err) {
            console.error(err);
            setHasSave(false);
            try {
                localStorage.removeItem(SAVE_KEY);
            }
            catch (_e) { }
            window.alert(`無法讀取存檔：${err.message || "資料格式錯誤"}。請開始新輪迴。`);
        }
    };
    const updateMeta = (updater) => {
        setMeta(prev => {
            const next = updater(prev);
            try {
                localStorage.setItem(META_KEY, JSON.stringify(next));
            }
            catch (_e) { }
            return next;
        });
    };
    const buyMetaUnlock = (u) => {
        if (meta.unlocks.includes(u.id) || meta.knowledge < u.cost)
            return;
        updateMeta(prev => ({ ...prev, knowledge: prev.knowledge - u.cost, unlocks: [...prev.unlocks, u.id] }));
    };
    useEffect(() => {
        document.body.classList.remove("act-1", "act-2", "act-3", "madness-mid", "madness-high", "madness-100");
        document.body.classList.add(`act-${activeAct}`);
        if (madness >= 100)
            document.body.classList.add("madness-100");
        else if (madness >= 65)
            document.body.classList.add("madness-high");
        else if (madness >= 35)
            document.body.classList.add("madness-mid");
    }, [activeAct, madness]);
    useEffect(() => {
        if (!inGame)
            return;
        try {
            const eventSave = eventModal ? { id: eventModal.id, nodeId: eventModal.nodeId } : null;
            localStorage.setItem(SAVE_KEY, JSON.stringify({
                version: SAVE_VERSION, pathwayId, resonanceId, seerRuleId, promotionsThisAct,
                seq, hp, maxHp, gold, digestion, knowledge, madness, mutation, actedCount, intelRevealed,
                rngSeed, relics, vaultRelics, activeDeck, activeAct, currentFloor, clearedIds,
                combat, eventModal: eventSave, market, sanctuaryOpen, tarotOpen, draftChoices,
                victory, gameOver, soundEnabled, logs
            }));
            setHasSave(true);
        }
        catch (err) {
            console.warn("自動存檔失敗", err);
        }
    }, [inGame, pathwayId, resonanceId, seerRuleId, promotionsThisAct, seq, hp, maxHp, gold, digestion, knowledge, madness, mutation, actedCount, intelRevealed, rngSeed, relics, vaultRelics, activeDeck, activeAct, currentFloor, clearedIds, combat, eventModal, market, sanctuaryOpen, tarotOpen, draftChoices, victory, gameOver, soundEnabled, logs]);
    const discountMult = meta.unlocks.includes("m_discount") ? 0.8 : 1;
    const applyRelicPickupCost = (relic) => {
        if (!relic)
            return;
        if (relic.id === "r_liar_watch")
            setMadness(m => Math.min(100, m + 15));
        if (relic.id === "r_bone_prism") {
            setMaxHp(m => Math.max(1, m - 5));
            setHp(h => Math.max(1, h - 5));
        }
        if (relic.id === "r_ink_quill") {
            setMaxHp(m => Math.max(1, m - 4));
            setHp(h => Math.max(1, h - 4));
        }
    };
    const choosePrologue = (choice) => {
        const nextAffinity = { ...(prologueDraft.affinity || { seer: 0, sailor: 0, monster: 0 }) };
        Object.keys(nextAffinity).forEach(id => {
            nextAffinity[id] += Number((choice.affinity || {})[id] || 0);
        });
        const nextDraft = {
            relicId: choice.relicId || prologueDraft.relicId,
            gold: prologueDraft.gold + (choice.gold || 0),
            knowledge: prologueDraft.knowledge + (choice.knowledge || 0),
            madness: Math.max(0, prologueDraft.madness + (choice.madness || 0)),
            digestion: prologueDraft.digestion + (choice.digestion || 0),
            affinity: nextAffinity
        };
        setPrologueDraft(nextDraft);
        if (prologueIdx < PROLOGUE_STEPS.length - 1) {
            setPrologueIdx(i => i + 1);
            return;
        }
        // Complete every question first. Only then reveal the three eligible pathways.
        setProloguePathwaySelection(true);
    };
    const startAdventure = (selectedPathwayId) => {
        const nextDraft = prologueDraft;
        const p = PATHWAYS[selectedPathwayId];
        if (!p)
            return;
        const seed = ((Date.now() ^ 0x9e3779b9) >>> 0) || 20270116;
        const relic = RELIC_POOL.find(r => r.id === nextDraft.relicId) || RELIC_POOL[0];
        const hpPenalty = relic.id === "r_bone_prism" ? 5 : relic.id === "r_ink_quill" ? 4 : 0;
        const startMaxHp = 80 - hpPenalty;
        const relicMadnessCost = relic.id === "r_liar_watch" ? 15 : 0;
        setPathwayId(selectedPathwayId);
        setProloguePathwaySelection(false);
        setResonanceId("none");
        setSeerRuleId("seer_vision");
        setSeq(9);
        setHp(startMaxHp);
        setMaxHp(startMaxHp);
        setGold(nextDraft.gold + (meta.unlocks.includes("m_gold") ? 20 : 0));
        setKnowledge(nextDraft.knowledge + (meta.unlocks.includes("m_relic_high") ? 1 : 0));
        setMadness(Math.min(100, Math.max(0, nextDraft.madness - (meta.unlocks.includes("m_calm") ? 6 : 0)) + relicMadnessCost));
        setDigestion(nextDraft.digestion);
        setMutation(0);
        setActedCount(0);
        setIntelRevealed(false);
        setPromotionsThisAct(0);
        setRngSeed(seed);
        setRelics([relic]);
        setVaultRelics([]);
        setActiveDeck(p.starter.map((c, i) => ({ ...c, uid: `init_${p.id}_${i}` })));
        setActiveAct(1);
        setCurrentFloor(1);
        setClearedIds([]);
        setActMap(buildActMap(1));
        setCombat(null);
        setEventModal(null);
        setMarket(null);
        setSanctuaryOpen(null);
        setDraftChoices(null);
        setTarotOpen(false);
        setVictory(false);
        setGameOver(false);
        setInGame(true);
        updateMeta(prev => ({ ...prev, runs: prev.runs + 1 }));
        addLog("序章", `成為序列 9・${p.seqNames[9]}，攜帶封印物「${relic.name}」。`);
        addLog("占卜", `三題回答完成，依契合度選擇了「${p.shortName}」途徑。`);
    };
    const swapRelic = (idx, dir) => {
        const target = idx + dir;
        if (target < 0 || target >= relics.length)
            return;
        setRelics(prev => { const copy = [...prev]; [copy[idx], copy[target]] = [copy[target], copy[idx]]; return copy; });
    };
    const storeRelicToVault = (idx) => {
        const r = relics[idx];
        if (!r)
            return;
        setRelics(prev => prev.filter((_, i) => i !== idx));
        setVaultRelics(prev => [...prev, r]);
    };
    const takeRelicFromVault = (idx) => {
        if (relics.length >= MAX_RELICS)
            return;
        const r = vaultRelics[idx];
        if (!r)
            return;
        setVaultRelics(prev => prev.filter((_, i) => i !== idx));
        setRelics(prev => [...prev, r]);
    };
    const gainRandomRelic = (seed) => {
        const owned = new Set([...relics, ...vaultRelics].map(r => r.id));
        const avail = RELIC_POOL.filter(r => !owned.has(r.id));
        if (!avail.length)
            return;
        const picked = avail[seed % avail.length];
        if (relics.length < MAX_RELICS)
            setRelics(prev => [...prev, picked]);
        else
            setVaultRelics(prev => [...prev, picked]);
        applyRelicPickupCost(picked);
        addLog("封印物", `獲得「${picked.name}」（${picked.effect}；代價：${picked.sideEffect}）。`);
    };
    const drawCards = (drawPile, discard, count, seed) => {
        let dPile = [...drawPile];
        let disc = [...discard];
        let s = seed;
        const drawn = [];
        for (let i = 0; i < count; i++) {
            if (!dPile.length) {
                if (!disc.length)
                    break;
                const res = seededShuffle(disc, s + i * 19);
                dPile = res.shuffled;
                s = res.seed;
                disc = [];
            }
            drawn.push(dPile.shift());
        }
        return { drawn, drawPile: dPile, discard: disc, seed: s };
    };
    const calcDamageByRelics = (baseDmg, cState) => {
        if (!baseDmg)
            return 0;
        let dmg = baseDmg + mutation * 2 + (seq <= 6 ? 2 : 0);
        if (pathwayId === "sailor" && cState.fury > 0)
            dmg += Math.min(6, cState.fury * 2);
        if (resonanceId === "sailor" && !cState.resUsedTurn)
            dmg += 3;
        if (madness >= 65)
            dmg += 2;
        relics.forEach(r => {
            if (r.mode === "add")
                dmg += r.addDmg || 0;
            if (r.mode === "mult")
                dmg = Math.round(dmg * (r.mult || 1));
        });
        return dmg;
    };
    const estimateCardImpact = (card, cState) => {
        if (card.isWhisper)
            return { hpDamage: 0, enemyShieldDamage: 0, playerBlock: 0, jinxAdded: 0, jinxTriggered: 0, madnessShift: 0, burstBonus: 0 };
        const jinxFromCard = (card.jinx || 0) + (resonanceId === "monster" && card.dmg && !cState.resUsedTurn ? 3 : 0);
        let nextJinx = (cState.jinx || 0) + jinxFromCard;
        const madnessShift = card.shiftMadness && madness > 0 ? Math.min(madness, card.shiftMadness) : 0;
        nextJinx += madnessShift;
        let jinxTriggered = 0;
        let passiveJinxDamage = 0;
        if (!card.jinxBurst && nextJinx >= JINX_TRIGGER_SIZE) {
            jinxTriggered = Math.floor(nextJinx / JINX_TRIGGER_SIZE);
            passiveJinxDamage = jinxTriggered * JINX_TRIGGER_DAMAGE;
        }
        const burstBonus = !cState.isMadnessTrial && card.jinxBurst ? (cState.jinx || 0) * (card.jinxBurstMultiplier || JINX_BURST_MULTIPLIER) + Math.min(JINX_SPENT_CAP, cState.jinxSpent || 0) : 0;
        const totalDamage = calcDamageByRelics(card.dmg || 0, cState) + passiveJinxDamage + burstBonus;
        let enemyShieldAfterShatter = cState.enemyBlock || 0;
        if (card.shatterRatio && enemyShieldAfterShatter > 0)
            enemyShieldAfterShatter = Math.max(0, enemyShieldAfterShatter - Math.floor(enemyShieldAfterShatter * card.shatterRatio));
        const absorbed = Math.min(enemyShieldAfterShatter, totalDamage);
        const hpDamage = cState.isMadnessTrial ? 0 : Math.max(0, totalDamage - absorbed);
        const enemyShieldDamage = (cState.enemyBlock || 0) - (enemyShieldAfterShatter - absorbed);
        let playerBlock = card.block || 0;
        if (playerBlock > 0 && relics.some(r => r.mode === "block"))
            playerBlock += 2;
        if (playerBlock > 0 && resonanceId === "seer" && !cState.resUsedTurn)
            playerBlock += 3;
        return { hpDamage, enemyShieldDamage, playerBlock, jinxAdded: jinxFromCard + madnessShift, jinxTriggered, madnessShift, burstBonus };
    };
    const acquireCard = (card, source = "reward") => {
        setActiveDeck(prev => [...prev, makeOwnedCard(card, source, prev)]);
        addLog("構築", `收錄「${card.name}」${card.kw ? `（${card.kw}）` : ""}。`);
    };
    const removeMarketCard = (index) => {
        if (!market || market.removalUsed || gold < MARKET_REMOVE_COST || activeDeck.length <= MIN_DECK_SIZE)
            return;
        const removed = activeDeck[index];
        if (!removed)
            return;
        setGold(value => value - MARKET_REMOVE_COST);
        setActiveDeck(prev => prev.filter((_, cardIndex) => cardIndex !== index));
        setMarket(prev => ({ ...prev, mode: "shop", removalUsed: true }));
        addLog("黑市", `支付 ${MARKET_REMOVE_COST} 金鎊，將「${removed.name}」移出牌組。`);
    };
    const upgradeSanctuaryCard = (index) => {
        if (!sanctuaryOpen)
            return;
        const nodeId = typeof sanctuaryOpen === "string" ? sanctuaryOpen : sanctuaryOpen.nodeId;
        const card = activeDeck[index];
        const upgraded = upgradeCard(card);
        if (!upgraded)
            return;
        setActiveDeck(prev => prev.map((item, cardIndex) => cardIndex === index ? upgraded : item));
        addLog("灰霧庇護所", `精煉「${card.name}」：${upgraded.upgradeText}。`);
        advanceFloor(nodeId);
        setSanctuaryOpen(null);
    };
    const currentHandSize = () => relics.some(r => r.id === "r_rust_anchor") ? 6 : HAND_SIZE;
    const enterNode = (node) => {
        if (combat || eventModal || market || sanctuaryOpen || draftChoices || tarotOpen || gameOver)
            return;
        if (node.type === "event") {
            setEventModal({ ...EVENTS[(rngSeed + currentFloor) % EVENTS.length], nodeId: node.id });
            return;
        }
        if (node.type === "market") {
            const { shuffled } = seededShuffle(PATHWAYS[pathwayId].pool, rngSeed + currentFloor * 17);
            setMarket({ nodeId: node.id, mode: "shop", removalUsed: false, items: shuffled.slice(0, 3).map((c, i) => ({ ...c, uid: `shop_${Date.now()}_${i}_${c.id}`, price: Math.round((24 + i * 6) * discountMult) })) });
            return;
        }
        if (node.type === "sanctuary") {
            setSanctuaryOpen({ nodeId: node.id, mode: "choose" });
            return;
        }
        const deckForCombat = [...activeDeck];
        if (madness >= 35)
            deckForCombat.push({ ...WHISPER_CARD, uid: `whisp_${Date.now()}` });
        const { shuffled, seed: s1 } = seededShuffle(deckForCombat, rngSeed + currentFloor * 97);
        setRngSeed(s1);
        if (relics.some(r => r.id === "r_nameless_coin"))
            setMadness(m => Math.min(100, m + 3));
        const openingEnemyBlock = node.openShield || 0;
        if (openingEnemyBlock > 0)
            addLog("首領機制", `${node.title} 觸發開場機制「黑曜聖盾」，獲得 ${openingEnemyBlock} 點護盾。`);
        setCombat({
            nodeId: node.id, title: node.title, type: node.type, bossMechanic: node.mechanic || null, curseShield: node.curseShield || 0, isMadnessTrial: false, enraged: false,
            intents: node.intents, turn: 1, spirit: BASE_SPIRIT, block: 0,
            enemyHp: node.hp, enemyMaxHp: node.hp, enemyBlock: openingEnemyBlock,
            jinx: 0, jinxApplied: 0, fury: 0, guardPlays: 0, attacksThisTurn: 0, actedRule: false, resUsedTurn: false,
            rewardGold: node.gold, rewardDigest: node.digest, ruleProgress: 0,
            hand: shuffled.slice(0, currentHandSize()), drawPile: shuffled.slice(currentHandSize()), discard: []
        });
    };
    const startMadnessTrial = (resume = null) => {
        const deckForCombat = [...activeDeck, { ...WHISPER_CARD, uid: "w_t1" }, { ...WHISPER_CARD, uid: "w_t2" }];
        const { shuffled, seed: s1 } = seededShuffle(deckForCombat, rngSeed + 777);
        setRngSeed(s1);
        setCombat({
            nodeId: "madness_trial", title: "失控的自己（撐過 3 回合）", type: "boss", isMadnessTrial: true, enraged: false, resume,
            intents: [{ type: "attack", dmg: 10, label: "畸變撕裂" }, { type: "attack", dmg: 13, label: "理智崩解" }, { type: "heavy", dmg: 15, label: "終焉低語" }],
            turn: 1, spirit: BASE_SPIRIT, block: 0, enemyHp: 999, enemyMaxHp: 999, enemyBlock: 0,
            jinx: 0, jinxApplied: 0, fury: 0, guardPlays: 0, attacksThisTurn: 0, actedRule: false, resUsedTurn: false,
            rewardGold: 0, rewardDigest: 0,
            hand: shuffled.slice(0, currentHandSize()), drawPile: shuffled.slice(currentHandSize()), discard: []
        });
        addLog("失控戰", "失控度達 100%，撐過 3 回合即可獲得永久變異。");
    };
    const advanceFloor = (nodeId) => {
        const bossNodeId = actMap.floors.find(f => f.floor === 5)?.nodes.find(n => n.type === "boss")?.id;
        const isBossVictory = Boolean(bossNodeId && nodeId === bossNodeId);
        const nextClearedIds = clearedIds.includes(nodeId) ? clearedIds : [...clearedIds, nodeId];
        setClearedIds(nextClearedIds);
        if (currentFloor >= 5) {
            if (!isBossVictory && !nextClearedIds.includes(bossNodeId)) {
                addLog("首領", "尚未擊敗本幕首領，無法進入下一幕。請完成首領戰。 ");
                return;
            }
            updateMeta(prev => ({
                ...prev,
                knowledge: prev.knowledge + 3 + (activeAct >= 3 ? 4 : 0),
                wins: prev.wins + (activeAct >= 3 ? 1 : 0)
            }));
            if (activeAct >= 3) {
                setVictory(true);
                return;
            }
            setTarotOpen(true);
        }
        else
            setCurrentFloor(f => f + 1);
    };
    const playCard = (card) => {
        if (!combat || combat.spirit < card.cost)
            return;
        if (card.isWhisper) {
            setCombat({ ...combat, spirit: combat.spirit - card.cost, hand: combat.hand.filter(c => c.uid !== card.uid) });
            return;
        }
        const jinxFromCard = (card.jinx || 0) + (resonanceId === "monster" && card.dmg && !combat.resUsedTurn ? 3 : 0);
        let totalJinxApplied = (combat.jinxApplied || 0) + jinxFromCard;
        let nextJinx = combat.jinx + jinxFromCard;
        if (card.shiftMadness && madness > 0) {
            const moved = Math.min(madness, card.shiftMadness);
            setMadness(m => Math.max(0, m - moved));
            nextJinx += moved;
            totalJinxApplied += moved;
        }
        let passiveJinxDamage = 0;
        let jinxTriggers = 0;
        if (!card.jinxBurst && nextJinx >= JINX_TRIGGER_SIZE) {
            jinxTriggers = Math.floor(nextJinx / JINX_TRIGGER_SIZE);
            passiveJinxDamage = jinxTriggers * JINX_TRIGGER_DAMAGE;
            nextJinx -= jinxTriggers * JINX_TRIGGER_SIZE;
            addLog("厄運", `${jinxTriggers * JINX_TRIGGER_SIZE} 點厄運聚合，造成 ${passiveJinxDamage} 點額外傷害。`);
        }
        let dmg = calcDamageByRelics(card.dmg || 0, combat);
        if (card.jinxBurst && !combat.isMadnessTrial)
            dmg += Math.min(JINX_SPENT_CAP, combat.jinxSpent || 0);
        if (card.jinxBurst && combat.jinx > 0)
            dmg += combat.jinx * (card.jinxBurstMultiplier || JINX_BURST_MULTIPLIER);
        dmg += passiveJinxDamage;
        let enemyBlock = combat.enemyBlock || 0;
        if (card.shatterRatio && enemyBlock > 0)
            enemyBlock = Math.max(0, enemyBlock - Math.floor(enemyBlock * card.shatterRatio));
        const absorbed = Math.min(enemyBlock, dmg);
        const nextEnemyHp = combat.isMadnessTrial ? combat.enemyHp : Math.max(0, combat.enemyHp - Math.max(0, dmg - absorbed));
        enemyBlock -= absorbed;
        let blockGain = card.block || 0;
        if (blockGain > 0 && relics.some(r => r.mode === "block"))
            blockGain += 2;
        if (blockGain > 0 && resonanceId === "seer" && !combat.resUsedTurn)
            blockGain += 3;
        const nextBlock = combat.block + blockGain;
        const nextFury = pathwayId === "sailor" && card.dmg ? combat.fury + (card.furyGain || 1) : combat.fury;
        const nextGuardPlays = combat.guardPlays + (blockGain > 0 ? 1 : 0);
        const nextAttacks = combat.attacksThisTurn + (card.dmg ? 1 : 0);
        let actedRule = combat.actedRule;
        const nextRuleProgress = (combat.ruleProgress || 0) + (card.kw === activeSeerRule.keyword ? 1 : 0);
        if (nextRuleProgress >= activeSeerRule.target)
            actedRule = true;
        const enraged = !combat.isMadnessTrial && combat.type === "boss" && nextEnemyHp > 0 && nextEnemyHp <= combat.enemyMaxHp * 0.5;
        if (enraged && !combat.enraged)
            addLog("首領狂暴", `${combat.title} 生命低於 50%，進入狂暴階段！`);
        const handAfter = combat.hand.filter(c => c.uid !== card.uid);
        const drawRes = drawCards(combat.drawPile, [...combat.discard, card], card.draw || 0, rngSeed + combat.turn * 11);
        setRngSeed(drawRes.seed);
        if (!combat.isMadnessTrial && nextEnemyHp <= 0) {
            const bonusGold = relics.some(r => r.mode === "econ") ? 10 : 0;
            const silverBellTax = relics.some(r => r.id === "r_silver_bell") ? 3 : 0;
            setGold(g => g + Math.max(0, combat.rewardGold + bonusGold - silverBellTax));
            if (relics.some(r => r.id === "r_amber_eye"))
                setMadness(m => Math.min(100, m + 2));
            if (actedRule) {
                setDigestion(d => d + combat.rewardDigest);
                setActedCount(c => c + 1);
                addLog("扮演", `達成守則，消化度 +${combat.rewardDigest}。`);
            }
            if (relics.some(r => r.mode === "calm"))
                setMadness(m => Math.max(0, m - 8));
            const offer = buildDraftOffer(PATHWAYS[pathwayId].pool, rngSeed + combat.turn * 37, activeSeerRule.keyword);
            setDraftChoices(offer.map((c, i) => ({ ...c, uid: `offer_${c.id}_${i}` })));
            playGameSound("reward", soundEnabled);
            advanceFloor(combat.nodeId);
            setCombat(null);
            return;
        }
        setCombat({
            ...combat, spirit: combat.spirit - card.cost, enemyHp: nextEnemyHp, enemyBlock, enraged,
            block: nextBlock, jinx: card.jinxBurst ? 0 : nextJinx, jinxApplied: totalJinxApplied, jinxSpent: card.jinxBurst ? 0 : Math.min(JINX_SPENT_CAP, (combat.jinxSpent || 0) + (passiveJinxDamage ? jinxTriggers * JINX_TRIGGER_SIZE : 0)), fury: nextFury,
            guardPlays: nextGuardPlays, attacksThisTurn: nextAttacks, actedRule, ruleProgress: nextRuleProgress,
            resUsedTurn: combat.resUsedTurn || Boolean(resonanceId === "seer" ? blockGain > 0 : card.dmg),            hand: [...handAfter, ...drawRes.drawn], drawPile: drawRes.drawPile, discard: drawRes.discard
        });
        playGameSound(card.dmg ? "attack" : "guard", soundEnabled);
    };
    const endTurn = () => {
        if (!combat)
            return;
        const intent = combat.intents[(combat.turn - 1) % combat.intents.length];
        const rageMult = combat.enraged ? 1.25 : 1;
        let block = combat.block;
        let nextHp = hp;
        let enemyBlock = combat.enemyBlock || 0;
        if (relics.some(r => r.id === "r_blood_glove") && combat.attacksThisTurn === 0) {
            nextHp = Math.max(0, nextHp - 3);
            addLog("封印物", "渴血的手套：本回合未攻擊，失去 3 生命。");
        }
        if (relics.some(r => r.id === "r_ash_lantern") && madness >= 50) {
            nextHp = Math.max(0, nextHp - 2);
            addLog("封印物", "灰燼提燈：失控達 50%，燃燒 2 點生命。");
        }
        if (intent.type === "guard" && intent.block > 0) {
            enemyBlock += intent.block;
            addLog("敵方", `「${intent.label}」建立 ${intent.block} 點護盾，敵方護盾累積至 ${enemyBlock}。`);
        }
        if (combat.type === "boss" && combat.bossMechanic && intent.type === "curse") {
            const extraShield = combat.curseShield || 0;
            if (extraShield > 0) {
                enemyBlock += extraShield;
                addLog("首領機制", `${combat.title} 在侵蝕後啟動屏障，額外獲得 ${extraShield} 點護盾（累積 ${enemyBlock}）。`);
            }
        }
        if (intent.dmg) {
            const rawDmg = Math.round(intent.dmg * rageMult);
            const absorbed = Math.min(block, rawDmg);
            nextHp -= Math.max(0, rawDmg - absorbed);
            block -= absorbed;
            addLog("敵方", `「${intent.label}」造成 ${rawDmg} 傷（格擋 ${absorbed}）。`);
        }
        const brokenSealCost = relics.some(r => r.id === "r_broken_seal") && block > 0 ? 1 : 0;
        if (brokenSealCost)
            addLog("封印物", "殘缺封印：回合結束仍持有護盾，失控 +1%。");
        const nextMad = madness + (intent.madness || 0) + brokenSealCost;
        if (nextHp <= 0) {
            setHp(0);
            setGameOver(true);
            setCombat(null);
            playGameSound("damage", soundEnabled);
            updateMeta(prev => ({ ...prev, knowledge: prev.knowledge + Math.max(1, Math.floor(knowledge / 2)) }));
            return;
        }
        setHp(nextHp);
        if (nextHp < hp)
            playGameSound("damage", soundEnabled);
        if (combat.isMadnessTrial) {
            if (combat.turn >= 3) {
                if (mutation < 1) {
                    setMutation(1);
                    addLog("失控戰", "存活！永久變異 +1，失控回落至 60%。");
                }
                else {
                    setMaxHp(value => Math.max(1, value - 8));
                    setHp(Math.max(1, Math.min(nextHp, maxHp - 8)));
                    addLog("失控戰", "勉強存活：最大生命 -8，失控回落至 60%。");
                }
                setMadness(60);
                setCombat(combat.resume || null);
                playGameSound("reward", soundEnabled);
                return;
            }
        }
        else if (nextMad >= 100) {
            setMadness(100);
            const next = drawCards(combat.drawPile, [...combat.discard, ...combat.hand], currentHandSize(), rngSeed + combat.turn * 53);
            startMadnessTrial({ ...combat, turn: combat.turn + 1, spirit: BASE_SPIRIT, block: 0, enemyBlock, fury: 0, guardPlays: 0, attacksThisTurn: 0, resUsedTurn: false, hand: next.drawn, drawPile: next.drawPile, discard: next.discard });
            return;
        }
        else
            setMadness(Math.min(100, nextMad));
        const guardBonus = combat.guardPlays >= 2 ? 2 : 0;
        if (guardBonus > 0)
            addLog("守勢連動", `本回合打出 ${combat.guardPlays} 次防禦牌，額外保留 ${guardBonus} 點護盾。`);
        const retained = (relics.some(r => r.mode === "retain") ? Math.round(block * 0.25) : 0) + guardBonus;
        const drawRes = drawCards(combat.drawPile, [...combat.discard, ...combat.hand], currentHandSize(), rngSeed + combat.turn * 53);
        setRngSeed(drawRes.seed);
        setCombat({ ...combat, turn: combat.turn + 1, spirit: BASE_SPIRIT, block: retained, enemyBlock, fury: 0, guardPlays: 0, attacksThisTurn: 0, resUsedTurn: false, hand: drawRes.drawn, drawPile: drawRes.drawPile, discard: drawRes.discard });
        playGameSound("turn", soundEnabled);
    };
    const beginNewPrologue = () => {
        setInGame(false);
        setPrologueIdx(0);
        setPrologueDraft({ relicId: "r_blood_glove", gold: 50, knowledge: 0, madness: 10, digestion: 0, affinity: { seer: 0, sailor: 0, monster: 0 } });
        setProloguePathwaySelection(false);
    };
    const promoteSeq = () => {
        if (seq <= 4 || digestion < 40 || promotionsThisAct >= 2)
            return false;
        const nextSeq = seq - 1;
        const p = PATHWAYS[pathwayId];
        setDigestion(d => d - 40);
        setSeq(nextSeq);
        setMaxHp(mh => mh + 14);
        setHp(h => h + 14);
        setPromotionsThisAct(n => n + 1);
        setActiveDeck(prev => [...prev, { ...p.ascendCard, uid: `asc_${nextSeq}_${Date.now()}` }]);
        addLog("晉升", `成功晉升至序列 ${nextSeq}・${p.seqNames[nextSeq]}，並獲得「${p.ascendCard.name}」！`);
        return true;
    };
    if (!inGame) {
        const step = PROLOGUE_STEPS[prologueIdx];
        const rankedPathways = Object.keys(PATHWAYS)
            .map(id => ({ id, score: Number((prologueDraft.affinity || {})[id] || 0), profile: PATHWAY_PROFILES[id] }))
            .sort((a, b) => b.score - a.score || ["seer", "sailor", "monster"].indexOf(a.id) - ["seer", "sailor", "monster"].indexOf(b.id));
        const topAffinityScore = rankedPathways[0] ? rankedPathways[0].score : 0;
        const topAffinityTie = rankedPathways.filter(path => path.score === topAffinityScore).length > 1;
        if (prologuePathwaySelection) {
            return (React.createElement("div", { className: "app" },
                React.createElement("div", { className: "panel gold", style: { marginBottom: 14 } },
                    React.createElement("div", { className: "row" },
                        React.createElement("div", null,
                            React.createElement("h1", { style: { margin: "0 0 4px", color: "var(--brass-bright)" } }, "灰霧之上 v16.8｜占卜結果"),
                            React.createElement("p", { style: { margin: 0, color: "var(--muted)", fontSize: 13 } }, "三題占卜已完成。命運的回音已整理出三條與你回答最相應的途徑。")),
                        React.createElement("span", { className: "tag gold" }, "占卜完成・可選途徑 3"))),
                React.createElement("div", { className: "panel fog", style: { marginBottom: 14 } },
                    React.createElement("h2", { style: { margin: "0 0 6px", color: "var(--brass-bright)" } }, "命運回應：選擇你的途徑"),
                    React.createElement("p", { style: { color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.6 } }, "以下途徑依照三題回答的契合度排序。最上方是與你的回答最相應的方向，但最後的選擇權仍在你手中。每條途徑都能正常遊玩，並有各自的卡牌與戰鬥機制。"),
                    React.createElement("div", { className: "pathway-choice-grid" }, rankedPathways.map((path, index) => React.createElement("button", {
                        key: path.id,
                        className: `pathway-choice-card ${path.score === topAffinityScore ? "recommended" : ""}`,
                        onClick: () => startAdventure(path.id)
                    },
                        React.createElement("div", { className: "pathway-choice-head" },
                            React.createElement("img", { className: "pathway-choice-art", src: `assets/pathways/${path.id}.webp`, alt: `${path.profile.title}插畫` }),
                            React.createElement("div", { style: { minWidth: 0, flex: 1 } },
                                React.createElement("div", { className: "row", style: { justifyContent: "space-between", alignItems: "center", marginBottom: 4 } },
                                    React.createElement("strong", { style: { color: "var(--brass-bright)", fontSize: 17 } }, path.profile.title),
                                    React.createElement("span", { className: `tag ${path.score === topAffinityScore ? "gold" : ""}` }, path.score === topAffinityScore ? (topAffinityTie ? "並列最契合" : "最契合") : `第 ${index + 1} 順位`)),
                                React.createElement("span", { style: { color: "var(--muted)", fontSize: 12 } }, path.profile.role))),
                        React.createElement("p", { style: { margin: "2px 0 0", fontSize: 13, lineHeight: 1.6, color: "var(--text)" } }, path.profile.desc),
                        React.createElement("p", { style: { margin: "0", fontSize: 12, lineHeight: 1.5, color: "var(--muted)" } }, path.profile.affinityText),
                        React.createElement("span", { className: "btn primary", style: { marginTop: 2, pointerEvents: "none" } }, `選擇${path.profile.title}`)
                    ))),
                    React.createElement("div", { className: "row", style: { marginTop: 14, justifyContent: "space-between" } },
                        React.createElement("span", { style: { color: "var(--muted)", fontSize: 11 } }, "目前版本已實作占卜家、水手與怪物三條可遊玩途徑；其他途徑將在後續內容更新中開放。"),
                        React.createElement("button", { className: "btn fog", onClick: () => { setProloguePathwaySelection(false); setPrologueIdx(0); setPrologueDraft({ relicId: "r_blood_glove", gold: 50, knowledge: 0, madness: 10, digestion: 0, affinity: { seer: 0, sailor: 0, monster: 0 } }); } }, "重新占卜")))));
        }
        return (React.createElement("div", { className: "app" },
            React.createElement("div", { className: "panel gold", style: { marginBottom: 14 } },
                React.createElement("div", { className: "row" },
                    React.createElement("div", null,
                        React.createElement("h1", { style: { margin: "0 0 4px", color: "var(--brass-bright)" } }, "灰霧之上 v16.8｜占卜流程"),
                        React.createElement("p", { style: { margin: 0, color: "var(--muted)", fontSize: 13 } }, "三題占卜後篩選途徑；目前三條途徑皆有獨立卡牌與扮演守則。")),
                    React.createElement("div", { className: "game-tools" },
                        React.createElement("span", { className: "tag gold" },
                            "\u8F2A\u8FF4\u77E5\u8B58\uFF1A",
                            meta.knowledge,
                            "\uFF5C\u901A\u95DC\uFF1A",
                            meta.wins),
                        hasSave && React.createElement("button", { className: "btn ok", onClick: loadGame }, "\u7E7C\u7E8C\u4E0A\u6B21\u5192\u96AA")))),
            React.createElement("div", { className: "panel fog", style: { marginBottom: 14 } },
                React.createElement("div", { className: "step-dots" }, PROLOGUE_STEPS.map((_, i) => React.createElement("div", { key: i, className: `step-dot ${i < prologueIdx ? "done" : i === prologueIdx ? "active" : ""}` }))),
                React.createElement("h2", { style: { margin: "0 0 6px", color: "var(--brass-bright)" } }, step.title),
                React.createElement("p", { style: { color: "var(--muted)", margin: "0 0 12px" } }, step.desc),
                React.createElement("div", { className: "grid-3" }, step.choices.map((ch, idx) => React.createElement("button", { key: idx, className: "btn primary", style: { padding: 12, textAlign: "left" }, onClick: () => choosePrologue(ch) }, ch.label)))),
            React.createElement("div", { className: "panel" },
                React.createElement("strong", { style: { display: "block", marginBottom: 8 } }, "\u8F2A\u8FF4\u77E5\u8B58\u89E3\u9396"),
                React.createElement("div", { className: "grid-2" }, META_UNLOCKS.map(u => {
                    const unlocked = meta.unlocks.includes(u.id);
                    return (React.createElement("div", { key: u.id, className: "relic-slot", style: { maxWidth: "none" } },
                        React.createElement("div", { className: "relic-title" },
                            React.createElement("span", null, u.name),
                            React.createElement("span", { className: "tag gold" }, unlocked ? "已解鎖" : `${u.cost} 知識`)),
                        React.createElement("div", { style: { color: "var(--muted)", fontSize: 12 } }, u.desc),
                        !unlocked && React.createElement("button", { className: "btn sm primary", style: { marginTop: 6, width: "fit-content" }, disabled: meta.knowledge < u.cost, onClick: () => buyMetaUnlock(u) }, "\u89E3\u9396")));
                })))));
    }
    const p = PATHWAYS[pathwayId];
    const res = RESONANCE_DEFS[resonanceId] || RESONANCE_DEFS.none;
    const sanctuaryNodeId = sanctuaryOpen ? (typeof sanctuaryOpen === "string" ? sanctuaryOpen : sanctuaryOpen.nodeId) : null;
    const sanctuaryMode = sanctuaryOpen && typeof sanctuaryOpen === "object" ? (sanctuaryOpen.mode || "choose") : "choose";
    const curIntent = combat ? combat.intents[(combat.turn - 1) % combat.intents.length] : null;
    const intentHidden = Boolean(combat && madness >= 65 && combat.turn % 2 === 0);
    const intentRawDamage = combat && curIntent && curIntent.dmg ? Math.round(curIntent.dmg * (combat.enraged ? 1.25 : 1)) : 0;
    const intentBlockedDamage = combat ? Math.min(combat.block || 0, intentRawDamage) : 0;
    const intentHealthLoss = Math.max(0, intentRawDamage - intentBlockedDamage);
    const madStage = madness >= 100 ? "100% 失控戰" : madness >= 65 ? "65–99% 扭曲爆發" : madness >= 35 ? "35–64% 低語干擾" : "0–34% 平穩";
    return (React.createElement("div", { className: "app" },
        victory && React.createElement("div", { className: "panel gold", style: { marginBottom: 14, textAlign: "center" } },
            React.createElement("h2", { style: { color: "var(--brass-bright)", margin: "0 0 6px" } }, "\u4E09\u5E55\u901A\u95DC\u30FB\u8F2A\u8FF4\u77E5\u8B58 +4\uFF01"),
            React.createElement("button", { className: "btn primary", onClick: beginNewPrologue }, "\u8FD4\u56DE\u7070\u9727\u958B\u555F\u65B0\u8F2A\u8FF4")),
        gameOver && React.createElement("div", { className: "panel danger-box", style: { marginBottom: 14, textAlign: "center" } },
            React.createElement("h2", { style: { color: "#ff9aa8", margin: "0 0 8px" } }, "\u9748\u6027\u6F70\u6563"),
            React.createElement("button", { className: "btn primary", onClick: beginNewPrologue }, "\u8FD4\u56DE\u5E8F\u7AE0")),
        React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("div", { className: "row", style: { justifyContent: "flex-start", flexWrap: "nowrap" } },
                    React.createElement("img", { className: "pathway-art", src: `assets/pathways/${pathwayId}.webp`, alt: `${p.shortName}途徑插畫` }),
                    React.createElement("div", null,
                        React.createElement("strong", null,
                            p.shortName,
                            "\uFF5C\u5E8F\u5217 ",
                            seq,
                            "\u30FB",
                            p.seqNames[seq]),
                        " ",
                        React.createElement("span", { className: "tag purple" }, res.name),
                        React.createElement("div", { style: { fontSize: 12, color: "var(--muted)" } },
                            "\u91D1\u938A ",
                            gold,
                            "\uFF5C\u6D88\u5316 ",
                            digestion,
                            "\uFF5C\u77E5\u8B58 ",
                            knowledge,
                            "\uFF5C\u8B8A\u7570 +",
                            mutation,
                            "\uFF5C\u9996\u9818\uFF1A",
                            actMap.bossTitle))),
                React.createElement("div", { className: "row" },
                    React.createElement("div", { className: "spirit-pips" }, [0, 1, 2].map(i => React.createElement("span", { key: i, className: `pip ${i < (combat ? combat.spirit : BASE_SPIRIT) ? "" : "empty"}` }))),
                    React.createElement("button", { className: "btn fog", disabled: !!combat, onClick: () => setTarotOpen(true) }, "\u53EC\u96C6\u5854\u7F85\u6703"),
                    React.createElement("button", { className: "btn", onClick: () => setShowDeck(true) },
                        "\u724C\u7D44 (",
                        activeDeck.length,
                        ")"),
                    React.createElement("button", { className: "btn", onClick: () => setSoundEnabled(v => !v) }, soundEnabled ? "音效：開" : "音效：關"),
                    React.createElement("span", { className: "tag ok" }, "\u81EA\u52D5\u5B58\u6A94"),
                    React.createElement("button", { className: "btn danger", onClick: beginNewPrologue }, "\u65B0\u8F2A\u8FF4"))),
            React.createElement("div", { className: "bars-grid" },
                React.createElement("div", { className: "bar-card" },
                    React.createElement("div", { className: "bar-label" },
                        React.createElement("span", null, "\u751F\u547D"),
                        React.createElement("strong", null,
                            hp,
                            " / ",
                            maxHp)),
                    React.createElement("div", { className: "bar-track" },
                        React.createElement("div", { className: "bar-fill hp", style: { width: `${Math.max(0, (hp / maxHp) * 100)}%` } }))),
                React.createElement("div", { className: "bar-card" },
                    React.createElement("div", { className: "bar-label" },
                        React.createElement("span", null,
                            "\u5931\u63A7\u5EA6\uFF08",
                            madStage,
                            "\uFF09"),
                        React.createElement("strong", null,
                            madness,
                            "%")),
                    React.createElement("div", { className: "bar-track" },
                        React.createElement("div", { className: "bar-fill madness", style: { width: `${Math.min(100, madness)}%` } })))),
            React.createElement("div", { className: "relic-bar" }, Array.from({ length: MAX_RELICS }).map((_, idx) => {
                const r = relics[idx];
                if (!r)
                    return React.createElement("div", { key: idx, className: "relic-slot empty" },
                        "\u5C01\u5370\u7269\u69FD ",
                        idx + 1);
                return (React.createElement("div", { key: r.id, className: `relic-slot${openRelicId === r.id ? " open" : ""}` },
    React.createElement("div", { className: "relic-title" },
        React.createElement("button", {
            type: "button",
            className: "relic-name",
            "aria-expanded": openRelicId === r.id,
            onClick: () => setOpenRelicId(prev => prev === r.id ? null : r.id)
        },
            idx + 1,
            ". ",
            r.name),
                        React.createElement("span", null,
                            React.createElement("button", { className: "btn sm", disabled: idx === 0, onClick: () => swapRelic(idx, -1) }, "\u2190"),
                            React.createElement("button", { className: "btn sm", disabled: idx === relics.length - 1, onClick: () => swapRelic(idx, 1) }, "\u2192"))),
                    React.createElement("div", { style: { color: "#9ad8ff", fontSize: 11 } }, r.effect),
                    React.createElement("div", { style: { color: "#ff9aa8", fontSize: 10.5 } }, r.sideEffect)));
            }))),
        !combat && !eventModal && !market && !sanctuaryOpen && !tarotOpen && !draftChoices && !gameOver && (React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("strong", null,
                    "\u7B2C ",
                    activeAct,
                    " \u5E55\u5206\u5C94\u9748\u754C\u5730\u5716\uFF08\u7B2C ",
                    currentFloor,
                    " / 5 \u5C64\uFF09"),
                React.createElement("span", { className: "tag blue" },
                    "\u626E\u6F14\u5B88\u5247\uFF1A",
                    activeSeerRule.name)),
            React.createElement("div", { className: "bar-card", style: { marginTop: 8 } },
                React.createElement("strong", null, "當前途徑扮演守則（每場戰鬥完成 2 次對應操作）"),
                React.createElement("div", { className: "rule-select" }, p.rules.map(rule => React.createElement("button", { key: rule.id, className: `btn sm ${seerRuleId === rule.id ? "active" : ""}`, onClick: () => setSeerRuleId(rule.id) }, rule.name))),
                React.createElement("div", { style: { fontSize: 11, color: "var(--muted)", marginTop: 5 } },
                    activeSeerRule.desc,
                    " \u9032\u5EA6\uFF1A\u6230\u9B25\u4E2D\u986F\u793A\u3002")),
            intelRevealed && React.createElement("div", { style: { fontSize: 12, color: "var(--brass-bright)", marginTop: 6 } },
                "\u5854\u7F85\u60C5\u5831\uFF1A\u9996\u9818\u300C",
                actMap.bossTitle,
                "\u300D\u610F\u5716 ",
                actMap.bossIntents.map(it => `${it.label}(${it.dmg || it.block})`).join(" → "),
                "\uFF08\u534A\u8840\u72C2\u66B4 \u00D71.25\uFF09"),
            React.createElement("div", { className: "branch-map" }, actMap.floors.map(fl => (React.createElement("div", { key: fl.floor, className: `branch-floor ${fl.floor === currentFloor ? "active-floor" : ""}` },
                React.createElement("div", { className: "floor-badge" },
                    "\u7B2C ",
                    fl.floor,
                    " \u5C64"),
                React.createElement("div", { className: "floor-nodes" }, fl.nodes.map(nd => (React.createElement("button", { key: nd.id, disabled: fl.floor !== currentFloor || clearedIds.includes(nd.id), className: `node-btn ${clearedIds.includes(nd.id) ? "cleared" : ""} ${nd.type}`, onClick: () => enterNode(nd) },
                    React.createElement("strong", null, nd.title),
                    React.createElement("div", { style: { fontSize: 11, color: "var(--muted)", marginTop: 3 } }, nd.type === "event" ? "靈界事件" : nd.type === "market" ? "黑市購卡" : nd.type === "sanctuary" ? "庇護所" : `生命 ${nd.hp} · +${nd.gold}鎊`))))))))))),
        combat && curIntent && (React.createElement("div", { className: `panel ${combat.isMadnessTrial || combat.enraged ? "danger-box" : ""}`, style: { marginBottom: 14 } },
            React.createElement("div", { className: "row", style: { marginBottom: 8, alignItems: "center" } },
                React.createElement("div", { className: "row", style: { justifyContent: "flex-start", flexWrap: "nowrap" } },
                    React.createElement("img", { className: "enemy-art", src: `assets/enemies/a${activeAct}_${combat.type === "boss" ? "boss" : "harbor"}.webp`, alt: `${combat.title}插畫` }),
                    React.createElement("div", null,
                        React.createElement("strong", { style: { fontSize: 17, color: "#ff9aa8" } },
                            combat.title,
                            " ",
                            combat.enraged ? "【狂暴】" : ""),
                        combat.type === "boss" && combat.bossMechanic && React.createElement("div", { className: "boss-mechanic", style: { fontSize: 11, color: "#e5c98f", marginTop: 4, lineHeight: 1.5 } }, `首領機制：${combat.bossMechanic}`),
                        React.createElement("div", { style: { fontSize: 12, color: "var(--muted)" } },
                            "\u7B2C ",
                            combat.turn,
                            " \u56DE\u5408\uFF5C\u6211\u65B9\u76FE ",
                            combat.block,
                            "\uFF5C\u5384\u904B ",
                            combat.jinx,
                            "\uFF5C\u6012\u610F ",
                            combat.fury),
                        pathwayId === "monster" && React.createElement("div", { style: { fontSize: 11, color: "#8be8c2" } }, `厄運規則：每累積 ${JINX_TRIGGER_SIZE} 點，自動造成 ${JINX_TRIGGER_DAMAGE} 點傷害並消耗 ${JINX_TRIGGER_SIZE} 點；引爆牌每點剩餘厄運額外造成 ${JINX_BURST_MULTIPLIER} 傷。`),
                        React.createElement("div", { style: { fontSize: 12, color: "var(--muted)" } },
                            "\u626E\u6F14\uFF1A",
                            combat.actedRule ? "已達成" : "未達成",
                            "\uFF08",
                            combat.ruleProgress || 0,
                            "/",
                            activeSeerRule.target,
                            "\uFF09"))),
                React.createElement("div", { className: "row" },
                    React.createElement("span", { className: "tag warn" },
                        "意圖：",
                        intentHidden ? "？？？" : `${curIntent.label} (${curIntent.type === "guard" ? `護盾 +${curIntent.block}` : `${intentRawDamage} 傷害`})`),
                    React.createElement("button", { className: "btn primary", onClick: endTurn }, "結束回合"))),
            React.createElement("div", { className: "intent-detail" }, intentHidden
                ? "失控干擾了你的判斷，這回合的敵方意圖無法辨識。"
                : curIntent.type === "guard"
                    ? `敵方預計建立 ${curIntent.block || 0} 點護盾。`
                    : `預估承受 ${intentRawDamage} 傷害｜現有護盾可抵擋 ${intentBlockedDamage}｜預估生命損失 ${intentHealthLoss}${curIntent.madness ? `｜失控 +${curIntent.madness}%` : ""}${combat.enraged ? "｜首領狂暴傷害倍率 ×1.25" : ""}`),
            !combat.isMadnessTrial && React.createElement("div", { className: "combat-protection-group" },
                React.createElement("div", { className: "enemy-status" },
                    React.createElement("div", { className: "enemy-stat" },
                        "\u6575\u65B9\u751F\u547D",
                        React.createElement("strong", null,
                            combat.enemyHp,
                            " / ",
                            combat.enemyMaxHp)),
                    React.createElement("div", { className: "enemy-stat" },
                        "\u6575\u65B9\u8B77\u76FE",
                        React.createElement("strong", null, combat.enemyBlock || 0)),
                    React.createElement("div", { className: "enemy-stat" },
                        "\u6211\u65B9\u8B77\u76FE",
                        React.createElement("strong", null, combat.block))),
                React.createElement("div", { className: "bar-track", style: { marginBottom: 10 } },
                    React.createElement("div", { className: "bar-fill enemy", style: { width: `${Math.max(0, Math.min(100, (combat.enemyHp / combat.enemyMaxHp) * 100))}%` } }))),
            React.createElement("div", { className: "pile-counts" },
                React.createElement("span", null, `手牌 ${combat.hand.length}`),
                React.createElement("span", null, `抽牌堆 ${combat.drawPile.length}`),
                React.createElement("span", null, `棄牌堆 ${combat.discard.length}`)),
            React.createElement("div", { className: "hand" }, combat.hand.map(card => (React.createElement("button", { key: card.uid, className: `card ${card.isWhisper ? "whisper" : ""}`, disabled: combat.spirit < card.cost, onClick: () => playCard(card) },
                React.createElement("img", { className: "card-art", src: cardArtPath(card, pathwayId), alt: "", loading: "lazy" }),
                React.createElement("div", null,
                    React.createElement("div", { className: "row" },
                        React.createElement("strong", null, distortText(card.name, madness)),
                        card.upgraded && React.createElement("span", { className: "tag gold" }, "已精煉"),
                        React.createElement("span", { className: "tag gold" }, card.cost)),
                    React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: "6px 0" } }, distortText(card.desc, madness)),
                    card.upgraded && React.createElement("p", { style: { fontSize: 11, color: "#e5c98f", margin: "0 0 4px" } }, `精煉效果：${card.upgradeText || "已強化"}`)),
                React.createElement("div", { className: "card-impact" }, (() => {
                    const impact = estimateCardImpact(card, combat);
                    const parts = [];
                    if (combat.isMadnessTrial && card.dmg)
                        parts.push("失控試煉中攻擊不造成敵方生命傷害");
                    else if (card.dmg || impact.hpDamage || impact.enemyShieldDamage)
                        parts.push(`敵方生命 -${impact.hpDamage}`);
                    if (impact.enemyShieldDamage > 0)
                        parts.push(`敵方護盾 -${impact.enemyShieldDamage}`);
                    if (impact.playerBlock > 0)
                        parts.push(`我方護盾 +${impact.playerBlock}`);
                    if (impact.jinxAdded > 0)
                        parts.push(`厄運 +${impact.jinxAdded}${impact.jinxTriggered ? `（觸發 ${impact.jinxTriggered} 次）` : ""}`);
                    if (impact.burstBonus > 0)
                        parts.push(`引爆加傷 +${impact.burstBonus}`);
                    if (impact.madnessShift > 0)
                        parts.push(`失控 -${impact.madnessShift}%`);
                    return parts.length ? parts.join("｜") : "清除手牌";
                })()))))))),
        tarotOpen && (React.createElement("div", { className: "panel fog", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("h2", { style: { margin: 0, color: "var(--brass-bright)" } }, "\u7070\u9727\u4E4B\u4E0A\u30FB\u5854\u7F85\u6703\u64DA\u9EDE"),
                React.createElement("button", { className: "btn primary", onClick: () => {
                        if (currentFloor >= 5 && bossDefeated) {
                            const nextAct = activeAct + 1;
                            if (nextAct > 3)
                                return;
                            setRngSeed(s => nextSeed(s + nextAct * 101));
                            setActiveAct(nextAct);
                            setCurrentFloor(1);
                            setIntelRevealed(false);
                            setActedCount(0);
                            setPromotionsThisAct(0);
                            setActMap(buildActMap(nextAct));
                            setTarotOpen(false);
                            addLog("塔羅會", `首領已確認擊敗，散會並降臨第 ${nextAct} 幕！`);
                        }
                        else
                            setTarotOpen(false);
                    } }, currentFloor >= 5 ? (bossDefeated ? `散會並進入第 ${activeAct + 1} 幕` : "返回地圖（需擊敗首領）") : "返回地圖")),
            React.createElement("div", { className: "grid-2", style: { marginTop: 12 } },
                currentFloor >= 5 && bossDefeated && React.createElement("div", { className: "bar-card" },
                    React.createElement("strong", null, "\u7070\u9727\u4E4B\u4E0A\u30FB\u6649\u5347\u5100\u5F0F"),
                    React.createElement("div", { style: { fontSize: 12, color: "var(--muted)", margin: "4px 0 8px" } },
                        "\u6BCF\u5E55\u6700\u591A\u6649\u5347 2 \u6B21\uFF08\u5E87\u8B77\u6240\u8207\u5854\u7F85\u6703\u5404\u53EF\u4F7F\u7528\u6A5F\u6703\uFF09\u3002\u672C\u5E55\u5DF2\u6649\u5347 ",
                        promotionsThisAct,
                        "/2 \u6B21\u3002"),
                    React.createElement("button", { className: "btn danger", disabled: seq <= 4 || digestion < 40 || promotionsThisAct >= 2, onClick: promoteSeq },
                        "\u6D88\u8017 40 \u6D88\u5316\u5EA6\uFF0C\u6649\u5347\u81F3\u5E8F\u5217 ",
                        seq - 1)),
                React.createElement("div", { className: "bar-card" },
                    React.createElement("strong", null, "\u5BBF\u547D\u5171\u9CF4\uFF08\u6D88\u8017 2 \u77E5\u8B58\uFF09"),
                    React.createElement("div", { style: { fontSize: 12, color: "var(--muted)", margin: "4px 0 8px" } },
                        "\u76EE\u524D\uFF1A",
                        res.name,
                        " \u2014 ",
                        res.desc),
                    React.createElement("div", { className: "row" }, Object.values(RESONANCE_DEFS).filter(r => r.id !== "none" && r.id !== pathwayId).map(r => (React.createElement("button", { key: r.id, className: "btn sm fog", disabled: knowledge < 2 || resonanceId === r.id, onClick: () => { setKnowledge(k => k - 2); setResonanceId(r.id); addLog("共鳴", `建立「${r.name}」。`); } }, r.name))))),
                React.createElement("div", { className: "bar-card" },
                    React.createElement("strong", null, "\u60C5\u5831\u30FB\u5BC4\u653E\u8207\u4EA4\u6613"),
                    React.createElement("div", { className: "row", style: { marginTop: 6 } },
                        React.createElement("button", { className: "btn sm fog", disabled: knowledge < 1 || intelRevealed, onClick: () => { setKnowledge(k => k - 1); setIntelRevealed(true); } }, "\u7ABA\u63A2\u9996\u9818\uFF081 \u77E5\u8B58\uFF09"),
                        React.createElement("button", { className: "btn sm ok", disabled: knowledge < 1, onClick: () => { setKnowledge(k => k - 1); setMadness(m => Math.max(0, m - 20)); } }, "\u6DE8\u5316\uFF08-20% \u5931\u63A7\uFF09"),
                        React.createElement("button", { className: "btn sm primary", disabled: actedCount === 0, onClick: () => { setDigestion(d => d + actedCount * 10); setActedCount(0); } }, "\u9818\u626E\u6F14\u734E\u52F5")),
                    React.createElement("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 } },
                        relics.map((r, i) => React.createElement("button", { key: r.id, className: "btn sm", onClick: () => storeRelicToVault(i) },
                            "\u5BC4\u653E\u300C",
                            r.name,
                            "\u300D")),
                        vaultRelics.map((r, i) => React.createElement("button", { key: r.id, className: "btn sm ok", disabled: relics.length >= MAX_RELICS, onClick: () => takeRelicFromVault(i) },
                            "\u53D6\u56DE\u300C",
                            r.name,
                            "\u300D")),
                        React.createElement("button", { className: "btn sm primary", disabled: gold < Math.round(30 * discountMult), onClick: () => { setGold(g => g - Math.round(30 * discountMult)); gainRandomRelic(rngSeed + currentFloor * 43); } },
                            "\u8CFC\u5C01\u5370\u7269\uFF08",
                            Math.round(30 * discountMult),
                            " \u938A\uFF09")))))),
        eventModal && (React.createElement("div", { className: "panel gold", style: { marginBottom: 14 } },
            React.createElement("h2", { style: { margin: "0 0 6px", color: "var(--brass-bright)" } }, eventModal.title),
            React.createElement("p", { style: { color: "var(--muted)", margin: "0 0 12px" } }, eventModal.desc),
            React.createElement("div", { className: "grid-2" }, eventModal.choices.map((ch, idx) => React.createElement("button", { key: idx, className: "btn primary", onClick: () => { const ns = ch.apply({ hp, maxHp, gold, digestion, knowledge, madness }); setHp(ns.hp); setGold(ns.gold); setDigestion(ns.digestion); setKnowledge(ns.knowledge); setMadness(ns.madness); if (ch.giveRelic)
                    gainRandomRelic(rngSeed + currentFloor * 13); advanceFloor(eventModal.nodeId); setEventModal(null); } }, ch.label))))),
        draftChoices && (React.createElement("div", { className: "panel gold", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("h2", { style: { margin: 0, color: "var(--brass-bright)" } }, "戰利品三選一"),
                React.createElement("button", { className: "btn", onClick: () => setDraftChoices(null) }, "跳過")),
            React.createElement("p", { style: { color: "var(--muted)", margin: "8px 0 0", fontSize: 12 } },
                `第一張牌符合目前扮演守則「${activeSeerRule.name}」；另外兩張來自不同關鍵字方向。選牌前可查看牌組已有的同類卡牌數。`),
            React.createElement("div", { className: "grid-3", style: { marginTop: 10 } }, draftChoices.map(c => {
                const keywordCount = activeDeck.filter(existing => existing.kw === c.kw).length;
                const sameCardCount = activeDeck.filter(existing => existing.id === c.id).length;
                return React.createElement("div", { key: c.uid, className: "card", role: "button", tabIndex: 0, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }, onClick: () => { acquireCard(c, "reward"); setDraftChoices(null); } },
                    React.createElement("img", { className: "card-art", src: cardArtPath(c, pathwayId), alt: "", loading: "lazy" }),
                    React.createElement("strong", null, c.name),
                    React.createElement("span", { className: "tag gold" }, c.cost, " 靈性"),
                    React.createElement("span", { className: "tag purple" }, c.kw || "一般"),
                    React.createElement("span", { className: "tag" }, `同標籤 ${keywordCount} 張`),
                    React.createElement("span", { className: "tag" }, sameCardCount ? `同名已有 ${sameCardCount} 張` : "首次收錄"),
                    React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: "6px 0 0" } }, c.desc));
            })))),
        market && (React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("h2", { style: { margin: 0 } }, "暗巷黑市"),
                React.createElement("button", { className: "btn", onClick: () => { advanceFloor(market.nodeId); setMarket(null); } }, "離開")),
            React.createElement("p", { style: { color: "var(--muted)", fontSize: 12, margin: "6px 0 10px" } }, "購卡會擴充選擇；牌組精簡則能換取更穩定的抽牌循環。每次造訪僅能精簡一次，且至少保留 10 張牌。"),
            market.mode === "remove"
                ? React.createElement("div", { className: "market-remove-flow" },
                    React.createElement("div", { className: "row" },
                        React.createElement("strong", null, `選擇要移除的卡牌（目前 ${activeDeck.length} 張）`),
                        React.createElement("button", { className: "btn sm", onClick: () => setMarket(prev => ({ ...prev, mode: "shop" })) }, "取消")),
                    React.createElement("div", { className: "grid-3", style: { marginTop: 10 } }, activeDeck.map((card, index) => React.createElement("button", { key: `${card.uid}_${index}`, className: "card", onClick: () => removeMarketCard(index) },
                        React.createElement("strong", null, card.name),
                        React.createElement("span", { className: "tag gold" }, card.cost, " 靈性"),
                        React.createElement("span", { className: "tag purple" }, card.kw || "一般"),
                        React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, card.desc)))))
                : React.createElement("div", { className: "market-shop-flow" },
                    React.createElement("div", { className: "row", style: { marginBottom: 8 } },
                        React.createElement("strong", null, `牌組 ${activeDeck.length} 張`),
                        React.createElement("button", { className: "btn danger", disabled: Boolean(market.removalUsed) || gold < MARKET_REMOVE_COST || activeDeck.length <= MIN_DECK_SIZE, onClick: () => setMarket(prev => ({ ...prev, mode: "remove" })) },
                            market.removalUsed ? "本次已精簡" : `牌組精簡（${MARKET_REMOVE_COST} 金鎊）`)),
                    React.createElement("div", { className: "grid-3", style: { marginTop: 10 } }, market.items.map(item => React.createElement("div", { key: item.uid, className: "card" },
                        React.createElement("strong", null, item.name),
                        React.createElement("span", { className: "tag purple" }, item.kw || "一般"),
                        React.createElement("span", { className: "tag" }, `同標籤 ${activeDeck.filter(existing => existing.kw === item.kw).length} 張`),
                        React.createElement("span", { className: "tag" }, activeDeck.some(existing => existing.id === item.id) ? `同名已有 ${activeDeck.filter(existing => existing.id === item.id).length} 張` : "首次收錄"),
                        React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, item.desc),
                        React.createElement("button", { className: "btn primary", disabled: gold < item.price, onClick: () => { setGold(g => g - item.price); acquireCard(item, "market"); setMarket(prev => ({ ...prev, items: prev.items.filter(x => x.uid !== item.uid) })); } },
                            "購買（", item.price, " 鎊）"))))))),
        sanctuaryOpen && (React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row", style: { marginBottom: 10 } },
                React.createElement("h2", { style: { margin: 0 } }, sanctuaryMode === "upgrade" ? "灰霧庇護所・卡牌精煉" : "灰霧庇護所（四選一）"),
                sanctuaryMode === "upgrade" && React.createElement("button", { className: "btn sm", onClick: () => setSanctuaryOpen({ nodeId: sanctuaryNodeId, mode: "choose" }) }, "返回選項")),
            sanctuaryMode === "upgrade"
                ? React.createElement(React.Fragment, null,
                    React.createElement("p", { style: { color: "var(--muted)", fontSize: 12, margin: "0 0 10px" } }, "免費精煉一張尚未強化的牌。強化會依卡牌原本的定位提升既有能力；每次庇護所只能使用一項服務。"),
                    React.createElement("div", { className: "grid-3" }, activeDeck.map((card, index) => {
                        const bonus = getCardUpgradeBonus(card);
                        if (!bonus) return null;
                        return React.createElement("button", { key: `${card.uid}_${index}`, className: "card", onClick: () => upgradeSanctuaryCard(index) },
                            React.createElement("img", { className: "card-art", src: cardArtPath(card, pathwayId), alt: "", loading: "lazy" }),
                            React.createElement("strong", null, card.name),
                            React.createElement("span", { className: "tag purple" }, card.kw || "一般"),
                            React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, card.desc),
                            React.createElement("span", { className: "tag gold" }, `精煉預覽：${describeCardUpgrade(bonus)}`),
                            React.createElement("span", { className: "btn primary" }, "選擇精煉"));
                    })),
                    activeDeck.every(card => !getCardUpgradeBonus(card)) && React.createElement("p", { className: "tag warn" }, "目前牌組沒有可精煉的卡牌。請返回並選擇其他庇護服務。"))
                : React.createElement("div", { className: "grid-2" },
                    React.createElement("button", { className: "btn ok", onClick: () => { setHp(h => Math.min(maxHp, h + Math.round(maxHp * 0.45))); advanceFloor(sanctuaryNodeId); setSanctuaryOpen(null); } }, "休息（回復 45% 生命）"),
                    React.createElement("button", { className: "btn primary", onClick: () => { setMadness(m => Math.max(0, m - 35)); advanceFloor(sanctuaryNodeId); setSanctuaryOpen(null); } }, "冥想（失控 -35%）"),
                    React.createElement("button", { className: "btn gold", disabled: activeDeck.every(card => !getCardUpgradeBonus(card)), onClick: () => setSanctuaryOpen({ nodeId: sanctuaryNodeId, mode: "upgrade" }) }, "精煉卡牌（免費強化一張）"),
                    React.createElement("button", { className: "btn danger", disabled: seq <= 4 || digestion < 40 || promotionsThisAct >= 2, onClick: () => { if (promoteSeq()) {
                        advanceFloor(sanctuaryNodeId);
                        setSanctuaryOpen(null);
                    } } },
                        "晉升儀式（消化 40｜本幕 ", promotionsThisAct, "/2）")))),
        React.createElement("div", { className: "panel" },
            React.createElement("strong", { style: { display: "block", marginBottom: 6 } }, "\u547D\u904B\u7D00\u9304"),
            React.createElement("div", { className: "log" }, logs.map((l, i) => React.createElement("div", { key: i }, l)))),
        showDeck && (React.createElement("div", { className: "modal-backdrop", onClick: () => setShowDeck(false) },
            React.createElement("div", { className: "modal", onClick: e => e.stopPropagation() },
                React.createElement("div", { className: "row" },
                    React.createElement("h2", { style: { margin: 0 } },
                        "\u51FA\u6230\u724C\u7D44\uFF08",
                        activeDeck.length,
                        "\uFF09"),
                    React.createElement("button", { className: "btn", onClick: () => setShowDeck(false) }, "\u95DC\u9589")),
                React.createElement("div", { className: "hand" }, activeDeck.map(c => React.createElement("div", { key: c.uid, className: "card" },
                    React.createElement("img", { className: "card-art", src: cardArtPath(c, pathwayId), alt: "", loading: "lazy" }),
                    React.createElement("strong", null, c.name),
                    c.upgraded && React.createElement("span", { className: "tag gold" }, "已精煉"),
                    React.createElement("span", { className: "tag gold" },
                        c.cost,
                        " \u9748\u6027"),
                    React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, c.desc),
                    c.upgraded && React.createElement("p", { style: { fontSize: 11, color: "#e5c98f", margin: "4px 0 0" } }, `精煉效果：${c.upgradeText || "已強化"}`)))))))));
}
ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App, null));
