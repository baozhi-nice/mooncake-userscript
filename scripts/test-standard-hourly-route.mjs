import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import vm from 'node:vm';

const projectRoot = resolve(import.meta.dirname, '..');
const source = await readFile(resolve(projectRoot, 'src', 'mooncake.js'), 'utf8');

function extractFunction(name) {
    const marker = `function ${name}(`;
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, `${name} must exist`);
    const parameterStart = source.indexOf('(', start);
    let parameterDepth = 0;
    let parameterEnd = -1;
    for (let index = parameterStart; index < source.length; index += 1) {
        if (source[index] === '(') parameterDepth += 1;
        if (source[index] === ')') parameterDepth -= 1;
        if (parameterDepth === 0) {
            parameterEnd = index;
            break;
        }
    }
    assert.notEqual(parameterEnd, -1, `${name} parameters must close`);
    const braceStart = source.indexOf('{', parameterEnd);
    let depth = 0;
    for (let index = braceStart; index < source.length; index += 1) {
        if (source[index] === '{') depth += 1;
        if (source[index] === '}') depth -= 1;
        if (depth === 0) return source.slice(start, index + 1);
    }
    throw new Error(`Unable to extract ${name}`);
}

const equivalentCost = extractFunction('mooncakeGetRouteEquivalentCost');
const compareRoutes = extractFunction('mooncakeCompareStandardHourlyRoutes');
const selectRoute = extractFunction('mooncakeSelectStandardHourlyRoute');
const sandbox = {};
vm.runInNewContext(`
    const MOONCAKE_ROUTE_SELECTION_EPSILON = 1e-8;
    function mooncakeGetEnhancementStandardHourlyWage() { return 15e6; }
    ${equivalentCost}
    ${compareRoutes}
    ${selectRoute}
    globalThis.getEquivalentCost = mooncakeGetRouteEquivalentCost;
    globalThis.selectStandardRoute = mooncakeSelectStandardHourlyRoute;
`, sandbox);

const fasterMoreProtected = {
    routeType: 'traditional',
    protectAt: 2,
    totalCost: 3_430_140_000,
    totalTimeHours: 1220 / 3600
};
const slowerCheaper = {
    routeType: 'traditional',
    protectAt: 3,
    totalCost: 3_421_880_000,
    totalTimeHours: 1397 / 3600
};

const lowValuation = sandbox.selectStandardRoute(
    [fasterMoreProtected, slowerCheaper],
    { standardHourlyWage: 15e6 }
);
assert.equal(lowValuation.protectAt, 3, 'a low standard hourly value must prefer the cheaper route');
assert.equal(lowValuation.routeSelectionPolicy.type, 'standard-hourly-equivalent-cost');
assert.equal(lowValuation.routeSelectionPolicy.alternateRoute.protectAt, 2);

const highValuation = sandbox.selectStandardRoute(
    [fasterMoreProtected, slowerCheaper],
    { standardHourlyWage: 170e6 }
);
assert.equal(highValuation.protectAt, 2, 'a high standard hourly value must prefer the faster route');

const breakEvenHourly = (fasterMoreProtected.totalCost - slowerCheaper.totalCost) /
    (slowerCheaper.totalTimeHours - fasterMoreProtected.totalTimeHours);
assert.ok(Math.abs(breakEvenHourly - 168e6) < 1, 'the example breakpoint should remain 168M/h');
assert.ok(
    sandbox.getEquivalentCost(fasterMoreProtected, 15e6) > sandbox.getEquivalentCost(slowerCheaper, 15e6),
    'the lower valuation result must be based on equivalent cost rather than final item price'
);

const equalCostDifferentRisk = sandbox.selectStandardRoute([
    { routeType: 'traditional', protectAt: 2, totalCost: 100, totalTimeHours: 1 },
    { routeType: 'traditional', protectAt: 3, totalCost: 100, totalTimeHours: 1 }
], { standardHourlyWage: 15e6 });
assert.equal(equalCostDifferentRisk.protectAt, 2, 'equal equivalent costs must prefer earlier protection');

