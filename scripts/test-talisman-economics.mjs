import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { createCharacterStateHarness, characterFixture } from './lib/character-state-harness.mjs';
import { readEnhancementSource, createEnhancementHarness } from './lib/enhancement-cache-harness.mjs';

const version = await readEnhancementSource();
const h = createCharacterStateHarness(version);
const c = h.context;
const { context: m } = createEnhancementHarness(version);
const near = (value, expected, tolerance = 1e-7) =>
    assert(Math.abs(value - expected) < tolerance, value + ' != ' + expected);
function load(context, names) {
    vm.runInContext(names.map(name => {
        assert(version.functions.has(name), name);
        return version.functions.get(name);
    }).join('\n'), context);
}
function block(start, end) {
    const a = version.source.indexOf(start);
    const b = version.source.indexOf(end, a);
    assert(a >= 0 && b > a);
    return version.source.slice(a, b);
}
vm.runInContext(block('    const DEFAULT_VIRTUAL_CONFIG =', '    function mooncakeCloneVirtualProfileValue(') +
    block('    const ENHANCE_DEFAULT_PARAMS =', '    function getBaseItemLevel('), c);
load(c, ['mooncakeCloneVirtualProfileValue', 'mooncakeCloneVirtualProfileValues', 'mooncakeGetVirtualProfileCommunityBuffEnabled',
    'mooncakeGetEffectiveEnhancingCommunityBuffLevel', 'mooncakeNormalizeVirtualEnhancingCommunityBuffLevel',
    'mooncakeGetCommunityEnhancingSpeedDefinition', 'mooncakeGetCommunityEnhancingSpeedBonusForLevel',
    'mooncakeBuildVirtualEnhanceParams', 'mooncakeGetEnhancingTeaParams', 'getPlayerEnhanceParams',
    'mooncakeSyncLoadoutForm', 'mooncakeGetVirtualEnhancingCommunityBuffLevel',
    'getDrinkConcentrationBonus', 'mooncakeGetArtisanMaterialMultiplier', 'mooncakeGetRecipeMaterialMultiplier',
    'mooncakeWithEnhancementParamsOverride', 'mooncakeCraftingProfileKey', 'mooncakeGetRefinementShardQuantity']);
Object.assign(c, {
    mooncakeEnhancementParamsOverride: null, mooncakePlayerEnhanceParamsCache: null,
    mooncakeIsEnhancingCommunityBuffEnabled: () => false, mooncakeGetFiberKey: () => 'fiber'
});
const action = '/action_types/enhancing';
const itemHrid = '/items/chaotic_flail';
const belt = '/items/orions_belt_refined', glove = '/items/explorers_gloves_refined';
const mod = (name, grade) => ({ hrid: '/talisman_modifiers/' + name, grade });
const stones = [
    [mod('enhancing_speed', 6), mod('skilling_speed', 6), mod('conservation', 6)],
    [mod('enhancing_speed', 3), mod('conservation', 5)], []
];
const ids = { 1: 91, 2: 92 };
const characterTalismans = stones.slice(0, 2).map((modifiers, i) =>
    ({ id: i + 91, talismanTypeHrid: '/talisman_types/skilling', modifiers, slotIndex: i + 1 }));
