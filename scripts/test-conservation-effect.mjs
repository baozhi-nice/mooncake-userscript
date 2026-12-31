import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';

// Only substitute the animation. The normal websocket path must evaluate each
// completed action against the previous inventory, then apply the same packet.
const version = await readEnhancementSource();
const belt = '/items/orions_belt_refined';
const boots = '/items/cheese_boots';
const mirror = '/items/mirror_of_protection';
const charm = '/items/trainee_enhancing_charm';
const coin = '/items/coin';
const prime = '/items/prime_catalyst';
const stone = { id: 91, talismanTypeHrid: '/talisman_types/skilling', slotIndex: 1,
    modifiers: [{ hrid: '/talisman_modifiers/conservation', grade: 6 }] };
const details = {
    [boots]: { enhancementCosts: [{ itemHrid: '/items/cheese', count: 2 }, { itemHrid: coin, count: 12 }],
        alchemyDetail: { bulkMultiplier: 1, decomposeItems: [{ itemHrid: '/items/cheese', count: 8 }] } },
    [charm]: { enhancementCosts: [{ itemHrid: charm, count: 1 }, { itemHrid: coin, count: 12 }] },
    '/items/milk': { sellPrice: 2, alchemyDetail: { bulkMultiplier: 2, isCoinifiable: true } },
    '/items/cheese': { alchemyDetail: { bulkMultiplier: 1, transmuteDropTable: [
        { itemHrid: '/items/cheese', dropRate: .45 }, { itemHrid: '/items/verdant_cheese', dropRate: .25 }
    ] } },
    '/items/acrobatic_hood_refined': { alchemyDetail: { bulkMultiplier: 1,
        unrefineDetail: { baseItemHrid: '/items/acrobatic_hood' } } },
    '/items/catalyst_of_transmutation': { alchemyDetail: { bulkMultiplier: 1, transmuteDropTable: [
        { itemHrid: prime, dropRate: .04 }, { itemHrid: '/items/catalyst_of_decomposition', dropRate: .33 }
    ] } }
};
const stack = (itemHrid, count, enhancementLevel = 0) => ({
    itemLocationHrid: '/item_locations/inventory', itemHrid, count, enhancementLevel,
    hash: ['101', '/item_locations/inventory', itemHrid, enhancementLevel].join('::')
});
function setup(path, primary, secondary, extras = [], actionOptions = {}) {
    const h = createCharacterStateHarness(version);
    const c = h.context;
    c.config.features = { conservationEffect: true };
    c.itemDetailMap = details;
    c.mooncakeGearDefinitions = { itemDetailMap: details };
    const effects = [];
    c.mooncakeScheduleConservationEffect = (hrid, kind, level) => effects.push([hrid, kind, level]);
    const action = {
        id: 4, characterID: 101, ordinal: 0, currentCount: 10, isDone: false,
        actionHrid: '/actions/' + path, characterLoadoutID: 9,
        primaryItemHash: primary.hash, secondaryItemHash: secondary.hash, ...actionOptions
    };
    const gear = stack(belt, 1, 20);
    const loadout = {
        id: 9, actionTypeHrid: '/action_types/' + path.split('/')[0], isDefault: true,
        wearableMap: { '/item_locations/belt': gear.hash }, talismanIdMap: { 1: 91 }
    };
    const snapshot = {
        ...characterFixture('101'), characterActions: [action],
        characterItems: [...new Map([gear, primary, secondary, ...extras].map(item => [item.hash, item])).values()],
        characterTalismans: [stone],
        characterLoadoutMap: { 9: loadout, 8: { ...loadout, id: 8, isDefault: false, talismanIdMap: {} } }
    };
    h.setGame(snapshot);
    assert.equal(h.feed(snapshot), true);
    assert.deepEqual(effects, []);
    const complete = (updates, extra = {}) => h.feed({
        type: 'action_completed', endCharacterAction: { ...action, currentCount: 11, ...extra },
        endCharacterItems: updates
    });
    return { h, c, effects, action, complete };
}

