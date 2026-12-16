import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { createMarketPricingTestGlobals, marketPricingTestFunctions } from './lib/market-pricing-test-support.mjs';

const projectRoot = resolve(import.meta.dirname, '..');
const source = await readFile(resolve(projectRoot, 'src', 'mooncake.js'), 'utf8');

function extractFunction(name) {
    const marker = `function ${name}(`;
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, `${name} must exist`);
    let parameterDepth = 0;
    let parameterEnd = -1;
    for (let index = start + marker.length - 1; index < source.length; index += 1) {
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

const orderBookScheduler = extractFunction('scheduleMarketplaceOrderBookHourlyWageRefresh');
const orderBookSandbox = {
    ...createMarketPricingTestGlobals(),
    document: { hidden: false, addEventListener() {} },
    mooncakeVisibleRefreshes: new Map(),
    mooncakeVisibleRefreshListenerStarted: false,
    mooncakeMarketplacePricingSurfaceState: false,
    _pendingOrderBookRaf: null,
    scheduledFrames: 0
};
vm.runInNewContext(`
    ${marketPricingTestFunctions(extractFunction)}
    globalThis.requestAnimationFrame = () => {
        globalThis.scheduledFrames += 1;
        return 1;
    };
    ${extractFunction('mooncakeDeferVisibleRefresh')}
    ${extractFunction('mooncakeFlushVisibleRefreshes')}
    ${orderBookScheduler}
    globalThis.scheduleOrderBook = scheduleMarketplaceOrderBookHourlyWageRefresh;
`, orderBookSandbox);
orderBookSandbox.scheduleOrderBook();
assert.equal(orderBookSandbox.scheduledFrames, 0, 'a hidden marketplace must not enqueue background order-book work');
orderBookSandbox.scheduleOrderBook({ force: true });
assert.equal(orderBookSandbox.scheduledFrames, 1, 'a native market mutation must still force one order-book verification');
orderBookSandbox._pendingOrderBookRaf = null;
orderBookSandbox.document.hidden = true;
orderBookSandbox.scheduleOrderBook({ force: true });
assert.equal(orderBookSandbox.scheduledFrames, 1, 'hidden pages defer even forced presentation work');
orderBookSandbox.document.hidden = false;
orderBookSandbox.mooncakeFlushVisibleRefreshes();
assert.equal(orderBookSandbox.scheduledFrames, 2, 'resume must recheck a market even when the old surface flag is false');

const warehouseActiveRoot = extractFunction('mooncakeWarehouseGetActiveRootForMutations');
const visibleRoot = { isConnected: true };
const warehouseSandbox = {
    mooncakeWarehouseInventoryRoot: visibleRoot,
    mooncakeWarehouseObservedRoot: visibleRoot,
    mooncakeWarehouseObservedRootVisible: false,
    mooncakeWarehouseLastMissingRootProbeAt: 0,
    performance: { now: () => 1000 },
    rootLookups: 0
};
vm.runInNewContext(`
    globalThis.mooncakeWarehouseFindInventoryRoot = () => {
        globalThis.rootLookups += 1;
        return { isConnected: true };
    };
    ${warehouseActiveRoot}
    globalThis.getActiveWarehouseRoot = mooncakeWarehouseGetActiveRootForMutations;
`, warehouseSandbox);
assert.equal(warehouseSandbox.getActiveWarehouseRoot(), null, 'a mounted but hidden inventory must defer to its visibility observer');
assert.equal(warehouseSandbox.rootLookups, 0, 'hidden inventory must not trigger a root lookup for every document mutation');
warehouseSandbox.mooncakeWarehouseInventoryRoot = null;
assert.equal(
    warehouseSandbox.getActiveWarehouseRoot(),
    null,
    'a connected outer inventory root must suppress rediscovery while native views own the layout'
);
assert.equal(warehouseSandbox.rootLookups, 0, 'native inventory views must not restart full-document root discovery');
warehouseSandbox.mooncakeWarehouseObservedRoot = null;
assert.ok(warehouseSandbox.getActiveWarehouseRoot(), 'a missing root must still be discovered after the probe interval');
assert.equal(warehouseSandbox.rootLookups, 1, 'the first missing-root probe must query once');
warehouseSandbox.performance.now = () => 1200;
assert.equal(warehouseSandbox.getActiveWarehouseRoot(), null, 'missing-root probes must be throttled during mutation bursts');
assert.equal(warehouseSandbox.rootLookups, 1, 'the throttled probe must not repeat the document query');

assert.match(
    source,
    /const refreshVisibleMarketplacePricing = mooncakeMarketplacePricingSurfaceState !== false;/,
    'live market packets must know whether a visible pricing surface still exists'
);
assert.match(
    source,
    /refreshVisibleMarketplacePricing && typeof scheduleMarketplaceHourlyWageRefresh === 'function'/,
    'background quote packets must skip hourly table and navigation work after the market closes'
);
assert.match(
    source,
    /scheduleMarketplaceOrderBookHourlyWageRefresh\(\{ force: true \}\)/,
    'native order-book mutations must bypass the hidden-surface fast path'
);
assert.match(
    source,
    /scheduleMarketplaceHourlyWageRefresh\(\{ force: true \}\);/,
    'user market controls must recheck a table that React reveals without child nodes'
);
// A descendant can be reported before or after its parent in one commit.
// Count selector walks and comparisons instead of requiring one algorithm.
{
    const scans = [];
    let comparisons = 0;
    class Element {
        constructor(parent = null) {
            this.parentElement = parent;
            this.firstElementChild = {};
        }
        matches() { return false; }
        contains(node) {
            comparisons++;
            for (let current = node; current; current = current.parentElement) {
                if (current === this) return true;
            }
            return false;
        }
    }
    const roots = Array.from({ length: 200 }, () => new Element());
    const child = new Element(new Element(roots[0]));
    const sandbox = {
        Element, MOONCAKE_ENHANCEMENT_LEVEL_SELECTOR: '.level',
        mooncakeIsEnhancementLevelStyleEnabled: () => true,
        mooncakeQueueEnhancementLevelStyleRoot: node => scans.push(node),
        mooncakeScheduleEnhancementLevelStyleFlush() {}
    };
    const handle = vm.runInNewContext('(' + extractFunction('mooncakeHandleEnhancementLevelStyleMutations') + ')', sandbox);
    for (const addedNodes of [[child, ...roots, roots[0]], [...roots, child, roots[0]]]) {
        scans.length = comparisons = 0;
        handle([{ target: new Element(), addedNodes }]);
        assert.deepEqual(scans, roots, 'scan each outermost enhancement root exactly once');
        assert(comparisons <= roots.length * 2, 'sibling roots must not be compared pairwise');
    }
}

console.log('Performance guard checks passed.');
