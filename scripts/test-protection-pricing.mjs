import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createMarketDependencyHarness } from './lib/market-dependency-harness.mjs';

// 2026-12-30 07:06 UTC order book. The synthetic profile reproduces the
// displayed +6 and +7 counts and material totals, not a saved character.
const source = await readEnhancementSource();
const h = createMarketDependencyHarness(source);
const c = h.context;
const shield = '/items/orions_shield', star = shield + '_refined';
const mirror = '/items/mirror_of_protection', light = '/items/orions_light';
const essence = '/items/constellation_essence', wood = '/items/arcane_lumber';
const shard = '/items/constellation_refinement_shard';
const recipe = { upgradeItemHrid: shield, retainAllEnhancement: true,
    inputItems: [{ itemHrid: shard, count: 100 }], outputItems: [{ itemHrid: star, count: 1 }] };
const detail = extras => ({ itemLevel: 95, protectionItemHrids: extras, enhancementCosts: [
    { itemHrid: essence, count: 12 }, { itemHrid: wood, count: 6 }, { itemHrid: '/items/coin', count: 4815 }
] });
Object.assign(c, {
    itemDetailMap: { [shield]: detail([light]), [star]: detail([light, shield]) },
    mooncakeEnsureItemDetailMap: () => c.itemDetailMap,
    getInitClientData: () => ({ actionDetailMap: { '/actions/crafting/orions_shield_refined': recipe } }),
    MOONCAKE_ENH_PROTECTION_NEAR_ASK_RATIO: .05, MOONCAKE_ENH_PROTECTION_NEAR_ASK_LIMIT: 3
});
vm.runInContext(['getProtectionItems', 'getEnhancementCosts', 'getBaseItemLevel', 'getCraftingRecipe',
    'mooncakeGetNearLowestAskProtectionCandidates'].map(k => source.functions.get(k)).join('\n'), c);
Object.assign(c.player, { enhancing_level: 155, laboratory_level: 8, enhancer_bonus: 7.88873,
    drink_concentration_bonus: 12.5, conservation: 6.0421, chance_cape_speed: 17.29 });
const quote = (a, b = -1) => ({ 0: { a, b } });
Object.assign(h.fixture.prices, {
    [shield]: quote(212e6, 196e6), [star]: quote(-1, 4032000), [light]: quote(22e6), [mirror]: quote(10040000, 10e6),
    [shard]: quote(12e6), [essence]: quote(2450), [wood]: quote(3456)
});
const market = c.getMarketData();
const context = (id = star) => c.mooncakeBuildGenericEnhancementCostContext(id, market);
const routes = (id = star) => h.pair(id, 12, id === star ? 2700e6 : 1560e6);
const plans = () => c.mooncakeBuildGenericEnhancementRouteCandidates(star, 12, market).traditionalRoutes;
const six = plans().find(plan => plan.protectAt === 6);
const regular = routes(shield).highestHourly, refined = routes().highestHourly;
assert.equal(refined.baseItemCost, 1277e6);
assert.equal(regular.baseItemCost, 212e6);
assert.equal(regular.hourlyWage.toFixed(0), '35775622');
assert.equal(six.expectedProtects.toFixed(1), '98.7');
assert.equal(Math.round(six.expectedProtects * 4032000 / 1000), 397856);
assert.equal(Math.round(six.protectCost / 1000), 990693);
assert.equal(Math.round(six.materialCost / 1000), 220515);
for (const plan of [regular, refined]) {
    assert.equal(plan.protectAt, 7);
    assert.equal(plan.protectionItemHrid, mirror);
    assert.equal(plan.minProtectCost, 10040000);
    assert.equal(plan.expectedProtects.toFixed(1), '58.1');
    assert.equal(Math.round(plan.protectCost / 1000), 583304);
    assert.equal(plan.protectCost, plan.expectedProtects * plan.minProtectCost);
    assert.equal(plan.profit, Math.floor(plan.sellPrice * .96) - plan.totalCost);
    assert.equal(plan.hourlyWage, plan.profit / plan.totalTimeHours);
}
assert.equal((refined.hourlyWage / 1e6).toFixed(2), '39.05');
assert.equal(routes().highestProfit.protectAt, 8);
assert.equal(routes().standardHourly.minProtectCost, 10040000);
console.log('PASS Orion shield and refined shield, unrounded protection, selected and alternative routes');