const initial = characterFixture();
const slots = {
    hands: [glove, 13], belt: [belt, 20], neck: ['/items/philosophers_necklace', 5],
    enhancing_tool: ['/items/celestial_enhancer', 19], body: ['/items/enhancers_top', 10],
    legs: ['/items/enhancers_bottoms', 10], pouch: ['/items/guzzling_pouch', 9], back: ['/items/chance_cape_refined', 10]
};
const wearableMap = {}, items = [];
for (const [slot, [hrid, level]] of Object.entries(slots)) {
    wearableMap['/item_locations/' + slot] = 'one::/item_locations/inventory::' + hrid + '::' + level;
    items.push({ itemHrid: hrid, itemLocationHrid: '/item_locations/inventory', enhancementLevel: level, count: 1 });
}
items.push({ itemHrid: '/items/enchanted_gloves', itemLocationHrid: '/item_locations/hands', enhancementLevel: 13, count: 1 });
const profile = { id: 9, name: 'Test', actionTypeHrid: action, wearableMap, talismanIdMap: ids, isDefault: true };
const blank = { ...profile, id: 8, isDefault: false, talismanIdMap: undefined };
const loadouts = { 9: profile, 8: blank };
const skill = { skillHrid: '/skills/enhancing', level: 152 };
const fixture = { ...initial, characterItems: items, characterTalismans, characterLoadoutMap: loadouts,
    characterSkills: [skill, {skillHrid:'/skills/total_level',level:1800}, {skillHrid:'/skills/alchemy',level:130}],
    guildActionTypeBuffsMap: { [action]: [{typeHrid:'/buff_types/action_speed',flatBoost:0.025}] },
    achievementActionTypeBuffsMap: { [action]: [{uniqueHrid:'/buff_uniques/achievement_champion_enhancing'}] }
};
const metadata = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : {
    itemDetailMap: { '/items/celestial_enhancer': { equipmentDetail: { noncombatStats: { enhancingSuccess: 0.042 } } } }
};
c.mooncakeGearDefinitions = metadata;
c.itemDetailMap = metadata.itemDetailMap;
h.feed(fixture);
const live = c.getPlayerEnhanceParams();
assert.equal(live.enhancing_level, 152);
near(live.glove_bonus, 23.328);
near(live.talisman_speed, 22.912);
near(live.belt_power, 43.2);
near(live.conservation, 11.456);
near(live.enhancer_bonus, 7.9884);
assert.equal(live.champion_achievement, true);
assert.equal(c.mooncakeActionGear(action).incomplete, false);
for (const { values } of vm.runInContext('MOONCAKE_VIRTUAL_EQUIPMENT_PRESETS', c)) {
    const params = c.mooncakeBuildVirtualEnhanceParams(values);
    assert.equal(c.mooncakeVirtualGearStats(values).warning, '');
    near(params.glove_bonus, 24.3324);
    near(params.belt_power, 29.8944);
    near(params.talisman_speed, 20.783104);
    near(params.conservation, 10.391552);
    near(params.guild_shrine_speed_bonus, 3.5);
}
assert.deepEqual({ ...c.getPlayerEnhanceParams() }, { ...live }, 'checking rivals must preserve active gear');
const virtual = { enabled: true, enhancing_level: 152, laboratory_level: 8, enhancer_level: 19,
    necklace_level: 5, glove_hrid: glove, glove_level: 13, belt_hrid: belt, belt_level: 20,
    talismans: stones, enhancers_top_level: 10, enhancers_bottom_level: 10, tea_type: 'ultra',
    chance_cape_type: 'refined', chance_cape_level: 10, drink_pouch_level: 9, champion_achievement: true };
c.config.virtual = virtual;
assert.deepEqual({ ...c.getPlayerEnhanceParams() }, { ...live });
assert.deepEqual({ ...c.mooncakeBuildVirtualEnhanceParams(virtual) }, { ...live });
c.config.virtual = { enabled: false };
const setAction = id => h.feed({type:'actions_updated', endCharacterActions:[{...initial.characterActions[0], characterLoadoutID:id}]});
setAction(0);
near(c.getPlayerEnhanceParams().glove_bonus, 14.4);
assert.equal(c.getPlayerEnhanceParams().talisman_speed, 0);
setAction(8);
assert(c.mooncakeActionGear(action).incomplete);
assert.equal(c.getPlayerEnhanceParams().conservation, 0);
const fakePanel = {fiber:{stateNode:{state:{selectedCharacterLoadoutId:9},props:{actionDetail:{type:action}}}}};
c.mooncakeSyncLoadoutForm(fakePanel);
near(c.getPlayerEnhanceParams().talisman_speed, 22.912);
c.mooncakeSyncLoadoutForm(null);
assert.equal(c.getPlayerEnhanceParams().talisman_speed, 0);
setAction(9);
h.feed({type:'talismans_updated',endCharacterTalismans:[{...characterTalismans[0],characterID:42,modifiers:[]}]});
h.feed({type:'talismans_updated',characterID:42,deletedTalismanIds:[92]});
near(c.getPlayerEnhanceParams().talisman_speed, 22.912);
h.feed({type:'talismans_updated',characterTalismans:[...characterTalismans, {...characterTalismans[0],characterID:42,modifiers:[]}]});
near(c.getPlayerEnhanceParams().talisman_speed, 22.912);
h.feed({type:'talismans_updated', deletedTalismanIds:[91]});
assert(c.mooncakeActionGear(action).incomplete);
near(c.getPlayerEnhanceParams().talisman_speed, 5.728);
h.feed({type:'talismans_updated', endCharacterTalismans:[characterTalismans[0]]});
near(c.getPlayerEnhanceParams().talisman_speed, 22.912);
h.feed({type:'loadouts_updated', characterLoadoutMap:{9:{...profile,talismanIdMap:{1:91,2:91}}}});
near(c.getPlayerEnhanceParams().talisman_speed, 17.184);
assert(c.mooncakeActionGear(action).incomplete);
h.feed({type:'loadouts_updated',characterLoadoutMap:loadouts});
near(c.mooncakeTalismanStats({itemHrid:belt,enhancementLevel:20},stones,'/action_types/tailoring').talismanSpeed, 5.728);
const mixed = [[mod('enhancing_speed',6),mod('skilling_speed',6),mod('conservation',6),mod('alchemy_speed',5)]];
const sample = { itemHrid:'/items/orions_belt', enhancementLevel:10 };
near(c.mooncakeTalismanStats(sample,mixed).talismanSpeed,15.096);
near(c.mooncakeTalismanStats(sample,[mixed[0],mixed[0],mixed[0]]).talismanSpeed,45.288);
near(c.mooncakeTalismanStats(sample,[mixed[0],mixed[0],mixed[0]]).conservation,10.064);

