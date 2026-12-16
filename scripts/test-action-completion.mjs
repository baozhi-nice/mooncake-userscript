import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createCharacterStateHarness, characterFixture } from './lib/character-state-harness.mjs';

const path = process.argv.find(arg => arg.startsWith('--baseline-file='))?.slice(16);
const [current, previous] = await Promise.all([readEnhancementSource(), readEnhancementSource('624a444', path)]);

// Simulate the game replacing the recent-loot icon, independently of the action
// panel. Count page-wide label reads with the production hook on both versions.
function observe(version) {
    let onChange, click, timer, scans = 0, reads = 0;
    const buttons = [];
    class Element {
        constructor(className, parent = null) {
            this.className = className;
            this.isConnected = true;
            this.children = [];
            this.parentElement = parent;
            parent?.children.push(this);
        }
        get textContent() { reads++; return this.label || ''; }
        get firstElementChild() { return this.children[0]; }
        matches(selector) {
            return [...selector.matchAll(/class\*="([^"]+)"/g)].some(m => this.className.includes(m[1]));
        }
        closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector); }
        querySelectorAll(selector) {
            return this.children.flatMap(n => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]);
        }
        querySelector(selector) { return this.querySelectorAll(selector)[0]; }
        contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    }
    const document = new Element('document');
    const spans = Array.from({length: 7400}, () => new Element('span'));
    document.querySelectorAll = selector => {
        if (selector === 'span, div, label') { scans++; return spans; }
        return [];
    };
    document.addEventListener = (_, handler) => { click = handler; };
    const ctx = vm.createContext({
        console: {error: (...args) => { throw Error(args.join(' ')); }}, document, Element,
        setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; },
        subscribeDocumentMutations: (_, fn) => { onChange = fn; return () => {}; },
        mooncakeIsExternalProfitPanelNode: () => false, mooncakeNodeContainsExternalProfitPanel: () => false,
        mooncakeUpgradeSourceMarketRefreshTimer: 0, mooncakeUpgradeSourceMarketUnsubscribe: null,
        MOONCAKE_UPGRADE_SOURCE_MARKET_ATTR: 'data-market', MOONCAKE_UPGRADE_SOURCE_PURCHASE_CARD_ATTR: 'data-card',
        mooncakeIsVisibleElement: () => true, mooncakeGetNodesIncludingRoot: () => [],
        mooncakeRestoreMaterialPurchaseCard: () => {}, mooncakeGetUpgradeSourceItemHrid: node => node.hrid,
        mooncakeEnsureUpgradeSourceMarketButton: (_, hrid) => buttons.push(hrid)
    });
    vm.runInContext(['mooncakeIsUpgradeSourceLabel', 'mooncakeGetUpgradeSourceItemCandidates',
        'ensureMooncakeUpgradeSourceMarketButtons', 'scheduleMooncakeUpgradeSourceMarketButtons',
        'hookMooncakeUpgradeSourceMarketButtons'].map(n => version.functions.get(n)).join('\n'), ctx);
    const flush = () => { const callback = timer; timer = null; callback?.(); };
    ctx.hookMooncakeUpgradeSourceMarketButtons();
    flush();
    scans = reads = 0;
    const add = (target, node) => onChange([{type:'childList', target, addedNodes:[node], removedNodes:[]}]);
    const header = new Element('Header_loot');
    for (let i = 0; i < 20; i++) {
        const drop = new Element('Header_recentLoot');
        new Element('Item_itemContainer__1', drop);
        add(header, drop);
        flush();
    }
    if (version === current) {
        const wrapper = new Element('wrapper');
        const panel = new Element('SkillActionDetail_skillActionDetail__1', wrapper);
        const source = new Element('SkillActionDetail_upgradeItemSelectorInput__2', panel);
        add(document, wrapper);
        flush();
        assert.deepEqual(buttons, []);
        const item = new Element('Item_itemContainer__2', source);
        item.hrid = '/items/source';
        add(source, item);
        add(source, item);
        flush();
        item.hrid = '/items/other';
        click({target:item});
        flush();
        add(source, item);
        panel.isConnected = false;
        flush();
        assert.deepEqual(buttons, ['/items/source', '/items/other']);
    }
    return { scans, reads };
}
const before = observe(previous), after = observe(current);
assert.deepEqual(after, {scans:0, reads:0});
console.log('20 header updates, page scans / label reads', before, after);

function setup(version) {
    const h = createCharacterStateHarness(version);
    const initial = characterFixture();
    const stacks = Array.from({length:1500}, (_,i) => ({
        itemLocationHrid:'/item_locations/inventory', itemHrid:'/items/mat_'+i, enhancementLevel:0, count:500
    }));
    initial.characterItems.push(...stacks);
    h.setGame(initial);
    h.feed(initial);
    h.advance(120);
    let checks = 0;
    Object.assign(h.context, {
        mooncakeIsEnhancementInventoryWarehouseEnabled: () => true,
        mooncakeWarehouseObservedRoot: {isConnected:true}, mooncakeWarehouseObservedRootVisible:true,
        mooncakeWarehouseGetInventoryStateSignature: () => { checks++; return ''; }
    });
    const complete = items => h.feed({
        type:'action_completed', endCharacterItems:items,
        endCharacterAction:{ id:1, ordinal:0, actionHrid:'/actions/tailoring/radiant_hat', isDone:false }
    });
    const run = i => complete([{...stacks[0], count:500-i}, {...stacks[1], count:i+1}, {...stacks[0], count:499-i}]);
    return {h, run, stacks, complete, checks:()=>checks};
}
const old = setup(previous), now = setup(current);
const initial = now.h.context.characterInventoryItems;
for (const test of [old, now]) {
    const start = performance.now();
    for (let i=0; i<100; i++) test.run(i);
    console.log('100 actions, 1500 stacks', (performance.now()-start).toFixed(2), 'ms, signature calls', test.checks());
}
assert.equal(now.checks(), 0);
assert.equal(initial.find(x => x.itemHrid === '/items/mat_0').count, 500);
assert.deepEqual(now.h.state(), old.h.state());
for (const test of [old, now]) {
    const stack = test.stacks[0];
    test.complete([{...stack,count:0}, {...stack,enhancementLevel:1}]);
    test.complete([{...stack,enhancementLevel:1,count:3}]);
}
assert.equal(now.checks(), 1);
assert.deepEqual(now.h.state(), old.h.state());
console.log('PASS repeated stacks, removal, new enhancement level and immutable prior snapshot');