function checkWinner(id, price) {
    const ctx = context();
    assert.deepEqual([ctx.protectionItemHrid, ctx.minProtectCost], [id, price]);
    const quick = c.mooncakeGetNearLowestAskProtectionCandidates(star, market)[0];
    assert.deepEqual([quick?.hrid || null, quick?.ask || 0], [id, price]);
    for (const key of ['highestHourly', 'highestProfit', 'standardHourly']) {
        const plan = routes()[key];
        assert.equal(plan.minProtectCost, price);
        assert.equal(plan.protectionItemHrid, plan.expectedProtects > 0 ? id : null);
        assert.equal(plan.protectCost, price * plan.expectedProtects);
        if (!price) assert.equal(plan.expectedProtects, 0);
    }
}
h.update(star, 1, -1, 1);
checkWinner(mirror, 10040000);
h.update(star, 5e6, 1);
checkWinner(star, 5e6);
h.update(star, -1, 10040000);
checkWinner(mirror, 10040000);
h.update(light, 4e6, 1);
checkWinner(light, 4e6);
h.update(light, -1, 1);
checkWinner(mirror, 10040000);
h.update(mirror, -1, 2);
checkWinner(shield, 212e6);
h.update(shield, -1, 10e6);
h.update(star, 1250e6, 2);
checkWinner(star, 1250e6);
c.config.preferences.baseItemCostPricePolicy = { product: 'bid', material: ['ask'] };
h.update(star, -1, 100e6);
assert.equal(context().baseItemPrice, 100e6, 'explicit base bid is still permitted');
checkWinner(null, 0);
h.update(mirror, 10e6, 1);
checkWinner(mirror, 10e6);
const legacy = routes(shield).highestHourly;
assert.equal(legacy.protectionItemHrid, mirror, 'equal bid must not change selected item identity');
for (const invalid of [undefined, null, 0, -1, NaN, Infinity, true, [1], 'NaN', '']) {
    const book = { marketData: { [star]: quote(invalid, 1), [mirror]: quote(9e6) } };
    assert.equal(c.mooncakeGetProtectionQuotes(star, book)[0].hrid, mirror);
}
assert.equal(c.mooncakeGetMarketAskPrice('/items/trainee_milking_charm', market), 250000);
assert.equal(c.mooncakeGetMarketAskPrice('/items/coin', market), 1);
console.log('PASS live withdrawal, restoration, ties, missing asks, +0 isolation, manual policy and fixed costs');

// A recursive fallback must not reintroduce the same bid through a sub-recipe.
const catalyst = '/items/philosophers_mirror', raw = '/items/raw';
h.update(wood, -1, 1);
assert.equal(context(), null);
assert.equal(routes(), null);
const nativeRecipe = c.getCraftingRecipe;
c.getCraftingRecipe = id => id === wood || id === catalyst
    ? { inputs: [{ itemHrid: raw, count: 2 }], outputCount: 1 } : nativeRecipe(id);
h.update(raw, -1, 2);
h.update(catalyst, -1, 1);
assert.equal(context(), null);
assert.equal(c.mooncakeResolveGenericMirrorUnitCost(market), null);
h.update(raw, 200, 1);
assert.equal(c.mooncakeResolveGenericMirrorUnitCost(market).unitCost, 355);
assert.equal(context().perActionCost, 2450 * 12 + 355 * 6 + 4815);
assert.ok(routes()?.highestHourly);
h.update(raw, -1, 1);
assert.equal(routes(), null);
h.update(wood, 3456, 1);
checkWinner(mirror, 10e6);
console.log('PASS ordinary materials, nested recipe, mirror production and missing price recovery');
