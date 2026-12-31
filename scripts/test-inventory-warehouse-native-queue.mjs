import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8');
const functions = ['mooncakeCollectionValues', 'mooncakeInventoryCharacterItems',
    'mooncakeWarehouseNormalizeItemHrid', 'mooncakeWarehouseNormalizeLevel',
    'mooncakeWarehouseIdentityKey', 'mooncakeWarehouseQueueInventoryPrefix', 'mooncakeWarehouseGetQueuePreviewRecords'];
const context = vm.createContext({Map, Set, characterInventoryItems:[]});
for (const name of functions) {
    const start = source.indexOf(`    function ${name}(`);
    assert(start >= 0, `${name} exists`);
    const end = source.indexOf('\n    function ', start + 1);
    vm.runInContext(source.slice(start, end), context);
}
const collect = context.mooncakeWarehouseGetQueuePreviewRecords;
const item = (hrid, level, count = 1, location = '/item_locations/inventory') => ({
    itemHrid:hrid, enhancementLevel:level, count, itemLocationHrid:location,
    hash:`${location}::${hrid}::${level}`, id:`${hrid}:${level}`
});
const equipment = {itemHrid:'/items/hat', enhancementLevel:3, group:'equipment', actionKey:'id:100', actionIndexes:[0]};
const material = {itemHrid:'/items/cloth', enhancementLevel:0, group:'material'};
const protection = {itemHrid:'/items/mirror', enhancementLevel:0, group:'protection'};
const section = {sourceQueue:{equipment:[equipment], protection:[protection], materials:[material, material, {...protection, group:'material'}]}};
const hat = item('/items/hat',3), cloth = item('/items/cloth',0,100), mirror = item('/items/mirror',0,5);
const fullInventory = new Map([hat,cloth,mirror,item('/items/hat',8),item('/items/cloth',0,999,'/item_locations/head')].map(entry => [entry.hash,entry]));

// No DOM, visible inventory entries, category or expanded group is supplied.
const records = collect(section, fullInventory);
assert.equal(records.length,3, 'shared materials/protection should appear once');
assert.equal(records[0].item,hat, 'retain the complete native item including hash/id');
assert.equal(records[1].item,mirror);
assert.equal(records[2].item,cloth, 'ignore items outside the inventory');
assert(records.every(record => record.available));
const nativeMap = new Map([hat, cloth, mirror].map(entry => {
    const native = { ...entry, hash: `42::${entry.hash}` };
    return [native.hash, native];
}));
assert.deepEqual(Array.from(collect(section, nativeMap, nativeMap, 42), record => record.item.hash),
    [hat, mirror, cloth].map(entry => `42::${entry.hash}`), 'match all queue identities directly in the canonical game Map');

const upgraded = item('/items/hat',4);
const next = collect({...section, sourceQueue:{...section.sourceQueue, equipment:[{...equipment, enhancementLevel:4}]}},[upgraded,cloth,mirror]);
assert.equal(next[0].previewKey,records[0].previewKey, 'enhancement must preserve native component identity');
assert.equal(next[0].item.hash,upgraded.hash);
assert.equal(next[0].enhancementLevel,4);

// The queue lists actions, but the preview lists the inventory stacks they use.
const trident = item('/items/blooming_trident', 0, 4);
const queuedTrident = n => ({
    ...equipment, itemHrid: trident.itemHrid, enhancementLevel: 0, itemHash: trident.hash,
    actionKey: 'id:' + n, actionIndexes: [n - 1]
});
const repeated = {sourceQueue: {
    equipment: [equipment, queuedTrident(4), queuedTrident(5)],
    protection: [protection], materials: [material, material], actionCount: 3
}};
const stacked = collect(repeated, [hat, trident, mirror, cloth]);
assert.deepEqual(Array.from(stacked, row => row.item), [hat, trident, mirror, cloth],
    'two identical queued tridents share one native card, with all other stacks in order');
