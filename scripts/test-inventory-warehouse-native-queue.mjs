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
