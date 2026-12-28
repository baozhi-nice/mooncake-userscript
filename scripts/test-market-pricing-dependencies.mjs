import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createMarketDependencyHarness } from './lib/market-dependency-harness.mjs';

const candidate = await readEnhancementSource();
const baseline = await readEnhancementSource('4f73d9a');
const copy = value => JSON.parse(JSON.stringify(value));
const h = createMarketDependencyHarness(candidate), reference = createMarketDependencyHarness(baseline);
let comparisons = 0;
function compareRoutes(message) {
    for (const objective of ['standard', 'hourly', 'profit']) {
        h.context.objective = reference.context.objective = objective;
        for (const item of ['/items/equipment', '/items/equipment_refined']) {
            for (const level of [7, 12, 14]) {
                assert.deepEqual(copy(h.pair(item, level)), copy(reference.pair(item, level)), `${message}: ${objective} ${item} +${level}`);
                comparisons++;
            }
        }
    }
    h.context.objective = reference.context.objective = 'standard';
}

compareRoutes('initial quotes');
assert(h.pair()?.selected, 'fixture must produce a valid route');
const first = h.pair();
const firstBuilds = h.counts.candidateBuilds;
const token = h.context.mooncakeGetItemPricingRevision('/items/equipment');
h.update('/items/unrelated', 101); reference.update('/items/unrelated', 101);
assert.equal(h.context.mooncakeGetItemPricingRevision('/items/equipment'), token);
assert.equal(h.counts.candidateBuilds, firstBuilds);
assert.deepEqual(copy(h.pair()), copy(reference.pair()));
assert.equal(h.counts.candidateBuilds, firstBuilds, 'an unrelated quote must not rebuild candidates');
assert.equal(h.pair().highestHourly, first.highestHourly, 'unrelated quotes preserve cached objective results');
console.log('PASS unrelated prices preserve route candidates and objective comparisons');

// Compare the selective implementation to the released full-invalidation path
// after each change, including alternatives that were not previously chosen.
const updates = [
    ['/items/protection_b', 1e6], ['/items/raw', 90e6], ['/items/part_input', 80e6],
    ['/items/equipment', 1e6], ['/items/part_input', 100], ['/items/raw', 100],
    ['/items/part', 100], ['/items/part', -1, -1],
    ['/items/essence', -1, -1], ['/items/log', 1100], ['/items/essence', 450],
    ['/items/philosophers_mirror', 100], ['/items/mirror_input', 10],
    ['/items/refining_crystal', 100], ['/items/refining_crystal', 50e6]
];
for (const update of updates) {
    h.update(...update); reference.update(...update);
    compareRoutes(`quote ${update.join(',')}`);
    if (update[0] === '/items/raw') assert.equal(h.counts.enhancementRefreshes.at(-1), '/items/equipment', 'a material quote refreshes the current equipment detail');
}
console.log(`PASS ${comparisons} route comparisons: protection, recursive crafting, missing quotes, mirrors and refinement match full invalidation`);

// Identical top prices still carry listing IDs/quantities used by age and
// undercut features. Their notifications must survive the pricing fast path.
const before = { revision: h.context.mooncakeGetItemPricingRevision('/items/equipment'), age: h.counts.ageSchedules, notifications: h.counts.listingNotifications };
h.update('/items/equipment', 1e6);
const stableRevision = h.context.mooncakeGetItemPricingRevision('/items/equipment');
h.update('/items/equipment', 1e6);
assert.equal(h.context.mooncakeGetItemPricingRevision('/items/equipment'), stableRevision);
assert(h.counts.ageSchedules > before.age && h.counts.listingNotifications > before.notifications);
console.log('PASS unchanged prices continue age and listing notifications without invalidating prices');

