import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { source, functions } = await readEnhancementSource();
const entries = [
    ['constellation_refinement_shard', 'Constellation Refinement Shard', '星座精炼碎片'],
    ['gemini_sigil', 'Gemini Sigil', '双子印记'],
    ['gemini_gloves', 'Gemini Gloves', '双子手套'],
    ['gemini_gloves_refined', 'Gemini Gloves ★', '双子手套 ★'],
    ['explorers_watch_refined', "Explorer's Watch ★", '探索家手环 ★'],
    ['orions_belt_refined', "Orion's Belt ★", '猎户腰带 ★'],
    ['dragon_leather', 'Dragon Leather', '龙皮革'],
    ['expert_talisman_core', 'Expert Talisman Core', '专家符石核心'],
    ['chaos_rune', 'Chaos Rune', '混沌符文'],
    ['binding_orb', 'Binding Orb', '锁定灵珠'],
    ['gold_guild_credit', 'Gold Guild Credit', '金色公会信用点']
];
const details = Object.fromEntries(entries.map(([key, name]) => ['/items/' + key, { name }]));
const c = vm.createContext({ isZH:true, itemDetailMap:null, getInitClientData: () => ({itemDetailMap: details}),
    mooncakeCharacterId: null, mooncakeLootSource: { owner:null, rows:new Map() } });
const names = source.slice(source.indexOf('    const ZHItemNames ='), source.indexOf('    const SUCCESS_RATE ='));
vm.runInContext([names, ...['getItemName', 'mooncakeGetMarketTradeLogItemName', 'parseEnhancementLoot',
    'mooncakeLootRows', 'mooncakeLootStartText', 'mooncakeLootDuration',
    'mooncakeParseLootQuantity', 'mooncakeNormalizeAlchemyActionKey', 'mooncakeParseAlchemyTitle'].map(name => functions.get(name))].join('\n'), c);
for (const [key, en, zh] of entries) {
    const hrid = '/items/' + key;
    assert.equal(c.getItemHrid(en), hrid);
    assert.equal(c.getItemHrid(zh), hrid);
    for (const isZH of [true, false]) {
        c.isZH = isZH;
        assert.equal(c.getItemName(hrid), isZH ? zh : en);
        assert.equal(c.mooncakeGetMarketTradeLogItemName(hrid), isZH ? zh : en);
    }
}
c.isZH = true;
const all = vm.runInContext('Object.entries(ZHItemNames)', c);
assert.ok(all.length >= 1019);
for (const [hrid, name] of all) assert.equal(c.getItemHrid(name), hrid, name);
assert.equal(c.getItemHrid('阴森斗篷（精） +12'), '/items/sinister_cape_refined');
assert.equal(c.getItemHrid('采集封印'), '/items/seal_of_gathering');
assert.equal(c.getItemHrid('双子印记 ★'), '/items/gemini_sigil');
for (const [label, expected] of [
    ['双子手套 +12 ★', 'gemini_gloves'], ['★ 双子手套★ +12 ★', 'gemini_gloves_refined'],
    ['Gemini Gloves ★ +12', 'gemini_gloves_refined'], ['Gemini Gloves +12 ☆', 'gemini_gloves']
]) {
    const parsed = c.parseEnhancementLoot({
        querySelector: key => key === 'div' ? null : { textContent: '强化 - ' + label + ' (10)' },
        querySelectorAll: () => []
    });
    assert.equal(parsed.itemHrid, '/items/' + expected);
    assert.equal(parsed.startLevel, 12);
    const alchemy = c.mooncakeParseAlchemyTitle('炼金 - 分解：' + label + ' (10)');
    assert.equal(alchemy.inputEnhancementLevel, 12);
    assert.equal(c.getItemHrid(alchemy.inputLabel), '/items/' + expected);
}
console.log('PASS: ' + all.length + ' Chinese item names, English labels, legacy names, refinement and favorite markers.');
