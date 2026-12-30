import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createMarketDependencyHarness } from './lib/market-dependency-harness.mjs';

// Offline, with no account or live market access. Pass an init_client_data
// snapshot to --game=... and optionally a git revision to --ref=... .
const arg = key => process.argv.find(s => s.startsWith('--' + key + '='))?.slice(key.length + 3);
assert(arg('game'), 'Usage: node scripts/audit-enhancement-costs.mjs --game=game.json [--ref=HEAD]');
const game = JSON.parse(await readFile(arg('game'), 'utf8'));
const rates = game.enhancementLevelSuccessRateTable;
const items = Object.values(game.itemDetailMap).filter(x => x.enhancementCosts?.length)
    .sort((a, b) => a.itemLevel - b.itemLevel || a.hrid.localeCompare(b.hrid));
assert(items.length && rates.length === 20);
const version = await readEnhancementSource(arg('ref'));
const { context: c, pair } = createMarketDependencyHarness(version);
const mirror = '/items/mirror_of_protection', philosopher = '/items/philosophers_mirror';
const protections = id => [...new Set([id, mirror, ...(game.itemDetailMap[id].protectionItemHrids || [])])];
const price = (id, quotes) => {
    if (id === '/items/coin') return 1;
    if (/^\/items\/trainee_.*_charm$/.test(id)) return 250000;
    const ask = quotes[id]?.[0]?.a;
    return Number.isFinite(ask) && ask > 0 ? ask : Infinity;
};
const cheapest = (id, quotes) => Math.min(...protections(id).map(k => price(k, quotes)));
const quotes = {};
const quote = (a, b = 1) => ({ 0: { a, b } });
for (const [i, id] of Object.keys(game.itemDetailMap).sort().entries()) quotes[id] = quote(2000 + i * 11);
for (const item of items) quotes[item.hrid] = quote(200e6 + item.itemLevel * 1e5);
for (const id of Object.keys(quotes)) if (id.endsWith('_refinement_shard')) quotes[id] = quote(12e6);
quotes[mirror] = quote(10.04e6);
quotes[philosopher] = quote(90e6);
quotes['/items/orions_shield'] = quote(212e6);
quotes['/items/orions_light'] = quote(15e6);

// Keep the +0 price known independently. Normal equipment has an ask;
// refined equipment has only a tempting bid and its actual refinement recipe.
const relations = new Map();
for (const action of Object.values(game.actionDetailMap)) {
    const id = action.outputItems?.find(x => x.itemHrid.endsWith('_refined'))?.itemHrid;
    if (!id || !action.retainAllEnhancement) continue;
    assert.equal(action.upgradeItemHrid, game.itemDetailMap[id].baseItemHrids[0]);
    relations.set(id, { actionDetail: action, actionHrid: action.hrid,
        baseHrid: action.upgradeItemHrid, refinedHrid: id, outputCount: 1 });
    quotes[id] = quote(-1, id === '/items/orions_shield_refined' ? 4032000 : 1);
}
assert.equal(relations.size, items.filter(i => i.hrid.endsWith('_refined')).length);
Object.assign(c, {
    itemDetailMap: game.itemDetailMap, marketDataCache: quotes,
    getInitClientData: () => game, mooncakeEnsureItemDetailMap: () => game.itemDetailMap,
    mooncakeGetRefinementActionForItem: id => relations.get(id) || null
});
vm.runInContext(['getEnhancementCosts', 'getProtectionItems', 'getBaseItemLevel']
    .map(name => version.functions.get(name)).join('\n'), c);
const recipe = vm.runInContext('(' + version.functions.get('getCraftingRecipe') + ')', c);
c.getCraftingRecipe = id => relations.has(id) ? recipe(id) : null;
Object.assign(c.player, { tea_blessed: false, drink_concentration_bonus: 12.5, conservation: 7.5 });
const market = c.getMarketData();
const counts = { items: items.length, refined: relations.size, bait: 0, lowest: 0, plans: 0, objectives: 0, mirrors: 0 };
const failures = new Map();
function check(ok, field, id, details) {
    if (ok) return;
    if (!failures.has(field)) failures.set(field, { count: 0, items: new Set(), first: { id, ...details } });
    const result = failures.get(field);
    result.count++;
    result.items.add(id);
}

