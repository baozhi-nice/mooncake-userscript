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

function createStyle(values = {}, priorities = {}) {
    return {
        values: { ...values },
        priorities: { ...priorities },
        getPropertyValue(property) {
            return this.values[property] || '';
        },
        getPropertyPriority(property) {
            return this.priorities[property] || '';
        },
        setProperty(property, value, priority = '') {
            this.values[property] = String(value);
            this.priorities[property] = String(priority);
        },
        removeProperty(property) {
            delete this.values[property];
            delete this.priorities[property];
        }
    };
}

const restoreOwnedFunction = extractFunction('mooncakeWarehouseRestoreOwnedInlineStyle');
const restoredNode = {
    style: createStyle({ display: 'block', opacity: '1', transform: 'none' })
};
const restoredOwnedStyles = new Map([
    ['display', { value: 'block', priority: '' }],
    ['opacity', { value: '1', priority: '' }],
    ['transform', { value: 'none', priority: '' }]
]);
const restoreSandbox = {
    mooncakeWarehouseNodeStyleSnapshots: new WeakMap([[
        restoredNode,
        {
            display: { value: '', priority: '' },
            opacity: { value: '0.8', priority: '' },
            transform: { value: 'scale(0.9)', priority: '' }
        }
    ]]),
    mooncakeWarehouseOwnedInlineStyles: new WeakMap([[restoredNode, restoredOwnedStyles]])
};
vm.runInNewContext(`
    ${restoreOwnedFunction}
    globalThis.restoreOwned = mooncakeWarehouseRestoreOwnedInlineStyle;
`, restoreSandbox);
for (const property of ['display', 'opacity', 'transform']) restoreSandbox.restoreOwned(restoredNode, property);
assert.equal(restoredNode.style.getPropertyValue('display'), '', 'current-to-queued must restore the native display');
assert.equal(restoredNode.style.getPropertyValue('opacity'), '0.8', 'current-to-queued must restore the native opacity');
assert.equal(restoredNode.style.getPropertyValue('transform'), 'scale(0.9)', 'current-to-queued must restore the native transform');
assert.equal(restoredOwnedStyles.size, 0, 'restored current-only styles must release ownership');

const duplicateScoreFunction = extractFunction('mooncakeWarehouseGetDuplicateInventoryNodeScore');
const duplicateScoreSandbox = {
    MOONCAKE_WAREHOUSE_PINNED_ATTR: 'data-mooncake-warehouse-pinned',
    getComputedStyle: value => value.computed
};
vm.runInNewContext(`
    ${duplicateScoreFunction}
    globalThis.duplicateScore = mooncakeWarehouseGetDuplicateInventoryNodeScore;
`, duplicateScoreSandbox);
const duplicateNode = (computed, rect, pinned = false) => ({
    isConnected: true,
    computed,
    getBoundingClientRect: () => rect,
    getAttribute: attribute => attribute === 'data-mooncake-warehouse-pinned' && pinned ? '1' : null
});
const leavingNode = duplicateNode(
    { display: 'none', visibility: 'hidden', opacity: '0', transform: 'matrix(0, 0, 0, 0, 0, 0)' },
    { width: 0, height: 0 },
    true
);
const enteringNode = duplicateNode(
    { display: 'block', visibility: 'visible', opacity: '1', transform: 'none' },
    { width: 60, height: 60 }
);
assert.ok(
    duplicateScoreSandbox.duplicateScore(enteringNode) > duplicateScoreSandbox.duplicateScore(leavingNode),
    'a drawable duplicate must replace the hidden React leave node'
);
const pinnedVisibleNode = duplicateNode(
    { display: 'block', visibility: 'visible', opacity: '1', transform: 'none' },
    { width: 60, height: 60 },
    true
);
assert.ok(
    duplicateScoreSandbox.duplicateScore(enteringNode) > duplicateScoreSandbox.duplicateScore(pinnedVisibleNode),
    'an equally drawable entering node must replace the stale pinned duplicate'
);

const getPinnedNodeId = extractFunction('mooncakeWarehouseGetPinnedNodeId');
const getPinnedLayoutSignature = extractFunction('mooncakeWarehouseGetPinnedLayoutSignature');
const pinnedLayoutSandbox = {
    WeakMap,
    Map,
    Math,
    JSON,
    mooncakeWarehousePinnedNodeIds: new WeakMap(),
    mooncakeWarehouseNextPinnedNodeId: 1
};
vm.runInNewContext(`
    ${getPinnedNodeId}
    ${getPinnedLayoutSignature}
    globalThis.getPinnedLayoutSignature = mooncakeWarehouseGetPinnedLayoutSignature;
`, pinnedLayoutSandbox);
const stableNode = { isConnected: true };
const layoutState = { sectionCollapsed: {} };
const previousProjection = {
    candidates: new Map([[
        '/items/test_sword\u00015',
        { node: stableNode, key: '/items/test_sword\u00015', sectionId: 'system:current-queue', role: 'current-equipment' }
    ]])
};
const nextLevelProjection = {
    candidates: new Map([[
        '/items/test_sword\u00016',
        { node: stableNode, key: '/items/test_sword\u00016', sectionId: 'system:current-queue', role: 'current-equipment' }
    ]])
};
const previousPlacements = new Map([['/items/test_sword\u00015', { left: 8, top: 42 }]]);
const nextLevelPlacements = new Map([['/items/test_sword\u00016', { left: 8, top: 42 }]]);
assert.equal(
    pinnedLayoutSandbox.getPinnedLayoutSignature(previousProjection, layoutState, previousPlacements),
    pinnedLayoutSandbox.getPinnedLayoutSignature(nextLevelProjection, layoutState, nextLevelPlacements),
    'a level/key update on the same native card at the same position must retain the fast path'
);
assert.notEqual(
    pinnedLayoutSandbox.getPinnedLayoutSignature(nextLevelProjection, layoutState, new Map([
        ['/items/test_sword\u00016', { left: 64, top: 42 }]
    ])),
    pinnedLayoutSandbox.getPinnedLayoutSignature(nextLevelProjection, layoutState, nextLevelPlacements),
    'a real card position change must still invalidate the pinned layout'
);

assert.match(
    source,
    /'display', 'opacity', 'pointer-events', 'transform'/,
    'display and opacity must be included in the reversible warehouse style snapshot'
);
assert.match(
    source,
    /role: queueIndex === 0 \? 'current-equipment' : 'queued-equipment'/,
    'the first valid enhancement action must own the current-card role'
);
assert.match(
    source,
    /mooncakeWarehouseGetDuplicateInventoryNodeScore\(node\) >\s*mooncakeWarehouseGetDuplicateInventoryNodeScore\(previous\.node\)/,
    'the collector must prefer the drawable entering node over a stale duplicate'
);
assert.match(
    source,
    /previous\.grid !== grid[\s\S]{0,500}aliasNodes/,
    'favorite/category copies must be retained as managed aliases instead of leaking into the native grid'
);
const pinInventory = extractFunction("mooncakeWarehouseApplyPinnedNodes");
assert.doesNotMatch(pinInventory, /current-equipment|projection\.queue/,
    'native queue cards must stay outside the inventory pinning and transition lifecycle');
assert.doesNotMatch(pinInventory, /mooncakeWarehouseSetInlineStyle\(node, '(?:display|opacity|transform)'/,
    'pinned inventory cards must respect game visibility and transforms');
assert.match(
    source,
    /mooncakeWarehouseNodeStyleSnapshots\.delete\(node\);/,
    'a node leaving the projection must discard its obsolete inline-style snapshot'
);

console.log('Inventory warehouse queue integrity checks passed.');
