import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';

const version = await readEnhancementSource();
function fixture() {
    const h = createCharacterStateHarness(version);
    h.context.mooncakeEnhanceStockTotals = new WeakMap();
    vm.runInContext(version.functions.get('mooncakeGetEnhanceInventoryCount'), h.context);
    return { ...h, count: h.context.mooncakeGetEnhanceInventoryCount };
}
const game = characterFixture();
const milk = game.characterItems.find(item => item.itemHrid === '/items/milk');
const stack = (count, enhancementLevel = 0) => ({ ...milk, count, enhancementLevel });
const h = fixture();
h.feed(game);
h.setGame(game);
h.advance(120);
const reads = h.counts.syncReads;
assert.equal(h.count(milk.itemHrid), 10);
const first = h.context.characterInventoryItems;
const totals = h.context.mooncakeEnhanceStockTotals.get(first);
assert(totals);
assert.equal(h.count('/items/starry_enhancer', 20), 0, 'equipped items excluded');
assert.equal(h.context.mooncakeEnhanceStockTotals.get(first), totals);

// React still holds the previous quantity when each action packet arrives.
for (let i = 1; i <= 12; i++) {
    h.advance(3500);
    h.feed({type:'action_completed', endCharacterAction:game.characterActions[0], endCharacterItems:[stack(10+i)]});
    assert.equal(h.count(milk.itemHrid), 10+i);
    assert.equal(h.count(milk.itemHrid, 1), 0);
}
assert.equal(h.counts.syncReads, reads, 'each action triggered an unnecessary native snapshot');
h.feed({type:'items_updated', endCharacterItems:[stack(0), stack(5, 7)]});
assert.equal(h.count(milk.itemHrid), 0);
assert.equal(h.count(milk.itemHrid, 7), 5);
h.advance(61000);
h.feed({type:'items_updated', endCharacterItems:[stack(4, 7)]});
assert.equal(h.count(milk.itemHrid, 7), 4, 'must not race a pending correction');
h.setGame({ ...game, characterItems:[stack(3, 7), stack(4, 7), stack(5, 8)] });
h.advance(120);
assert.equal(h.count(milk.itemHrid, 7), 7, 'duplicate stacks must be summed');
h.context.mooncakeGetInventoryStackIndices(h.context.characterInventoryItems);
assert.equal(h.count(milk.itemHrid, 7), 7, 'checking conservation must preserve totals for duplicate stacks');
assert.equal(h.count(milk.itemHrid, 8), 5);
assert.equal(h.counts.syncReads, reads+1);

// A missing native host on resume must preserve stock, then retry once available.
h.setGame(null);
h.advance(61000);
assert.equal(h.count(milk.itemHrid, 8), 5);
h.setGame({ ...game, characterItems:[stack(2, 8)] });
h.advance(550);
assert.equal(h.count(milk.itemHrid, 8), 2);
const next = { ...characterFixture('two'), characterItems:[stack(31)] };
h.feed(next);
assert.equal(h.count(milk.itemHrid), 31);
h.advance(120);
assert.equal(h.count(milk.itemHrid, 8), 0, 'stale native data after character switch');
h.setGame(next);
h.feed({type:'items_updated', endCharacterItems:[{ ...stack(7), enhancementLevel:undefined }]});
h.advance(120);
assert.equal(h.count(milk.itemHrid), 31, 'incomplete delta must still reconcile');

const native = fixture();
native.setGame(game);
assert.equal(native.count(milk.itemHrid), 10);
native.setGame({ ...game, characterItems:[stack(25)] });
native.advance(550);
assert.equal(native.count(milk.itemHrid), 25, 'native-only fallback stays live without a stream');
console.log('PASS stock totals, delayed React, background resume, reconnect, character switch and native-only fallback');
