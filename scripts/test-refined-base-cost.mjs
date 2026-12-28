import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createMarketDependencyHarness } from './lib/market-dependency-harness.mjs';

const source = await readEnhancementSource();
const h = createMarketDependencyHarness(source);
const c = h.context;
const base = '/items/explorers_gloves';
const refined = base + '_refined';
const glove = '/items/enchanted_gloves';
const compass = '/items/explorers_compass';
const leather = '/items/dragon_leather';
const fabric = '/items/ethereal_fabric';
const shard = '/items/labyrinth_refinement_shard';

// Actual tailoring recipes. Use the production parser so that the fixed
// upgrade item has to be distinguished from the tea-discounted input stacks.
const action = (product, upgradeItemHrid, inputs, retainAllEnhancement) => ({
    upgradeItemHrid, retainAllEnhancement,
    inputItems: inputs.map(([itemHrid, count]) => ({ itemHrid, count })),
    outputItems: [{ itemHrid: product, count: 1 }]
});
const actionDetailMap = {
    '/actions/tailoring/explorers_gloves': action(base, glove, [[compass, 10], [leather, 1000], [fabric, 1000]], false),
    '/actions/tailoring/explorers_gloves_refined': action(refined, base, [[shard, 150]], true)
};
c.getInitClientData = () => ({ actionDetailMap });
vm.runInContext(source.functions.get('getCraftingRecipe'), c);
c.player.drink_concentration_bonus = 0;
const quote = (a, b) => ({ 0: { a, b } });
Object.assign(h.fixture.prices, {
    [glove]: quote(100e6, 90e6), [compass]: quote(5e6, 4e6),
    [leather]: quote(5000, 4000), [fabric]: quote(5000, 4000),
    [shard]: quote(100000, 80000), [base]: quote(-1, 54e6), [refined]: quote(-1, -1)
});
const resolve = (item = refined) => c.mooncakeResolveGenericBaseItemPrice(item, c.getMarketData());
const fixedInput = () => c.mooncakeResolveRecipeInput(refined,
    c.getCraftingRecipe(refined).inputs.find(input => input.isFixedUpgradeItem),
    c.getMarketData(), new Set([refined]), c.mooncakeCreateBaseItemCostCraftingContext());
const policy = (product, material = ['ask', 'bid']) => {
    c.config.preferences.baseItemCostPricePolicy = { product, material };
};

// Run the card's real ingredient template. Only the final price belongs in
// styled spans; putting them in the title used to leak prices before the name.
const formatQuote = source.source.match(/const formatCostQuote\s*=[^;]+;/)[0];
const rowTemplate = source.source.match(/craftingCostsRows\s*=\s*(recipe\.inputs\.map\([\s\S]*?\}\)\.join\(''\));/)[1];
const renderInput = vm.runInContext(`((isZH, itemHrid) => {
    ${['mooncakeGetMarketPriceDisplayParts', 'mooncakeFormatMarketPrice', 'formatNumberWithStyle',
        'mooncakeGetBaseItemCostPriceSourceLabel', 'mooncakeEscapeHtml'].map(name => source.functions.get(name)).join('\n')}
    ${formatQuote}
    const marketData = getMarketData(), craftingCostContext = mooncakeCreateBaseItemCostCraftingContext();
    const recipe = { inputs: getCraftingRecipe(itemHrid).inputs.filter(input => input.isFixedUpgradeItem) };
    const getItemName = () => 'Gemini Gloves';
    return ${rowTemplate};
})`, c);
function checkRow(isZH, title, hint, price) {
    const html = renderInput(isZH, refined);
    assert.ok(html.includes(`title="${title}"`), html);
    assert.equal(html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), `Gemini Gloves ${hint} 1.00 ${price}`);
    if (price.endsWith('M')) assert.match(html, /<span style="[^"]+">\d+<\/span><span style="[^"]+">M<\/span>/);
}

