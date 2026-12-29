import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

// Exercise the real request, cache and refresh code. Count DOM replacements
// instead of relying on browser- or CPU-specific timing thresholds.
const source = await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8');
const extract = name => {
    const start = source.search(new RegExp('    (?:async )?function ' + name + '\\('));
    assert(start >= 0, name);
    return source.slice(start, source.indexOf('\n    }', start) + 6);
};
const functions = [
    'mooncakeSetBoundedMapEntry', 'mooncakeMarketHistoryCacheKey', 'mooncakeIsMarketHistoryCacheFresh',
    'mooncakeGetCachedMarketHistory', 'mooncakeGetCachedMarketHistoryTimeline', 'mooncakeSetCachedMarketHistory',
    'mooncakeSetCachedMarketHistoryTimeline', 'mooncakeAttachMarketHistoryTimeline', 'fetchMarketHistories',
    'ensureMooncakeMarketHistoryCard'
];
let now = 1000000, phone = false, revision = 0, complete = true, equipment = true, regular, floating;
let target = { itemHrid: '/items/a', level: 10, currentItem: { contains: card => regular === card } };
const requests = [], renders = [];
const render = (card, target, windows, stateText = '') => {
    renders.push([target.itemHrid, target.level, stateText]);
    Object.assign(card, {
        isConnected: true, parentElement: phone ? ctx.document.body : target.currentItem,
        dataset: { itemHrid: target.itemHrid, level: String(target.level) },
        _mooncakeMarketHistoryWindows: windows, _mooncakeMarketHistoryStateText: stateText,
        equipment, revision
    });
    return card;
};
let pauseResponse;
const ctx = vm.createContext({
    console, AbortController, URLSearchParams,
    Date: { now: () => now }, setTimeout: () => 1, clearTimeout() {},
    MOONCAKE_MARKET_HISTORY_WINDOWS: [1,3,7], MOONCAKE_MARKET_HISTORY_TTL: 300000,
    MOONCAKE_MARKET_HISTORY_CARD_ID: 'regular', MOONCAKE_MARKET_HISTORY_MOBILE_ID: 'phone',
    MOONCAKE_MARKET_HISTORY_MEMORY_CACHE: new Map(), MOONCAKE_MARKET_HISTORY_DETAIL_MEMORY_CACHE: new Map(),
    MOONCAKE_MARKET_HISTORY_MAX_ENTRIES: 80, MOONCAKE_MARKET_HISTORY_DETAIL_MAX_ENTRIES: 30,
    MOONCAKE_MARKET_HISTORY_API: 'https://fixture.invalid/history',
    mooncakeMarketHistoryPendingWrites: null, mooncakeMarketHistoryWriteTimer: 0,
    mooncakeMarketHistoryLastRenderKey: '', mooncakeMarketHistoryLastRenderAt: 0,
    mooncakeMarketHistoryCardAbortController: null, mooncakeMarketHistoryActiveRequestKey: '',
    mooncakeMarketHistorySeq: 0, mooncakeMarketHistoryFloatDrag: null,
    mooncakeReadMarketHistoryCache: () => ({}),
    mooncakeIsMarketHistoryCardEnabled: () => true, mooncakeIsPhoneMarketUi: () => phone,
    mooncakeGetCurrentMarketHistoryTarget: () => target, mooncakeYieldMarketHistoryCardToSunny: () => false,
    mooncakeGetMarketHistoryFollowingCard: () => floating, mooncakeReadMarketHistoryFloatPosition: () => null,
    mooncakePositionFloatingMarketHistoryCard() {}, mooncakePositionAnchoredMarketHistoryCard() {},
    mooncakeGetItemPricingRevision: () => revision, mooncakeHourlyWageColorProfileRevision: 1,
    mooncakeGetEnhancementStandardHourlyWage: () => 15e6, getEnhancementRouteObjective: () => 'hourly',
    mooncakeIsMarketHistoryEquipmentTarget: () => equipment,
    mooncakeRenderMarketHistoryCard: (...args) => render(regular ??= {}, ...args),
    mooncakeRenderFloatingMarketHistoryCard: (...args) => render(...args),
    mooncakeRemoveMarketHistoryCards({ includeFloating } = {}) {
        regular = null;
        if (includeFloating) floating = null;
    },
    document: { body: {}, getElementById: id => id === (phone ? 'phone' : 'regular') ? regular : null },
    async fetch(url, { cache, signal }) {
        requests.push({ url, cache, signal });
        const { itemHrid, level } = target;
        if (pauseResponse) await pauseResponse;
        return { ok: true, json: { [itemHrid]: { [level]: [] } } };
    },
    mooncakeReadJsonResponse: response => response.json,
    processMarketHistory: () => ({
        windows: { 1: { volume: 1 }, hourlyVolume5d: { complete, windowMode: 'latest-hour-v2' } },
        timeline: { 1: { chart: [{ price: requests.length }], trades: [{ volume: 7 }] } }
    })
});
vm.runInContext(functions.map(extract).join('\n'), ctx);
const check = ctx.ensureMooncakeMarketHistoryCard;
await check();
assert.equal(requests.length, 1);
assert.equal(regular._mooncakeMarketHistoryWindows[1].trades[0].volume, 7);
target = { ...target, level: 11 };
await check();
renders.length = 0;
for (let i = 0; i < 20; i++) {
    target = { ...target, level: 10 + i % 2 };
    await check();
}
assert.equal(requests.length, 2);
const switches = renders.length;
renders.length = 0;
const original = regular._mooncakeMarketHistoryWindows;
for (let i = 0; i < 20; i++) {
    now += 5000;
    await check();
}
console.log({ warmSwitchRenders: switches, unchangedRenders: renders.length, requests: requests.length });
assert.equal(switches, 20, 'do not draw a loading placeholder on warm level switches');
assert.equal(renders.length, 0, 'do not replace hover targets while history and pricing stay unchanged');
assert.equal(regular._mooncakeMarketHistoryWindows, original);
revision++;
now += 500;
await check();
assert.equal(renders.length, 1, 'live pricing must invalidate wages within the former 4.5s throttle');
assert.equal(regular.revision, revision);
await check();
assert.equal(renders.length, 1, 'unchanged data still preserves hover targets');
ctx.mooncakeMarketHistoryLastRenderKey = '';
await check();
assert.equal(renders.length, 2, 'explicit profile invalidation must redraw');
assert.equal(requests.length, 2);
await check({ force: true });
const refreshedAt = now;
assert.equal(requests.length, 3);
assert.equal(requests.at(-1).cache, 'no-store');
assert.equal(regular._mooncakeMarketHistoryWindows[1].timeline[0].price, 3);
floating = regular;
regular = null;
renders.length = 0;
now += 5000;
await check();
assert.equal(renders.length, 0);
ctx.mooncakeHourlyWageColorProfileRevision++;
now += 100;
await check();
assert.equal(renders.length, 1, 'a colour profile change must update the floating card immediately');
ctx.getEnhancementRouteObjective = () => 'standard';
await check();
ctx.mooncakeGetEnhancementStandardHourlyWage = () => 12e6;
await check();
assert.equal(renders.length, 3, 'objective and standard wage changes refresh the current card');
assert.equal(requests.length, 3);
complete = false;
now = refreshedAt + ctx.MOONCAKE_MARKET_HISTORY_TTL - 1;
await check();
assert.equal(requests.length, 3);
now += 1;
await check();
assert.equal(requests.length, 4, 'floating cards must refresh expired history');
assert.equal(floating._mooncakeMarketHistoryWindows[1].timeline[0].price, 4);
now += 30000;
await check();
assert.equal(requests.length, 5, 'incomplete data expires after 30 seconds');
target = { ...target, itemHrid: '/items/b' };
let release;
pauseResponse = new Promise(resolve => { release = resolve; });
const pending = check();
await check();
assert.equal(requests.length, 6, 'one request per loading target');
pauseResponse = null;
target = { ...target, itemHrid: '/items/a' };
await check();
assert.equal(requests[5].signal.aborted, true);
release();
await pending;
assert.equal(floating.dataset.itemHrid, target.itemHrid, 'late response must not overwrite a warm switch');
assert.equal(ctx.MOONCAKE_MARKET_HISTORY_MEMORY_CACHE.has('/items/b|11'), false);
phone = true;
floating.remove = () => { floating = null; };
await check();
assert.equal(floating, null);
assert.equal(regular.parentElement, ctx.document.body);
assert.equal(requests.length, 6);
target = { ...target, level: 0 };
equipment = false;
await check();
assert.equal(regular.equipment, false);
equipment = true;
revision++;
now += 6000;
await check();
assert.equal(regular.equipment, true, 'late metadata must switch +0 material layout to equipment');
equipment = false;
now += 100;
await check();
assert.equal(regular.equipment, false, 'item classification itself must invalidate the layout even without a quote');
assert.equal(requests.length, 7);
target = null;
await check();
assert.equal(regular, null);