const enhance = (secondary = stack(mirror, 3), options = {}, primary = boots) =>
    setup('enhancing/enhance', stack(primary, 2, 7), secondary, [stack(coin, 500)],
        { enhancingProtectionMinLevel: 7, enhancingMaxLevel: 12, ...options });
const failure = (hrid = boots) => [stack(hrid, 1, 7), stack(hrid, 1, 6), stack(coin, 488)];
{
    const { h, c, effects, complete } = enhance();
    c.mooncakeGearState.form = { type: '/action_types/enhancing', id: 8 };
    c.config.virtual = { enabled: true, talismans: [] };
    const next = { primaryItemHash: stack(boots, 1, 6).hash };
    complete(failure(), next);
    assert.deepEqual(effects, [[mirror, 'protection', 0]], 'use the actual action loadout and accept the result hash');
    complete(failure(), next);
    assert.equal(effects.length, 1, 'duplicate completion');
    assert.equal(h.state().inventory.find(i => i.hash === next.primaryItemHash)?.count, 1);
    assert.equal(h.state().actions[0].currentCount, 11);
}
for (const [label, options, updates, extra] of [
    ['ordinary protection spent', {}, [...failure(), stack(mirror, 2)]],
    ['last update wins', {}, [...failure(), stack(mirror, 3), stack(mirror, 2)]],
    ['protection debited then credited', {}, [...failure(), stack(mirror, 2), stack(mirror, 3)]],
    ['successful enhancement', {}, [stack(boots, 1, 7), stack(boots, 1, 8)]],
    ['below threshold', { enhancingProtectionMinLevel: 8 }, failure()],
    ['failure to zero', {}, [stack(boots, 1, 7), stack(boots, 1)]],
    ['missing result stack', {}, [stack(boots, 1, 7)]],
    ['incomplete stack data', {}, [...failure(), stack(mirror, undefined)]],
    ['unrelated action', {}, failure(), { id: 9 }],
    ['changed action loadout', {}, failure(), { characterLoadoutID: 8 }],
    ['stale count', {}, failure(), { currentCount: 10 }],
    ['catch-up packet', {}, failure(), { currentCount: 13 }],
    ['foreign action', {}, failure(), { characterID: 102 }],
    ['foreign update', {}, [...failure(), { ...stack(mirror, 3), characterID: 102 }]],
    ['missing loadout', { characterLoadoutID: 77 }, failure()]
]) {
    const { effects, complete } = enhance(undefined, options);
    complete(updates, extra);
    assert.deepEqual(effects, [], label);
}
{
    const { complete, effects } = setup('enhancing/enhance', stack(boots, 2, 7), stack(mirror, 3),
        [stack(boots, 1, 4), stack(coin, 500)], { enhancingProtectionMinLevel: 4, enhancingMaxLevel: 12 });
    complete([...failure(), stack(boots, 0, 4), stack(boots, 1, 3)]);
    assert.deepEqual(effects, [], 'two contradictory downgrades cannot identify a single protected action');
}
for (const [label, configure] of [
    ['disabled', ({ c }) => { c.config.features.conservationEffect = false; }],
    ['hidden tab', ({ c }) => { c.document.hidden = true; }],
    ['stone removed', ({ h }) => h.feed({ type: 'talismans_updated', deletedTalismanIds: [91] })],
    ['removed queue entry', ({ h, action }) => h.feed({ type: 'actions_updated', endCharacterActions: [{ ...action, isDone: true }] })],
    ['different character', ({ h }) => h.feed(characterFixture('102'))]
]) {
    const test = enhance();
    configure(test);
    test.complete(failure());
    assert.deepEqual(test.effects, [], label);
}
{
    const { c, effects, complete } = enhance(undefined, { characterLoadoutID: 8 });
    c.mooncakeGearState.form = { type: '/action_types/enhancing', id: 9 };
    complete(failure());
    assert.deepEqual(effects, [], 'an unselected loadout in the form must not replace live action gear');
}
{
    const { c, effects, complete } = enhance(undefined, { characterLoadoutID: 8 });
    c.config.virtual = { enabled: true, belt_hrid: belt, belt_level: 20, talismans: [stone.modifiers] };
    complete(failure());
    assert.deepEqual(effects, [], 'virtual modifiers cannot fake a real conservation proc');
}
for (const [secondary, primary, changes, saved] of [
    [stack('/items/philosophers_mirror', 2), boots, [], false],
    [stack(boots, 3), boots, [], true],
    [stack(boots, 3), boots, [stack(boots, 2)], false],
    [stack(boots, 2, 7), boots, [], true],
    [stack(boots, 2, 7), boots, [stack(boots, 0, 7)], false],
    [stack(boots, 1, 7), boots, [stack(boots, 0, 7)], false],
    [stack(charm, 5), charm, [stack(charm, 4)], true],
    [stack(charm, 5), charm, [stack(charm, 3)], false]
]) {
    const { effects, complete } = enhance(secondary, {}, primary);
    complete([...failure(primary), ...changes]);
    assert.deepEqual(effects, saved ? [[secondary.itemHrid, 'protection', secondary.enhancementLevel]] : [],
        'propagate the saved protection stack level, not the failed enhancement level');
}
console.log('PASS conservation on protected failures, collisions, loadouts, ownership, visibility and deduplication');