// A complete reset, record eviction or a foreign market snapshot must never
// make an old cache entry appear current.
{
    const c = h.context, previous = c.mooncakeGetItemPricingRevision('/items/equipment');
    c.mooncakeClearEnhancementRouteCache();
    assert.notEqual(c.mooncakeGetItemPricingRevision('/items/equipment'), previous);
    const afterReset = c.mooncakeGetItemPricingRevision('/items/equipment');
    for (let i = 0; i < 300; i++) c.mooncakeGetItemPricingRevision(`/items/evict_${i}`);
    assert(c.mooncakeMarketPricingDependencies.size <= 256);
    assert.notEqual(c.mooncakeGetItemPricingRevision('/items/equipment'), afterReset);
    const foreign = copy(c.getMarketData());
    foreign.marketData['/items/raw'][0].a = 9e8;
    const external = c.mooncakeResolveObjectiveRoutePair('/items/equipment', 14, foreign, 2800e6);
    reference.context.mooncakeClearEnhancementRouteCache();
    const externalReference = reference.context.mooncakeResolveObjectiveRoutePair('/items/equipment', 14, foreign, 2800e6);
    assert.deepEqual(copy(external), copy(externalReference));
}
console.log('PASS complete resets, bounded dependency records and foreign snapshots remain safe');

{
    const { context: c } = createMarketDependencyHarness(candidate);
    const getPlayer = c.getPlayerEnhanceParams;
    c.getPlayerEnhanceParams = () => { throw new Error('fixture input failure'); };
    assert.throws(() => c.mooncakeGetEnhancementRoute('/items/equipment', 14, c.getMarketData(), 2800e6), /fixture input failure/);
    assert.equal(c.mooncakeMarketPricingCapture, null, 'an exception must restore the capture stack');
    assert.equal(c.mooncakeMarketPricingDependencies.get('/items/equipment').complete, false);
    assert(c.mooncakeIsItemPricingAffected('/items/equipment', new Set(['/items/unrelated'])), 'an incomplete dependency record uses a full refresh');
    c.getPlayerEnhanceParams = getPlayer;
    assert(c.mooncakeGetEnhancementRoute('/items/equipment', 14, c.getMarketData(), 2800e6));
    assert.equal(c.mooncakeMarketPricingDependencies.get('/items/equipment').complete, true, 'a successful retry restores selective refresh');
}
console.log('PASS failed calculations restore dependency capture and recover conservatively');

{
    const { context: c, counts, pair } = createMarketDependencyHarness(candidate);
    const item = '/items/equipment', market = c.getMarketData(), price = 1960e6;
    vm.runInContext(candidate.functions.get('calcHourlyWageAndMetrics'), c);
    c.mooncakeEvaluateEnhancementEconomics = data => data;
    const quote = (level, includeRoutePair = true) =>
        c.calcHourlyWageAndMetrics(item, level, market, price, { includeRoutePair });
    const simulate = c.Enhancelate;
    c.Enhancelate = (...args) => {
        if (args[2] === 7) throw new Error('incomplete protection estimates');
        return simulate(...args);
    };
    assert.equal(quote(12), null, 'a failed traditional estimate must not cache a partial result');
    c.Enhancelate = simulate;
    assert(quote(12)?.metrics, 'a retry after a transient failure must succeed');
    for (const level of [12, 14]) {
        for (const objective of ['hourly', 'standard', 'profit']) {
            c.objective = objective;
            const computed = quote(level);
            const selections = counts.routeSelections;
            assert.deepEqual(copy(quote(level)), copy(computed));
            assert.equal(counts.routeSelections, selections, 'a repeated quote must not select the route again');
            assert.equal(computed.routePair.selectedObjective, objective);
            assert.deepEqual(copy({ ...computed.metrics, routePair: null }), copy(quote(level, false).metrics));
            const override = { ...computed.metrics, totalCost: 1 };
            const overridden = c.mooncakeResolveObjectiveRoutePair(item, level, market, price, override);
            assert.equal(overridden.selected.totalCost, 1);
            assert.deepEqual(copy(pair(item, level, price)), copy(computed.routePair), 'an explicit route must not pollute the default comparison');
        }
    }
}
console.log('PASS reusable market quotes match standalone metrics, support overrides and recover from partial simulations');