assert.equal(stacked[1].item.count, 4, 'the real stock is neither the number of actions nor their sum');
assert.equal(stacked[1].previewKey, 'equipment:id:4');
assert.equal(repeated.sourceQueue.equipment.length, 3, 'merging previews must not remove actions');
assert.equal(repeated.sourceQueue.actionCount, 3);
const missingTridents = collect(repeated, [hat, mirror, cloth]).filter(row => row.itemHrid === trident.itemHrid);
assert.equal(missingTridents.length, 1);
assert.equal(missingTridents[0].available, false);
assert.equal(missingTridents[0].item.count, 0);
const direct = new Map([['42::' + trident.hash, trident]]);
assert.equal(collect(repeated, direct, direct, 42).filter(row => row.item === trident).length, 1);

// Split again when the active equipment leaves the queued stack, without
// replacing the active card or changing the material/protection keys.
const twoHats = level => collect({sourceQueue: {...section.sourceQueue, equipment: [
    { ...equipment, enhancementLevel: level }, { ...equipment, actionKey: 'id:101', actionIndexes: [1] }
]}}, [hat, upgraded, cloth, mirror]);
const mergedHats = twoHats(3), splitHats = twoHats(4);
assert.deepEqual(Array.from(mergedHats, row => row.item), [hat, mirror, cloth]);
assert.deepEqual(Array.from(splitHats, row => row.item), [upgraded, hat, mirror, cloth]);
assert.deepEqual(Array.from(mergedHats, row => row.previewKey),
    Array.from(splitHats, row => row.previewKey).filter(key => key !== 'equipment:id:101'));

const missing = collect(section, [item('/items/hat',3,0), cloth]);
assert.equal(missing[0].available,false);
assert.equal(missing[0].item.count,0, 'never fabricate inventory availability');
assert.equal(missing[0].item.hash,undefined, 'missing items must not expose a stale actionable hash');
assert.equal(missing[0].previewKey,records[0].previewKey, 'temporary missing data must not recreate the card');
assert.equal(missing[1].item.count,0, 'depleted protection still has a zero-count card');

const reconciling = {sourceQueue:{equipment:[{...equipment,allowLevelReconcile:true}],protection:[],materials:[]}};
assert.equal(collect(reconciling,[upgraded])[0].item,upgraded, 'brief action-result handoff resolves the unique changed level');
assert.equal(collect(reconciling,[upgraded,item('/items/hat',8)])[0].available,false, 'ambiguous levels must not select the wrong equipment');
assert.equal(collect(section,[upgraded])[0].available,false, 'outside the handoff window do not guess another level');

// The result and the native Inventory owner may reach a render in different
// frames, especially when multiple levels of the same equipment are owned.
const handoffEquipment = {...equipment,enhancementLevel:4,itemHash:upgraded.hash,allowLevelReconcile:true};
const handoffSection = {sourceQueue:{equipment:[handoffEquipment],protection:[],materials:[]}};
const rawResult = {...upgraded};delete rawResult.hash;
const pending = collect(handoffSection,fullInventory,[rawResult])[0];
assert.equal(pending.available,true,'confirmed enhancement result must not briefly become a zero-count card');
assert.equal(pending.item.count,1);
assert.equal(pending.item.enhancementLevel,4);
assert.equal(pending.item.hash,upgraded.hash,'raw packets must use the updated action hash for native clicks');
assert.equal(pending.previewKey,records[0].previewKey,'result/native-data handoff must retain the component');
const combined = collect(handoffSection,[{...upgraded,count:5}],[{...rawResult,count:6}])[0];
assert.equal(combined.item.count,6,'a result joining an existing stack must use the confirmed count');
const earlier = {...equipment, actionKey:'id:99', enhancementLevel:4};
const late = collect({sourceQueue:{equipment:[earlier, handoffEquipment], protection:[], materials:[]}},
    [{...upgraded,count:5}], [{...rawResult,count:6}]);
assert.equal(late.length,1);
assert.equal(late[0].previewKey,'equipment:id:99');
assert.equal(late[0].item.count,6,'an overlapping later result must take precedence over stale native stock');
assert.equal(late[0].item.hash,upgraded.hash);
const fallback = collect({sourceQueue:{equipment:[{...equipment,allowLevelReconcile:true}, earlier],
    protection:[], materials:[]}}, [upgraded]);