for (const [mode, input, catalyst, spent, result] of [
    ['coinify', stack('/items/milk', 6), '/items/catalyst_of_coinification', 2, stack(coin, 520)],
    ['decompose', stack(boots, 3), '/items/catalyst_of_decomposition', 1, stack('/items/cheese', 8)],
    ['transmute', stack('/items/cheese', 3), '/items/catalyst_of_transmutation', 1, stack('/items/verdant_cheese', 1)],
    ['unrefine', stack('/items/acrobatic_hood_refined', 2, 9), prime, 1, stack('/items/acrobatic_hood', 1, 9)]
]) {
    const run = () => setup('alchemy/' + mode, input, stack(catalyst, 3), [stack(coin, 500)]);
    const cost = [{ ...input, count: input.count - spent }];
    if (mode !== 'coinify') cost.push(stack(coin, 450));
    const { effects, complete } = run();
    complete([...cost, result]);
    complete([...cost, result]);
    assert.deepEqual(effects, [[catalyst, 'catalyst', 0]], mode + ' saved on success');
    const refunded = run();
    refunded.complete([...cost, stack(catalyst, 2), result, stack(catalyst, 3)]);
    assert.deepEqual(refunded.effects, [], mode + ' a debit and credit cannot prove the catalyst was saved');
    for (const updates of [[...cost, result, stack(catalyst, 2)], [...cost, stack('/items/large_artisans_crate', 1)], [result]]) {
        const test = run();
        test.complete(updates);
        assert.deepEqual(test.effects, [], mode + ' requires spent inputs, matching loot and a saved catalyst');
    }
}
{
    const input = stack('/items/cheese', 3);
    const cost = { ...input, count: 2 };
    const run = () => setup('alchemy/transmute', input, stack(prime, 2));
    const saved = run();
    saved.complete([cost, input]);
    assert.deepEqual(saved.effects, [[prime, 'catalyst', 0]], 'transmutation explicitly returned the input');
    for (const updates of [[input], [cost], [cost, input, stack(prime, 1)]]) {
        const normal = run();
        normal.complete(updates);
        assert.deepEqual(normal.effects, [], 'require a confirmed input debit, matching return and saved catalyst');
    }
}
{
    const input = stack('/items/catalyst_of_transmutation', 3);
    const test = setup('alchemy/transmute', input, stack(prime, 2));
    test.complete([{ ...input, count: 2 }, stack(prime, 1), stack(prime, 2)]);
    assert.deepEqual(test.effects, [], 'consuming a catalyst then receiving the same catalyst is not conservation');
    const ambiguous = setup('alchemy/transmute', input, input);
    ambiguous.complete([{ ...input, count: 2 }, stack('/items/catalyst_of_decomposition', 1)]);
    assert.deepEqual(ambiguous.effects, [], 'input and catalyst share a stack');
}
console.log('PASS conservation on all four alchemy actions, actual spending and ambiguous returns');

