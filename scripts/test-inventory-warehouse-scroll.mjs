import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { nativeItemFixture } from './fixtures/native-queue-item.mjs';

// Open the printed local URL in a browser. This checks real CSS geometry using
// production queue rendering; the native container rules below were verified
// against the game's main.2333036b.chunk.css (2026-09-28).
const source = await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8');
function extractFunction(name) {
    const start = source.indexOf(`    function ${name}(`);
    if (start < 0) throw new Error(`Missing ${name}`);
    const end = source.indexOf('\n    function ', start + 1);
    return source.slice(start, end);
}
const constants = [...source.matchAll(/^    const MOONCAKE_WAREHOUSE_\w+_ATTR = '[^']+';/gm)].map(match => match[0]).join('\n');
const functions = [
    'mooncakeWarehouseEnsureStyles', 'mooncakeWarehouseClearLegacyQueueLayout',
    'mooncakeWarehouseGetLayoutMetrics',
    'mooncakeWarehouseSyncInventoryScroll', 'mooncakeWarehouseGetNativeTabsComponent',
    'mooncakeWarehouseQueueInventoryPrefix', 'mooncakeWarehouseGetQueuePreviewRecords',
    'mooncakeWarehouseGetNativeInventoryOwner', 'mooncakeWarehouseGetNativeItemRuntime',
    'mooncakeWarehouseNativeQueueHandlerKeys', 'mooncakeWarehouseNativeQueueStockChanged',
    'mooncakeWarehouseNativeQueueItemInputs', 'mooncakeWarehouseSameQueueInputs',
    'mooncakeWarehouseRenderNativeQueueItems', 'mooncakeWarehouseCreateQueueSection',
    'mooncakeWarehouseDisposeQueueDock',
    'mooncakeWarehouseCreateQueuePreviewHeader', 'mooncakeWarehouseSyncQueueDock',
    'mooncakeWarehouseRemoveQueueDock', 'mooncakeWarehouseRestorePresentation',
    'mooncakeWarehouseGetNativeTabsContainer', 'mooncakeWarehouseGetNativeTabsFlexContainer',
    'mooncakeWarehouseMeasureNativeTab', 'mooncakeWarehouseRemoveNativeSectionTools',
    'mooncakeWarehouseGetNativeInventoryFilter', 'mooncakeWarehouseHasNativeInventoryFilter',
    'mooncakeWarehouseIsNativeAllItemsTab', 'mooncakeWarehouseGetLayoutRoot',
    'mooncakeWarehouseActivateSectionFromNativeTools', 'mooncakeWarehouseCancelSectionSelection',
    'mooncakeWarehouseWriteInventoryFilter', 'mooncakeWarehouseRestoreInventoryFilter',
    'mooncakeWarehouseAdvanceSectionSelection', 'mooncakeWarehouseBindNativeTabSelection',
    'mooncakeWarehouseSyncNativeSectionTools', 'mooncakeWarehouseTrackNativeInventoryFilter',
    'mooncakeWarehouseSetSectionCollapsed', 'mooncakeWarehouseSetActiveSection',
    'mooncakeScheduleWarehouseRender', 'mooncakeGetMapEntry'
].map(extractFunction).join('\n');
const nativeBundle = process.argv[2];
if (!nativeBundle) throw new Error('Pass the downloaded official main.*.chunk.js bundle path to test native Item behavior.');
const nativeFixture = await nativeItemFixture(nativeBundle);
const assets = new Map(await Promise.all(['react', 'react-dom'].map(async name => [
    `/${name}.js`, await readFile(new URL(`umd/${name}.development.js`, import.meta.resolve(name)), 'utf8')
])));

const html = String.raw`<!doctype html><html lang="zh-CN"><meta charset="UTF-8">
<title>库存滚动布局检查</title><style>
* { box-sizing: border-box; }
body { margin: 16px; background: #101219; color: #c6cce0; font: 16px system-ui; }
button { cursor: pointer; color: inherit; background: #303955; border: 1px solid #7282a0; border-radius: 4px; padding: 8px; }
header { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
#result { white-space: pre-wrap; font-size: 13px; }
#stage { width: 630px; height: 840px; border: 1px solid #586078; overflow: hidden; }
:root { --spacing-xs: 4px; --spacing-sm: 8px; --spacing-md: 12px; --item-size-normal: 90px; --color-midnight-700: #181923; }
.Inventory_inventory__17CH2 { width:100%; height:100%; display:flex; flex-direction:column; gap:var(--spacing-sm); }
.Inventory_inventory__17CH2 .Inventory_items__6SXv0 { flex-grow:1; min-height:0; overflow:auto; }
.TabsComponent_tabsComponent__3PqGp { width:100%; height:100%; display:flex; flex-direction:column; }
.TabsComponent_tabsComponent__3PqGp .TabsComponent_tabsContainer__3BDUp { flex-shrink:0; flex-grow:0; margin:0; border-bottom:2px solid #394157; overflow:auto; display:flex; }
.TabsComponent_tabsComponent__3PqGp .TabsComponent_tabPanelsContainer__26mzo { flex-grow:1; min-height:0; width:100%; overflow:auto; display:flex; flex-direction:column; }
.TabPanel_tabPanel__tXMJF { width:100%; height:100%; padding:var(--spacing-xs) 2px 2px; overflow:auto; }
.TabPanel_tabPanel__tXMJF.TabPanel_hidden__26UM3 { display:none; }
.Inventory_itemGrid__20YAH { margin:0 0 var(--spacing-md); display:grid; grid-template-columns:repeat(auto-fill,var(--item-size-normal)); grid-template-rows:max-content; gap:var(--spacing-xs); justify-content:center; }
.assets { height: 280px; padding: 12px; background: #202331; }
.assets article { border: 1px solid #4b5263; border-radius: 20px; padding: 24px; margin-top: 20px; }
.MuiTabs-flexContainer { display:flex; flex-wrap:wrap; gap:4px; }
.MuiTabs-flexContainer button { width:48px; height:48px; padding:0; flex-shrink:0; }
.Item_itemContainer__fixture { width:var(--item-size-normal); height:var(--item-size-normal); background:#2c3047; position:relative; border:0; }
.Item_item__fixture { height:100%; position:relative; cursor:pointer; border:1px solid transparent; }
.Item_selected__fixture { border-color:#9aaceb; }
.Item_iconContainer__fixture { font-size:36px; text-align:center; padding-top:20px; }
.Item_count__fixture { position:absolute; right:4px; bottom:4px; }
.Item_enhancementLevel__fixture { position:absolute; top:2px; left:4px; }
.Item_empty__fixture { opacity:.5; }
.Item_markBadges__fixture { position:absolute; left:4px; bottom:4px; }
.native-menu { position:fixed; top:80px; left:680px; padding:12px; width:300px; background:#222638; border:2px solid #657195; border-radius:5px; z-index:100; }
.native-menu button { display:block; width:100%; margin-top:6px; }
.native-menu .Item_itemInfo__fixture { position:relative; height:32px; padding-left:22px; }
.native-menu .Item_itemInfo__fixture .Item_count__fixture { position:static; }
.native-menu .Item_itemInfo__fixture .Item_enhancementLevel__fixture { position:static; }
.card-icon { font-size:32px; }
.card-quantity { position:absolute; bottom:3px; right:5px; }
</style><header>
<button id="run">运行布局检查</button><button id="scroll">滚动到库存</button>
<button id="top">回到顶部</button><button id="native">原生分类</button>
<button id="queue">长队列</button><button id="disable">关闭背包功能</button>
<button id="behavior">运行队列交互检查</button><button id="empty">筛选无结果</button>
<button id="upgrade">强化结果更新</button><button id="combat">切换战斗</button>
<button id="lock">锁定装备</button>
<button id="handoff">运行强化异步更新检查</button>
<button id="duplicates">运行同装备队列去重检查</button>
<button id="incremental">运行队列刷新与收起检查</button>
<button id="navigation">运行分区切换检查</button>
<label><input id="update-on-press" type="checkbox">按住分区时更新数量</label>
</header><pre id="result" role="status">等待检查</pre><div id="stage"></div>
<pre id="action" role="log">尚未操作物品</pre>
<script src="/react.js"></script><script src="/react-dom.js"></script>
<script>
${constants}
${functions}
const mooncakeWarehouseText = key => ({queue:'当前强化队列', emptyCustom:'暂无物品', categories:'分区管理'}[key] || key);
const getItemName = hrid => hrid;
const mooncakeWarehouseNormalizeLevel = value => Number(value) || 0;
const mooncakeWarehouseIdentityKey = (hrid, level) => hrid + ':' + (Number(level) || 0);
const mooncakeInventoryCharacterItems = value => [...value.values()].filter(item => item.itemLocationHrid === '/item_locations/inventory' && item.count > 0);
const mooncakeGetFiberKey = element => Object.keys(element).find(key => key.startsWith('__reactFiber$'));
let characterInventoryItems = new Map(), mooncakeWarehouseNativeItemRuntime = null;
let itemDetailMap = null, mooncakeWarehouseQueueDock = null;
const mooncakeWarehouseNativeQueueRoots = new Map(), mooncakeWarehouseNativeInventoryOwners = new Map();
const MOONCAKE_WAREHOUSE_SECTION_QUEUE = 'system:current-queue';
const MOONCAKE_WAREHOUSE_SYSTEM_SECTIONS = new Set([MOONCAKE_WAREHOUSE_SECTION_QUEUE]);
const mooncakeWarehouseNativeTabBindings = new WeakSet(), mooncakeWarehouseSavedInventoryFilters = new WeakMap();
let mooncakeWarehouseNativeTools, mooncakeWarehouseNativeTabMeasurement, mooncakeWarehousePendingSection;
let mooncakeWarehouseRequestedNativeTab, mooncakeWarehouseWritingInventoryFilter;
let mooncakeWarehouseObservedRoot, mooncakeWarehouseObservedRootVisible = true;
let mooncakeWarehouseRenderFrame = 0, mooncakeWarehouseLayoutRequested = false;
let mooncakeWarehousePendingVisibleRender = false, mooncakeWarehouseSunnyConflictLatched = false;
let warehouseState, navigation = false, navigationCount = 1, layoutCalls = 0, itemCalls = 0, rootCalls = 0;
const mooncakeWarehouseEnsureState = () => warehouseState;
const mooncakeWarehouseSaveState = () => {};
const mooncakeWarehouseGetCustomCategory = id => id === 'custom:one' || id === 'custom:two';
const mooncakeWarehouseGetQueuePlan = () => ({...model.queueSection.sourceQueue,actionCount:model.queueSection.actionCount});
const mooncakeIsEnhancementInventoryWarehouseEnabled = () => true;
const mooncakeWarehouseInvalidateInventoryEntries = () => {};
const mooncakeIsVisibleElement = element => element.isConnected && getComputedStyle(element).display !== 'none';
const isZH = true;
const actionLog = [];
function recordAction(name, args) {
    actionLog.push({name, args});
    document.getElementById('action').textContent = JSON.stringify(actionLog.at(-1));
}
const mooncakeWarehouseOpenManager = () => recordAction('warehouse-manager', []);
${nativeFixture}
const requireGame = {c:{react:{exports:React}, renderer:{exports:{...ReactDOM, render(...args) {rootCalls++;return ReactDOM.render(...args);}}}}, m:{}};
window.webpackJsonprpg_web = [];
window.webpackJsonprpg_web.push = function([chunks, modules]) {
    for (const [key, factory] of Object.entries(modules)) {
        requireGame.m[key] = factory;
        requireGame.c[key] = {exports:{}};
        factory(requireGame.c[key], requireGame.c[key].exports, requireGame);
    }
};
const mooncakeWarehouseResetInventoryEntries = () => {};
let mooncakeWarehousePinnedNodes = new Set(), mooncakeWarehouseInventoryRoot = null;
let mooncakeWarehouseRootStyleSnapshot, mooncakeWarehousePanel, mooncakeWarehousePanelSignature;
let mooncakeWarehousePinnedLayoutSignature, mooncakeWarehouseLayoutSignature, mooncakeWarehouseLayoutMetrics, mooncakeWarehouseGeometryDirty;
const stage = document.getElementById('stage');
const result = document.getElementById('result');
const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const current = () => document.querySelector('.Inventory_inventory__17CH2');
let owner, model;
function syncQueue() { mooncakeWarehouseSyncQueueDock(stage.querySelector('.Inventory_items__6SXv0'), model); }
function syncNavigation(panel) {
    mooncakeWarehouseSyncNativeSectionTools(mooncakeWarehouseObservedRoot, {
        activeSectionId:panel ? warehouseState.activeSectionId : null,
        sections:[{id:'custom:one',title:'分区一',count:navigationCount,icon:'▤',ordinal:1},
            {id:'custom:two',title:'分区二',count:2,icon:'⚒',ordinal:2}]
    });
}
function mooncakeWarehouseRender() {
    layoutCalls++;
    if (navigation) {
        const root = mooncakeWarehouseObservedRoot;
        const panel = mooncakeWarehouseIsNativeAllItemsTab(root) && !mooncakeWarehouseHasNativeInventoryFilter(root)
            ? mooncakeWarehouseGetLayoutRoot(root,true) : null;
        mooncakeWarehouseAdvanceSectionSelection(root,panel);
        syncNavigation(panel);
    }
    syncQueue();
}
function updateProps(next) {
    const previous = owner.props; owner.props = {...previous, ...next}; owner.componentDidUpdate?.(previous);
}
function mount(width = 630, height = 840, count = 13, emptyInventory = false) {
    const search = stage.querySelector('.Inventory_itemFilter__fixture');
    if (search) ReactDOM.unmountComponentAtNode(search);
    mooncakeWarehouseCancelSectionSelection();
    mooncakeWarehouseRestorePresentation();
    warehouseState = {activeSectionId:null,hiddenSections:{},sectionCollapsed:{}};
    navigation = false;
    itemDetailMap = null;
    stage.style.width = width + 'px'; stage.style.height = height + 'px';
    stage.innerHTML = '<div class="Inventory_inventory__17CH2"><div class="assets">物品排序 · 战斗着装评分 · 总资产<article><h2>今日盈亏：-1.19B</h2>近7天日均 · 最近记录</article></div><div class="Inventory_items__6SXv0"><div class="TabsComponent_tabsComponent__3PqGp"><div class="TabsComponent_tabsContainer__3BDUp"><div class="MuiTabs-root"><div class="MuiTabs-scroller"><div class="MuiTabs-flexContainer"></div></div></div></div><div class="TabsComponent_tabPanelsContainer__26mzo"><div class="TabPanel_tabPanel__tXMJF"><div class="Inventory_itemGrid__20YAH"></div></div><div class="TabPanel_tabPanel__tXMJF TabPanel_hidden__26UM3" id="category-panel"><div class="Inventory_itemGrid__20YAH"></div></div></div></div></div></div>';
    const list = stage.querySelector('.MuiTabs-flexContainer');
    for (let i = 0; i < 16; i++) {
        const button = document.createElement('button');
        button.textContent = ['▦','♥','●','▣','▤','▥','⚒','◆'][i % 8];
        button.setAttribute('aria-label', '分类' + i);
        button.setAttribute('role', 'tab');
        button.setAttribute('aria-selected', String(i === 0));
        button.onclick = () => switchCategory(i !== 0);
        list.appendChild(button);
    }
    for (const grid of stage.querySelectorAll('.Inventory_itemGrid__20YAH')) {
        for (let i = 1; i <= (emptyInventory ? 0 : 84); i++) {
            const card = document.createElement('button');
            card.className = 'Item_itemContainer__fixture';
            card.innerHTML = '<span class="card-icon">' + ['⚒','◆','▣','✦'][i % 4] + '</span><span class="card-quantity">' + i + '</span>';
            card.onclick = () => { result.textContent = '点击物品 ' + i; };
            grid.appendChild(card);
        }
    }
    const root = stage.querySelector('.Inventory_items__6SXv0');
    mooncakeWarehouseObservedRoot = root;
    mooncakeWarehouseSyncInventoryScroll(root);
    const records = Array.from({length:count}, (_, i) => ({itemHrid:'/items/' + (i < 4 ? 'equipment_' : 'material_') + i,
        enhancementLevel:i < 4 ? 3 : 0, group:i < 4 ? 'equipment' : 'material', actionKey:'action_' + i}));
    characterInventoryItems = new Map(records.map((record, i) => {
        const item = {id:i + 1, hash:record.itemHrid + ':' + record.enhancementLevel, itemHrid:record.itemHrid,
            enhancementLevel:record.enhancementLevel, count:i < 4 ? 1 : 100, itemLocationHrid:'/item_locations/inventory'};
        return [item.hash, item];
    }));
    owner = new FixtureInventory(characterInventoryItems);
    const renderItem = owner.renderItem;
    owner.renderItem = function(...args) { itemCalls++; return renderItem.apply(this,args); };
    current().__reactFiber$fixture = {return:{stateNode:owner}};
    model = {queueSection:{title:'当前强化队列', actionCount:count ? 4 : 0,
        sourceQueue:{equipment:records.filter(record => record.group === 'equipment'), protection:[], materials:records.filter(record => record.group === 'material')}}};
    syncQueue();
}
function switchCategory(category) {
    const panels = [...stage.querySelectorAll('.TabPanel_tabPanel__tXMJF')];
    panels[0].classList.toggle('TabPanel_hidden__26UM3', category);
    panels[1].classList.toggle('TabPanel_hidden__26UM3', !category);
    [...stage.querySelectorAll('[role="tab"]')].forEach((button,index) =>
        button.setAttribute('aria-selected',String(index === Number(category))));
    mooncakeWarehouseSyncInventoryScroll(stage.querySelector('.Inventory_items__6SXv0'));
    syncQueue();
}
function scrollToInventory() {
    const inventory = current();
    const tabs = stage.querySelector('.TabsComponent_tabsContainer__3BDUp');
    inventory.scrollTop += tabs.getBoundingClientRect().top - inventory.getBoundingClientRect().top;
}
document.getElementById('scroll').onclick = scrollToInventory;
document.getElementById('top').onclick = () => current().scrollTop = 0;
document.getElementById('native').onclick = () => switchCategory(true);
document.getElementById('queue').onclick = () => mount(630, 620, 36);
document.getElementById('disable').onclick = () => mooncakeWarehouseRestorePresentation();
document.getElementById('empty').onclick = () => {
    stage.querySelectorAll('.Inventory_itemGrid__20YAH').forEach(grid => grid.replaceChildren()); syncQueue();
};
function upgrade() {
    const equipment = model.queueSection.sourceQueue.equipment[0];
    const previousKey = equipment.itemHrid + ':' + equipment.enhancementLevel;
    equipment.enhancementLevel++;
    const item = {...owner.props.characterItemMap.get(previousKey), enhancementLevel:equipment.enhancementLevel,
        hash:equipment.itemHrid + ':' + equipment.enhancementLevel};
    const items = new Map(owner.props.characterItemMap); items.delete(previousKey); items.set(item.hash, item);
    updateProps({characterItemMap:items});
}
document.getElementById('upgrade').onclick = upgrade;
document.getElementById('combat').onclick = () => updateProps({isInCombat:!owner.props.isInCombat});
document.getElementById('lock').onclick = () => updateProps({characterItemMarkDict:{'/items/equipment_0':{lock:[model.queueSection.sourceQueue.equipment[0].enhancementLevel]}}});
document.getElementById('run').onclick = async () => {
    try {
        const checks = [];
        for (const [width, height, count] of [[630,840,13],[630,620,36],[360,480,13],[360,480,36],[630,620,0]]) {
            mount(width,height,count); await frame();
            const inventory = current();
            const items = stage.querySelector('.Inventory_items__6SXv0');
            const panel = stage.querySelector('.TabPanel_tabPanel__tXMJF');
            const dock = stage.querySelector('[data-mooncake-warehouse-queue-dock]');
            assert(getComputedStyle(inventory).overflowY === 'auto', '缺少统一滚动容器');
            assert(inventory.scrollHeight > inventory.clientHeight, '库存内容无法向下滚动');
            assert(getComputedStyle(items).overflowY === 'visible' && getComputedStyle(panel).overflowY === 'visible', '库存仍有嵌套小滚动区');
            assert(panel.scrollHeight <= panel.clientHeight + 1, '原生库存仍被限制高度');
            const nativeGrid = panel.querySelector('.Inventory_itemGrid__20YAH');
            const nativeCards = [...nativeGrid.children];
            // Favorites/deduplication may return column two before column one.
            const entries = [nativeCards[1], nativeCards[0], ...nativeCards.slice(2)].map(node => ({node,grid:nativeGrid}));
            const metrics = mooncakeWarehouseGetLayoutMetrics(panel,entries);
            const firstRect = nativeCards[0].getBoundingClientRect();
            const nativeColumns = nativeCards.filter(card => Math.abs(card.getBoundingClientRect().top - firstRect.top) < 1).length;
            assert(metrics.columns === nativeColumns, '分区未使用全部可用列');
            assert(Math.abs(metrics.baseLeft - (firstRect.left - panel.getBoundingClientRect().left)) < 1, '分区左侧多出空列');
            if (count) {
                assert(dock.getBoundingClientRect().bottom <= items.querySelector('.TabsComponent_tabsComponent__3PqGp').getBoundingClientRect().top + 1, '队列和分类栏重叠');
                assert(dock.querySelectorAll('[data-mooncake-warehouse-queue-preview-item]').length === count, '长队列物品被截断');
                assert(Math.abs(dock.querySelector('[data-mooncake-warehouse-queue-preview-item]').getBoundingClientRect().left - firstRect.left) < 1, '分区与队列的左右边距未对齐');
            }
            scrollToInventory(); await frame();
            const inventoryRect = inventory.getBoundingClientRect();
            const tabsRect = stage.querySelector('.TabsComponent_tabsContainer__3BDUp').getBoundingClientRect();
            assert(Math.abs(tabsRect.top - inventoryRect.top) < 2, '分类栏未停留在顶部');
            assert(inventoryRect.bottom - tabsRect.bottom >= height * .5, '下方库存可用高度不足一半');
            assert(stage.querySelector('.assets').getBoundingClientRect().bottom < inventoryRect.top + 1, '资产仍占据可视空间');
            if (dock) assert(dock.getBoundingClientRect().bottom <= inventoryRect.top + 1, '队列没有随页面滚走');
            assert(inventory.scrollWidth <= inventory.clientWidth + 1, '窄屏出现横向溢出');
            inventory.scrollTop = inventory.scrollHeight; await frame();
            const last = panel.querySelector('.Inventory_itemGrid__20YAH').lastElementChild.getBoundingClientRect();
            assert(last.bottom <= inventoryRect.bottom + 1 && last.top > inventoryRect.top, '末尾物品无法完整显示');
            switchCategory(true); await frame();
            assert(stage.querySelectorAll('[data-mooncake-warehouse-queue-preview-item]').length === count, '原生分类导致队列消失');
            assert(getComputedStyle(panel).display === 'none', '隐藏页签意外展开');
            assert(inventory.hasAttribute(MOONCAKE_WAREHOUSE_SCROLL_ROOT_ATTR), '切换分类恢复了嵌套滚动');
            mooncakeWarehouseRestorePresentation();
            assert(!inventory.hasAttribute(MOONCAKE_WAREHOUSE_SCROLL_ROOT_ATTR), '关闭功能没有清理布局');
            checks.push(width + '×' + height + ' / 队列' + count + '：通过');
        }
        mount(); await frame(); scrollToInventory();
        result.textContent = 'PASS\n' + checks.join('\n');
    } catch (error) { result.textContent = 'FAIL: ' + error.message; console.error(error); }
};
document.getElementById('behavior').onclick = async () => {
    try {
        mount(630,840,13,true); await frame();
        const cards = () => [...stage.querySelectorAll('[data-mooncake-warehouse-queue-preview-item] .Item_item__fixture')];
        assert(cards().length === 13, '没有任何库存 DOM 时队列不完整');
        const first = cards()[0];
        const click = options => first.dispatchEvent(new MouseEvent(options?.type || 'click', {bubbles:true, cancelable:true, ...options}));
        click(); await frame();
        assert(document.querySelector('[role=dialog]')?.textContent.includes('最爱 / 锁定'), '未打开原生菜单');
        switchCategory(true); upgrade(); await frame();
        assert(cards()[0] === first, '切换分类/强化结果重建了图标');
        assert(document.querySelector('[role=dialog]')?.textContent.includes('+4'), '已打开的菜单未保留或未更新等级');
        click({type:'contextmenu', button:2});
        assert(actionLog.at(-1)?.name === 'equipItemHandler' && actionLog.at(-1).args[1] === '/items/equipment_0:4', '右键未使用最新物品 hash');
        const count = actionLog.length;
        updateProps({isInCombat:true}); await frame(); click({type:'contextmenu', button:2});
        assert(actionLog.length === count, '战斗限制失效');
        updateProps({isInCombat:false, characterSkillMap:new Map([['allowed',false]])}); await frame();
        click({type:'contextmenu', button:2}); assert(actionLog.length === count, '装备等级限制失效');
        updateProps({characterSkillMap:new Map(), characterItemMarkDict:{'/items/equipment_0':{lock:[4],favorite:[4]}}}); await frame();
        const sell = [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === '卖出');
        assert(sell?.disabled && first.textContent.includes('🔒'), '锁定限制/标识未更新');
        click({shiftKey:true}); assert(actionLog.at(-1)?.name === 'goToMarketplaceHandler', 'Shift 点击失效');
        click({ctrlKey:true}); assert(actionLog.at(-1)?.name === 'itemLinkHandler', 'Ctrl 点击失效');
        const items = new Map(owner.props.characterItemMap); items.delete('/items/equipment_0:4');
        updateProps({characterItemMap:items}); await frame();
        const before = actionLog.length; click({type:'contextmenu', button:2});
        assert(actionLog.length === before && first.textContent.includes('0'), '缺货时仍可装备');
        assert(first === cards()[0], '缺货时重建了图标');
        mooncakeWarehouseRestorePresentation();
        assert(!document.querySelector('[role=dialog]') && mooncakeWarehouseNativeQueueRoots.size === 0 && mooncakeWarehouseNativeInventoryOwners.size === 0, '菜单/生命周期钩子未清理');
        mount(); await frame();
        result.textContent = 'PASS：无库存 DOM、分类切换、菜单保留、强化更新、右键最新 hash、战斗/等级/锁定限制、快捷键、缺货保护和卸载清理';
    } catch (error) { result.textContent = 'FAIL: ' + error.message; console.error(error); }
};
document.getElementById('handoff').onclick = async () => {
    try {
        mount(630,840,13,true); await frame();
        const record = model.queueSection.sourceQueue.equipment[0];
        const card = stage.querySelector('[data-mooncake-warehouse-queue-preview-item] .Item_item__fixture');
        const icon = card.querySelector('[role="img"]');
        const secondStack = {id:99,itemHrid:record.itemHrid,enhancementLevel:12,count:2,
            hash:record.itemHrid + ':12',itemLocationHrid:'/item_locations/inventory'};
        const initialItems = new Map(owner.props.characterItemMap); initialItems.set(secondStack.hash,secondStack);
        updateProps({characterItemMap:initialItems}); await frame();
        const checks = [];
        for (const level of [4,0,1,7,6,0]) {
            const previousHash = record.itemHrid + ':' + record.enhancementLevel;
            const nextHash = record.itemHrid + ':' + level;
            const nextItem = {...owner.props.characterItemMap.get(previousHash),enhancementLevel:level,hash:nextHash};
            const nextItems = new Map(owner.props.characterItemMap);nextItems.delete(previousHash);nextItems.set(nextHash,nextItem);
            // The WebSocket result updates Mooncake before React has supplied
            // the Inventory owner with the replacement stack. Raw packets do
            // not necessarily include the game's derived item.hash property.
            characterInventoryItems = new Map([...nextItems].map(([key,item])=>{
                const raw={...item};delete raw.hash;return [key,raw];
            }));
            record.enhancementLevel=level;record.itemHash=nextHash;record.allowLevelReconcile=true;
            syncQueue();await frame();
            assert(card.isConnected&&card.querySelector('[role="img"]')===icon,'结果到达时重建了当前装备图标');
            assert(!card.classList.contains('Item_empty__fixture')&&getComputedStyle(card).opacity==='1',
                '结果已到达、原生背包仍是旧数据时，图标被按缺货变暗');
            assert(card.querySelector('.Item_count__fixture')?.textContent==='1','强化更新中数量闪成 0');
            assert((card.querySelector('.Item_enhancementLevel__fixture')?.textContent||'')===(level?'+'+level:''),'未显示已确认的新等级');
            card.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));
            assert(actionLog.at(-1)?.args[1]===nextHash,'结果更新时右键使用了旧等级');
            updateProps({characterItemMap:nextItems});await frame();
            delete record.allowLevelReconcile;syncQueue();await frame();
            assert(card.isConnected&&card.querySelector('[role="img"]')===icon&&!card.classList.contains('Item_empty__fixture'),
                '原生背包跟进后图标再次重建或变暗');
            checks.push('+'+level+'：两阶段更新期间图标、数量、点击均正常');
        }
        result.textContent='PASS '+checks.length+' 项\n'+checks.join('\n');
    } catch(error) {result.textContent='FAIL: '+error.message;console.error(error);}
};

document.getElementById('duplicates').onclick = async () => {
    try {
        mount(630,840,5,true);
        const [first,second] = model.queueSection.sourceQueue.equipment;
        const base = new Map(owner.props.characterItemMap);
        const stack = base.get(first.itemHrid + ':3');
        base.delete(first.itemHrid + ':3');
        base.delete(second.itemHrid + ':3');
        second.itemHrid = first.itemHrid;
        second.enhancementLevel = 0;
        const cards = () => [...stage.querySelectorAll('[data-mooncake-warehouse-queue-preview-item] .Item_item__fixture')];
        const other = cards().slice(2);
        let active;
        for (const level of [0,1,0]) {
            first.enhancementLevel = level;
            const items = new Map(base);
            for (const n of level ? [0,1] : [0]) {
                const hash = stack.itemHrid + ':' + n;
                items.set(hash,{...stack,hash,id:stack.id+n,enhancementLevel:n,count:n ? 1 : 4-level});
            }
            updateProps({characterItemMap:items});
            syncQueue(); await frame();
            const shown = cards();
            assert(stage.querySelector('.mooncake-warehouse-queue-preview-count').textContent==='4','显示去重改变了行动数');
            assert(shown.map(card=>card.querySelector('.Item_count__fixture').textContent).join(',')===
                (level?'1,3,1,1,100':'4,1,1,100'),'同级未合并、异级未拆分或重复累计了库存');
            active ??= shown[0];
            assert(active===shown[0] && other.every((card,i)=>card===shown[i+1+level]),'合并或拆分重建了其他卡片');
            const before = actionLog.length;
            active.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}));
            assert(actionLog.length===before+1 && actionLog.at(-1).args[1]===stack.itemHrid+':'+level,'右键未使用当前等级的库存');
        }
        result.textContent='PASS\n同装备两条行动仅显示一次库存 4，强化升至 +1 后拆分，回到 +0 后重新合并，行动数、卡片与右键正常';
    } catch (error) { result.textContent='FAIL: '+error.message; console.error(error); }
};

document.getElementById('incremental').onclick = async () => {
    try {
        mount(630,840,21,true);
        const items = new Map();
        itemDetailMap = {};
        for (const item of owner.props.characterItemMap.values()) {
            const hash = '7::/item_locations/inventory::' + item.itemHrid + '::' + item.enhancementLevel;
            items.set(hash,{...item,hash});
            itemDetailMap[item.itemHrid] = F.getDetailByHrid(item.itemHrid);
        }
        updateProps({character:{id:7},characterItemMap:items});
        await frame();
        const oldCalls = itemCalls, oldRoots = rootCalls, oldLayouts = layoutCalls;
        const unrelatedHash = '7::/item_locations/inventory::/items/unrelated::0';
        for (let i=1; i<=10; i++) {
            syncQueue();
            const next = new Map(owner.props.characterItemMap);
            next.set(unrelatedHash,{hash:unrelatedHash,itemHrid:'/items/unrelated',enhancementLevel:0,count:i,
                itemLocationHrid:'/item_locations/inventory'});
            updateProps({characterItemMap:next});
            await frame();
        }
        assert(itemCalls===oldCalls && rootCalls===oldRoots && layoutCalls===oldLayouts,'重复同步或无关库存触发了队列渲染');
        const cards = () => [...stage.querySelectorAll('[data-mooncake-warehouse-queue-preview-item] .Item_item__fixture')];
        const previousCards = cards();
        const materialHash = '7::/item_locations/inventory::/items/material_4::0';
        const next = new Map(owner.props.characterItemMap);
        next.set(materialHash,{...next.get(materialHash),count:101});
        updateProps({characterItemMap:next});
        await frame();
        assert(itemCalls===oldCalls+1 && rootCalls===oldRoots+1 && layoutCalls===oldLayouts,'单个材料数量变化触发了整队列重建或布局');
        assert(cards().every((card,i)=>card===previousCards[i]) && cards()[4].querySelector('.Item_count__fixture').textContent==='101',
            '材料数量未更新或组件节点被替换');

        const dock = stage.querySelector('[data-mooncake-warehouse-queue-dock]');
        const toggle = dock.querySelector('.mooncake-warehouse-queue-toggle');
        const grid = dock.querySelector('.mooncake-warehouse-queue-preview-grid');
        const beforeCollapseCalls = itemCalls;
        cards()[0].click();
        assert(document.querySelector('[role=dialog]'),'折叠前未打开原生菜单');
        toggle.focus();
        toggle.click();
        await frame();
        assert(grid.hidden && getComputedStyle(grid).display==='none' && !cards().length && !document.querySelector('[role=dialog]'),
            '收起后仍有图标或残留的物品菜单');
        assert(document.activeElement===toggle && toggle.getAttribute('aria-expanded')==='false','收起时丢失标题焦点或无障碍状态');
        dock.querySelector('.mooncake-warehouse-queue-settings').click();
        assert(actionLog.at(-1)?.name==='warehouse-manager' && grid.hidden,'齿轮影响了折叠状态');
        const latest = new Map(owner.props.characterItemMap);
        latest.set(materialHash,{...latest.get(materialHash),count:107});
        updateProps({characterItemMap:latest});
        model.queueSection.actionCount=6;
        mooncakeScheduleWarehouseRender('queue-result');
        await frame();
        assert(itemCalls===beforeCollapseCalls && toggle.textContent.includes('6'),'收起后没有暂停图标准备或任务数未更新');
        toggle.click();
        await frame();
        assert(!grid.hidden && cards().length===21 && cards()[4].querySelector('.Item_count__fixture').textContent==='107',
            '展开后未读取最新库存');
        assert(layoutCalls===oldLayouts,'折叠或展开安排了整背包投影');
        result.textContent='PASS\n21 张卡片连续 10 次相同同步和无关更新，物品工厂与队列根调用均为 0\n单材料更新，物品工厂 1 次、队列根 1 次、仓库布局 0 次\n收起清理原生菜单并保持焦点，展开显示最新数量';
    } catch (error) { result.textContent='FAIL: '+error.message; console.error(error); }
};

function prepareNavigation() {
    mount(630,840,13,true);
    navigation = true;
    navigationCount = 1;
    const searchHost = document.createElement('div');
    searchHost.className = 'Inventory_itemFilter__fixture';
    current().prepend(searchHost);
    function ControlledSearch() {
        const [value,setValue] = React.useState('保留的搜索词');
        searchHost.dataset.query = value;
        return React.createElement('input',{type:'search',value,onChange:event=>setValue(event.target.value),'aria-label':'物品搜索'});
    }
    ReactDOM.render(React.createElement(ControlledSearch),searchHost);
    switchCategory(true);
    syncNavigation(null);
    const nativeTabs = [...stage.querySelectorAll('[role="tab"]')];
    // The selection attribute and the visibility of the native panel can
    // become ready on different frames.
    nativeTabs[0].onclick = () => nativeTabs.forEach((tab,i)=>tab.setAttribute('aria-selected',String(i===0)));
    const revealAll = () => { switchCategory(false); mooncakeScheduleWarehouseRender('native-inventory-tab'); };
    return { nativeTabs, searchHost, revealAll };
}
document.addEventListener('input', mooncakeWarehouseTrackNativeInventoryFilter, true);
document.getElementById('navigation').onclick = async () => {
    try {
        const {nativeTabs,searchHost,revealAll} = prepareNavigation();
        const [first,second] = mooncakeWarehouseNativeTools.children;
        first.focus();
        navigationCount++;
        syncNavigation(null);
        assert(first.isConnected && mooncakeWarehouseNativeTools.children[0]===first && document.activeElement===first,
            '更新数量时替换按钮或使按钮失焦');
        first.click();
        await frame();
        assert(nativeTabs[0].getAttribute('aria-selected')==='true' && searchHost.dataset.query==='' &&
            warehouseState.activeSectionId===null && first.getAttribute('aria-pressed')==='false',
            '原生搜索未退出或面板未就绪就选中了分区');
        second.click();
        revealAll();
        await frame();
        assert(warehouseState.activeSectionId==='custom:two' && second.getAttribute('aria-pressed')==='true',
            '快速 A → B 切换没有应用最后一次选择');
        assert(second===mooncakeWarehouseNativeTools.children[1],'选中状态改变时重建按钮');
        nativeTabs[1].click();
        await frame();
        assert(warehouseState.activeSectionId===null && searchHost.dataset.query==='保留的搜索词','返回原生分类未恢复搜索');
        first.click();
        await frame();
        nativeTabs[1].click();
        revealAll();
        await frame();
        assert(warehouseState.activeSectionId===null && searchHost.dataset.query==='保留的搜索词',
            '被取消的旧选择覆盖了原生分类操作');
        // Keep an already-selected section id while the game is displaying a
        // new search. Clicking the section again must restore its presentation.
        warehouseState.activeSectionId='custom:two';
        second.click();
        await frame();
        assert(second.getAttribute('aria-pressed')==='true' && searchHost.dataset.query==='','同分区重选未恢复内容');
        scrollToInventory();
        result.textContent='PASS\n数量与选中状态更新保留按钮和焦点\n原生面板异步就绪，最后一次选择生效\n返回原生分类恢复受控搜索，取消旧切换，同分区重选可恢复';
    } catch (error) { result.textContent='FAIL: '+error.message; console.error(error); }
};
stage.addEventListener('pointerdown', event => {
    const button=event.target.closest('[data-mooncake-warehouse-section-id]');
    if (!button || !document.getElementById('update-on-press').checked) return;
    setTimeout(() => {
        navigationCount++;
        mooncakeWarehouseRender();
        result.dataset.heldButtonRetained=String(button.isConnected);
    },80);
});
mooncakeWarehouseEnsureStyles(); mount();
</script></html>`;

const server = createServer((request, response) => {
    if (assets.has(request.url)) { response.writeHead(200, {'content-type':'text/javascript; charset=utf-8'}).end(assets.get(request.url)); return; }
    if (request.url !== '/') { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(html);
});
server.listen(0, '127.0.0.1', () => console.log(`Warehouse scroll checks: http://127.0.0.1:${server.address().port}/`));
