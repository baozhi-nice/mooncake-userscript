import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { source, functions } = await readEnhancementSource();
const start = source.indexOf('    const mooncakeLootSource =');
const end = source.indexOf('    let mooncakeLootItemMenu =', start);
assert(start > 0 && end > start);
const filters = source.slice(source.indexOf('    const BLT_WS_MESSAGE_TYPES ='),
    source.indexOf('    const BLT_WS_MARKET_ITEM_HRID_PATTERN ='));
const frames = [];
let scans = 0, panel = true, renders = 0;
const c = vm.createContext({
    mooncakeCharacterId: '900', Date,
    getLootLogContainer: () => panel,
    requestAnimationFrame: fn => frames.push(fn),
    processLootLogs: () => ++renders,
    getItemHrid: name => name === '骑士盾' ? '/items/knights_aegis' : name.startsWith('/items/') ? name : null,
    mooncakeIsEnhanceableItem: hrid => hrid === '/items/knights_aegis'
});
vm.runInContext([filters, source.slice(start, end), ...[
    'mooncakeNormalizeEnhancementLootItemName', 'shouldParseBltWsMessage',
    'mooncakeHandleCharacterWebSocketMessage'
].map(key => functions.get(key))].join('\n'), c);

const hash = (name, lv, owner = '900') => [owner, '/item_locations/inventory', '/items/' + name, lv].join('::');
const record = (i, extra = {}) => ({
    actionHrid: '/actions/enhancing/enhance', characterActionId: 400 + i,
    startTime: new Date(1767232800000 + i * 1000).toISOString(),
    endTime: new Date(1767232854321 + i * 1000).toISOString(),
    primaryItemHash: hash('knights_aegis', 9), secondaryItemHash: hash('knights_ingot', 0),
    actionCount: 3, totalActiveMillis: 0, drops: { '/items/knights_aegis::8': 1,
        '/items/knights_aegis::9': 1, '/items/knights_aegis::10': 1, '/items/enhancing_essence::0': 7 },
    ...extra
});
function receive(lootLog) {
    const packet = { type: 'loot_log_updated', lootLog };
    assert(c.shouldParseBltWsMessage(JSON.stringify(packet)));
    assert.equal(c.mooncakeHandleCharacterWebSocketMessage(packet), true);
}
function stack(hrid, level, count) {
    return { querySelector(sel) {
        if (sel.includes('use')) return { getAttribute: () => 'icons.svg#' + hrid };
        if (sel.includes('Item_count')) return { textContent: count };
        if (sel.includes('Item_enhancementLevel') && level) return { textContent: '+' + level };
        return null;
    } };
}
function row(record, title = '强化 - 骑士盾 +9 (3)', en = false) {
    const stamp = new Date(record.startTime).toLocaleString();
    return {
        children: [{ textContent: title }, { textContent: en ? 'Start Time: ' + stamp : '#1 开始时间：' + stamp },
            { textContent: en ? 'Duration: 1d 2h 3m 4s' : '持续时间: 54s ⏱18s' }],
        querySelector(sel) {
            if (sel.startsWith('div > span')) return { textContent: title };
            if (sel.includes('itemDrops')) return { querySelectorAll() {
                scans++;
                return [stack('knights_aegis', 8, '1.25K'), stack('knights_aegis', 9, '20'),
                    stack('enhancing_essence', 0, '50'), stack('large_artisans_crate', 0, '2'),
                    stack('other', 8, '6')];
            } };
            return null;
        }
    };
}

