import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { marketPricingTestPrelude, marketPricingTestFunctions, settlePricingBrowserFrames } from './lib/market-pricing-test-support.mjs';

const projectRoot = resolve(import.meta.dirname, '..');
const source = await readFile(resolve(projectRoot, 'src', 'mooncake.js'), 'utf8');

const summaryStart = source.indexOf('function addHourlyWageToMarketplaceSummary(');
const summaryEnd = source.indexOf('\n    function mooncakeShouldIgnoreMarketplaceClick(', summaryStart);
assert.notEqual(summaryStart, -1, 'summary hourly renderer must exist');
assert.notEqual(summaryEnd, -1, 'summary hourly renderer must have a stable boundary');
const summaryRenderer = source.slice(summaryStart, summaryEnd);

assert.match(
    source,
    /function mooncakeEnsureMarketplaceSummaryHourlyWageHeaders\([\s\S]{0,1800}?header\.textContent = isZH \? '工时费'/,
    'summary headers must be created independently of the asynchronous wage calculation'
);
assert.match(
    source,
    /function mooncakeRenderMarketplaceSummaryHourlyWagePlaceholders\([\s\S]{0,1500}?for \(const side of \['sell', 'buy'\]\)[\s\S]{0,1500}?const placeholder = price > 0 \? '…' : '-';[\s\S]{0,450}?cell\.textContent = placeholder;/,
    'summary rows must preserve visible placeholders while route data is prewarming'
);

const scaffoldIndex = summaryRenderer.indexOf('mooncakeRenderMarketplaceSummaryHourlyWagePlaceholders(');
const noDataRetryIndex = summaryRenderer.indexOf('if (!marketData) {', scaffoldIndex);
const prewarmIndex = summaryRenderer.indexOf('mooncakeScheduleSummaryRows(', scaffoldIndex);
const scheduler = source.slice(source.indexOf('function mooncakeScheduleSummaryRows('), summaryStart);
assert.match(scheduler, /prewarmEnhancelateLevels\(/);
assert.ok(scaffoldIndex >= 0, 'desktop summary renderer must render the column shell');
assert.ok(noDataRetryIndex > scaffoldIndex, 'missing market data must retain the already-rendered column shell');
assert.ok(prewarmIndex > scaffoldIndex, 'the worker prewarm must run after the shell is visible');
assert.match(
    summaryRenderer.slice(noDataRetryIndex, prewarmIndex),
    /mooncakeScheduleMarketplaceSummaryHourlyWageDataRetry\(table, itemHrid\)/,
    'missing market data must schedule a bounded recovery pass'
);
assert.match(
    scheduler,
    /if \(renderGeneration === _summaryRenderGeneration\) \{[\s\S]{0,240}?return;[\s\S]{0,1800}?scheduleMarketplaceSummaryHourlyWageRefresh\(\{ force: true \}\)/,
    'a completed stale prewarm must recover an interrupted summary renderer'
);
assert.match(scheduler, /table\._mooncakeSummaryScheduledGeneration !== renderGeneration/,
    'a stale prewarm must never restart a newer scheduled batch');
assert.match(source, /previous\?\.context === context[\s\S]{0,250}?previous\.text === cell\.textContent\) continue;/,
    'a completed, unchanged cell must skip prewarming, rendering and calculation');
assert.match(
    source,
    /state\.attempt >= MOONCAKE_SUMMARY_HOURLY_DATA_RETRY_DELAYS\.length/,
    'summary-data recovery must remain bounded when market data is unavailable'
);

console.log('Market summary hourly resilience checks passed.');

// Browser regression fixture for actual native table mount/update sequences.
// --baseline=<git ref> reproduces the disappearance with an older revision
// before verifying the same cases against the working source.
if (process.argv.includes('--serve')) {
    const baselineRef = process.argv.find(arg => arg.startsWith('--baseline='))?.slice('--baseline='.length);
    const testedSource = baselineRef
        ? execFileSync('git', ['show', `${baselineRef}:src/mooncake.js`], { cwd: projectRoot, encoding: 'utf8', maxBuffer: 8e6 })
        : source;
    function extract(name) {
        const start = testedSource.indexOf(`function ${name}(`);
        if (start < 0) return '';
        let position = testedSource.indexOf('(', start), depth = 0;
        do { if (testedSource[position] === '(') depth++; if (testedSource[position] === ')') depth--; position++; } while (depth);
        position = testedSource.indexOf('{', position);
        do { if (testedSource[position] === '{') depth++; if (testedSource[position] === '}') depth--; position++; } while (depth);
        return testedSource.slice(start, position);
    }
    const names = [
        'mooncakeDeferVisibleRefresh', 'mooncakeFlushVisibleRefreshes',
        'mooncakeIsVisibleElement', 'mooncakeIsMarketplaceModalDescendant', 'extractItemHridFromElement', 'parsePriceText',
        'mooncakeGetVisibleMarketplaceSummaryTable', 'mooncakeGetMarketplaceSummaryItemHrid',
        'mooncakeMarketplaceSummaryMutationNeedsRefresh', 'mooncakeObserveMarketplaceSummaryPrices',
        'mooncakeHasVisibleMarketplacePricingSurface', 'scheduleMarketplaceSummaryHourlyWageRefresh', 'hookEnhancementDetailTable',
        'mooncakeIsMarketTileMutation', 'mooncakeIsMarketOrderUiMutation', 'mooncakeMarketplaceOrderBookMutationNeedsRefresh',
        'mooncakeGetMarketplaceSummaryCellKind', 'mooncakeGetMarketplaceSummaryNativeCell',
        'mooncakeCreateMarketplaceSummaryHourlyWageCell', 'mooncakeEnsureMarketplaceSummaryHourlyWageHeaders',
        'mooncakeEnsureMarketplaceSummaryPair', 'mooncakeMarketplaceSummaryContext', 'mooncakeRenderMarketplaceSummaryMetric',
        'mooncakeRenderMarketplaceSummaryHourlyWagePlaceholders', 'mooncakeClearMarketplaceSummaryHourlyWageDataRetry',
        'mooncakeScheduleMarketplaceSummaryHourlyWageDataRetry', 'mooncakeRemoveMarketplaceSummaryHourlyWageColumns',
        'mooncakeRemoveMarketplaceInlineHourlyWages', 'clearMarketplaceSummaryHourlyWageColumns',
        'mooncakeGetMarketplaceNativePriceText', 'addHourlyWageToMarketplaceSummary', 'mooncakeScheduleSummaryRows',
        'mooncakeAddInlineHourlyWageToMarketplaceSummary', 'mooncakeEnsureMarketplaceInlineHourlyWage',
        'mooncakeSetMarketplaceInlineHourlyWage', 'mooncakeGetMarketplaceInlineMetricLabel',
        'mooncakeGetMarketplaceInlineMetricTitle', 'mooncakeRenderMarketplaceInlineHourlyMetric'
    ];
    const constantNames = ['MOONCAKE_MARKET_PRICING_SURFACE_SELECTOR', 'MOONCAKE_MARKET_OBSERVER_ROOT_SELECTOR', 'MOONCAKE_MARKET_INJECTED_SELECTOR'];
    const constants = constantNames.map(name => {
        const start = testedSource.indexOf(`const ${name} = `);
        return testedSource.slice(start, testedSource.indexOf(';', start) + 1);
    }).join('\n');
    const templateNames = [...new Set([...constants.matchAll(/\$\{(\w+)\}/g)].map(match => match[1]))];
    const html = String.raw`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>等级工时费恢复检查</title>
    <style>body{background:#11131b;color:#c6cce0;font:15px system-ui;margin:22px}button{background:#4056a7;color:white;border:0;border-radius:4px;padding:8px 14px;cursor:pointer}table{width:100%;border-collapse:collapse}th,td{padding:14px;text-align:center}th{background:#272839}tr:nth-child(even){background:#222333}.MarketplacePanel_price__fixture{color:#83d3d0}pre{white-space:pre-wrap}svg{width:38px;height:38px}.Item_enhancementLevel__fixture{color:#cf9af1}#hidden{display:none}.mooncake-market-inline-hourly-wage{display:block;font-size:12px}</style>
    <button id="run">运行恢复检查</button><p>原生表格挂载时序回归测试（本地固定成本数据）</p>
    <svg style="position:absolute;width:0;height:0"><symbol id="equipment_a" viewBox="0 0 32 32"><text x="2" y="25" font-size="25">⚔</text></symbol><symbol id="equipment_b" viewBox="0 0 32 32"><text x="2" y="25" font-size="25">🛡</text></symbol></svg>
    <div id="stage"></div><pre id="result" role="status">等待检查</pre><script>
    const isZH=true, stage=document.getElementById('stage'), result=document.getElementById('result');
    ${templateNames.map(name => `const ${name}='${name}';`).join('\n')}
    const MOONCAKE_MOOKET_OVERLAY_ID='mooket',MOONCAKE_MIRROR_OUTPUT_MIN_LEVEL=13;
    ${constants}
    ${marketPricingTestPrelude()}
    ${marketPricingTestFunctions(extract)}
    let _pendingSummaryRaf=null,_summaryRenderGeneration=0,mooncakeMarketplacePricingSurfaceState=null;
    let mooncakeSummaryPriceObserver=null,mooncakeSummaryObservedTable=null,enhancementDetailTableObserver=null;
    let _pendingEnhancementDetailRefreshTimer=0,enhancementTabButton=null,enhancementTabPanel=null;
    const MOONCAKE_SUMMARY_HOURLY_DATA_RETRY_DELAYS=[140,480,1400],mooncakeSummaryHourlyDataRetryStates=new WeakMap();
    let currentMarketItem=null, marketDetailSnapshotCache={},enabled=true,available=true,compact=false,warmDelay=0,calls=0;
    let mooncakeMarketPricingRevision=0,mooncakeHourlyWageColorProfileRevision=0,mooncakeCharacterCalcSignature='fixture';
    const noop=()=>{},scheduleMarketplaceOrderBookHourlyWageRefresh=noop,scheduleMooncakeMarketJumpHelpers=noop,scheduleEnhancementTabEnsure=noop,updateEnhancementTabContent=noop;
    const extractEnhancementLevelFromElement=()=>0,mooncakeApplyMarketplaceResponsiveTableLayout=noop;
    const isMarketplaceHourlyWageEnabled=()=>enabled,mooncakeShouldUseMobileMarketTableLayout=()=>compact;
    const mooncakeFindCurrentMarketItemNode=()=>document.querySelector('[class*="MarketplacePanel_currentItem"]');
    const mooncakeIsEnhanceableItem=hrid=>hrid?.startsWith('/items/equipment_');
    let marketRoot={},objective='standard',standard=1e6,player={},profile='live',prewarms=0,zeroCalls=0,missingPrice=0;
    const getMarketData=()=>available?{marketData:marketRoot}:null,getEnhancementRouteObjective=()=>objective,getPlayerEnhanceParams=()=>player;
    const mooncakeGetEnhancementStandardHourlyWage=()=>standard,mooncakeCraftingProfileKey=()=>profile;
    const prewarmEnhancelateLevels=()=>{prewarms++;return new Promise(resolve=>setTimeout(resolve,warmDelay))},mooncakeGetRefinementActionForItem=()=>null;
    const mooncakeGetTradeOffProtectSuffix=()=>'',mooncakeBuildOrderBookHourlyWageHtml=value=>(value/1e6).toFixed(2)+'M/h';
    const mooncakeFormatSignedHourlyWage=value=>(value/1e6).toFixed(2)+'M';
    function calcHourlyWageAndMetrics(hrid,level,data,price){if(price<=0)return null;calls++;if(price===missingPrice)return null;return {hourlyWage:price*.96-(hrid==='/items/equipment_b'?80e6:100e6),metrics:{},evaluation:{combinedColor:'#8ce4a6'}};}
    const bindTooltip=(node,content)=>{node._mooncakeTooltipHtml=content},buildTooltipHtml=(level,metrics,price,{itemHrid})=>[itemHrid,level,price].join('|');
    function mooncakeRenderLevelZeroMarketComparisonCell(node,hrid,side,price){zeroCalls++;node.textContent=side+' '+price;bindTooltip(node,()=>side+' '+price);return {side,price}}
    const mooncakeRenderMarketplaceInlineLevelZeroMetric=mooncakeRenderLevelZeroMarketComparisonCell;
    const subscriptions=new Map();
    const mooncakeVisibleRefreshes=new Map();let mooncakeVisibleRefreshListenerStarted=false;
    let fixtureHidden=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>fixtureHidden});
    function setHidden(value){fixtureHidden=value;document.dispatchEvent(new Event('visibilitychange'))}
    new MutationObserver(mutations=>{for(const callback of subscriptions.values())callback(mutations)}).observe(document.body,{childList:true,subtree:true});
    function subscribeDocumentMutations(name,callback){subscriptions.set(name,callback);return ()=>subscriptions.delete(name)}
    ${names.map(extract).join('\n')}
    function panel(hrid='equipment_a',rows=true){const element=document.createElement('div');element.className='MarketplacePanel_marketplacePanel__fixture';element.innerHTML='<table class="MarketplacePanel_itemSummaryTable__fixture"><thead><tr><th class="MarketplacePanel_item__fixture">物品</th><th class="MarketplacePanel_bestAskPrice__fixture">最佳出售价</th><th class="MarketplacePanel_bestBidPrice__fixture">最佳收购价</th><th class="MarketplacePanel_viewAll__fixture">查看全部</th></tr></thead><tbody>'+(rows?[7,8,10].map((level,index)=>'<tr><td class="MarketplacePanel_item__fixture"><svg><use href="#'+hrid+'"></use></svg><span class="Item_enhancementLevel__fixture">+'+level+'</span></td><td class="MarketplacePanel_bestAskPrice__fixture"><span class="MarketplacePanel_price__fixture">'+[122.5,165.5,362][index]+'M</span><br><button>购买</button></td><td class="MarketplacePanel_bestBidPrice__fixture"><span class="MarketplacePanel_price__fixture">140M</span><br><button>出售</button></td><td class="MarketplacePanel_viewAll__fixture"><button>查看全部</button></td></tr>').join(''):'')+'</tbody></table>';return element;}
    const table=()=>stage.querySelector('#active table'),wait=${settlePricingBrowserFrames.toString()};
    function mount(hrid='equipment_a',rows=true){const root=panel(hrid,rows);root.id='active';stage.append(root);return root.querySelector('table')}
    function addPreview(){const preview=document.createElement('div');preview.className='MarketplacePanel_currentItem__fixture';preview.innerHTML='<svg><use href="#equipment_a"></use></svg>';table().parentElement.prepend(preview);scheduleMarketplaceSummaryHourlyWageRefresh({force:true});}
    function expect(condition,message){if(!condition)throw Error(message)}
    function complete(target=table()){expect(target?.querySelectorAll('thead [data-mooncake-summary-hourly-cell]').length===2,'工时表头缺失');expect(target.querySelectorAll('tbody [data-mooncake-summary-hourly-cell]').length===6,'工时单元格缺失或重复');expect(![...target.querySelectorAll('tbody [data-mooncake-summary-hourly-cell]')].some(node=>node.textContent==='…'),'计算未完成');}
    async function clear(){stage.replaceChildren();scheduleMarketplaceSummaryHourlyWageRefresh({force:true});await wait(70);enabled=true;available=true;compact=false;warmDelay=0;}
    async function refresh(delay=80){scheduleMarketplaceSummaryHourlyWageRefresh({force:true});await wait(delay)}
    function watchTable(){
      let changes=0;
      const observer=new MutationObserver(records=>changes+=records.length);
      observer.observe(table(),{childList:true,subtree:true});
      return ()=>{observer.disconnect();return changes};
    }
    async function checkSummaryReuse(check){
      await check('窄屏原生报价清空后不把插件工时当成报价',async()=>{
        compact=true;mount();await wait(200);
        const cell=table().querySelector('tbody .MarketplacePanel_bestAskPrice__fixture');
        const price=cell.querySelector('.MarketplacePanel_price__fixture');
        const metric=cell.querySelector('.mooncake-market-inline-hourly-wage');
        expect(metric,'缺少初始工时');
        cell.replaceChildren(metric);
        expect(mooncakeGetMarketplaceNativePriceText(cell)==='','误读工时数字');
        await wait(180);
        expect(!cell.querySelector('.mooncake-market-inline-hourly-wage'),'空报价仍有工时');
        cell.prepend(price);await wait(180);
        expect(cell.querySelector('.mooncake-market-inline-hourly-wage'),'报价恢复后没有重新计算');
      });
      await check('单列重挂时不把另一侧报价当成缺失价格',async()=>{
        mount();await wait(180);complete();
        const row=table().querySelector('tbody tr');
        const ask=row.querySelector('.MarketplacePanel_bestAskPrice__fixture');
        const bid=row.querySelector('.MarketplacePanel_bestBidPrice__fixture');
        ask.remove();await wait(180);
        expect(!row.querySelector('[data-mooncake-summary-hourly-cell]'),'错位时保留了失效的工时');
        bid.before(ask);await wait(180);complete();
      });
      await check('同物品连续刷新，旧预热不能反复重启新任务',async()=>{
        warmDelay=220;const before=calls,start=_summaryRenderGeneration,warmed=prewarms;
        mount();await wait(10);
        expect(table().querySelector('.sell-hourly-wage-cell')?.textContent==='…','等待预热时缺少占位');
        table().querySelector('.MarketplacePanel_price__fixture').firstChild.nodeValue='200M';
        await refresh(480);complete();
        expect(_summaryRenderGeneration-start===2 && calls-before===6 && prewarms===warmed+1,'旧预热反复重启或重算');
        expect(table().querySelector('.sell-hourly-wage-cell').textContent==='92.00M/h','重用预热时没有应用最新报价');
      });
      await check('预热中断且没有新任务时可自行恢复',async()=>{
        warmDelay=220;mount();await wait(10);_summaryRenderGeneration++;
        warmDelay=0;await wait(400);complete();
      });
      await check('20 级同价刷新无重绘，单个原生报价变更只重算一格',async()=>{
        const body=mount().querySelector('tbody');
        body.replaceChildren(...Array.from({length:20},(_,index)=>{
          const row=body.firstElementChild.cloneNode(true);
          row.querySelector('.Item_enhancementLevel__fixture').textContent='+'+(index+1);
          return row;
        }));
        await wait(420);
        const cells=[...body.querySelectorAll('[data-mooncake-summary-hourly-cell]')];
        expect(cells.length===40 && cells.every(cell=>typeof cell._mooncakeTooltipHtml==='function'),'首次显示有缺失');
        const before=calls,warmed=prewarms,finish=watchTable(),tooltip=cells[1]._mooncakeTooltipHtml;
        await refresh(240);
        expect(calls===before && prewarms===warmed && finish()===0,'同价仍修改表格或预热');
        const changed=watchTable();
        body.querySelector('.MarketplacePanel_price__fixture').firstChild.nodeValue='200M';
        await wait(240);
        expect(calls===before+1 && changed()<=2 && cells.every(cell=>cell.isConnected),'单格改价导致其他格重算或重绘');
        expect(cells[0]._mooncakeTooltipHtml()==='/items/equipment_a|1|200000000' && cells[1]._mooncakeTooltipHtml===tooltip,'买卖悬浮提示错误');
      });
      await check('复用行变更等级、白板买卖和无报价恢复',async()=>{
        mount();await wait(180);complete();
        const row=table().querySelector('tbody tr'),level=row.querySelector('.Item_enhancementLevel__fixture');
        const price=row.querySelector('.MarketplacePanel_price__fixture'),before=calls,zeroBefore=zeroCalls;
        level.firstChild.nodeValue='+0';await wait(100);complete();
        expect(calls===before && zeroCalls===zeroBefore+2,'白板计算错误');
        expect(row.cells[2]._mooncakeTooltipHtml()==='sell 122500000' && row.cells[4]._mooncakeTooltipHtml()==='buy 140000000','白板买卖错位');
        await refresh();expect(zeroCalls===zeroBefore+2,'白板被重复计算');
        level.firstChild.nodeValue='+12';price.firstChild.nodeValue='-';await wait(130);complete();
        expect(row.cells[2].textContent==='-' && !row.cells[2]._mooncakeTooltipHtml,'无报价仍保留上次结果');
        expect(row.cells[4]._mooncakeTooltipHtml()==='/items/equipment_a|12|140000000','切换等级提示过期');
        price.firstChild.nodeValue='160M';await wait(130);complete();
        expect(row.cells[2]._mooncakeTooltipHtml()==='/items/equipment_a|12|160000000','恢复报价时没有重算');
      });
      await check('角色、配装、路线、标准工时、颜色和行情来源改变后重算',async()=>{
        mount();await wait(180);complete();
        for(const update of [()=>mooncakeCharacterCalcSignature+='2',()=>player={level:99},()=>profile='virtual',
          ()=>objective='profit',()=>standard+=1e6,()=>mooncakeHourlyWageColorProfileRevision++,()=>marketRoot={},()=>mooncakeResetMarketPricingDependencies()]){
          const before=calls;update();await refresh();complete();
          expect(calls===before+6,'未按全部条件更新 '+String(update));
        }
      });
      await check('复制或移位的列按原生报价校正，补回悬浮提示',async()=>{
        mount();await wait(180);complete();
        const row=table().querySelector('tbody tr'),sell=row.cells[2],buy=row.cells[4];
        row.append(sell);row.append(sell.cloneNode(true));buy.replaceWith(buy.cloneNode(true));
        table().querySelector('thead tr').append(table().querySelector('thead .sell-hourly-wage-header').cloneNode(true));
        await refresh();complete();
        expect(row.cells[2]===sell && row.cells[4]._mooncakeTooltipHtml()==='/items/equipment_a|7|140000000','列顺序或复制后的悬浮提示丢失');
      });
      await check('报价有效但暂不可计算时允许重试',async()=>{
        missingPrice=122.5e6;mount();await wait(180);missingPrice=0;complete();
        expect(table().querySelector('.sell-hourly-wage-cell').textContent==='-','缺失输入未降级');
        const before=calls;await refresh();complete();
        expect(calls===before+1 && table().querySelector('.sell-hourly-wage-cell').textContent==='17.60M/h','无效结果被缓存');
      });
      await check('宽窄屏往返，窄屏无变化时不移动节点',async()=>{
        mount();await wait(180);complete();compact=true;await refresh();
        const metrics=[...table().querySelectorAll('.mooncake-market-inline-hourly-wage')];
        expect(metrics.length===6 && !table().querySelector('[data-mooncake-summary-hourly-cell]'),'窄屏残留桌面列');
        const before=calls,warmed=prewarms,finish=watchTable();await refresh();
        expect(calls===before && prewarms===warmed && finish()===0,'窄屏无变化仍移动单元格或预热');
        table().querySelector('.MarketplacePanel_price__fixture').firstChild.nodeValue='200M';await wait(140);
        expect(calls===before+1 && metrics[0]._mooncakeTooltipHtml()==='/items/equipment_a|7|200000000','窄屏单格重算错误');
        compact=false;await refresh();complete();
        expect(!table().querySelector('.mooncake-market-inline-hourly-wage'),'桌面残留窄屏工时');
      });
    }
    async function run(){const checks=[];async function check(name,body){await clear();try{await body();checks.push('PASS '+name)}catch(error){checks.push('FAIL '+name+'：'+error.message)}result.textContent=checks.join('\n')}
      await checkSummaryReuse(check);
      await check('已有表格初始化；没有顶部预览也显示工时',async()=>{mount();hookEnhancementDetailTable();await wait(180);complete()});
      await check('整块市场页面异步插入',async()=>{mount();await wait(180);complete()});
      await check('隐藏旧表格不能挡住当前表格',async()=>{const hidden=panel('equipment_b');hidden.id='hidden';stage.append(hidden);mount();await wait(180);complete();expect(!hidden.querySelector('[data-mooncake-summary-hourly-cell]'),'修改了隐藏表格')});
      await check('顶部预览滞后；用表格自己的装备计算',async()=>{const root=mount().parentElement;const preview=document.createElement('div');preview.className='MarketplacePanel_currentItem__fixture';preview.innerHTML='<svg><use href="#equipment_b"></use></svg>';root.prepend(preview);await wait(180);complete();expect(table().querySelector('.sell-hourly-wage-cell').textContent==='17.60M/h','采用了别的装备成本')});
      await check('价格文本原地改变后自动重算',async()=>{mount();addPreview();await wait(180);complete();const price=table().querySelector('.MarketplacePanel_price__fixture');price.firstChild.nodeValue='200M';await wait(180);complete();expect(table().querySelector('.sell-hourly-wage-cell').textContent==='92.00M/h','没有观察到文本更新')});
      await check('页面隐藏暂停重算，返回后恢复最新工时',async()=>{mount();addPreview();await wait(200);const count=calls;setHidden(true);table().querySelector('.MarketplacePanel_price__fixture').firstChild.nodeValue='200M';scheduleMarketplaceSummaryHourlyWageRefresh({force:true});await wait(160);expect(calls===count,'隐藏期间仍在计算');setHidden(false);await wait(200);complete();expect(table().querySelector('.sell-hourly-wage-cell').textContent==='92.00M/h','返回后没有使用最新价格')});
      await check('计算中切换物品且复用行',async()=>{warmDelay=100;mount();addPreview();await wait(40);for(const use of stage.querySelectorAll('use'))use.setAttribute('href','#equipment_b');await wait(320);complete();expect(table().querySelector('.sell-hourly-wage-cell').textContent==='37.60M/h','旧结果覆盖了新物品')});
      await check('行情延迟到达；保留表头并自动恢复',async()=>{available=false;mount();addPreview();await wait(90);expect(table().querySelectorAll('thead [data-mooncake-summary-hourly-cell]').length===2,'等待行情时表头消失');available=true;await wait(730);complete()});
      await check('原生表头和行重建',async()=>{mount();addPreview();await wait(180);complete();const replacement=panel().querySelector('table');table().replaceChildren(...replacement.childNodes);await wait(180);complete()});
      await check('空表先挂载，再出现等级行',async()=>{mount('equipment_a',false);await wait(90);table().querySelector('tbody').replaceChildren(...panel().querySelector('tbody').childNodes);await wait(180);complete()});
      if(typeof mooncakeGetMarketPricingDependency==='function'){
        await check('无关行情不重算，连续更新保留相关材料',async()=>{mount();await wait(200);complete();const entry=mooncakeGetMarketPricingDependency('/items/equipment_a');entry.complete=true;entry.dependencies.add('/items/material_a');const count=calls;scheduleMarketplaceSummaryHourlyWageRefresh({affectedItems:mooncakeInvalidateItemPricing('/items/unrelated')});await wait(100);expect(calls===count,'无关行情触发了工时计算');scheduleMarketplaceSummaryHourlyWageRefresh({affectedItems:mooncakeInvalidateItemPricing('/items/material_a')});scheduleMarketplaceSummaryHourlyWageRefresh({affectedItems:mooncakeInvalidateItemPricing('/items/unrelated')});await wait(200);complete();expect(calls>count,'合并时漏掉相关材料更新')});
        await check('完整页面刷新覆盖已排队的局部刷新',async()=>{mount();await wait(180);complete();mooncakeGetMarketPricingDependency('/items/equipment_a').complete=true;table().querySelector('thead [data-mooncake-summary-hourly-cell]').remove();scheduleMarketplaceSummaryHourlyWageRefresh({affectedItems:new Set(['/items/unrelated'])});scheduleMarketplaceSummaryHourlyWageRefresh({force:true});await wait(180);complete()});
      }
      await check('弹出市场优先于背景市场',async()=>{const background=panel('equipment_b');stage.append(background);const modal=document.createElement('div');modal.className='MainPanel_marketplaceModalContent__fixture';const inner=panel();inner.id='active';modal.append(inner);stage.append(modal);await wait(180);complete();expect(!background.querySelector('[data-mooncake-summary-hourly-cell]'),'后台市场抢占了显示')});
      await check('窄屏也独立于预览；不产生观察器循环',async()=>{compact=true;mount();await wait(220);expect(table().querySelectorAll('.mooncake-market-inline-hourly-wage').length===6,'窄屏内嵌工时缺失');const count=calls;await wait(180);expect(calls===count,'观察器反复计算');enabled=false;scheduleMarketplaceSummaryHourlyWageRefresh({force:true});await wait(90);expect(!table().querySelector('.mooncake-market-inline-hourly-wage'),'关闭工时未清理')});
      await clear();mount();await wait(180);result.textContent=(checks.some(line=>line.startsWith('FAIL'))?'FAILED\n':'PASS ALL\n')+checks.join('\n');
    }
    mount();hookEnhancementDetailTable();document.getElementById('run').onclick=run;
    </script></html>`;
    const server = createServer((request, response) => {
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.end(html);
    });
    server.listen(0, '127.0.0.1', () => console.log(`Summary ${baselineRef ? 'baseline' : 'fixed'} checks: http://127.0.0.1:${server.address().port}/`));
}