{
    const { context: c, pair } = createMarketDependencyHarness(candidate);
    const simulate = c.Enhancelate;
    for (const [item, level, exact] of [
        ['/items/equipment_refined', 12, false],
        ['/items/equipment', 14, true],
        ['/items/equipment_refined', 14, true]
    ]) {
        c.mooncakeClearEnhancementRouteCache();
        let failed = false;
        c.Enhancelate = (...args) => {
            if (!failed && args[2] === 7 && !!args[5] === exact) {
                failed = true;
                throw new Error('one failed simulation');
            }
            return simulate(...args);
        };
        assert.equal(pair(item, level), null, 'do not quote partial protection or approximate mirror plans');
        assert(failed);
        c.Enhancelate = simulate;
        const retry = pair(item, level);
        assert(retry?.selected);
        if (level === 12) assert.equal(retry.selected.protectAt, 7);
        c.mooncakeClearEnhancementRouteCache();
        assert.deepEqual(copy(retry), copy(pair(item, level)), 'a retry must match a complete recalculation');
    }
}
console.log('PASS refined and mirror routes recover without a cache reset after a single failed protection estimate');

{
    // Separate game tabs own separate runtime state, even for the same item.
    const tab = createMarketDependencyHarness(candidate), otherTab = createMarketDependencyHarness(candidate);
    const c = tab.context, equipment = '/items/equipment';
    c.mooncakeGetEnhancementStandardHourlyWage = () => c.config.preferences.enhancementStandardHourlyM * 1e6;
    const quote = (h, item = equipment) => copy(h.pair(item, 12));
    const original = quote(tab);
    assert.deepEqual(quote(otherTab), original);
    assert.notDeepEqual(quote(tab, '/items/equipment_refined'), original);
    assert.deepEqual(quote(tab), original);
    const speed = c.player.enhancers_top_speed;
    c.player.enhancers_top_speed = speed + 5;
    assert.notEqual(quote(tab).selected.totalTimeHours, original.selected.totalTimeHours);
    c.player.enhancers_top_speed = speed;
    c.config.preferences.enhancementStandardHourlyM = 45;
    assert.equal(quote(tab).selected.standardHourlyWage, 45e6);
    c.config.preferences.enhancementStandardHourlyM = 12;
    assert.deepEqual(quote(tab), original);
    tab.update('/items/protection_b', 500);
    assert.notEqual(quote(tab).selected.totalCost, original.selected.totalCost);
    assert.deepEqual(quote(otherTab), original, 'a tab-local price should stay local');
    c.marketDataCache = copy(otherTab.context.marketDataCache);
    vm.runInContext(candidate.functions.get('mooncakeRefreshExternalMarketPricingSurfaces'), c);
    c.mooncakeRefreshExternalMarketPricingSurfaces();
    assert.deepEqual(quote(tab), original, 'a replacement market must discard previous cached quotes');
}
console.log('PASS equipment, speed, hourly profile, tab-local protection and full market replacements refresh quotes');

{
    const { context: c, pair } = createMarketDependencyHarness(candidate);
    pair();
    let scheduled = 0;
    const rows = [{ listing: { isSell: true, itemHrid: '/items/equipment', enhancementLevel: 12 } }];
    Object.assign(c, {
        mooncakeIsMyListingsTargetFilterEnabled: () => true, mooncakeMyListingsTargetFilterActive: true,
        mooncakeGetVisibleMyListingsTable: () => ({ querySelectorAll: () => rows }),
        mooncakeGetMyListingRowDescriptor: row => row.listing,
        mooncakeScheduleMyListingsTargetFilter: () => scheduled++
    });
    vm.runInContext(candidate.functions.get('mooncakeNotifyMyListingsTargetFilterMarketUpdate'), c);
    const levels = level => vm.runInContext(`new Set([${level}])`, c);
    c.mooncakeNotifyMyListingsTargetFilterMarketUpdate('/items/unrelated', levels(0), c.mooncakeInvalidateItemPricing('/items/unrelated'));
    assert.equal(scheduled, 0, 'unrelated quotes leave the completed filter intact');
    c.mooncakeNotifyMyListingsTargetFilterMarketUpdate('/items/raw', levels(0), c.mooncakeInvalidateItemPricing('/items/raw'));
    assert.equal(scheduled, 1, 'cost changes re-evaluate the target hourly filter');
    c.mooncakeNotifyMyListingsTargetFilterMarketUpdate('/items/equipment', levels(12));
    assert.equal(scheduled, 2, 'order-ID-only notifications still recheck the exact sale level');
    c.mooncakeNotifyMyListingsTargetFilterMarketUpdate('/items/equipment', levels(13));
    assert.equal(scheduled, 2, 'order-ID-only updates for a different level do not restart the filter');
}
console.log('PASS target hourly filters respond to cost dependencies and retain order-ID updates');