// A change to tailoring must reprice its recipes, leaving enhancement and
// mirror crafting on their respective profiles. Explicit no-loadout uses
// equipped gear and must not select the sole saved loadout.
const tailoring = '/actions/tailoring/explorers_gloves_refined';
const recipeFactor = () => c.mooncakeGetRecipeMaterialMultiplier(glove, .9, tailoring);
const production = { ...profile, id: 11, actionTypeHrid: '/action_types/tailoring', isDefault: false };
h.feed({type:'loadouts_updated',characterLoadoutMap:{...loadouts,11:production}});
near(recipeFactor(), .9);
const selectProduction = id => h.feed({type:'actions_updated',endCharacterActions:[
    {id:2,ordinal:1,actionHrid:tailoring,characterLoadoutID:id,isDone:false}
]});
const before = c.mooncakeCharacterCalcSignature;
selectProduction(11);
assert.notEqual(c.mooncakeCharacterCalcSignature, before);
near(recipeFactor(), .88748);
near(c.mooncakeGetRefinementShardQuantity(150, tailoring), 133.122);
near(c.mooncakeGetArtisanMaterialMultiplier('/actions/crafting/philosophers_mirror'), .9);
near(c.getPlayerEnhanceParams().talisman_speed,22.912);
const signatureCount = h.counts.signatureBuilds;
h.feed({type:'items_updated',endCharacterItems:[{itemHrid:'/items/milk',itemLocationHrid:'/item_locations/inventory',enhancementLevel:0,count:12}]});
assert.equal(h.counts.signatureBuilds,signatureCount,'unrelated new inventory stacks must not rebuild loadouts');
const liveKey = c.mooncakeCraftingProfileKey();
for (const bonus of [0,20]) {
    c.mooncakeWithEnhancementParamsOverride({ drink_concentration_bonus:bonus }, () => {
        near(recipeFactor(), .9 - bonus * .001);
        assert.notEqual(c.mooncakeCraftingProfileKey(), liveKey);
    });
    near(recipeFactor(), .88748);
}
selectProduction(0);
near(recipeFactor(), .9);
c.config.virtual = { ...virtual, drink_pouch_level: 20 };
near(recipeFactor(), .88);
c.mooncakeWithEnhancementParamsOverride({ drink_concentration_bonus:0 }, () => near(recipeFactor(),.9));
c.config.virtual = {enabled:false};
if (metadata.skillDetailMap) {
    h.feed({type:'skills_updated',endCharacterSkills:[{skillHrid:'/skills/alchemy',level:114}]});
    near(c.getPlayerEnhanceParams().glove_bonus,0);
    h.feed({type:'skills_updated',endCharacterSkills:[{skillHrid:'/skills/alchemy',level:115}]});
    near(c.getPlayerEnhanceParams().glove_bonus,23.328);
}