assert.equal(fallback.length,1,'use the resolved level when the only matching inventory stack has changed');
assert.equal(fallback[0].item,upgraded);
assert.equal(collect({...handoffSection,sourceQueue:{...handoffSection.sourceQueue,
    equipment:[{...handoffEquipment,allowLevelReconcile:false}]}},fullInventory,[rawResult])[0].available,false,
    'after handoff use native availability rather than an old result snapshot');
assert.equal(collect(handoffSection,fullInventory,[{...rawResult,count:0}])[0].available,false,
    'a depleted result must not fabricate availability');
assert.equal(collect(handoffSection,fullInventory,[{...rawResult,itemLocationHrid:'/item_locations/head'}])[0].available,false,
    'an equipped item must not be treated as inventory');
assert.equal(collect({...handoffSection,sourceQueue:{...handoffSection.sourceQueue,
    equipment:[{...handoffEquipment,itemHash:undefined}]}},fullInventory,[rawResult])[0].available,false,
    'without an action hash do not enable native actions using a guessed identity');
assert.equal(collect(null,fullInventory).length,0);
assert.equal(collect({sourceQueue:{equipment:[],protection:[],materials:[]}},fullInventory).length,0);

// Use the production action reducer and a clock that can run through an
// entire attempt without any React poll, as happens in incremental mode.
{
    let now = 1000, timerId = 0;
    const pending = new Map();
    const c = vm.createContext({
        Date: { now: () => now },
        window: { addEventListener() {} },
        setTimeout(fn, ms) { pending.set(++timerId, { fn, at: now + ms }); return timerId; },
        clearTimeout(id) { pending.delete(id); },
        getEnhancementCosts: () => [{ itemHrid: cloth.itemHrid }],
        mooncakeIsEnhancementInventoryWarehouseEnabled: () => true,
        mooncakeScheduleWarehouseRender() {}, mooncakeScheduleCharacterStateSync() {},
        mooncakeSyncActionGear() {},
        mooncakeScheduleEnhancementStopReminder() {}, updateMooncakeEnhanceSnapshotFromAction() {},
        MOONCAKE_WAREHOUSE_SECTION_QUEUE: 'queue', mooncakeWarehouseQueuePlan: null,
        itemDetailMap: {}, characterInventoryItems: [hat, cloth, mirror]
    });
    const block = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
    vm.runInContext([
        block('    let mooncakeCharacterActions =', '    let mooncakeWarehouseInventoryStateSignature'),
        block('    function mooncakeGetCharacterActionKey(', '    const selectedEnhancements'),
        block('    function parseMooncakeEnhanceItemHash(', '    function updateMooncakeEnhanceSnapshotFromAction('),
        block('    function mooncakeWarehouseBuildQueueRecords(', '    function mooncakeWarehouseCompareSort('),
        ...functions.map(name => block(`    function ${name}(`, '\n    function '))
    ].join('\n'), c);
    const advance = ms => {
        now += ms;
        for (const [id, timer] of pending) if (timer.at <= now) {
            pending.delete(id);
            timer.fn();
        }
    };
    const first = { id: 100, actionHrid: '/actions/enhancing/enhance', ordinal: 0,
        primaryItemHash: hat.hash, secondaryItemHash: mirror.hash, isDone: false };
    const second = { ...first, id: 101, ordinal: 1, primaryItemHash: item('/items/boots', 0).hash };
    const read = () => c.mooncakeWarehouseGetQueuePreviewRecords({ sourceQueue: c.mooncakeWarehouseGetQueuePlan() });
    c.mooncakeReplaceCharacterActions([first, second], 'websocket-init');
    const cardKeys = () => Array.from(read(), row => row.previewKey);
    const originalKeys = cardKeys();
    assert.equal(originalKeys.length, 4);
    let before = hat;
    for (const level of [4, 3, 0, 1, 3]) {
        const after = item(hat.itemHrid, level);
        c.mooncakeApplyCompletedCharacterAction({ ...first, primaryItemHash: before.hash },
            [{ ...before, count: 0 }, after]);
        c.characterInventoryItems = [after, cloth, mirror];
        assert.deepEqual(cardKeys(), originalKeys);
        advance(4500);
        assert.deepEqual(cardKeys(), originalKeys, 'the result handoff must not evict a running equipment card');
        assert.equal(read()[0].item.hash, after.hash);
        assert.equal(read()[0].allowLevelReconcile, false);
        assert.equal(read()[0].available, true);
        before = after;
    }
    c.mooncakeReplaceCharacterActions([{ ...first, primaryItemHash: null }, second], 'react');
    assert.deepEqual(cardKeys(), originalKeys, 'a partial same-ID action snapshot keeps the active equipment');
    c.mooncakeApplyCompletedCharacterAction(first, []);
    c.mooncakeMergeCharacterActionUpdates([{ id: 100, isDone: true }], 'websocket-actions');
    assert.deepEqual(cardKeys(), originalKeys.slice(1));
    c.mooncakeApplyCompletedCharacterAction(first, [upgraded]);
    advance(4500);
    assert.deepEqual(cardKeys(), originalKeys.slice(1), 'a late result cannot resurrect a cancelled action');
    c.mooncakeApplyCompletedCharacterAction({ ...second, isDone: true }, []);
    advance(4500);
    assert.equal(read().length, 0, 'a terminal action does not persist without further packets');
    assert.equal(pending.size, 0, 'the result timer is not a poller');

    const a = {...first, id:104, primaryItemHash:trident.hash, enhancingMaxLevel:10};
    const b = {...a, id:105, ordinal:2, enhancingMaxLevel:12, secondaryItemHash:trident.hash};
    c.characterInventoryItems = [trident, hat, mirror, cloth];
    c.mooncakeReplaceCharacterActions([a, {...first, id:106, ordinal:1}, b], 'websocket-init');
    assert.equal(c.mooncakeWarehouseGetQueuePlan().actionCount,3);
    assert.deepEqual(Array.from(read(), row => row.item), [trident, hat, mirror, cloth],
        'nonadjacent actions, different targets and self-protection still draw one card per stack');
    c.mooncakeMergeCharacterActionUpdates([{id:a.id, isDone:true}], 'websocket-actions');
    assert.equal(c.mooncakeWarehouseGetQueuePlan().actionCount,2);
    assert.deepEqual(Array.from(read(), row => row.item), [hat, trident, mirror, cloth],
        'removing the earlier action keeps the remaining copy in queue order');
    c.mooncakeMergeCharacterActionUpdates([{id:b.id, isDone:true}], 'websocket-actions');
    assert.deepEqual(Array.from(read(), row => row.item), [hat, mirror, cloth]);
}