{
    const { context: c, pair, fixture } = createMarketDependencyHarness(candidate);
    pair('/items/equipment', 7);
    const entry = c.mooncakeMarketPricingDependencies.get('/items/equipment');
    assert(!entry.dependencies.has('/items/refining_crystal'));
    c.mooncakeGetRefinementActionForItem = () => ({ ...fixture.relation, shardInputs: [{ itemHrid: '/items/refining_crystal', rawCount: 10 }] });
    c.mooncakeGetRefinementShardQuantity = count => count;
    vm.runInContext(candidate.functions.get('mooncakeBuildRefinementComparison'), c);
    const comparison = c.mooncakeBuildRefinementComparison('/items/equipment', 1400e6, c.getMarketData());
    assert.equal(comparison.refinementCost, 50e6);
    assert(c.mooncakeInvalidateItemPricing('/items/refining_crystal').has('/items/equipment'), 'a refinement comparison adds its shard quote dependency');
    c.mooncakeResetMarketPricingDependencies();
    const incomplete = c.mooncakeGetMarketPricingDependency('/items/equipment');
    c.mooncakeBuildRefinementComparison('/items/equipment', 1400e6, c.getMarketData());
    assert.equal(incomplete.complete, false, 'a tooltip comparison must not mark an uncalculated route as complete');
}
console.log('PASS tooltip refinement comparisons track their own shard quotes without completing unknown routes');

{
    const { context: c, update } = createMarketDependencyHarness(candidate);
    const ordinary = '/items/equipment', refined = ordinary + '_refined';
    const reads = { mirror: 0, relation: 0, carryover: 0 };
    for (const [name, key] of [['mooncakeResolveGenericMirrorUnitCost', 'mirror'],
        ['mooncakeGetRefinementActionForItem', 'relation'], ['mooncakeCalculateRefinementCarryoverCost', 'carryover']]) {
        const resolve = c[name];
        c[name] = (...args) => { reads[key]++; return resolve(...args); };
    }
    const build = (item, market = c.getMarketData(), traditionalOnly = false) =>
        c.mooncakeBuildGenericEnhancementRouteCandidates(item, 20, market, traditionalOnly).mirrorTemplates;
    assert.equal(build(refined, undefined, true).length, 0);
    assert.deepEqual(reads, { mirror: 0, relation: 0, carryover: 0 });
    assert.equal(build(ordinary).length, 8);
    assert.deepEqual(reads, { mirror: 1, relation: 0, carryover: 0 });
    const initial = build(refined);
    assert.equal(initial.length, 8);
    assert.equal(build(refined), initial);
    assert.deepEqual(reads, { mirror: 2, relation: 1, carryover: 1 });
    const dependencies = c.mooncakeMarketPricingDependencies.get(refined).dependencies;
    for (const key of ['/items/philosophers_mirror', '/items/mirror_input', '/items/refining_crystal']) assert(dependencies.has(key));
    update('/items/mirror_input', 1e6);
    const cheaper = build(refined);
    assert(cheaper.every(template => template.mirrorUnitCost < initial[0].mirrorUnitCost));
    c.player = { ...c.player, drink_concentration_bonus: 20, conservation: 8 };
    assert(build(refined)[0].mirrorUnitCost < cheaper[0].mirrorUnitCost, 'a different profile must reprice the mirror');
    assert.deepEqual(reads, { mirror: 4, relation: 3, carryover: 3 });
    const foreign = copy(c.getMarketData());
    delete foreign.marketData['/items/philosophers_mirror'];
    delete foreign.marketData['/items/mirror_input'];
    assert.equal(build(refined, foreign).length, 0);
    assert.deepEqual(reads, { mirror: 5, relation: 4, carryover: 3 });
    c.mooncakeBuildFixedMirrorFlow = () => null;
    assert.equal(build(refined, copy(c.getMarketData())).length, 0);
    assert.deepEqual(reads, { mirror: 5, relation: 5, carryover: 3 }, 'invalid flows must not request mirror prices or shards');
}
console.log('PASS mirror and carryover prices resolve once per candidate build and stay scoped to the market and profile');