load(m, ['mooncakeProtectionConsumption','mooncakeGetProtectionQuotes','mooncakeBuildEnhancementCostContext','mooncakeBuildTraditionalUnitPlans','mooncakeGetEnhanceExpectedUse']);
m.player = live;
m.getBaseItemLevel = () => 95;
const protection = '/items/chaotic_chain';
m.getProtectionItems = () => [protection];
m.getEnhancementCosts = () => [{itemHrid:'perAction', count:1}];
function plans() {
    const ctx = m.mooncakeBuildEnhancementCostContext(itemHrid, {}, {
        resolveBaseItemPrice: () => 246104038, resolveProtectionPrice: () => 8670000,
        resolveMaterialPrice: () => 18 * 616 + 8 * 4736 + 8 * 872 + 1692 + 4815
    });
    return m.mooncakeBuildTraditionalUnitPlans(ctx,10).find(plan => plan.protectAt === 7);
}
const route = plans();
const triggers = m.Enhancelate(itemHrid,10,7).protectCount;
near(triggers,12.66992037734);
near(route.expectedActions,2144.212437);
near(route.expectedProtects,11.2184543);
near(route.totalCost,477293401,1);
near(route.totalTimeHours*3600,9325.9471,0.01);
near((550e6 * 0.96 - route.totalCost) / route.totalTimeHours,19573750,1);
near(m.mooncakeGetEnhanceExpectedUse(itemHrid,10,7,protection).expectedProtectQty,route.expectedProtects);
near(m.mooncakeProtectionConsumption(3,'/items/philosophers_mirror'),3);
near(m.mooncakeProtectionConsumption(3,'/items/mirror_of_protection'),3*0.88544);
const mirror = '/items/philosophers_mirror';
assert.equal(m.mooncakeGetEnhanceExpectedUse(itemHrid,2,2,mirror,1),null);
const step = m.mooncakeGetEnhanceExpectedUse(itemHrid,10,10,mirror,9);
near(step.actions,1);
near(step.expectedProtectQty,1);
const two = m.mooncakeGetEnhanceExpectedUse(itemHrid,10,10,mirror,8);
near(two.actions,2 - .01 * 1.1252);
near(two.expectedProtectQty,two.actions);
Object.assign(m, {
    isZH: true, MOONCAKE_PHILOSOPHERS_MIRROR_HRID: mirror,
    mooncakeGetEnhanceProtectionSlot: () => ({}), mooncakeGetItemIdFromSlot: () => mirror,
    mooncakeNormalizeItemIdToHrid: hrid => hrid, mooncakeGetItemDetailOfHrid: () => ({}),
    mooncakeEnhanceCurrentPlanState: {key:[itemHrid,10,10,mirror].join('|')},
    mooncakeGetEnhanceBaseItemLevel: () => 8, mooncakeGetItemHridFromContainer: () => itemHrid,
    getItemName: id => id, mooncakeGetEnhanceMaterialAvailability: () => ({effectiveOwned:0,cartQuantity:0})
});
load(m,['mooncakeGetEnhanceProtectionHrid','mooncakeGetEnhanceCurrentActionRequirements',
    'mooncakeParseEnhanceRequirementNumbers','mooncakeCalculateEnhancePlanRequirements','mooncakeAddEnhancePlanRequirementsToCart']);
const panel = {querySelector:() => ({querySelectorAll:() => [{textContent:'0 / 1'}]})};
assert.equal(m.mooncakeGetEnhanceProtectionHrid(panel,itemHrid,true),mirror);
assert.equal(m.mooncakeGetEnhanceProtectionHrid(panel,itemHrid),null,'never add mirrors to ordinary recommendation choices');
let cart;
m.mooncakeGetShoppingApi = () => ({getCartItem(){},addToCart(rows){cart=rows;return {ok:true,added:rows.length}}});
m.mooncakeAddEnhancePlanRequirementsToCart(panel,2,[{itemHrid:mirror,quantity:2,enhancementLevel:0}]);
assert.deepEqual(Array.from(cart, row => [row.itemHrid,row.enhancementLevel,row.quantity]),[[itemHrid,7,1],[mirror,0,2]]);
m.player = {...live,conservation:0};
const noSaving = plans();
near(noSaving.expectedProtects,triggers);
near(noSaving.totalTimeHours,route.totalTimeHours);
near(noSaving.materialCost,route.materialCost);
near(noSaving.totalCost - route.totalCost, triggers * 0.11456 * 8670000,0.001);
m.player = {...live,talisman_speed:60,enhancing_level:200};
m.getBaseItemLevel = () => 1;
assert.equal(m.calcEnhancingSecondsPerAction(itemHrid),3);
console.log('PASS loadout and talisman calculations, real vs virtual, mixed-speed lines, savings and mirrors');