{
    const { h, c } = enhance();
    let cleared = 0;
    c.mooncakeStopConservationEffect = () => cleared++;
    h.feed(characterFixture('101'));
    assert.equal(cleared, 0);
    h.feed(characterFixture('102'));
    assert.equal(cleared, 1, 'a character switch also clears static conservation notices');
}

// Use the real market formatting and ask rules. Deliberately omit any market
// loader so that a settlement cannot silently start a data fetch.
{
    const names = { [mirror]: '保护之镜', [boots]: '奶酪靴', [prime]: '至高催化剂', [charm]: '实习强化护符' };
    const prices = {
        [mirror]: { 0: { a: 10040000, b: 4032000 } },
        [boots]: { 0: { a: 1000 }, 7: { a: '6250', b: 5000 }, 8: { a: -1, b: 8000 } },
        [prime]: { 0: { a: 6250, b: 6100 } },
        [charm]: { 0: { a: 10 } }
    };
    const context = vm.createContext({
        marketDataCache: prices, mooncakeMarketPricingCapture: null, isZH: true,
        getItemName: id => names[id] ?? id
    });
    const tiers = version.source.match(/const MOONCAKE_MARKET_BIN_GAP_UNIT_TIERS\s*=[^;]+;/)[0];
    const functions = ['mooncakeGetMarketPriceBinGap', 'mooncakeGetMarketPriceDisplayParts', 'mooncakeFormatMarketPrice',
        'mooncakeTrackMarketPriceRead', 'mooncakeGetPositivePrice', 'mooncakeIsTraineeCharm', 'mooncakeGetMarketPriceObject',
        'mooncakeGetMarketAskPrice', 'mooncakeConservationMessage'];
    vm.runInContext([tiers, ...functions.map(name => version.functions.get(name))].join('\n'), context);
    const message = context.mooncakeConservationMessage;
    assert.deepEqual({ ...message(mirror, 'protection') }, {
        name: '保护之镜', group: '保护镜', caption: '节用保护之镜一个', headline: '劲省 10.04M'
    });
    assert.deepEqual({ ...message(boots, 'protection', 7) }, {
        name: '奶酪靴 +7', group: '保护物品', caption: '节用奶酪靴 +7 一个', headline: '劲省 6.25K'
    });
    assert.equal(message(prime, 'catalyst').caption, '节用至高催化剂一个');
    assert.equal(message(prime, 'catalyst').headline, '劲省 6.25K');
    assert.equal(message(charm, 'protection').headline, '劲省 250K', 'fixed +0 price overrides the market');
    const fallback = '省到就是赚到！';
    assert.equal(message(boots, 'protection', 8).headline, fallback, 'never use a bid or a different level');
    assert.equal(message(boots, 'protection', 9).headline, fallback, 'missing level');
    for (const ask of [undefined, null, 0, -1, NaN, Infinity, true, [1], 'NaN', '']) {
        prices[mirror][0].a = prices[boots][7].a = ask;
        assert.equal(message(mirror, 'protection').headline, fallback, 'invalid +0 ask');
        assert.equal(message(boots, 'protection', 7).headline, fallback, 'invalid enhanced ask');
    }
    context.marketDataCache = null;
    assert.equal(message(prime, 'catalyst').headline, fallback);
    assert.equal(message(charm, 'protection').headline, '劲省 250K');
    assert.equal(message('/items/unknown_item', 'catalyst').caption, '节用催化剂一个');
    context.isZH = false;
    assert.equal(message('/items/unknown_item', 'protection', 7).caption, 'Protection +7 ×1');
    assert.equal(message(prime, 'catalyst').headline, 'Saved!');
    context.marketDataCache = prices;
    assert.equal(message(prime, 'catalyst').headline, 'Saved 6.25K');
    context.marketDataCache = new Proxy({}, { get() { throw Error('Bar mode must not read market prices'); } });
    assert.deepEqual({ ...message(mirror, 'protection', 0, true) }, { name: '保护之镜', group: 'Mirror' });
}
console.log('PASS conservation messages, saved stack ask, price formatting, missing data and localization');

