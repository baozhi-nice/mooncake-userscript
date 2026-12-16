import assert from 'node:assert/strict';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

// Compare the actual helpers, including result order and duplicate/hidden stacks.
// Only time local computations, never DOM work, networking or an entire game.
const ref = process.argv.find(arg => arg.startsWith('--baseline='))?.slice(11) || '624a444';
const versions = await Promise.all([readEnhancementSource(ref), readEnhancementSource()]);
const benchmark = process.argv.includes('--benchmark');
function compare(label, runs, count) {
    for (let i = 0; i < count; ++i) assert.deepEqual(runs[1](i), runs[0](i), label + ' ' + i);
    if (!benchmark) return;
    const samples = [[], []];
    for (let i = 0; i < 7; i++) {
        for (const k of i % 2 ? [0, 1] : [1, 0]) {
            const start = performance.now();
            for (let j = 0; j < count; ++j) runs[k](j);
            samples[k].push(performance.now() - start);
        }
    }
    const [old, current] = samples.map(values => values.sort((a,b) => a-b)[3]);
    console.log(label, count, old.toFixed(3), '→', current.toFixed(3), 'ms', (old / current).toFixed(1) + '×');
}
function extract(version, names, env, code) {
    const defs = names.split(/\s+/).map(name => version.functions.get(name)).filter(Boolean);
    return new Function(...Object.keys(env), defs.join('\n') + '\n' + code)(...Object.values(env));
}
const item = i => '/items/test_' + i;
const actions = Object.fromEntries(Array.from({length: 1600}, (_, i) => [
    '/actions/crafting/test_' + (i+1), {
        upgradeItemHrid: i % 3 ? item(i) : null,
        inputItems: [{itemHrid:item(i)}, {itemHrid:item(i)}],
        outputItems: [{itemHrid:item(i+1)}, {itemHrid:item(i+1)}]
    }
]));
actions.duplicate = {upgradeItemHrid:item(0),outputItems:[{itemHrid:item(2)}, {itemHrid:item(0)}]};
actions.refine = {upgradeItemHrid:item(2),inputItems:[{itemHrid:'/items/test_refinement_shard',count:5}],
    outputItems:[{itemHrid:item(2)+'_refined'}]};
let client = null;
const jump = versions.map(version => extract(version, `getCraftingRecipe mooncakeGetRefinementRelationIndex
    mooncakeFindUpgradeActionToHrid mooncakeFindAllUpgradeTargetsForHrid mooncakeFindRefineActionForHrid
    mooncakeCollectRecipeEquipmentJumpTargets mooncakeCollectRecipeJumpTargets`, {
    getInitClientData: () => client, mooncakeGetItemDetailOfHrid: () => ({}),
    mooncakeIsEnhanceableItem: () => true
}, 'let mooncakeRefinementRelationIndex; return mooncakeCollectRecipeJumpTargets;'));
assert.deepEqual(jump[0](item(2)), jump[1](item(2)));
client = { actionDetailMap: actions, shopItemDetailMap: {} };
for (const id of ['', item(0), item(1), item(2), item(2)+'_refined', item(9999)]) assert.deepEqual(jump[0](id), jump[1](id));
compare('Indexed market jumps, 1600 recipes', jump.map(fn => i => fn(item((i*137)%1600))), 160);
client = { actionDetailMap: {}, shopItemDetailMap: {} };
assert.deepEqual(jump[1](item(2)), {ups:[], downs:[], recipeEquipments:[]});

const enhance = 'system:enhance', materials = 'system:enhance-materials', unclassified = 'system:unclassified';
const stocks = Array.from({length:900}, (_,i) => ({
    itemHrid: item(i%600), enhancementLevel:i<600?0:7, count:1, itemLocationHrid:'/item_locations/inventory'
}));
const stack = stocks.concat(stocks.slice(0, 100));
const cards = stocks.filter((_,i) => i%4).map((entry, node) => ({...entry,node,aliasNodes:[node+1]}));
const categories = Array.from({length:12}, (_,i)=>({id:'custom:'+i,name:'Group '+i}));
const ids = [enhance, ...categories.map(c => c.id), materials].reverse();
const state = { categories, sectionOrder:ids, hiddenSections:{}, memberships:stocks.flatMap((entry,i) =>
    i%3 ? [{...entry, levelMode:i>=600?'exact':'all', categoryId:i%17?ids[1+i%13]:unclassified,createdAt:i%8}] : [])
};
const relations = new Map(stocks.filter((_,i) => i%5===0).map((entry,i) =>
    [entry.itemHrid+'\x01'+entry.enhancementLevel, {...entry, roles:new Set([i%2?'material':'protection'])}]));
const env = {
    MOONCAKE_WAREHOUSE_SECTION_ENHANCE:enhance, MOONCAKE_WAREHOUSE_SECTION_MATERIALS:materials,
    MOONCAKE_WAREHOUSE_SECTION_UNCLASSIFIED:unclassified, MOONCAKE_WAREHOUSE_SECTION_QUEUE:'system:current-queue',
    characterInventoryItems:stack, getItemName:hrid=>hrid, mooncakeWarehouseEnsureState:()=>state,
    mooncakeWarehouseBuildMaterialRelations:()=>relations, mooncakeWarehouseText:id=>id,
    mooncakeWarehouseGetSectionIcon:(_,ordinal)=>ordinal, mooncakeWarehouseCreateQueueSection:()=>null,
    mooncakeWarehouseGetPinnedLayoutSignature:()=>'', isZH:false
};
const models = versions.map(version=>extract(version, `mooncakeWarehouseBuildProjection mooncakeWarehouseBuildPresentationModel
    mooncakeWarehouseOrderSections mooncakeWarehouseGetCustomSectionOrdinal mooncakeWarehouseGetUnavailableSectionCount
    mooncakeWarehouseIdentityKey mooncakeWarehouseNormalizeItemHrid mooncakeWarehouseNormalizeLevel
    mooncakeWarehouseGetManualMembership mooncakeWarehouseGetMembershipIndex mooncakeWarehouseCompareSort
    mooncakeInventoryCharacterItems mooncakeCollectionValues mooncakeWarehouseUnavailableText`, env, `
    let mooncakeWarehouseMembershipIndex, mooncakeWarehouseMembershipIndexState;
    return nodes => mooncakeWarehouseBuildPresentationModel(mooncakeWarehouseBuildProjection(nodes,{}),
        {baseLeft:4,columns:6,columnStep:64,itemHeight:60,rowGap:4});`));
function run(fn,i) {
    state.activeSectionId=ids[i%ids.length];
    state.hiddenSections = {[ids[(i+3)%ids.length]]:true};
    return fn(i%11===0?[]:cards);
}
for (let i=0; i<56; i++) {
    const snapshot = model => [model.sections.map(s=>[s.id,s.ordinal,s.count,s.unavailableCount,
        s.records.map(r=>[r.key,r.role,r.node,r.aliasNodes])]),model.placements,model.rows,model.panelHeight];
    assert.deepEqual(snapshot(run(models[1],i)),snapshot(run(models[0],i)));
}
compare('Warehouse model, 1000 stacks, 12 custom groups', models.map(fn=>i=>run(fn,i).panelHeight), 14);
console.log('Market navigation and warehouse model parity OK against',ref);
