import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { settlePricingBrowserFrames } from './lib/market-pricing-test-support.mjs';

const source = await readEnhancementSource();
const names = [
    'mooncakeGetDocumentMutationContext', 'mooncakeQueryDocumentRoots',
    'mooncakeIsMarketTileMutation', 'mooncakeIsMarketMetricMutation', 'ensureDocumentMutationObserver', 'subscribeDocumentMutations',
    'mooncakeHandleEnhancementLevelStyleMutations', 'mooncakeQueueEnhancementLevelStyleRoot',
    'mooncakeHandleLazyEnhancementMutations', 'mooncakeLazyEnhancementNodeTouchesFeature',
    'mooncakeIsLazyEnhancementInternalNode', 'mooncakeHandleEnhancementStopMutations',
    'mooncakeEnhancementStopMutationRelevant'
];
for (const name of names) assert(source.functions.has(name));
if (!process.argv.includes('--serve')) {
    console.log('Use --serve for real-DOM checks. Add --benchmark to compare routing and level collection against 1.6.265.');
    process.exit(0);
}

// Only time synchronous routing and enhancement-level collection. Both
// versions receive the same native mutation records, with a fresh array on
// each pass so the old per-delivery WeakMap cannot cache benchmark results.
function benchmarkMutations(previous, current) {
    const output = [];
    const domains = ['market', 'loot', 'chat', 'queue'];
    for (const [kind, count, repeats] of [['text', 200, 10], ['inventory', 500, 4], ['inventory', 1200, 2], ['flat', 2400, 1]]) {
        const root = document.createElement('div');
        let parent = root;
        for (let depth = 0; depth < 12; depth++) parent = parent.appendChild(document.createElement('div'));
        const nodes = Array.from({ length: count }, (_, index) => {
            const node = document.createElement('div');
            node.className = kind === 'inventory' ? 'Item_itemContainer' : 'BattlePanel_action';
            if (kind === 'inventory') {
                const level = index % 5 === 0 ? '<span class="Item_enhancementLevel">+7</span>' : '';
                node.innerHTML = '<div class="Item_item"><img class="Item_icon">' + level + '<span class="Item_count">250</span></div>';
            } else if (kind === 'text') node.textContent = '100';
            return node;
        });
        if (kind === 'text') parent.append(...nodes);
        const observer = new MutationObserver(() => {});
        observer.observe(root, { childList: true, subtree: true });
        if (kind === 'text') nodes.forEach(node => node.textContent = '99');
        else parent.append(...nodes);
        const records = observer.takeRecords();
        observer.disconnect();
        function run(version) {
            const context = version.route(records.slice());
            const flags = domains.map(domain => context.affects(domain));
            version.levels.clear();
            if (kind !== 'text') version.collect(records);
            return flags;
        }
        if (String(run(previous)) !== String(run(current)) ||
            previous.levels.size !== current.levels.size || [...previous.levels].some(node => !current.levels.has(node))) {
            throw new Error('不同版本的页面分类或强化等级不一致');
        }
        const samples = [[], []];
        for (let pass = 0; pass < 7; pass++) {
            for (const index of pass % 2 ? [1, 0] : [0, 1]) {
                const version = index ? current : previous;
                const start = performance.now();
                for (let i = 0; i < repeats; i++) run(version);
                samples[index].push((performance.now() - start) / repeats);
            }
        }
        const [before, after] = samples.map(values => values.sort((a, b) => a - b)[3]);
        const label = kind === 'text' ? '文本更新，仅分类' : kind === 'inventory' ? '库存卡片，分类与等级收集' : '同级空节点压力测试，分类与等级收集';
        output.push(count + ' ' + label + ' ' + before.toFixed(3) + ' → ' + after.toFixed(3) + ' ms，' + (before / after).toFixed(2) + '×');
    }
    return output.join('\n');
}