// Ordinary +0 = 100M + (50M + 5M + 5M) x 0.9. Refining adds 13.5M.
assert.equal(resolve(base).price, 154e6);
assert.equal(c.getCraftingCost(refined, c.getMarketData()), 67.5e6, 'legacy callers retain market fallback');
const original = resolve();
assert.equal(original.craftingCost, 167.5e6, 'missing ask must not silently use a 54M buy order');
assert.equal(original.source, 'craft');
assert.equal(resolve(), original, 'unchanged quotes reuse the resolved price');
assert.deepEqual({ ...fixedInput() }, {
    source: 'craft', price: 154e6, productSource: 'ask', marketPrice: 0, craftingCost: 154e6
}, 'the detailed ingredient breakdown must agree with the total');
checkRow(true, '左价 缺价 · 自制 154M', '普通件自制', '154M');
policy('bid');
assert.equal(resolve().price, 67.5e6, 'an explicit buy-side policy may use the 54M bid');
assert.deepEqual({ ...fixedInput() }, {
    source: 'quote', price: 54e6, productSource: 'bid', marketPrice: 54e6, craftingCost: 154e6
});
checkRow(false, 'Bid 54M · Craft 154M', 'Ready-made Bid', '54M');
policy('bidPlusOne');
assert.equal(resolve().price, c.getPriceTier(54e6, 'up') + 13.5e6);
policy('ask');
assert.equal(resolve().price, 167.5e6, 'switching back to ask must restore the original cost');

h.update(base, 120e6, 54e6);
assert.equal(resolve().price, 133.5e6, 'an available cheaper ask wins');
policy('askMinusOne');
assert.equal(resolve().price, c.getPriceTier(120e6, 'down') + 13.5e6);
policy('ask');
h.update(base, 180e6, 54e6);
assert.equal(resolve().price, 167.5e6, 'a cheaper ordinary recipe wins over the ask');
checkRow(false, 'Ask 180M · Craft 154M', 'Craft base', '154M');
h.update(compass, 6e6, 4e6);
assert.equal(resolve().price, 176.5e6, 'an upstream material change invalidates the refined cost');
policy('ask', ['bid']);
assert.equal(resolve().price, 144e6, 'ordinary recipe inputs and shards honor the material policy');
policy('ask', ['ask']);
h.update(compass, -1, 4e6);
assert.equal(resolve().price, 193.5e6, 'unpriced ordinary recipe may still use the ordinary ask');
h.update(base, -1, 54e6);
assert.equal(resolve().price, 0, 'missing ordinary equipment cannot be treated as free');
checkRow(true, '缺少此项报价，整条自制路线不可用', '缺价', '缺价');
h.update(base, 120e6, 54e6);
h.update(shard, -1, 80000);
assert.equal(resolve().price, 0, 'missing required refinement shards invalidate the recipe');
h.update(refined, 210e6, 100e6);
assert.equal(resolve().source, 'market');
assert.equal(resolve().price, 210e6);
h.update(shard, 100000, 80000);
assert.equal(resolve().price, 133.5e6, 'restoring the shard quote re-enables the cheaper recipe');
policy('ask', []);
assert.equal(resolve().price, 210e6, 'disabling self-crafting still uses the finished equipment quote');
assert.equal(resolve().craftingCost, 0);
const recipe = actionDetailMap['/actions/tailoring/explorers_gloves_refined'];
delete recipe.upgradeItemHrid;
assert.equal(c.getCraftingRecipe(refined), null, 'a partial snapshot cannot value the fixed input at zero');
console.log('PASS refined explorer gloves, fixed upgrades, missing quotes, policy changes and price invalidation');

// Optional integration pass against a matched game definition and market snapshot.
if (process.argv[2] && process.argv[3]) {
    const data = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const market = JSON.parse(await readFile(process.argv[3], 'utf8'));
    c.getInitClientData = () => data;
    c.marketDataCache = market.marketData;
    policy('ask');
    let checks = 0;
    for (const detail of Object.values(data.actionDetailMap).filter(a => a.hrid?.endsWith('_refined'))) {
        const target = detail.outputItems[0];
        assert.equal(target.count, 1);
        assert.equal(target.itemHrid, detail.upgradeItemHrid + '_refined');
        assert(detail.inputItems.length > 0 && detail.inputItems.every(x => x.itemHrid.endsWith('_refinement_shard')));
        for (const bonus of [0, 12.52, 20]) {
            c.player.drink_concentration_bonus = bonus;
            const ordinary = resolve(detail.upgradeItemHrid).price;
            let shards = 0;
            for (const input of detail.inputItems) {
                const price = market.marketData[input.itemHrid]?.[0];
                const unit = price?.a > 0 ? price.a : price?.b;
                if (!(unit > 0)) { shards = 0; break; }
                shards += input.count * (.9 - bonus * .001) * unit;
            }
            const expected = ordinary > 0 && shards > 0 ? ordinary + shards : 0;
            const cost = resolve(target.itemHrid).craftingCost;
            assert(Math.abs(cost - expected) < .001, JSON.stringify({item:target.itemHrid, bonus, cost, expected}));
            checks++;
        }
    }
    assert(checks > 0);
    console.log('PASS', checks, 'refinement recipes and pouch combinations');
}