// The full-screen lights may span the page. The text and the animated
// crest share a clipped band that must end before the first row of items.
{
    const box = rect => ({ getBoundingClientRect: () => rect });
    const parts = new Map();
    const header = { ...box({ top: 0, height: 130, bottom: 130 }),
        querySelector: selector => parts.get(selector.split('"')[1]) };
    const context = vm.createContext({ window: { innerWidth: 2300, innerHeight: 900 },
        document: { querySelector: () => header } });
    vm.runInContext(version.functions.get('mooncakePlaceConservationBanner'), context);
    const placement = () => {
        const band = { style: {} }, banner = { style: {} };
        const height = context.mooncakePlaceConservationBanner(band, banner, null);
        const x = parseFloat(banner.style.left) * context.window.innerWidth / 100;
        assert.equal(height, parseFloat(band.style.height));
        assert(parseFloat(band.style.top) + height <= header.getBoundingClientRect().bottom);
        assert(Number.isFinite(x));
        return { x, height };
    };
    parts.set('Header_communityBuffs', box({ width: 260, right: 1094 }));
    parts.set('Header_rightHeader', box({ width: 250, left: 2050 }));
    const wide = placement();
    assert(wide.x - wide.height * 1.4 >= 1094);
    assert(wide.x + wide.height * 1.4 <= 2050);
    parts.clear();
    context.window.innerWidth = 390;
    parts.set('Header_progressBarAndButton', box({ height: 24, top: 86, right: 320 }));
    assert.deepEqual(placement(), { x: 195, height: 86 });
}
console.log('PASS desktop header clearance and narrow action bar placement');

// Count allocations at the playback boundary. A lighter mode must never
// initialize the full animation and hide it after the fact.
for (const mode of ['off', 'bar', 'light', 'full']) {
    const calls = [], attached = new Set();
    const element = id => ({ id, isConnected: true, remove() { attached.delete(id); } });
    const host = { append(...nodes) { for (const node of nodes) attached.add(node.id); } };
    const context = vm.createContext({
        mooncakeGetConservationMode: () => mode,
        config: { features: { conservationEffect: mode !== 'off' } },
        mooncakeCharacterId: 1, mooncakeStopConservationEffect: null,
        document: { body: host, addEventListener() {}, removeEventListener() {} },
        window: { matchMedia: () => ({ matches: true }) },
        performance: { now: () => 0 }, cancelAnimationFrame() {}, clearTimeout() {}, setTimeout() {},
        mooncakeConservationMessage: (id, kind, level, barOnly) => { calls.push(barOnly ? 'name' : 'price'); },
        mooncakeCreateConservationBar: () => { calls.push('bar'); return { layer: element('strip'), draw() {} }; },
        mooncakeCreateConservationNotice: () => { calls.push('light'); return element('note'); },
        mooncakeCreateConservationSky: () => { calls.push('full'); return { sky: element('wings'), draw() {} }; }
    });
    vm.runInContext(version.functions.get('mooncakePlayConservationEffect'), context);
    context.mooncakePlayConservationEffect({ isConnected: true, parentElement: host }, mirror, 'protection');
    assert.deepEqual(calls, mode === 'off' ? [] : mode === 'bar' ? ['name', 'bar'] : ['price', 'bar', mode]);
    assert.deepEqual([...attached], { off: [], bar: ['strip'], light: ['strip', 'note'], full: ['strip', 'wings'] }[mode]);
    context.mooncakeStopConservationEffect?.();
    assert.equal(attached.size, 0);
}
console.log('PASS off, bar, light and full rendering paths and cleanup');