const data = Array.from({ length: 50 }, (_, i) => record(i));
const first = row(data[0]);
receive(data.slice(0,20));
const before = c.mooncakeLootRawSignature(first);
receive(data.slice().reverse());
assert.equal(frames.length, 1);
assert.deepEqual(before, c.mooncakeLootRawSignature(first));
for (const r of data) {
    const parsed = c.parseEnhancementLoot(row(r));
    assert.equal(parsed.rawRecord, r);
    assert.equal(parsed.startLevel, 9);
    assert.equal(parsed.enhanceCount, 3);
    assert.equal(parsed.protectionHrid, '/items/knights_ingot');
    assert.equal(parsed.protectionLevel, 0);
    assert.equal(parsed.duration, 54.321);
    assert.deepEqual({ ...parsed.drops }, { 8:1, 9:1, 10:1 });
}
assert.equal(scans, 0, 'matching native records do not walk each item');
frames.shift()();
assert.equal(renders, 1);
receive(data);
assert.equal(frames.length, 0, 'reordered but unchanged records do not queue a redraw');
const changed = record(0, { totalActiveMillis: 20123, secondaryItemHash: hash('knights_aegis',2) });
receive([changed]);
const after = c.mooncakeLootRawSignature(first);
assert.equal(after[0], before[0]);
assert.notEqual(after[1], before[1]);
const updated = c.parseEnhancementLoot(row(changed, 'Enhancing - /items/knights_aegis +9 (3)', true));
assert.equal(updated.duration, 20.123);
assert.equal(updated.protectionLevel, 2);
assert.equal(c.parseEnhancementLoot(row(data[1])).rawRecord, null);
const noProtect = record(0,{secondaryItemHash:''});
receive([noProtect]);
assert.equal(c.parseEnhancementLoot(first).rawRecord, noProtect);
assert.equal(c.parseEnhancementLoot(first).protectionHrid, null);

for (const entries of [
    [data[0],changed], [record(0,{secondaryItemHash:hash('other',0,'901')})],
    [record(0,{primaryItemHash:hash('knights_aegis',9,'901')})],
    [record(0,{primaryItemHash:hash('knights_aegis',8)})],
    [record(0,{primaryItemHash:hash('other',9), drops:{'/items/other::0':3}})],
    [record(0,{actionCount:4, drops:{'/items/knights_aegis::0':4}})],
    [record(0,{actionHrid:'/actions/tailoring/other'})],
    [record(0,{drops:{'/items/knights_aegis::0::other':3}})],
    [record(0,{secondaryItemHash:false})],
    [record(0,{drops:{'/items/knights_aegis::0':2}})], []
]) {
    receive(entries);
    const parsed = c.parseEnhancementLoot(first);
    assert.equal(parsed.rawRecord, null);
    assert.equal(parsed.protectionHrid, null);
    assert.equal(parsed.duration, 54);
    assert.deepEqual({ ...parsed.drops }, {8:1250, 9:20});
}
const en = row(data[0],'Enhancing - Equipment +9 (1,270)', true);
assert.equal(c.parseEnhancementLoot(en).duration, 93784);
assert.equal(c.parseEnhancementLoot(en).enhanceCount, 1270);
receive(data);
c.mooncakeCharacterId = '901';
assert.equal(c.parseEnhancementLoot(first).rawRecord, null);
assert.notEqual(c.mooncakeLootRawSignature(first)[0], before[0]);
c.mooncakeCharacterId = '900';
assert.equal(c.parseEnhancementLoot(first).rawRecord, null);
frames.shift()();
panel = false;
receive(data);
assert.equal(frames.length, 0, 'no queued work without a mounted history');
console.log('PASS loot sources, active duration, duplicate detection, owner isolation, native-only fallback and refresh batching');

// Optional user-owned response, processed in memory only.
if (process.argv[2]) {
    const reply = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const enh = reply.lootLog.filter(r => r.actionHrid === '/actions/enhancing/enhance');
    assert(enh.length);
    c.mooncakeCharacterId = enh[0].primaryItemHash.split('::')[0];
    receive(reply.lootLog);
    for (const r of enh) {
        const [, , hrid, lv] = r.primaryItemHash.split('::');
        const title = '强化 - ' + hrid + (+lv ? ' +' + lv : '') + ' (' + r.actionCount + ')';
        const out = c.parseEnhancementLoot(row(r, title));
        assert.equal(out.rawRecord === r, true);
        assert.equal(Object.values(out.drops).reduce((n,k) => n+k,0), r.actionCount);
        assert.equal(out.protectionHrid, r.secondaryItemHash?.split('::')[2] || null);
    }
    console.log('PASS offline response checked (' + enh.length + ' enhancement records)');
}