// Track the cost of calculating hidden columns, including the median wage
// that is still required by the title when the hourly column is hidden.
{
    const calls = [];
    const columns = { hourly: true, median: true };
    const ui = vm.createContext({
        isZH: true, MOONCAKE_MARKET_HISTORY_WINDOWS: [1, 3, 7],
        mooncakeIsEnhanceableItem: () => true, getMarketData: () => ({}),
        mooncakeGetMarketHistoryMobileColumns: () => columns,
        mooncakeCalculateEnhancementRouteAtPrice(hrid, level, data, price) {
            calls.push(price);
            return { totalCost: 100, totalTimeHours: 2, hourlyWage: (price - 100) / 2 };
        },
        mooncakeEvaluateEnhancementEconomics: () => ({ combinedColor: 'green' }),
        mooncakeFormatHourlyWageCompact: (wage, color) => color + wage,
        mooncakeFormatSignedHourlyWage: String
    });
    vm.runInContext(['mooncakeCalcMarketHistoryHourlyWageResultByPrice', 'mooncakeBuildMarketHistoryHourlyRange',
        'mooncakeIsMarketHistoryEquipmentTarget', 'mooncakeBuildMarketHistoryRows',
        'mooncakeBuildMarketHistoryMedianTitle', 'mooncakeFormatMarketHistoryPrice',
        'mooncakeBuildMarketHistoryOrderValue'].map(extract).join('\n'), ui);
    const rows = Object.fromEntries([1, 3, 7].map(day => [day,
        { minPrice: 100 - day, maxPrice: 200 + day, medianPrice: 150 + day }]));
    const build = level => ui.mooncakeBuildMarketHistoryRows('/items/a', level, rows, true);
    const full = build(11);
    assert.equal(calls.length, 9);
    assert.match(full, /green50\.5/);
    assert.match(full, /25\.5\/h/);
    calls.length = 0;
    columns.hourly = false;
    assert.match(build(11), /25\.5\/h/);
    assert.deepEqual(calls, [151, 153, 157]);
    calls.length = 0;
    columns.median = false;
    build(11);
    columns.hourly = true;
    build(0);
    assert.equal(calls.length, 0);
}

