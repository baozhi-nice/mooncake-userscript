import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { functions } = await readEnhancementSource();
const createElement = tag => ({
    tag, children: [], dataset: {}, attributes: {}, style: {}, isConnected: true,
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) {
        this.children.push(node);
        node.remove = () => this.children.splice(this.children.indexOf(node), 1);
    },
    getAttribute(key) { return this.attributes[key]; },
    setAttribute(key, val) { this.attributes[key] = val; },
    addEventListener(type, handler) { this[type] = handler; }
});
const itemHrid = '/items/shield';
const panel = { itemHrid, start: 5 };
const writes = [];
let overrides = 0, refreshes = 0;
const c = vm.createContext({
    document: { createElement }, isZH: true, getItemName: id => id,
    mooncakeEnhanceQuickApplyDepth: 0, hideTooltip() {},
    mooncakeGetEnhanceBaseItemHrid: p => p.itemHrid,
    mooncakeGetEnhanceBaseItemLevel: p => p.start,
    mooncakeIsEnhanceCurrentActionTab: p => !!p.active,
    mooncakeEnhanceHridsMatch: (a, b) => a === b,
    mooncakeMarkLazyEnhancementManualOverride() { overrides++; },
    mooncakeApplyEnhanceQuickRecommendation: (_, plan) => writes.push(plan),
    scheduleMooncakeEnhanceProtectionBuyBox() { refreshes++; }
});
vm.runInContext([
    'mooncakeCreateEnhanceMarketPlanSideRow', 'mooncakeGetEnhanceMarketPlanRowSignature',
    'mooncakeSetEnhanceMarketPlanRowRouteData', 'mooncakeAppendEnhanceQuickButtons',
    'mooncakeUpdateEnhanceQuickWages', 'mooncakeGetHourlyWageDisplayParts', 'mooncakeFormatHourlyWage',
    'mooncakeGetEnhancePanelTraditionalRecommendation', 'mooncakeProtectionConsumption',
    'mooncakeSelectTraditionalRouteByObjective', 'mooncakeSetBoundedMapEntry',
    'mooncakeGetMarketNetSaleUnitPrice', 'mooncakeGetMarketSellTaxRate',
    'mooncakeBindEnhancePlanFill', 'mooncakeUpdateEnhanceMarketPlanRowSelection',
    'mooncakeRowMatchesEnhanceMarketPlanSelection'
].map(name => functions.get(name)).join('\n'), c);

const sell = { itemHrid, startLevel: 5, targetLevel: 12, protectionItemHrid: '/items/anchor',
    protectAt: 6, expectedProtects: 99, hourlyWage: 10e6 };
const buy = { ...sell, protectAt: 7, expectedProtects: 54, hourlyWage: -2.38e6 };
const row = (a, b, ask = 1e9) => c.mooncakeCreateEnhanceMarketPlanSideRow(
    panel, itemHrid, 5, { level: 12, ask, bid: 900e6 }, a, b, null, null, '', true
);
assert.equal(row(null, null).children.length, 0);
assert.equal(row(null, buy).children[0].dataset.side, 'bid');
const wages = button => button.children.slice(1).map(node => node.textContent);
const joined = row(sell, { ...sell, hourlyWage: 4e6 });
assert.equal(joined.children.length, 1);
const shared = joined.children[0];
assert.deepEqual(wages(shared), ['卖 10.00M/h', '买 4.00M/h']);
const refresh = (quote, a, b) => c.mooncakeUpdateEnhanceQuickWages(joined, quote,
    { ...sell, hourlyWage: a }, { ...sell, hourlyWage: b });