// Isolate each eligible candidate. Test both a missing ask with a 1-coin
// bid and a real cheap ask, even if the item also serves as the +0 base.
const resolveBase = c.mooncakeResolveGenericBaseItemPrice;
c.mooncakeResolveGenericBaseItemPrice = () => ({ price: 200e6, source: 'market' });
for (const { hrid: id } of items) {
    assert.deepEqual([...new Set(c.getProtectionItems(id))].sort(), protections(id).sort(), id);
    for (const candidate of protections(id)) {
        for (const scenario of ['bait', 'lowest']) {
            const book = Object.create(quotes);
            for (const k of protections(id)) book[k] = quote(12e6);
            book[candidate] = quote(scenario === 'bait' ? -1 : 100);
            const ctx = c.mooncakeBuildGenericEnhancementCostContext(id, { marketData: book });
            const expected = cheapest(id, book);
            check(Number.isFinite(expected) && ctx?.minProtectCost === expected &&
                protections(id).includes(ctx.protectionItemHrid) && price(ctx.protectionItemHrid, book) === expected,
                scenario, id, { candidate, expected, actual: ctx?.minProtectCost });
            counts[scenario]++;
        }
    }
}
c.mooncakeResolveGenericBaseItemPrice = resolveBase;

// Independent first-passage oracle without blessed tea. To get from L to
// L+1, perform 1/p attempts and recover from (1-p)/p failures. Each failure
// repeats either the previous step or the entire prefix back from +0.
// No matrix inversion, simulated actions or plugin totals enter the oracle.
const tables = new Map();
function plansFor(id) {
    if (tables.has(id)) return tables.get(id);
    const item = game.itemDetailMap[id];
    const sum = inputs => inputs.reduce((n, x) => n + x.count * price(x.itemHrid, quotes), 0);
    const relation = relations.get(id);
    const refinement = relation ? sum(relation.actionDetail.inputItems) * .8875 : 0;
    const base = price(relation?.baseHrid || id, quotes) + refinement;
    const perAction = sum(item.enhancementCosts);
    const unit = cheapest(id, quotes);
    assert(Number.isFinite(base + perAction + unit), id);
    const player = c.player;
    const excessLevel = player.enhancing_level + 8 * 1.125 - item.itemLevel;
    assert(excessLevel >= 0, 'Audit profile needs to cover this equipment level');
    const bonus = 1 + ((excessLevel + player.laboratory_level) * .05 + player.enhancer_bonus + .2) / 100;
    const speed = excessLevel + player.laboratory_level + 6 * 1.125 + player.enhancers_top_speed +
        player.enhancers_bottom_speed + player.necklace_speed + player.glove_bonus + player.chance_cape_speed;
    const hours = Math.max(3, 1200 / (100 + speed)) / 3600;
    const levels = Array.from({ length: 21 }, () => []);
    for (let at = 1; at <= 20; at++) {
        let actions = 0, triggers = 0, lastActions = 0, lastTriggers = 0;
        for (let level = 0; level < (at === 1 ? 1 : 20); level++) {
            const attempts = 1 / (rates[level] * bonus);
            lastActions = attempts + (attempts - 1) * (level >= at ? lastActions : actions);
            lastTriggers = (attempts - 1) * (level >= at ? 1 + lastTriggers : triggers);
            actions += lastActions;
            triggers += lastTriggers;
            if (level + 1 < at) continue;
            const protects = triggers * .925;
            const materialCost = perAction * actions, protectCost = unit * protects;
            levels[level + 1].push({ protectAt: at, expectedActions: actions, expectedProtects: protects,
                minProtectCost: unit, baseItemCost: base, materialCost, protectCost, mirrorCost: 0,
                totalCost: base + materialCost + protectCost, totalTimeHours: hours * actions });
        }
    }
    const result = { levels, refinement, normal: relation ? plansFor(relation.baseHrid) : null };
    tables.set(id, result);
    return result;
}

