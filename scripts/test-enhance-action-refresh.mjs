import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';

const version = await readEnhancementSource();
const { context: c, advance, feed, setGame } = createCharacterStateHarness(version);
const game = characterFixture();
setGame(game);
feed(game);
advance(120);
const frames = new Map();
let nextFrame = 0, renders = 0, probes = 0, panel = null, notify;
class Element {
    constructor(className) { this.className = className; this.isConnected = true; }
    closest() { return null; }
    matches() { return this === panel; }
    querySelector() { return null; }
}
Object.assign(c, {
    Element, MutationObserver: class { observe() {} disconnect() {} },
    document: { getElementById: () => null, addEventListener() {} },
    MOONCAKE_ENH_PROTECTION_BUY_ID: 'box', MOONCAKE_ENH_CURRENT_PLAN_ID: 'current',
    MOONCAKE_ENH_MARKET_PLAN_COLUMN_ID: 'plan', MOONCAKE_LAZY_ENHANCEMENT_CONTROL_ATTR: 'lazy',
    MOONCAKE_ENH_COST_MARKET_ATTR: 'market', MOONCAKE_ENH_COST_PURCHASE_CARD_ATTR: 'card',
    mooncakePendingProtectionRefresh: null, mooncakeEnhanceActionSettleTimer: 0,
    mooncakeEnhProtectionBuyObserverStarted: false, mooncakeEnhProtectionPanelAttrObserver: null,
    mooncakeEnhProtectionPanelAttrRoot: null, mooncakeEnhanceQuickApplyDepth: 0,
    mooncakeIsEnhanceNativeRepeatWriteSuppressed: () => false,
    mooncakeIsSunnyInlineEnhanceNode: () => false, mooncakeEnhanceSnapshot: null,
    mooncakeFindEnhancingPanel() { probes++; return panel; },
    subscribeDocumentMutations(_, fn) { notify = fn; },
    requestAnimationFrame(fn) { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    ensureMooncakeEnhanceProtectionBuyBox() { renders++; }
});
vm.runInContext([
    'hookMooncakeEnhanceProtectionBuyBox', 'ensureMooncakeEnhanceProtectionPanelAttrObserver',
    'mooncakeHasLiveEnhancePanel', 'mooncakeCancelProtectionRefresh',
    'scheduleMooncakeEnhanceProtectionBuyBox', 'parseMooncakeEnhanceItemHash',
    'updateMooncakeEnhanceSnapshotFromAction'
].map(name => version.functions.get(name)).join('\n'), c);
const frame = () => {
    advance(0);
    for (const [id, fn] of [...frames]) { frames.delete(id); fn(); }
};
const update = count => feed({ type: 'items_updated', endCharacterItems: [{
    itemHrid: '/items/cloth', count, enhancementLevel: 0, itemLocationHrid: '/item_locations/inventory'
}] });
const enhance = level => c.updateMooncakeEnhanceSnapshotFromAction({
    actionHrid: '/actions/enhancing/enhance', primaryItemHash: 'inventory::/items/boots::' + level
});
const mutate = (addedNodes, removedNodes = []) => notify([{ type: 'childList', addedNodes, removedNodes }]);
c.hookMooncakeEnhanceProtectionBuyBox();
advance(1100);
renders = probes = 0;
for (let round = 1; round <= 30; round++) {
    update(round);
    mutate([new Element('SkillActionDetail_costs'), new Element('ItemSelector_itemSelector')]);
    advance(1000);
    frame();
}
enhance(7);
advance(400);
frame();
assert.equal(c.mooncakeEnhanceSnapshot.itemLevel, 7);
assert.equal(probes + renders, 0, 'other skills must not refresh or rediscover the enhancement panel');
panel = new Element('EnhancingPanel_enhancingPanel');
mutate([panel]);
advance(80);
assert.equal(renders, 1, 'newly mounted panel must render');
update(40);
advance(80);
assert.equal(renders, 2, 'inventory update while enhancing');
enhance(8);
advance(0);
enhance(9);
frame();
assert.equal(renders, 3, 'new updates between timeout and animation frame coalesce');
assert.equal(c.mooncakeEnhanceSnapshot.itemLevel, 9);
advance(350);
frame();
assert.equal(renders, 4, 'one trailing slot reconciliation');
c.scheduleMooncakeEnhanceProtectionBuyBox(0);
advance(0);
c.mooncakeCancelProtectionRefresh();
frame();
assert.equal(renders, 4, 'native repeat input can cancel an already queued frame');
const old = panel;
old.isConnected = false;
panel = null;
mutate([], [old]);
advance(80);
assert.equal(renders, 5, 'removing the enhancement panel must still clean up');
update(42);
advance(400);
assert.equal(renders, 5, 'no more refreshes after unmount');
panel = new Element('EnhancingPanel_enhancingPanel');
const wrapper = new Element('GamePage');
wrapper.firstElementChild = panel;
wrapper.querySelector = () => panel;
mutate([wrapper]);
advance(80);
assert.equal(renders, 6, 'panel remount inside a new game subtree');
c.scheduleMooncakeEnhanceProtectionBuyBox(80);
c.scheduleMooncakeEnhanceProtectionBuyBox(0);
frame();
advance(80);
assert.equal(renders, 7, 'immediate refresh replaces the delayed timer');
c.scheduleMooncakeEnhanceProtectionBuyBox(0);
advance(0);
c.mooncakeIsEnhanceNativeRepeatWriteSuppressed = () => true;
frame();
assert.equal(renders, 7, 'defer a native write racing with the pending frame');
assert.equal(c.mooncakeEnhanceNativeRepeatRefreshPending, true);
console.log('PASS enhancement refresh, inactive skill actions, remount, coalescing and cleanup');