// Native category views have no custom layout root. Hiding the inventory must
// retain its visibility observer; an unmounted inventory must clean up instead.
let observed = 0, restored = 0, stopped = 0;
Object.assign(context, {
    document:{hidden:false}, console,
    mooncakeIsEnhancementInventoryWarehouseEnabled:() => true,
    mooncakeWarehouseHasSunnyConflict:() => false,
    mooncakeWarehouseFindInventoryRoot:() => null,
    mooncakeIsExternalProfitPanelNode:() => false,
    mooncakeWarehouseObserveInventoryRoot:() => { observed++; },
    mooncakeWarehouseRestorePresentation:() => { restored++; },
    mooncakeWarehouseStopObservingInventoryRoot:() => { stopped++; },
    mooncakeWarehouseInventoryRoot:null,
    mooncakeWarehouseObservedRoot:{isConnected:true}
});
const renderStart = source.indexOf('    function mooncakeWarehouseRender(');
vm.runInContext(source.slice(renderStart,source.indexOf('\n    function ',renderStart + 1)),context);
context.mooncakeWarehouseRender();
assert.equal(observed,1, 'a hidden native inventory retains its visibility observer');
assert.equal(stopped,0);
context.mooncakeWarehouseObservedRoot.isConnected = false;
context.mooncakeWarehouseRender();
assert.equal(restored,1, 'unmounting a native category view cleans up its independent queue');
assert.equal(stopped,1);
console.log('Native queue data checks passed: independent inventory, deduplication, stable identity, depleted stock and level handoff.');