// Check the optimal route under each objective independently. For an hourly
// optimum h, no alternative can cost less when each hour is valued at h.
// Assemble mirrors bottom-up from ordinary L-2 and matching L-1 components.
function optimum(table, target, hourly) {
    const score = route => route.totalCost + route.totalTimeHours * hourly;
    const minAt = (t, level) => Math.min(...t.levels[level].map(score));
    let best = minAt(table, target);
    const normal = table.normal || table;
    const cost = price(philosopher, quotes);
    for (let first = 13; first <= target; first++) {
        let a = minAt(normal, first - 2), b = minAt(normal, first - 1);
        let refined = table.normal ? Math.min(minAt(table, first - 1), b + table.refinement) : 0;
        for (let level = first; level <= target; level++) {
            refined += a + cost;
            [a, b] = [b, b + a + cost];
        }
        best = Math.min(best, table.normal ? refined : b);
    }
    return best;
}
const fields = ['expectedActions', 'expectedProtects', 'baseItemCost', 'materialCost', 'protectCost',
    'mirrorCost', 'totalCost', 'totalTimeHours'];

// A refined component may have been enhanced before or after refining.
// In this controlled book the two base costs always differ by the shard fee.
function selectedPlan(route, table, target) {
    if (!route.componentDetails) return table.levels[target].find(x => x.protectAt === route.protectAt);
    const totals = Object.fromEntries(fields.map(key => [key, 0]));
    totals.mirrorCost = totals.totalCost = route.mirrorCount * price(philosopher, quotes);
    for (const component of route.componentDetails) {
        const source = plansFor(component.itemHrid);
        const carried = source.normal && component.baseItemCost === source.normal.levels[1][0].baseItemCost;
        const plans = (carried ? source.normal : source).levels[component.level];
        const plan = plans.find(x => x.protectAt === component.protectAt);
        for (const key of fields) totals[key] += plan[key] * component.quantity;
        if (carried) {
            totals.materialCost += source.refinement * component.quantity;
            totals.totalCost += source.refinement * component.quantity;
        }
    }
    return totals;
}

function compare(actual, expected, field, id, target, scale = 1) {
    const tolerance = Math.max(1, Math.abs(expected), scale) * 1e-7;
    if (Number.isFinite(actual) && Number.isFinite(expected) && Number.isFinite(tolerance) &&
        Math.abs(actual - expected) <= tolerance) return;
    check(false, field, id, { target, expected, actual });
}
for (const { hrid: id } of items) {
    const table = plansFor(id);
    for (let target = 1; target <= 20; target++) {
        const plans = c.mooncakeBuildGenericEnhancementRouteCandidates(id, target, market).traditionalRoutes;
        assert.equal(plans.length, table.levels[target].length, id + ' +' + target);
        for (const [i, actual] of plans.entries()) {
            const expected = table.levels[target][i];
            assert.equal(actual.protectAt, expected.protectAt);
            for (const key of fields) compare(actual[key], expected[key], key, id, target);
            compare(actual.minProtectCost, expected.minProtectCost, 'minProtectCost', id, target);
            counts.plans++;
        }

        const sell = 130e6 * target + 7;
        const net = Math.floor(sell * 96 / 100);
        const routes = pair(id, target, sell);
        for (const objective of ['highestProfit', 'standardHourly', 'highestHourly']) {
            const route = routes[objective];
            const plan = selectedPlan(route, table, target);
            const hourly = objective === 'highestHourly' ? route.hourlyWage : objective === 'standardHourly' ? 12e6 : 0;
            const expected = optimum(table, target, hourly);
            compare(route.totalCost + route.totalTimeHours * hourly, expected, objective, id, target, route.totalCost);
            for (const key of fields) compare(route[key], plan[key], 'selected.' + key, id, target);
            compare(route.profit, net - plan.totalCost, 'profit', id, target, plan.totalCost);
            compare(route.hourlyWage, (net - plan.totalCost) / plan.totalTimeHours, 'hourly', id, target, plan.totalCost / plan.totalTimeHours);
            compare(route.totalCost, route.baseItemCost + route.materialCost + route.protectCost + route.mirrorCost,
                'sum', id, target);
            if (route.routeType === 'philosophersMirror') counts.mirrors++;
            else if (route.expectedProtects > 0) compare(price(route.protectionItemHrid, quotes), plan.minProtectCost, 'chosenItem', id, target);
            counts.objectives++;
        }
    }
}
console.log(JSON.stringify({ game: game.gameVersion, source: version.label, counts, failures: Object.fromEntries(failures) },
    (_, value) => value instanceof Set ? value.size : value, 2));
if (failures.size) process.exitCode = 1;
