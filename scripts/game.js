const { useState, useMemo, useEffect } = React;
const SAVE_VERSION = 16.3;
const SAVE_KEY = "lotm_act3_save_v16_3";
const META_KEY = "lotm_meta_v16";
const BASE_SPIRIT = 3;
const HAND_SIZE = 5;
const MAX_RELICS = 5;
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
        const j = s % (i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return { shuffled: copy, seed: s };
}
function distortText(text, madness) {
    if (madness < 65 || !text)
        return text;
    return text.split("").map((ch, idx) => {
        if (ch === " " || ch === "，" || ch === "。")
            return ch;
        const frac = Math.abs(Math.sin(idx * 12.98 + madness * 78.23) * 43758.5) % 1;
        return frac < (madness >= 85 ? 0.25 : 0.12) ? GLITCH_CHARS[idx % GLITCH_CHARS.length] : ch;
    }).join("");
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
        desc: "舊書攤上的泛黃筆記低語著命運的起點，你選擇哪一條途徑？",
        choices: [
            { label: "研讀靈視與紙人（占卜家｜知識 +1）", pathwayId: "seer", knowledge: 1, madness: 2 },
            { label: "凝視風暴與航道（水手｜金鎊 +10）", pathwayId: "sailor", gold: 10, madness: 4 },
            { label: "擲出筆記旁的舊骰（怪物｜知識 +2、失控 +6%）", pathwayId: "monster", knowledge: 2, madness: 6 }
        ]
    },
    {
        title: "序章二・靈視試探",
        desc: "石台上出現三件散發微弱波動的封印物：",
        choices: [
            { label: "取走「渴血的手套」（攻擊 ×1.5｜失控 +8%）", relicId: "r_blood_glove", madness: 8 },
            { label: "取走「說謊的懷錶」（攻擊 +4｜取得時失控 +15%）", relicId: "r_liar_watch", madness: 0 },
            { label: "取走「淨化銀鈴」（戰後失控 -8%｜知識 +1）", relicId: "r_silver_bell", knowledge: 1, madness: 0 }
        ]
    },
    {
        title: "序章三・灰霧之上",
        desc: "青銅長桌在灰霧中浮現，你決定如何回應：",
        choices: [
            { label: "謹慎銘記知識（知識 +2、失控 -4%）", knowledge: 2, madness: -4 },
            { label: "大膽呼喚回應（消化 +15、失控 +8%）", digestion: 15, madness: 8 },
            { label: "凝聚金鎊獻禮（金鎊 +25）", gold: 25, madness: 0 }
        ]
    }
];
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
            { id: "s_strike", name: "靈擺敲擊", cost: 1, dmg: 6, block: 0, kw: "占卜", desc: "造成 6 傷害。" },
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
        actRule: "單回合打出至少 2 張攻擊牌",
        seqNames: { 9: "水手", 8: "暴怒之民", 7: "航海家", 6: "風眷者", 5: "海洋歌者", 4: "災難主祭" },
        ascendCard: { id: "w_ascend", name: "災難雷暴", cost: 2, dmg: 22, block: 6, furyGain: 2, kw: "雷霆", desc: "晉升贈禮：22 傷、6 盾與 +2 怒意。" },
        starter: [
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_strike", name: "怒濤拳擊", cost: 1, dmg: 7, block: 0, furyGain: 1, kw: "風暴", desc: "7 傷害，+1 怒意。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 6, kw: "狂暴", desc: "6 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 6, kw: "狂暴", desc: "6 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 6, kw: "狂暴", desc: "6 護盾。" },
            { id: "w_guard", name: "海潮格擋", cost: 1, dmg: 0, block: 6, kw: "狂暴", desc: "6 護盾。" },
            { id: "w_bolt", name: "怒濤雷霆", cost: 2, dmg: 14, block: 0, furyGain: 1, kw: "雷霆", desc: "14 傷害，+1 怒意。" },
            { id: "w_gale", name: "狂瀾重擊", cost: 1, dmg: 8, block: 4, furyGain: 1, kw: "風暴", desc: "8 傷、4 盾與 +1 怒意。" }
        ],
        pool: [
            { id: "w_roar", name: "暴風咆哮", cost: 1, dmg: 10, block: 3, furyGain: 1, kw: "風暴", desc: "10 傷、3 盾與 +1 怒意。" },
            { id: "w_thunder", name: "狂雷天降", cost: 2, dmg: 20, block: 0, furyGain: 2, kw: "雷霆", desc: "20 傷與 +2 怒意。" },
            { id: "w_shatter", name: "破浪巨錨", cost: 2, dmg: 13, block: 8, shatterRatio: 0.4, kw: "雷霆", desc: "13 傷、8 盾並破 40% 敵盾。" }
        ]
    },
    monster: {
        id: "monster", shortName: "怪物", role: "運氣・厄運轉嫁",
        actRule: "單場施加厄運 ≥ 6",
        seqNames: { 9: "怪物", 8: "機器", 7: "幸運兒", 6: "災禍教士", 5: "贏家", 4: "厄運法師" },
        ascendCard: { id: "m_ascend", name: "命運逆轉", cost: 1, dmg: 14, block: 10, jinx: 8, kw: "命運", desc: "晉升贈禮：14 傷、10 盾與 8 厄運。" },
        starter: [
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 6, block: 0, jinx: 3, kw: "命運", desc: "6 傷並施加 3 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 6, block: 0, jinx: 3, kw: "命運", desc: "6 傷並施加 3 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 6, block: 0, jinx: 3, kw: "命運", desc: "6 傷並施加 3 厄運。" },
            { id: "m_strike", name: "命運擲擊", cost: 1, dmg: 6, block: 0, jinx: 3, kw: "命運", desc: "6 傷並施加 3 厄運。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_guard", name: "逢凶化盾", cost: 1, dmg: 0, block: 6, kw: "厄運", desc: "6 護盾。" },
            { id: "m_shift", name: "厄運轉嫁", cost: 1, dmg: 3, block: 5, jinx: 6, shiftMadness: 6, kw: "厄運", desc: "轉嫁 6% 失控為厄運與 5 盾。" },
            { id: "m_wheel", name: "命運撥輪", cost: 2, dmg: 10, block: 6, jinx: 5, draw: 1, kw: "命運", desc: "10 傷、6 盾、5 厄運並抽 1 張。" }
        ],
        pool: [
            { id: "m_luck", name: "橫財眷顧", cost: 1, dmg: 8, block: 5, jinx: 6, kw: "命運", desc: "8 傷、5 盾與 6 厄運。" },
            { id: "m_burst", name: "厄運引爆", cost: 2, dmg: 12, jinxBurst: true, kw: "厄運", desc: "12 傷並引爆全部厄運。" },
            { id: "m_dice", name: "雙骰試煉", cost: 0, dmg: 5, block: 5, draw: 1, kw: "命運", desc: "5 傷、5 盾並抽 1 張。" }
        ]
    }
};
const ACT_BOSS_POOLS = {
    1: [{ id: "b1_gate", title: "霧港守門人", hp: 105, gold: 45, digest: 45, intents: [{ type: "attack", dmg: 13, label: "門衛揮擊" }, { type: "curse", dmg: 9, madness: 8, label: "霧氣侵蝕" }, { type: "heavy", dmg: 20, label: "封港重斬" }] }],
    2: [{ id: "b2_bishop", title: "暗影主教", hp: 175, gold: 60, digest: 55, intents: [{ type: "guard", block: 16, label: "黑曜聖盾" }, { type: "curse", dmg: 14, madness: 10, label: "異端宣告" }, { type: "heavy", dmg: 28, label: "永夜降臨" }] }],
    3: [{ id: "b3_door", title: "神棄之門", hp: 270, gold: 85, digest: 75, intents: [{ type: "curse", dmg: 20, madness: 14, label: "門扉侵蝕" }, { type: "heavy", dmg: 36, label: "神棄之怒" }] }]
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
        bossTitle: boss.title, bossIntents: boss.intents,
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
    const [prologueDraft, setPrologueDraft] = useState({ pathwayId: "seer", relicId: "r_blood_glove", gold: 50, knowledge: 0, madness: 10, digestion: 0 });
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
    const [logs, setLogs] = useState(["[系統] v16.3.1 啟動：本機依賴載入與核心修復完成。"]);
    const activeSeerRule = PATHWAYS.seer.rules.find(r => r.id === seerRuleId) || PATHWAYS.seer.rules[0];
    const currentBossNodeId = actMap.floors.find(f => f.floor === 5)?.nodes.find(n => n.type === "boss")?.id;
    const bossDefeated = Boolean(currentBossNodeId && clearedIds.includes(currentBossNodeId));
    const canAdvanceAct = currentFloor >= 5 && bossDefeated && activeAct < 3;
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
            setPathwayId(PATHWAYS[save.pathwayId] ? save.pathwayId : "seer");
            setResonanceId(RESONANCE_DEFS[save.resonanceId] ? save.resonanceId : "none");
            setSeerRuleId(PATHWAYS.seer.rules.some(r => r.id === save.seerRuleId) ? save.seerRuleId : "seer_vision");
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
            setActiveDeck(save.activeDeck);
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
        const nextDraft = {
            pathwayId: choice.pathwayId || prologueDraft.pathwayId,
            relicId: choice.relicId || prologueDraft.relicId,
            gold: prologueDraft.gold + (choice.gold || 0),
            knowledge: prologueDraft.knowledge + (choice.knowledge || 0),
            madness: Math.max(0, prologueDraft.madness + (choice.madness || 0)),
            digestion: prologueDraft.digestion + (choice.digestion || 0)
        };
        if (prologueIdx < PROLOGUE_STEPS.length - 1) {
            setPrologueDraft(nextDraft);
            setPrologueIdx(i => i + 1);
            return;
        }
        const seed = ((Date.now() ^ 0x9e3779b9) >>> 0) || 20270116;
        const p = PATHWAYS[nextDraft.pathwayId];
        const relic = RELIC_POOL.find(r => r.id === nextDraft.relicId) || RELIC_POOL[0];
        const hpPenalty = relic.id === "r_bone_prism" ? 5 : relic.id === "r_ink_quill" ? 4 : 0;
        const startMaxHp = 80 - hpPenalty;
        const relicMadnessCost = relic.id === "r_liar_watch" ? 15 : 0;
        setPathwayId(nextDraft.pathwayId);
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
            setMarket({ nodeId: node.id, items: shuffled.slice(0, 3).map((c, i) => ({ ...c, uid: `m_${c.id}_${i}`, price: Math.round((24 + i * 6) * discountMult) })) });
            return;
        }
        if (node.type === "sanctuary") {
            setSanctuaryOpen(node.id);
            return;
        }
        const deckForCombat = [...activeDeck];
        if (madness >= 35)
            deckForCombat.push({ ...WHISPER_CARD, uid: `whisp_${Date.now()}` });
        const { shuffled, seed: s1 } = seededShuffle(deckForCombat, rngSeed + currentFloor * 97);
        setRngSeed(s1);
        if (relics.some(r => r.id === "r_nameless_coin"))
            setMadness(m => Math.min(100, m + 3));
        setCombat({
            nodeId: node.id, title: node.title, type: node.type, isMadnessTrial: false, enraged: false,
            intents: node.intents, turn: 1, spirit: BASE_SPIRIT, block: 0,
            enemyHp: node.hp, enemyMaxHp: node.hp, enemyBlock: 0,
            jinx: 0, jinxApplied: 0, fury: 0, guardPlays: 0, attacksThisTurn: 0, actedRule: false, resUsedTurn: false,
            rewardGold: node.gold, rewardDigest: node.digest, ruleProgress: 0,
            hand: shuffled.slice(0, currentHandSize()), drawPile: shuffled.slice(currentHandSize()), discard: []
        });
    };
    const startMadnessTrial = () => {
        const deckForCombat = [...activeDeck, { ...WHISPER_CARD, uid: "w_t1" }, { ...WHISPER_CARD, uid: "w_t2" }];
        const { shuffled, seed: s1 } = seededShuffle(deckForCombat, rngSeed + 777);
        setRngSeed(s1);
        setCombat({
            nodeId: "madness_trial", title: "失控的自己（撐過 3 回合）", type: "boss", isMadnessTrial: true, enraged: false,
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
                knowledge: prev.knowledge + Math.max(2, knowledge) + (activeAct >= 3 ? 4 : 0),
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
        if (!card.jinxBurst && nextJinx >= 3) {
            jinxTriggers = Math.floor(nextJinx / 3);
            passiveJinxDamage = jinxTriggers * 4;
            nextJinx -= jinxTriggers * 3;
            addLog("厄運", `${jinxTriggers * 3} 點厄運聚合，造成 ${passiveJinxDamage} 點額外傷害。`);
        }
        let dmg = calcDamageByRelics(card.dmg || 0, combat);
        if (card.jinxBurst && combat.jinx > 0)
            dmg += combat.jinx * 2;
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
        const nextRuleProgress = (combat.ruleProgress || 0) + (pathwayId === "seer" && card.kw === activeSeerRule.keyword ? 1 : 0);
        if (pathwayId === "seer" && nextRuleProgress >= activeSeerRule.target)
            actedRule = true;
        if (pathwayId === "sailor" && nextAttacks >= 2)
            actedRule = true;
        if (pathwayId === "monster" && totalJinxApplied >= 6)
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
            const { shuffled } = seededShuffle(PATHWAYS[pathwayId].pool, rngSeed + combat.turn * 37);
            setDraftChoices(shuffled.slice(0, 3).map((c, i) => ({ ...c, uid: `dr_${c.id}_${i}` })));
            playGameSound("reward", soundEnabled);
            advanceFloor(combat.nodeId);
            setCombat(null);
            return;
        }
        setCombat({
            ...combat, spirit: combat.spirit - card.cost, enemyHp: nextEnemyHp, enemyBlock, enraged,
            block: nextBlock, jinx: card.jinxBurst ? 0 : nextJinx, jinxApplied: totalJinxApplied, fury: nextFury,
            guardPlays: nextGuardPlays, attacksThisTurn: nextAttacks, actedRule, ruleProgress: nextRuleProgress,
            resUsedTurn: combat.resUsedTurn || Boolean(card.dmg || blockGain > 0),
            hand: [...handAfter, ...drawRes.drawn], drawPile: drawRes.drawPile, discard: drawRes.discard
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
                setMutation(mu => mu + 1);
                setMadness(45);
                setCombat(null);
                addLog("失控戰", "存活！永久變異 +1，失控回落至 45%。");
                playGameSound("reward", soundEnabled);
                return;
            }
        }
        else if (nextMad >= 100) {
            setMadness(100);
            setCombat(null);
            startMadnessTrial();
            return;
        }
        else
            setMadness(Math.min(100, nextMad));
        const retained = relics.some(r => r.mode === "retain") ? Math.round(block * 0.25) : 0;
        const drawRes = drawCards(combat.drawPile, [...combat.discard, ...combat.hand], currentHandSize(), rngSeed + combat.turn * 53);
        setRngSeed(drawRes.seed);
        setCombat({ ...combat, turn: combat.turn + 1, spirit: BASE_SPIRIT, block: retained, enemyBlock, fury: 0, attacksThisTurn: 0, resUsedTurn: false, hand: drawRes.drawn, drawPile: drawRes.drawPile, discard: drawRes.discard });
        playGameSound("turn", soundEnabled);
    };
    const beginNewPrologue = () => {
        setInGame(false);
        setPrologueIdx(0);
        setPrologueDraft({ pathwayId: "seer", relicId: "r_blood_glove", gold: 50, knowledge: 0, madness: 10, digestion: 0 });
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
        return (React.createElement("div", { className: "app" },
            React.createElement("div", { className: "panel gold", style: { marginBottom: 14 } },
                React.createElement("div", { className: "row" },
                    React.createElement("div", null,
                        React.createElement("h1", { style: { margin: "0 0 4px", color: "var(--brass-bright)" } }, "\u7070\u9727\u4E4B\u4E0A v16.3.1\uFF5C\u555F\u52D5\u4FEE\u5FA9\u7248"),
                        React.createElement("p", { style: { margin: 0, color: "var(--muted)", fontSize: 13 } }, "\u6838\u5FC3\u4FEE\u5FA9\u3001\u624B\u6A5F\u7248\u512A\u5316\u3001\u5360\u535C\u5BB6 30 \u7A2E\u5361\u724C\u8207\u4E09\u689D\u626E\u6F14\u5B88\u5247\u3002")),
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
    const curIntent = combat ? combat.intents[(combat.turn - 1) % combat.intents.length] : null;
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
                return (React.createElement("div", { key: r.id, className: "relic-slot" },
                    React.createElement("div", { className: "relic-title" },
                        React.createElement("span", null,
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
                    pathwayId === "seer" ? activeSeerRule.name : p.actRule)),
            pathwayId === "seer" && React.createElement("div", { className: "bar-card", style: { marginTop: 8 } },
                React.createElement("strong", null, "\u5360\u535C\u5BB6\u626E\u6F14\u5B88\u5247\uFF08\u6BCF\u5834\u6230\u9B25\u5B8C\u6210 2 \u6B21\u5C0D\u61C9\u64CD\u4F5C\uFF09"),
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
                        React.createElement("div", { style: { fontSize: 12, color: "var(--muted)" } },
                            "\u7B2C ",
                            combat.turn,
                            " \u56DE\u5408\uFF5C\u6211\u65B9\u76FE ",
                            combat.block,
                            "\uFF5C\u5384\u904B ",
                            combat.jinx,
                            "\uFF5C\u6012\u610F ",
                            combat.fury),
                        pathwayId === "monster" && React.createElement("div", { style: { fontSize: 11, color: "#8be8c2" } }, "\u5384\u904B\u898F\u5247\uFF1A\u6BCF\u7D2F\u7A4D 3 \u9EDE\uFF0C\u81EA\u52D5\u9020\u6210 4 \u9EDE\u50B7\u5BB3\u4E26\u6D88\u8017 3 \u9EDE\u3002"),
                        React.createElement("div", { style: { fontSize: 12, color: "var(--muted)" } },
                            "\u626E\u6F14\uFF1A",
                            combat.actedRule ? "已達成" : "未達成",
                            "\uFF08",
                            combat.ruleProgress || 0,
                            "/",
                            pathwayId === "seer" ? activeSeerRule.target : 2,
                            "\uFF09"))),
                React.createElement("div", { className: "row" },
                    React.createElement("span", { className: "tag warn" },
                        "\u610F\u5716\uFF1A",
                        madness >= 65 && combat.turn % 2 === 0 ? "？？？" : `${curIntent.label} (${curIntent.type === "guard" ? `護盾 +${curIntent.block}` : `${Math.round((curIntent.dmg || 0) * (combat.enraged ? 1.25 : 1))} 傷害`})`),
                    React.createElement("button", { className: "btn primary", onClick: endTurn }, "\u7D50\u675F\u56DE\u5408"))),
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
            React.createElement("div", { className: "hand" }, combat.hand.map(card => (React.createElement("button", { key: card.uid, className: `card ${card.isWhisper ? "whisper" : ""}`, disabled: combat.spirit < card.cost, onClick: () => playCard(card) },
                React.createElement("img", { className: "card-art", src: cardArtPath(card, pathwayId), alt: "", loading: "lazy" }),
                React.createElement("div", null,
                    React.createElement("div", { className: "row" },
                        React.createElement("strong", null, distortText(card.name, madness)),
                        React.createElement("span", { className: "tag gold" }, card.cost)),
                    React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: "6px 0" } }, distortText(card.desc, madness))),
                React.createElement("div", { style: { fontSize: 11.5, color: "#9ad8ff" } }, card.dmg ? `預估 ${calcDamageByRelics(card.dmg, combat)} 傷` : "戰術"))))))),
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
                React.createElement("h2", { style: { margin: 0, color: "var(--brass-bright)" } }, "\u6230\u5229\u54C1\u4E09\u9078\u4E00"),
                React.createElement("button", { className: "btn", onClick: () => setDraftChoices(null) }, "\u8DF3\u904E")),
            React.createElement("div", { className: "grid-3", style: { marginTop: 10 } }, draftChoices.map(c => React.createElement("div", { key: c.uid, className: "card", onClick: () => { setActiveDeck(prev => [...prev, { ...c, uid: `d_${Date.now()}` }]); setDraftChoices(null); } },
                React.createElement("img", { className: "card-art", src: cardArtPath(c, pathwayId), alt: "", loading: "lazy" }),
                React.createElement("strong", null, c.name),
                React.createElement("span", { className: "tag gold" },
                    c.cost,
                    " \u9748\u6027"),
                React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, c.desc)))))),
        market && (React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("div", { className: "row" },
                React.createElement("h2", { style: { margin: 0 } }, "\u6697\u5DF7\u9ED1\u5E02"),
                React.createElement("button", { className: "btn", onClick: () => { advanceFloor(market.nodeId); setMarket(null); } }, "\u96E2\u958B")),
            React.createElement("div", { className: "grid-3", style: { marginTop: 10 } }, market.items.map(item => React.createElement("div", { key: item.uid, className: "card" },
                React.createElement("strong", null, item.name),
                React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, item.desc),
                React.createElement("button", { className: "btn primary", disabled: gold < item.price, onClick: () => { setGold(g => g - item.price); setActiveDeck(prev => [...prev, { ...item, uid: `m_${Date.now()}` }]); setMarket(prev => ({ ...prev, items: prev.items.filter(x => x.uid !== item.uid) })); } },
                    "\u8CFC\u5165\uFF08",
                    item.price,
                    " \u938A\uFF09")))))),
        sanctuaryOpen && (React.createElement("div", { className: "panel", style: { marginBottom: 14 } },
            React.createElement("h2", { style: { margin: "0 0 10px" } }, "\u7070\u9727\u5E87\u8B77\u6240\uFF08\u4E00\u6B21\u6027\u4E09\u9078\u4E00\uFF09"),
            React.createElement("div", { className: "grid-3" },
                React.createElement("button", { className: "btn ok", onClick: () => { setHp(h => Math.min(maxHp, h + Math.round(maxHp * 0.45))); advanceFloor(sanctuaryOpen); setSanctuaryOpen(null); } }, "\u4F11\u606F\uFF08\u56DE 45% \u751F\u547D\uFF09"),
                React.createElement("button", { className: "btn primary", onClick: () => { setMadness(m => Math.max(0, m - 35)); advanceFloor(sanctuaryOpen); setSanctuaryOpen(null); } }, "\u51A5\u60F3\uFF08\u5931\u63A7 -35%\uFF09"),
                React.createElement("button", { className: "btn danger", disabled: seq <= 4 || digestion < 40 || promotionsThisAct >= 2, onClick: () => { if (promoteSeq()) {
                        advanceFloor(sanctuaryOpen);
                        setSanctuaryOpen(null);
                    } } },
                    "\u6649\u5347\u5100\u5F0F\uFF08\u6D88\u5316 40\uFF5C\u672C\u5E55 ",
                    promotionsThisAct,
                    "/2\uFF09")))),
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
                    React.createElement("span", { className: "tag gold" },
                        c.cost,
                        " \u9748\u6027"),
                    React.createElement("p", { style: { fontSize: 12, color: "var(--muted)", margin: 0 } }, c.desc)))))))));
}
ReactDOM.createRoot(document.getElementById("root")).render(React.createElement(App, null));