assert.match(source, /enhancementStandardHourlyM:\s*15/, 'standard hourly must have an independent default');
assert.match(source, /value === 'balanced'[\s\S]{0,140}?return 'standard'/, 'saved comprehensive-strategy selections must migrate to standard hourly');
assert.match(source, /\[\["hourly"[\s\S]{0,260}?\["standard", isZH \? '标准工时'/, 'settings must expose the Standard hourly route');
assert.match(source, /标准工时设定/, 'settings must expose the independent standard-hourly input');
assert.match(source, /仅供“标准工时”策略使用：按该工时算最低成本来判断保护等级。/, 'settings must explain how the standard hourly value determines protection');
assert.match(
    source,
    /selectedObjectiveLabel:\s*mooncakeFormatStandardHourlyRoute\(\s*routePair\.selected\?\.route \|\| routePair\.selected\s*\)/,
    'standard-hourly route titles must show only the actionable protection route'
);
assert.doesNotMatch(
    source,
    /selectedObjectiveLabel:\s*isZH\s*\?\s*`\$\{selectedObjectiveLabel\}（\$\{standardHourly\}/,
    'standard-hourly titles must not repeat the strategy name and configured hourly value'
);
assert.match(
    source,
    /按工时\$\{standardHourly\} 计算价格；\$\{selectedLabel\} \$\{formatMoney\(selectedEquivalentCost\)\} < \$\{alternateLabel\} \$\{formatMoney\(alternateEquivalentCost\)\}，因此选择 \$\{selectedLabel\}。/,
    'the comparison must state the concise equivalent-cost rule used to choose the protection route'
);
assert.doesNotMatch(
    source,
    /const deltas = \[\];[\s\S]{0,1100}?相对当前/,
    'the route comparison must not repeat its choice rationale below the cards'
);
assert.match(
    source,
    /grid-template-areas:"lazy inventory base-cost" "route protection base-cost" "standard-hourly buff queue-next"/,
    'wide settings must put the standard-hourly input below the route selector and pin base-cost controls in the upper-right two rows'
);
assert.match(source, /function mooncakeBuildEnhancementRouteNotice\(/, 'Mirror recommendation needs a dedicated route notice');
assert.match(source, /routeNotice = mooncakeBuildEnhancementRouteNotice\(routeRecommendation\)/, 'the protection helper must render the route notice');
assert.match(source, /if \(!\(Number\(price\) > 0\) && selectionMode !== 'standard'\) return null;/, 'standard hourly must remain available without a final-item quote');
const mirrorModes = [];
sandbox.mooncakeGetEnhancementRouteSelectionMode = objective => objective;
sandbox.mooncakeBuildMirrorRouteForObjective = (template, price, mode, options) => {
    mirrorModes.push([mode, options.standardHourlyWage]);
    return fasterMoreProtected;
};
vm.runInNewContext(extractFunction('mooncakeSelectEnhancementRoute'), sandbox);
const withMirror = { traditionalRoutes: [slowerCheaper], mirrorTemplates: [{}] };
const recommendation = sandbox.mooncakeSelectEnhancementRoute(withMirror, 4e9, 'standard', { standardHourlyWage: 170e6 });
assert.equal(recommendation.protectAt, 2, 'the mirror route should win at the configured hourly value');
assert.deepEqual(mirrorModes, [['standard', 170e6]], 'the configured hourly value must reach mirror selection');
mirrorModes.length = 0;
sandbox.mooncakeSelectEnhancementRoute(withMirror, 4e9, 'minCost');
assert.deepEqual(mirrorModes, [['minCost', undefined]], 'minimum cost should not also build maximum-hourly mirror plans');

console.log('Standard hourly route checks passed.');

// Exercise the actual market and listing tooltip builders at two prices.
const view = vm.createContext({
    isZH: true, MOONCAKE_MARKET_SELL_TAX_RATE: .04, MOONCAKE_MARKET_SELL_TAX_PERCENT: 4,
    getItemName: () => '星空锅铲', mooncakeBuildCharmCraftingTooltipLines: () => '',
    mooncakeBuildRefinementComparison: () => null
});
vm.runInContext(source.slice(source.indexOf('    const MOONCAKE_MARKET_BIN_GAP_UNIT_TIERS'),
    source.indexOf('    function mooncakeSnapMarketPrice(')) + [
    'mooncakeGetMarketSellTaxRate', 'mooncakeGetMarketNetSaleUnitPrice', 'formatMoney',
    'mooncakeGetHourlyWageDisplayParts', 'mooncakeFormatHourlyWage', 'mooncakeFormatSignedHourlyWage',
    'getProfitPerItem', 'buildProfitPerItemTooltipLine', 'mooncakeFormatSignedMoney',
    'mooncakeNormalizeEnhancementRouteCostBreakdown', 'mooncakeBuildEnhancementRouteObjectiveEntry',
    'mooncakeGetEnhancementRouteLabel', 'mooncakeFormatStandardHourlyRoute', 'mooncakeFormatExpectedProtectQuantity',
    'mooncakeGetEnhancementSpendPerHourBreakdown', 'mooncakeBuildEnhancementSpendPerHourTooltipLine',
    'mooncakeBuildObjectiveRouteTooltipEntry', 'mooncakeBuildObjectiveRouteTooltipSection',
    'mooncakeGetObjectiveRouteProtectSuffix', 'buildTooltipHtml', 'mooncakeGetOrderModalKindLabel',
    'mooncakeGetOrderModalEconomicsColor', 'mooncakeBuildOrderModalEconomicsTooltip'
].map(extractFunction).join('\n'), view);
const pairAt = price => {
    const entry = (protectAt, expectedProtects, totalCost, totalTimeHours, spend) =>
        view.mooncakeBuildEnhancementRouteObjectiveEntry({
            routeType: 'traditional', protectAt, expectedProtects, totalCost, totalTimeHours,
            materialCost: spend * totalTimeHours - 10.32e6 * expectedProtects, protectCost: 10.32e6 * expectedProtects
        }, price);
    return { hasAlternative: true, selected: entry(7, 11.8, 853.214e6, 106.786 / 44.62, 152.20e6),
        alternate: entry(6, 23.6, 877.649e6, 82.351 / 57.50, 271.37e6) };
};
const item = '/items/stellar_spatula', market = pairAt(1e9), listing = pairAt(960e6);
const bookHtml = view.buildTooltipHtml(10, { ...market.selected, routePair: market }, 1e9,
    { itemHrid: item, marketData: {}, includeRiskComparison: true, evaluation: {combinedColor: '#7DFFB3'} });
const listingHtml = view.mooncakeBuildOrderModalEconomicsTooltip(item, 10, 'sell-listing', 960e6,
    { ...listing.selected, route: listing.selected, netPrice: 921.6e6 }, 'after-tax', '（7保）', listing);
for (const [html, risks, wages] of [
    [bookHtml, ['3.41', '4.72'], ['44.62M/h · +106.786M', '57.50M/h · +82.351M']],
    [listingHtml, ['5.33', '8.84'], ['28.57M/h · +68.386M', '30.69M/h · +43.951M']]
]) {
    const text = html.replace(/<[^>]*>/g, '');
    assert(text.includes('当前选择：+7保（预计 11.8 个）') && text.includes('另一方案：+6保（预计 23.6 个）'));
    assert(!text.includes('未采用') && wages.every(w => text.includes(w)));
    assert.equal(text.match(/强化消耗\/h:/g)?.length, 1);
    assert.deepEqual([...text.matchAll(/强化消耗\/h\/风险: (.+)/g)].map(m => m[1]),
        ['152.20M · ' + risks[0], '271.37M · ' + risks[1]]);
    assert.deepEqual([...html.matchAll(/<strong>(.*?)<\/strong>/g)].map(m => m[1]), risks);
}
assert.equal(view.mooncakeBuildObjectiveRouteTooltipSection({hasAlternative:false}), '');
const risk = (hourlyWage, hours = 1) => view.mooncakeBuildObjectiveRouteTooltipEntry({
    hourlyWage, totalTimeHours: hours, materialCost: 2e6, protectCost: 1e6, mirrorCost: 1e6, baseItemCost: 50e6
}, 'selected').match(/<strong>(.*?)<\/strong>/)[1];
for (const wage of [null, undefined, 0, Infinity, NaN]) assert.equal(risk(wage), '—');
assert.equal(risk(2e6, 0), '—');
assert.equal(risk(-2e6), '-2.00');
assert.equal(risk(1004000), '3.98', 'do not divide rounded millions');
view.isZH = false;
assert.match(view.mooncakeBuildObjectiveRouteTooltipSection(listing), /Enhance spend\/h\/risk/);
console.log('PASS market and listing route risks, per-route wages, repricing, missing data and raw precision');