// The floating card must follow the anchor and respect the viewport, without
// writing layout styles on every observation of an unchanged market.
{
    let anchorLeft = 100, writes = 0;
    const card = {
        isConnected: true, dataset: {},
        style: new Proxy({}, { set(target, key, value) { writes++; target[key] = value; return true; } }),
        getBoundingClientRect: () => ({ width: 200, height: 90 })
    };
    const ui = vm.createContext({
        MOONCAKE_MARKET_HISTORY_FLOAT_Z_INDEX: '100', MOONCAKE_MARKET_HISTORY_ANCHOR_MARGIN: 12,
        document: { documentElement: { clientWidth: 1100 } }, window: { innerHeight: 800 },
        mooncakeMarketHistoryFloatDrag: null, mooncakeShouldUseViewportHistoryPosition: () => false,
        mooncakeHasViewportHistoryPosition: () => true,
        mooncakeGetMarketHistoryFloatOrigin: () => ({ left: anchorLeft, top: 20 }),
        mooncakeReadMarketHistoryFloatPosition: () => ({ offsetX: 10, offsetY: 15, anchorMargin: 12 })
    });
    vm.runInContext(['mooncakePositionFloatingMarketHistoryCard', 'mooncakeMoveFloatingMarketHistoryCard',
        'mooncakeBringMarketHistoryFloatingCardToFront'].map(extract).join('\n'), ui);
    const position = ui.mooncakePositionFloatingMarketHistoryCard;
    position(card);
    assert.equal(card.style.left, '110px');
    assert.equal(card.style.top, '35px');
    writes = 0;
    for (let i = 0; i < 20; i++) position(card, null, null, true);
    assert.equal(writes, 0);
    anchorLeft = 300;
    position(card, null, null, true);
    assert.equal(card.style.left, '310px');
    ui.document.documentElement.clientWidth = 400;
    position(card, null, null, true);
    assert.equal(card.style.left, '192px');
}
console.log('Market history card refresh checks passed.');