const baseline = process.argv.includes('--benchmark') ? await readEnhancementSource('624a444') : null;
const benchmark = baseline ? `
    const previous = (() => {
        const mooncakeDocumentMutationContexts = new WeakMap();
        const mooncakeEnhancementLevelStylePending = new Set();
        ${['mooncakeGetDocumentMutationContext', 'mooncakeHandleEnhancementLevelStyleMutations', 'mooncakeQueueEnhancementLevelStyleRoot'].map(name => baseline.functions.get(name)).join('\n')}
        return { route: mooncakeGetDocumentMutationContext, collect: mooncakeHandleEnhancementLevelStyleMutations, levels: mooncakeEnhancementLevelStylePending };
    })();
    const current = { route: mooncakeGetDocumentMutationContext, collect: mooncakeHandleEnhancementLevelStyleMutations, levels: mooncakeEnhancementLevelStylePending };
    await check('1.6.265 与当前版本的耗时中位数', () => {
        checks.push((${benchmarkMutations.toString()})(previous, current));
    });
` : '';

const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>C 批页面调度检查</title>
<style>body{font:16px system-ui;background:#121722;color:#e0e6f5;margin:24px}button{background:#4561b0;color:white;padding:9px 16px;border:0;border-radius:5px}pre{white-space:pre-wrap;line-height:1.8}#stage{padding:12px;border:1px solid #485474}table{width:100%;background:#202b40}td{padding:8px}</style>
<h2>C 批：页面检查共享与生命周期</h2><button id="run">运行页面检查</button><pre id="result" role="status">等待检查</pre><div id="stage"></div>
<script>
const documentMutationSubscribers=new Map();let documentMutationObserver=null;
let mooncakeActiveDocumentMutationContext = null;
const mooncakeEnhancementLevelStylePending = new Set();
const mooncakeIsEnhancementLevelStyleEnabled = () => true;
const mooncakeScheduleEnhancementLevelStyleFlush = () => {};
${source.source.match(/^    const MOONCAKE_(?:ENH_PROTECTION_BUY_ID|ENH_CURRENT_PLAN_ID|ENH_MARKET_PLAN_COLUMN_ID|LAZY_ENHANCEMENT_CONTROL_ATTR|ENH_COST_MARKET_ATTR|ENH_COST_PURCHASE_CARD_ATTR) = .*;$/gm).join('\n')}
${source.source.match(/    const MOONCAKE_LAZY_ENHANCEMENT_EXTERNAL_CONTROLS_SELECTOR = \[[^;]+;/)[0]}
let wakes = 0, lazy = 0, reminder = 0;
const mooncakeIsLazyEnhancementEnabled = () => { wakes++; return true; };
const mooncakeIsEnhancementStopReminderEnabled = () => { wakes++; return true; };
const mooncakeScheduleLazyEnhancement = () => lazy++;
const mooncakeScheduleEnhancementStopReminder = () => reminder++;
${source.source.match(/^    const MOONCAKE_(?:RECENT_MARKET_ENHANCEMENT_MARKER_ATTR|ENHANCEMENT_LEVEL_SELECTOR) = .*;$/gm).join('\n')}
${names.map(name => source.functions.get(name)).join('\n')}
const wait=${settlePricingBrowserFrames.toString()};
const stage=document.getElementById('stage'),result=document.getElementById('result');
const calls={},seen=[];let rootQueries=0;
const nativeQuery=document.querySelectorAll.bind(document);
document.querySelectorAll=function(selector){if(selector==='[data-page-root]')rootQueries++;return nativeQuery(selector)};
for(const name of ['market-detail','my-listings','market-order-economics','chat-labor','loot-log','external-module']){
 subscribeDocumentMutations(name,()=>{calls[name]=(calls[name]||0)+1;if(name.startsWith('market-')||name==='my-listings')seen.push(mooncakeQueryDocumentRoots('[data-page-root]').map(node=>node.id).join(','))});
}
const reset=async()=>{stage.replaceChildren();await wait(30);for(const name in calls)calls[name]=0;rootQueries=0;seen.length=0};
const expect=(value,message)=>{if(!value)throw Error(message)};
async function run(){document.getElementById('run').disabled=true;const checks=[];
 const check=async(name,body)=>{await reset();try{await body();checks.push('PASS '+name)}catch(error){checks.push('FAIL '+name+'：'+error.message)}result.textContent=checks.join('\\n')};
 await check('无关战斗变化跳过市场、聊天和掉落检查',async()=>{const battle=document.createElement('div');battle.className='BattlePanel';stage.append(battle);await wait(50);expect(!calls['market-detail']&&!calls['chat-labor']&&!calls['loot-log'],'无关模块被唤醒');expect(calls['external-module']>0,'未知扩展订阅被误过滤')});
 await check('同批三个市场模块共享一次根节点查询',async()=>{stage.innerHTML='<section class="MarketplacePanel_marketplacePanel_fixture"><table id="native-a" data-page-root><tr><td>122.5M</td></tr></table></section>';await wait(50);expect(calls['market-detail']===1&&calls['my-listings']===1&&calls['market-order-economics']===1,'市场模块通知缺失或重复');expect(rootQueries===1,'重复发现页面根节点：'+rootQueries);expect(seen.every(ids=>ids==='native-a'),'读取了过期根节点');expect(!calls['chat-labor']&&!calls['loot-log'],'市场触发其他页面模块')});
 await check('已挂载市场不使无关页面变化触发市场扫描',async()=>{stage.innerHTML='<section class="MarketplacePanel_marketplacePanel_fixture"><table data-page-root></table></section>';await wait(50);const before=calls['market-detail'];stage.append(document.createElement('aside'));await wait(50);expect(calls['market-detail']===before,'只因市场存在就扫描')});
 await check('文本原地变化、嵌套页面插入和整块移除仍通知',async()=>{const market=document.createElement('section');market.className='MarketplacePanel_marketplacePanel_fixture';market.innerHTML='<table data-page-root id="native-a"><tr><td>1M</td></tr></table>';stage.append(market);await wait(50);let before=calls['market-detail'];market.querySelector('td').firstChild.nodeValue='2M';market.querySelector('td').append(document.createTextNode(' gold'));await wait(50);expect(calls['market-detail']>before,'原地价格更新遗漏');const outer=document.createElement('div');outer.innerHTML='<div class="MainPanel_marketplaceModalContent_fixture"><table data-page-root id="native-b"></table></div>';stage.append(outer);await wait(50);expect(seen.at(-1)==='native-a,native-b','嵌套弹窗未发现');before=calls['market-detail'];outer.remove();await wait(50);expect(calls['market-detail']>before&&seen.at(-1)==='native-a','移除弹窗未恢复背景页面')});
 await check('聊天与掉落独立分派，断开页面不保留旧根',async()=>{stage.innerHTML='<section class="ChatHistory_chatHistory_fixture"><div class="ChatMessage_chatMessage_fixture">新消息</div></section>';await wait(50);expect(calls['chat-labor']===1&&!calls['loot-log']&&!calls['market-detail'],'聊天分类错误');stage.replaceChildren();const loot=document.createElement('section');loot.className='LootLogPanel_actionLoots_fixture';stage.append(loot);await wait(50);expect(calls['loot-log']===1,'掉落分类错误');expect(mooncakeQueryDocumentRoots('[data-page-root]').length===0,'直接读取复用了旧的根节点')});
 await check('旧取消句柄不移除新订阅；关闭后可重新注册',async()=>{let first=0,second=0;const stopOld=subscribeDocumentMutations('reused',()=>first++);const stopNew=subscribeDocumentMutations('reused',()=>second++);stopOld();stage.append(document.createElement('div'));await wait(50);expect(first===0&&second>0,'旧取消句柄误删新订阅');stopNew();const before=second;stage.append(document.createElement('div'));await wait(50);expect(second===before,'取消订阅未生效')});
 await check('没有打开市场时，原生页签和设置面板挂载仍通知导航',async()=>{const tabs=document.createElement('div');tabs.className='CharacterManagement_tabsComponentContainer_fixture';stage.append(tabs);await wait(50);expect(calls['market-detail']>0,'页签挂载没有刷新导航');const count=calls['market-detail'];const overlay=document.createElement('div');overlay.id='mooket_safe_overlay';stage.append(overlay);await wait(50);expect(calls['market-detail']>count,'设置面板挂载被误过滤')});
 await check('同批多模块嵌套与移除都能识别，页签内更新不触发市场', async () => {
    const tabs = document.createElement('div');
    tabs.className = 'TabsComponent_fixture';
    const parent = document.createElement('div');
    tabs.append(parent);
    stage.append(tabs);
    await wait(30);
    const before = calls['market-detail'];
    let queueCalls = 0;
    const stop = subscribeDocumentMutations('action-queue-quick-order', () => queueCalls++);
    try {
        parent.innerHTML = '<div><div class="QueuedActions_queuedActionsEditMenu"><svg class="LootLogPanel_actionLoot"></svg><div class="ChatHistory_chatHistory"></div></div></div>';
        await wait(30);
        parent.replaceChildren();
        await wait(30);
        expect(queueCalls === 2 && calls['chat-labor'] === 2 && calls['loot-log'] === 2, '同批嵌套或移除漏掉了通知');
        expect(calls['market-detail'] === before, '普通页签更新错误触发了市场');
    } finally { stop(); }
 });
 await check('多层连续插入只扫描最外层，导航仍区分元素和文本', () => {
    const root = document.createElement('div');
    const observer = new MutationObserver(() => {});
    observer.observe(root, {subtree: true, childList: true});
    const market = () => mooncakeGetDocumentMutationContext(observer.takeRecords()).affects('market');
    try {
        let parent = root, visits = 0;
        const depth = 500;
        for (let i = 1; i <= depth; i++) {
            parent = parent.appendChild(document.createElement('div'));
            parent.querySelector = function(selector) {
                visits += depth - i;
                return Element.prototype.querySelector.call(this, selector);
            };
        }
        expect(!market(), '无关嵌套插入触发市场');
        expect(visits <= 5 * depth, '重复扫描嵌套子树，共检查 ' + visits + ' 个后代');
        const wrapper = document.createElement('div');
        wrapper.innerHTML = '<aside><div class="TabsComponent_fixture"></div></aside>';
        parent.append(wrapper);
        expect(market(), '新增包装层中的导航未识别');
        root.append('1');
        expect(!market(), '文本变化错误识别了已有导航');
        root.append('2');
        wrapper.remove();
        expect(market(), '移除包装层中的导航未识别');
        root.append('3');
        parent.append(wrapper);
        expect(market(), '文本父节点错误覆盖了同批嵌套导航插入');
    } finally { observer.disconnect(); }
 });
 await check('纯文本变化跳过只处理元素的模块，移除元素后仍触发', async () => {
    const elementOnly = ['enhance-protection', 'upgrade-source-market', 'protection-assistant'];
    const stops = elementOnly.map(name => subscribeDocumentMutations(name, () => calls[name] = (calls[name] || 0) + 1));
    try {
        stage.textContent = '1';
        await wait(30);
        expect(elementOnly.every(name => !calls[name]), '纯文本更新唤醒了结构检查');
        stage.append(document.createElement('span'));
        await wait(30);
        stage.replaceChildren();
        await wait(30);
        expect(elementOnly.every(name => calls[name] === 2), '元素增删被漏掉');
    } finally { stops.forEach(stop => stop()); }
 });
 await check('行动计时跳过无关强化检查，保留外部控件、移除和移位通知', async () => {
    const timers = Array.from({ length: 200 }, () => document.createElement('span'));
    stage.append(...timers);
    await wait(30);
    const stopLazy = subscribeDocumentMutations('lazy-enhancement', mooncakeHandleLazyEnhancementMutations);
    const stopReminder = subscribeDocumentMutations('enhancement-stop-reminder', mooncakeHandleEnhancementStopMutations);
    try {
        wakes = lazy = reminder = 0;
        timers.forEach(timer => timer.textContent = '99');
        await wait(30);
        expect(wakes === 0, '无关文本触发强化检查');
        timers[0].className = 'Header_currentAction_fixture';
        timers[1].className = 'EnhancingPanel_enhancingPanel_fixture';
        timers.forEach(timer => timer.textContent = '98');
        await wait(30);
        expect(lazy === 1 && reminder === 1, '行动栏或强化面板中的文本变化被跳过');
        timers[0].remove();
        timers[1].remove();
        await wait(30);
        expect(lazy === 2 && reminder === 2, '移除控件未通知');
        const external = document.createElement('div');
        external.id = 'mwiRepeatCountButton3';
        stage.append(external);
        await wait(30);
        stage.append('tick');
        await wait(30);
        expect(lazy === 4 && reminder === 2, '父节点内的外部预设控件被忽略');
        const detached = document.createElement('div');
        detached.className = 'Header_stopButtonContainer_fixture';
        stage.append(timers[2]);
        detached.append(timers[2]);
        await wait(30);
        expect(reminder === 3, '移到观察范围外的节点没有按新父级检查');
    } finally { stopLazy(); stopReminder(); }
 });
 await check('回调内重新订阅只在下一批生效', async () => {
    let count = 0;
    let stop = subscribeDocumentMutations('reentrant', () => {
        count++;
        stop();
        stop = subscribeDocumentMutations('reentrant', () => count++);
    });
    try {
        stage.append(document.createElement('div'));
        await wait(30);
        expect(count === 1, '重复分发同批记录');
        stage.replaceChildren();
        await wait(30);
        expect(count === 2, '下一批未通知新订阅');
    } finally { stop(); }
 });
 await check('批量着色只扫描外层，保留新增、文本更新和移位后的等级', async () => {
    const root = document.createElement('div');
    const observer = new MutationObserver(() => {});
    observer.observe(root, {subtree: true, childList: true});
    const cards = Array.from({length: 1200}, () => document.createElement('div'));
    let comparisons = 0;
    for (const card of cards) {
        card.contains = node => { comparisons++; return Node.prototype.contains.call(card, node); };
    }
    root.append(...cards);
    cards[0].innerHTML = '<div class="Item_enhancementLevel">+4</div>';
    cards[1].innerHTML = '<div><span class="MarketListingLink_enhancementLevel">+8</span></div>';
    const oldLabel = cards[0].firstChild;
    const nested = cards[1].querySelector('span');
    cards[2].append(nested);
    oldLabel.textContent = '+5';
    mooncakeEnhancementLevelStylePending.clear();
    mooncakeHandleEnhancementLevelStyleMutations(observer.takeRecords());
    expect(mooncakeEnhancementLevelStylePending.size === 2 &&
        mooncakeEnhancementLevelStylePending.has(oldLabel) && mooncakeEnhancementLevelStylePending.has(nested),
        '移动或更新等级被遗漏');
    expect(comparisons <= cards.length * 2, '同级节点之间发生逐对扫描');
    observer.disconnect();
 });
 await check('市场搜索只更新等级样式，混合批次仍处理新增挂单与原生报价',async()=>{
    stage.innerHTML='<section class="MarketplacePanel_itemSelection__fixture"></section><table class="MarketplacePanel_orderBooksContainer__fixture"><tbody><tr><td>1M</td></tr></tbody></table>';
    await wait(30);
    const list=document.createElement('div');
    list.className='MarketplacePanel_marketItems__fixture';
    const tiles=Array.from({length:100},()=>{
        const tile=document.createElement('div');
        tile.className='Item_itemContainer__fixture';
        tile.innerHTML='<span class="Item_enhancementLevel__fixture">+7</span>';
        return tile;
    });
    let styled=0;
    const stop=subscribeDocumentMutations('enhancement-level-style',records=>styled+=records.length);
    const before=calls['market-detail'],external=calls['external-module'];
    try {
        list.append(...tiles);
        stage.firstChild.append(list);
        await wait(30);
        tiles.forEach(tile=>tile.remove());
        await wait(30);
        expect(styled===101&&calls['external-module']>external,'丢失等级样式或扩展通知');
        expect(calls['market-detail']===before,'搜索触发了后台市场刷新');
        list.append(...tiles);
        const modal=document.createElement('div');
        modal.className='MarketplacePanel_modalContent__fixture';
        stage.append(modal);
        await wait(30);
        expect(calls['market-order-economics']===before+1,'同批新增的挂单被过滤');
        const metric=document.createElement('td');
        metric.className='order-book-hourly-wage-cell';
        stage.querySelector('tr').append(metric);
        await wait(30);
        expect(calls['market-detail']===before+1,'自写工时触发了整表刷新');
        metric.textContent='2M/h';
        stage.querySelector('td').textContent='2M';
        list.remove();
        await wait(30);
        expect(calls['market-detail']===before+2,'同批原生报价更新丢失');
    } finally {stop()}
 });
 ${benchmark}
 result.textContent=(checks.some(line=>line.startsWith('FAIL'))?'FAILED':'PASS ALL')+' · '+checks.filter(line => /^(PASS|FAIL)/.test(line)).length+'\\n'+checks.join('\\n');document.getElementById('run').disabled=false;
}
document.getElementById('run').onclick=run;
</script></html>`;
createServer((request, response) => { response.setHeader('Cache-Control', 'no-store'); response.setHeader('Content-Type', 'text/html; charset=utf-8'); response.end(html); })
    .listen(0, '127.0.0.1', function () { console.log(`Document scheduling checks: http://127.0.0.1:${this.address().port}/`); });