refresh({}, 11.234e6, 0);
assert.equal(joined.children[0], shared, 'a price update must preserve the tap target');
assert.deepEqual(wages(shared), ['卖 11.23M/h', '买 0.00/h']);
assert.match(shared.getAttribute('aria-label'), /11\.23M\/h/);
refresh({ askIsHistorical: true }, 3e6, -4e6);
assert.deepEqual(wages(shared), ['买 -4.00M/h', '7日均 3.00M/h']);
refresh({ askIsHistorical: true, bidIsHistorical: true }, 3e6, 3e6);
assert.deepEqual(wages(shared), ['7日均 3.00M/h']);
refresh({ bidIsHistorical: true }, 6e6, 3e6);
assert.deepEqual(wages(shared), ['卖 6.00M/h', '7日均 3.00M/h']);
refresh({}, null, NaN);
assert.deepEqual(wages(shared), ['卖 —', '买 —']);
assert.deepEqual(wages(row(null, buy).children[0]), ['买 -2.38M/h']);
assert.equal(row(sell, buy).dataset.sig, row(sell, buy, 1.1e9).dataset.sig);
assert.notEqual(row(sell, buy).dataset.sig, row(sell, sell).dataset.sig);
assert.equal(row(sell, { ...sell, protectionItemHrid: '/items/mirror' }).children.length, 2);
const none = row({ ...sell, protectAt: 12, expectedProtects: 0, protectionItemHrid: null }, null);
assert.equal(none.children[0].children[0].children[1], '不保');
assert.deepEqual(wages(none.children[0]), ['卖 10.00M/h']);

// +5 to +12 in two hours. Start item 500M, materials 100M and 9 protection items at 10M.
Object.assign(c, {
    mooncakeEnhanceQuickRecommendationCache: new Map(), MOONCAKE_ENH_QUICK_RECOMMENDATION_CACHE_LIMIT: 5,
    MOONCAKE_MARKET_SELL_TAX_RATE: .04, mooncakeGetEnhancementRouteSelectionMode: mode => mode,
    mooncakeGetEnhanceSimulationProfiles: (id, start, target) => {
        assert.deepEqual([id, start, target], [itemHrid, 5, 12]);
        return [{ protectAt: 6, expectedActions: 100, expectedProtects: 10 }];
    }
});
const priced = (price, protectionPrice = 10e6) => c.mooncakeGetEnhancePanelTraditionalRecommendation(
    itemHrid, 5, 12, {}, price, {
        costContext: { secondsPerAction: 72, perActionCost: 1e6, conservation: 10 },
        baseItemCost: 500e6, protectionCandidate: { hrid: '/items/anchor' }, protectionPrice,
        selectionMode: 'maxHourly', dependencySignature: String(protectionPrice)
    }
);
const pair = row(priced(1e9 + 1), priced(700e6));
assert.equal(priced(1e9 + 1).hourlyWage, 135e6, 'round down after tax before subtracting costs');
assert.deepEqual(wages(pair.children[0]), ['卖 135.00M/h', '买 -9.00M/h']);
c.mooncakeUpdateEnhanceQuickWages(pair, {}, priced(1e9 + 1, 12e6), priced(700e6, 12e6));
assert.deepEqual(wages(pair.children[0]), ['卖 126.00M/h', '买 -18.00M/h']);

const options = row(sell, buy);
assert.deepEqual(options.children.map(wages), [['卖 10.00M/h'], ['买 -2.38M/h']]);
assert.equal(options.children[1].children[1].dataset.tone, 'loss');
const column = { dataset: { renderer: 'quick', selectionTarget: '12',
    selectionProtectionHrid: '/items/anchor', selectionProtection: '7' } };
c.mooncakeUpdateEnhanceMarketPlanRowSelection(options, column);
assert.deepEqual(options.children.map(b => b.getAttribute('aria-pressed')), ['false', 'true']);
const tap = () => options.children[1].click({ preventDefault() {}, stopPropagation() {} });
await tap();
assert.deepEqual(writes, [buy]);
panel.start = 6;
await tap();
panel.start = 5;
panel.itemHrid = '/items/hat';
await tap();
panel.itemHrid = itemHrid;
panel.active = true;
await tap();
assert.equal(refreshes, 3);
panel.active = false;
c.mooncakeEnhanceQuickApplyDepth = 1;
await tap();
c.mooncakeEnhanceQuickApplyDepth = 0;
options.dataset.pending = '1';
await tap();
delete options.dataset.pending;
options.isConnected = false;
await tap();
assert.deepEqual(writes, [buy], 'pending, stale and overlapping clicks must not write');
assert.equal(overrides, 1);
console.log('Mobile enhancement plan checks passed.');
