import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { marketPricingTestPrelude, marketPricingTestFunctions, settlePricingBrowserFrames } from './lib/market-pricing-test-support.mjs';
import { execFileSync } from 'node:child_process';

const baseline = process.argv.find(arg => arg.startsWith('--baseline='))?.slice('--baseline='.length);
const source = baseline ? execFileSync('git', ['show', `${baseline}:src/mooncake.js`], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    : await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8');
function extract(name) {
    const start = source.indexOf(`function ${name}(`);
    assert(start >= 0, `Missing ${name}`);
    let position = source.indexOf('(', start), depth = 0;
    do { if (source[position] === '(') depth++; if (source[position] === ')') depth--; position++; } while (depth);
    position = source.indexOf('{', position);
    do { if (source[position] === '{') depth++; if (source[position] === '}') depth--; position++; } while (depth);
    return source.slice(source.slice(start-6,start) === 'async ' ? start-6 : start, position);
}
const constants = source.slice(source.indexOf('    const MOONCAKE_ORDER_MODAL_ATTR ='), source.indexOf('    function mooncakeGetDungeonTokenShopOutputHrid('));
const priceRules = source.slice(source.indexOf('    const MOONCAKE_MARKET_BIN_GAP_UNIT_TIERS'),
    source.indexOf('    function mooncakeEstimateMarketHistorySideVolumes'));
const names = [
    'mooncakeIsVisibleElement', 'mooncakeHridFromUseNode', 'mooncakeNormalizeItemIdToHrid', 'parsePriceText',
    'mooncakeGetOrderModalHeaderText', 'mooncakeGetOrderModalTransactionKind', 'mooncakeGetOrderModalType',
    'mooncakeGetOrderModalKindLabel', 'mooncakeGetOrderModalPrimaryTaxMode', 'mooncakeIsCreateOrderModal',
    'mooncakeGetOrderModalItemHrid', 'mooncakeGetOrderModalEnhancementLevel', 'mooncakeParseOrderModalPrice',
    'mooncakeGetOrderModalQuantity', 'mooncakeFindOrderModalPriceControls', 'mooncakeFindOrderModalPriceContainer',
    'mooncakeFindOrderModalQuantityContainer', 'mooncakeFindOrderModalPriceInput', 'mooncakeFindOrderModalPriceDisplay',
    'mooncakeGetOrderModalUnitPrice', 'mooncakeCalculateOrderModalEconomicsAtTaxMode',
    'mooncakeEnsureOrderModalTargetHourlyRow', 'mooncakePlaceOrderModalEconomicsRows', 'mooncakeFormatSignedMoney',
    'mooncakeGetOrderModalEconomicsColor', 'mooncakeSetOrderModalEconomicsUnavailable', 'mooncakeRemoveOrderModalEconomicsRows',
    'mooncakeGetPositivePrice', 'mooncakeIsTraineeCharm', 'mooncakeGetMarketPriceObject',
    'mooncakeGetMarketAskPrice', 'mooncakeGetMarketBidPrice', 'mooncakeGetDungeonTokenShopOutputHrid',
    'mooncakeGetDungeonTokenShopOutputCount', 'mooncakeBuildDungeonTokenRedemptionIndex',
    'mooncakeDungeonTokenRatesEqual', 'mooncakeGetDungeonTokenListingSummary',
    'mooncakeRemoveDungeonTokenListingGuide', 'mooncakeGetOrderModalItemBadgeTarget',
    'mooncakePositionDungeonTokenListingBadge', 'mooncakeEnsureDungeonTokenListingBadge',
    'mooncakeEnsureDungeonTokenListingGuide',
    'mooncakeUpdateOrderModalEconomics', 'mooncakeScheduleOrderModalEconomics', 'mooncakeCleanupOrderModalEconomics',
    'mooncakeCreateOrderModalEconomicsMetric', 'mooncakeEnsureOrderModalEconomics', 'mooncakeFindOrderModalRoots',
    'mooncakeEnsureVisibleOrderModalEconomics', 'mooncakeScheduleOrderModalScan', 'mooncakeRefreshOrderModalEconomics',
    'hookMooncakeOrderModalEconomics'
];
if (source.includes('function mooncakeObserveOrderModal(')) names.push('mooncakeObserveOrderModal');
if (source.includes('MOONCAKE_ORDER_OWNED_SELECTOR')) names.push(
    'mooncakeGetMarketplaceNavigationButtonText', 'mooncakeShouldIgnoreMarketplaceClick', 'hookMarketplaceClick'
);
if (source.includes('function mooncakeEnsureOrderPriceActions(')) names.push(
    'mooncakeEnsureOrderPriceActions', 'mooncakeEnsurePriceActionStyle', 'mooncakeAdjustOrderPrice',
    'mooncakeOrderPriceOwner', 'mooncakeReadOrderPriceDraft', 'mooncakeOrderPriceAfterAction',
    'mooncakeGetOrderTargetPriceBounds', 'mooncakeWaitForOrderModalFrame', 'mooncakeGetEditableOrderModalPriceInput',
    'mooncakeSetOrderModalUnitPrice', 'mooncakeSetEnhanceRepeatCount'
);
const functions = names.map(extract).join('\n');
if (!process.argv.includes('--serve')) {
    console.log('Use --serve to run the order-modal DOM checks in the browser; --baseline=HEAD compares the published implementation.');
    process.exit(0);
}
const html = String.raw`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>嵌套挂牌弹窗检查</title>
<style>
body{background:#161923;color:#dfe7fb;font:15px system-ui;margin:20px}button{background:#4559a7;color:white;border:1px solid #7c8bbc;border-radius:4px;padding:7px 14px;cursor:pointer}#results{white-space:pre-wrap;min-height:40px}.market{background:#1c202c;border:1px solid #46506b;padding:16px;border-radius:6px}h2{margin:0 0 12px;text-align:center}.MarketFixture_header{opacity:.7}.order{width:470px;max-width:100%;box-sizing:border-box;margin:12px auto;padding:16px;background:#11141b;border:1px solid #a1a9c2;border-radius:7px}.MarketplacePanel_header__fixture{text-align:center;font-weight:700;margin-bottom:14px}.MarketplacePanel_itemContainer__fixture{margin:auto auto 16px;width:90px;background:#2c3048;text-align:center;padding:8px}.Item_enhancementLevel__fixture{color:#82c8ed}.MarketplacePanel_inputContainer__fixture{margin:12px 0;text-align:center}.MarketplacePanel_priceInputs__fixture,.MarketplacePanel_quantityInputs__fixture{display:flex;gap:5px;justify-content:center}input,.MarketplacePanel_priceDisplay__fixture{width:130px;background:#dce2f9;color:#151923;border:1px solid #6e83bd;border-radius:4px;padding:5px;text-align:center;font:inherit}.MarketplacePanel_label__fixture{margin-bottom:7px}.footer{text-align:center;margin-top:12px}#fixture .other{padding:8px;border:1px dashed #7182a2;margin:8px 0}svg{display:block;margin:auto}button:disabled{opacity:.5}
.MarketplacePanel_inputContainer__fixture{margin-inline:auto}
.MarketplacePanel_buttonContainer__fixture{width:2.5rem}
.Button_button__fixture{box-sizing:border-box;width:100%;height:1.5rem;font:600 .85rem Arial,sans-serif;padding:0}
</style><button id="run">运行弹窗检查</button> <span>${baseline ? '旧版 ' + baseline : '修复版'}</span><pre id="results" role="status">等待检查</pre><div id="fixture"></div>
<script>(()=>{
${marketPricingTestPrelude()}
${source.includes('function mooncakeGetItemPricingRevision(') ? marketPricingTestFunctions(extract) : ''}
const isZH=true, currentMarketItem={itemHrid:'/items/background'};
const defaultPrices='/2,-10,-5,+5,+10,*2';
const config={features:{orderPriceActions:true},preferences:{orderPriceActions:defaultPrices}};
let mooncakeMarketPricingRevision=1,mooncakeHourlyWageColorProfileRevision=1,calculations=0,posts=0;
const MOONCAKE_MARKET_SELL_TAX_PERCENT=4,MOONCAKE_MARKET_SELL_NET_FACTOR=.96;
const MOONCAKE_ORDER_TARGET_HOURLY_MIN_M=0,MOONCAKE_ORDER_TARGET_HOURLY_MAX_M=1000000;
let shopItems,marketQuotes;
function resetQuotes(){
 shopItems={
  '/shop_items/material':{category:'/shop_categories/dungeon',costs:[{itemHrid:'/items/token',count:10}]},
  '/shop_items/rival':{category:'/shop_categories/dungeon',costs:[{itemHrid:'/items/token',count:5}]}
 };
 marketQuotes={'/items/material':{0:{a:10e6,b:9.68e6}},'/items/rival':{0:{a:5e6,b:4.5e6}}};
}
resetQuotes();
const getInitClientData=()=>({shopItemDetailMap:shopItems}),getMarketData=()=>({marketData:marketQuotes}),getEnhancementRouteObjective=()=>'standard';
const mooncakeIsDungeonTokenListingGuideEnabled=()=>true,getItemName=hrid=>hrid==='/items/rival'?'同系列材料':'地牢材料';
const mooncakeGetItemDetailOfHrid=hrid=>hrid?.startsWith('/items/')?{}:null;
const mooncakeGetFiberKey=node=>node.fiber?'fiber':null;
const mooncakeIsEnhanceableItem=hrid=>hrid!='/items/material'&&!!hrid;
const mooncakeParseItemHridFromPanel=()=>'/items/background',mooncakeGetCurrentMarketEnhanceLevel=()=>15;
const mooncakeGetMarketNetSaleUnitPrice=price=>price*.96;
function mooncakeCalculateEnhancementRouteAtPrice(hrid,level,data,price){calculations++;return {totalCost:hrid==='/items/background'?100e6:2e6,totalTimeHours:2,protectAt:6};}
const mooncakeEvaluateEnhancementEconomics=()=>({combinedColor:'#a0e0c8'}),mooncakeResolveObjectiveRoutePair=()=>null;
const mooncakeGetOrderModalTradeOffProtectSuffix=()=>'',mooncakeBuildOrderModalEconomicsTooltip=()=>'<b>测试工时明细</b>';
const mooncakeEnsureEnhancementRoutePrewarm=()=>({ready:true});
const hideTooltip=()=>{};
const bindTooltip=(node,html)=>{node._mooncakeTooltipHtml=html};
const formatMoney=value=>(value/1e6).toFixed(2)+'M',mooncakeFormatSignedHourlyWage=value=>(value>0?'+':'')+formatMoney(value);
const mooncakeBindNonNegativeHourlyInput=()=>{},mooncakeGetOrderTargetHourlyM=()=>12;
function subscribeDocumentMutations(name,callback){const observer=new MutationObserver(callback);observer.observe(document.body,{childList:true,subtree:true});}
${constants}
${priceRules}
${functions}
const host=document.getElementById('fixture'),result=document.getElementById('results');
const pause=${settlePricingBrowserFrames.toString()};
const failures=[];let passed=0;
function expect(value,message){if(!value)throw Error(message);}
function listing({title='购买挂牌',hrid='clock',level=7}={}){
 const content=document.createElement('div');content.className='MarketplacePanel_modalContent__fixture order';
 content.innerHTML='<div class="MarketplacePanel_header__fixture">'+title+'</div><div class="MarketplacePanel_itemContainer__fixture"><span class="Item_enhancementLevel__fixture">+'+level+'</span><svg width="38" height="38"><use href="/items.svg#'+hrid+'"></use></svg>'+hrid+'</div><div class="MarketplacePanel_inputContainer__fixture"><div class="MarketplacePanel_label__fixture">强化等级</div><input value="'+level+'"></div><div class="MarketplacePanel_inputContainer__fixture"><div class="MarketplacePanel_label__fixture">价格</div><div class="MarketplacePanel_priceInputs__fixture"><button>-</button><div class="MarketplacePanel_priceDisplay__fixture">4,320,000</div><button>+</button></div></div><div class="MarketplacePanel_inputContainer__fixture"><div class="MarketplacePanel_label__fixture">数量</div><div class="MarketplacePanel_quantityInputs__fixture"><input value="1"></div></div><div class="footer"><button data-submit>发布挂牌</button></div>';
 for(const native of content.querySelectorAll('[class*="priceInputs"] button')){
  const wrapper=document.createElement('div');wrapper.className='MarketplacePanel_buttonContainer__fixture';
  native.className='Button_button__fixture';native.replaceWith(wrapper);wrapper.append(native);
 }
 content.querySelector('[data-submit]').onclick=()=>posts++;return content;
}
function wrap(content){const wrapper=document.createElement('div');wrapper.className='Modal_modalContainer__fixture';wrapper.append(content);return wrapper;}
function market(content,{generic=false,nativeWrapper=true}={}){
 const panel=document.createElement('div');panel.className='MainPanel_marketplaceModalContent__fixture market';
 panel.innerHTML='<h2>市场</h2><div class="MarketFixture_header">商品列表　我的挂牌　其他页面打开的市场</div><svg><use href="/items.svg#background"></use></svg><span class="Item_enhancementLevel__fixture">+15</span>';
 panel.append(nativeWrapper?wrap(content):content);return generic?wrap(panel):panel;
}
function verify(content,count=2){
 const economics=content.querySelector('.mooncake-order-economics-row');expect(economics,'缺少工时与利润');
 expect(content.querySelector('[data-mooncake-order-target-hourly]'),'缺少目标工时填价');
 expect(economics.querySelectorAll('[data-mooncake-order-hourly]').length===count,'买卖税率行数错误');
 expect(!economics.textContent.includes('等待')&&!economics.textContent.includes('缺少'),'未完成计算');
 expect(content.querySelectorAll('.mooncake-order-economics-row').length===1,'重复插入工时');
 return economics;
}
function verifyGuide(content,label='最优兑换'){
 const badge=mooncakeDungeonTokenListingBadges.get(content);
 expect(badge?.isConnected&&mooncakeIsVisibleElement(badge),'地牢材料提示未显示');
 expect(badge.textContent.includes(label),'兑换状态不正确');
 const rect=badge.getBoundingClientRect(),bounds=content.getBoundingClientRect();
 expect(rect.left>=bounds.left&&rect.right<=bounds.right,'提示超出挂牌弹窗');
 expect(document.querySelectorAll('[data-mooncake-dungeon-token-listing-badge]').length===1,'重复提示');
 return badge;
}
async function check(name,fn){host.replaceChildren();await pause(100);resetQuotes();try{await fn();passed++;result.textContent+='PASS '+name+'\n';}catch(error){failures.push(name+': '+error.message);result.textContent+='FAIL '+name+': '+error.message+'\n';}}
async function run(){document.getElementById('run').disabled=true;result.textContent='';passed=0;failures.length=0;
 if(typeof hookMarketplaceClick==='function'){
  await check('买卖盘、各等级汇总和新挂牌不触发背景市场刷新，普通刷新仍生效',async()=>{
    host.innerHTML='<div class="MarketplacePanel_marketplacePanel__fixture">'+
      '<div class="MarketplacePanel_newListingButtonsContainer__fixture"><button>新购买挂牌</button></div>'+
      '<div class="MarketplacePanel_orderBooksContainer__fixture"><button>购买</button><button>Sell</button></div>'+
      '<table class="MarketplacePanel_itemSummaryTable__fixture"><tbody><tr><td><button><span class="MarketplacePanel_actionButtonText__fixture">购买</span></button></td></tr></tbody></table>'+
      '<div class="MarketplacePanel_modalContent__fixture"><button>+5</button></div><button id="refresh">刷新</button></div>';
    host.querySelectorAll('button:not(#refresh)').forEach(button=>(button.firstElementChild||button).click());
    await pause(400);
    expect(!refreshes&&!jumps&&!_marketClickGeneration,'误刷新市场或误记等级');
    host.querySelector('#refresh').click();
    expect(refreshes===1&&jumps===1,'正常市场刷新被拦截');
  });
  await check('新弹窗只绑定一次，调价区和工时行没有再次触发全页扫描',async()=>{
    const content=listing();const before=scans;
    host.append(wrap(content));await pause(360);
    const row=verify(content);
    expect(scans===before,'打开弹窗时进行了全页扫描');
    const tooltip=row.querySelector('.mooncake-order-economics-metric')._mooncakeTooltipHtml;
    expect(typeof tooltip==='function'&&tooltip().includes('测试工时明细'),'未按需保留工时明细');
    content.querySelector('[data-mooncake-order-target-hourly]').remove();
    await pause(280);verify(content);
    expect(scans===before,'恢复目标工时时重新扫描了全页');
  });
 }
 if(typeof mooncakeEnsureOrderPriceActions==='function') {
  await check('调价单独排在单价和工时之间，保留原生价格提示',async()=>{
   for(const title of ['购买挂牌','出售挂牌']){
    const content=listing({title}), controls=content.querySelector('[class*="priceInputs"]');
    const feedback=document.createElement('div');
    feedback.className='MarketplacePanel_priceFeedback__fixture';feedback.textContent='\u00a0';
    Object.assign(controls.parentElement.style,{display:'flex',flexDirection:'column'});
    controls.after(feedback);host.replaceChildren(wrap(content));await pause(350);
    const native=controls.querySelector('[class*="priceDisplay"]');
    const prices=[...controls.querySelectorAll('[data-mooncake-price-action]')];
    const wages=content.querySelector('[data-mooncake-order-economics]');
    expect(prices.length===6,'默认快捷按钮缺失');
    expect(prices[0].getBoundingClientRect().top>=native.getBoundingClientRect().bottom&&
     prices[0].getBoundingClientRect().bottom<=wages.getBoundingClientRect().top,'快捷按钮位置错误');
    expect(!feedback.offsetHeight,'价格提示空行仍然占位');
    feedback.textContent='价格超出可交易范围';feedback.classList.add('MarketplacePanel_error__fixture');
    expect(feedback.offsetHeight>0,'价格报错未立即显示');await pause(200);
    expect(feedback.offsetHeight>0,'价格报错被隐藏');
    const wait=feedback.cloneNode();wait.textContent='预计等待 52 小时';controls.parentElement.append(wait);
    expect(wait.getBoundingClientRect().top>=feedback.getBoundingClientRect().bottom&&
     wait.getBoundingClientRect().bottom<=wages.getBoundingClientRect().top,'后加载的预计等待与价格提示分离');
    wait.remove();
    feedback.classList.remove('MarketplacePanel_error__fixture');feedback.textContent='\u00a0';await pause(250);
    expect(!feedback.offsetHeight,'价格恢复后多出空行');
    const editor=document.createElement('input');native.replaceWith(editor);feedback.textContent='价格预览';
    expect(feedback.offsetHeight>0,'编辑时原生价格预览被隐藏');
    editor.replaceWith(native);feedback.textContent='\u00a0';await pause(200);
    content.querySelector('[class*="MarketplacePanel_header"]').textContent='立即出售';await pause(250);
    expect(!feedback.offsetHeight&&controls.querySelectorAll('[data-mooncake-price-action]').length===6,'立即出售未复用快捷按钮');
    content.querySelector('[class*="MarketplacePanel_header"]').textContent='物品详情';await pause(250);
    expect(feedback.offsetHeight>0&&!controls.querySelector('[data-mooncake-price-action]'),'离开交易弹窗没有恢复原生样式');
   }
  });
  await check('挂牌按当前输入调价，切换模式不重复、不提交',async()=>{
   const content=listing({title:'出售挂牌',level:12});host.append(market(content));await pause(350);
   const controls=content.querySelector('[class*="priceInputs"]'),display=controls.querySelector('[class*="priceDisplay"]');
   const input=document.createElement('input');input.value='952M';display.replaceWith(input);
   const quantity=content.querySelector('[class*="quantityInputs"] input');quantity.value='7';
   const state={showPostListing:true,itemHrid:'/items/clock',priceInput:4320000,enhancementLevelInput:12};
   controls.fiber={stateNode:{state,handleSetPriceInput(price){state.priceInput=price;display.textContent=String(price);input.replaceWith(display)}}};
   const actions=()=>controls.querySelectorAll('[data-mooncake-price-action]');
   const click=value=>controls.querySelector('[data-mooncake-price-action="'+value+'"]').click();
   const labels=()=>Array.from(actions(),b=>b.textContent).join(',');
   expect(labels()===defaultPrices,'默认调价按钮顺序错误');click('/2');await pause(350);
   expect(state.priceInput===472000000,'未按输入草稿先减半再对齐档位');
   expect(content.querySelector('[data-mooncake-order-hourly]').textContent==='+225.56M','调价未刷新工时');
   click('*2');click('+5');click('-5');await pause(350);
   expect(state.priceInput===940000000,'连续点击后应回到 944M 的最近档 940M，实得 '+state.priceInput);
   expect(quantity.value==='7'&&!posts,'调价影响了数量或提交');
   content.querySelector('[class*="MarketplacePanel_header"]').textContent='立即出售';await pause(350);
   expect(actions().length===6,'立即出售缺少调价按钮');
   content.querySelector('[class*="MarketplacePanel_header"]').textContent='购买挂牌';await pause(350);
   mooncakeEnsureOrderModalEconomics(content);expect(actions().length===6,'复用弹窗重复添加按钮');
   config.preferences.orderPriceActions='/1.25,-100,-7,+3,+80,*1.5';
   mooncakeScheduleOrderModalScan();await pause(250);
   expect(Array.from(actions(),b=>b.textContent).join(',')==='/1.25,-100,-7,+3,+80,*1.5','新按钮没有刷新');
   state.priceInput=1200;click('+3');await pause(250);expect(state.priceInput===1275,'自定义步长错误');
   state.priceInput=1200;click('*1.5');await pause(250);expect(state.priceInput===1800,'自定义倍率错误');
   for(const sequence of ['*1.5,+3,/2,-5','-5,+3,+3','+3','+1,+2,+3,+4,+5,+6,+7,+8','/2,-10,-5,+5,+2,+4,+5,+10,*2',
       '/999.99,-1000,-777,-50,-7,-3,+3,+7,+50,+777,+1000,*999.99',defaultPrices]){
    config.preferences.orderPriceActions=sequence;
    mooncakeScheduleOrderModalScan();await pause(180);
    expect(labels()===sequence,'调价序列未按输入顺序显示 '+sequence);
    const first=actions()[0];mooncakeEnsureOrderModalEconomics(content);
    expect(actions()[0]===first,'重复扫描重建了调价按钮');
    const native=controls.querySelector('[class*="buttonContainer"] button'),group=first.parentElement;
    const gap=parseFloat(getComputedStyle(group).columnGap);
    const perRow=Math.floor((group.clientWidth+gap)/(native.offsetWidth+gap));
    for(const [i,b] of Array.from(actions()).entries()){
     expect(b.scrollWidth<=b.clientWidth+1 && b.offsetHeight===native.offsetHeight,'标签被截断或高度不一致 '+b.textContent);
     if(b.textContent.length<=3)expect(b.offsetWidth===native.offsetWidth,'短按钮未保持原生宽度 '+b.textContent);
     if(actions().length===8||actions().length===9||sequence===defaultPrices){
      expect((b.offsetTop===first.offsetTop)===(i<perRow),'未按实际空间自然换行 '+sequence);
     }
    }
    if(sequence==='+3'){
     state.priceInput=1200;click('+3');click('+3');await pause(250);
     expect(state.priceInput===1350,'单按钮连续调价错误');
    }
   }
   config.features.orderPriceActions=false;mooncakeScheduleOrderModalScan();await pause(200);
   expect(!controls.hasAttribute('data-mooncake-price-row')&&actions().length===0,'关闭后未恢复原生价格行');
   verify(content);expect(!posts,'自定义调价提交了订单');
   config.features.orderPriceActions=true;mooncakeScheduleOrderModalScan();await pause(200);
   expect(labels()===defaultPrices,'重新启用未恢复默认按钮');
  });
  await check('市场行立即购买与立即出售沿用原生限价，不改数量、不提交',async()=>{
   config.features.orderPriceActions=true;config.preferences.orderPriceActions=defaultPrices;
   for(const title of ['立即购买','立即出售','Buy Now','Sell Now']){
    const sell=title==='立即出售'||title==='Sell Now';
    const content=listing({title,hrid:'material',level:0});
    content.querySelector('[class*="Item_enhancementLevel"]').remove();
    content.querySelector('[class*="inputContainer"]').remove();
    const controls=content.querySelector('[class*="priceInputs"]'),display=controls.querySelector('[class*="priceDisplay"]');
    const quantity=content.querySelector('[class*="quantityInputs"] input');quantity.value='3';
    const start=sell?882000:1020000;
    const state={showPostListing:true,isInstantOrder:true,isSell:sell,isPostNewListing:false,
       itemHrid:'/items/material',enhancementLevelInput:0,priceInput:start};
    display.textContent=start.toLocaleString('en-US');
    const drafts=[];
    controls.fiber={stateNode:{state,handleSetPriceInput(price){
      drafts.push(price);state.priceInput=sell?Math.max(810000,price):Math.min(1200000,price);
      display.textContent=state.priceInput.toLocaleString('en-US');
    }}};
    host.replaceChildren(market(content));await pause(250);
    const actions=controls.querySelectorAll('[data-mooncake-price-action]');
    expect(actions.length===6&&!content.querySelector('[data-mooncake-order-economics]'),title+' 无强化等级时应仅显示调价');
    const click=value=>controls.querySelector('[data-mooncake-price-action="'+value+'"]').click();
    click(sell?'/2':'*2');await pause(160);
    expect(drafts.length===1&&state.priceInput===(sell?810000:1200000),title+' 未使用游戏限价');
    click(sell?'+5':'-5');await pause(160);
    expect(drafts.length===2&&state.priceInput===(sell?825000:1180000),title+' 未从实际限价继续调档 '+state.priceInput);
    state.showPostListing=false;click('+5');await pause(100);
    expect(drafts.length===2&&quantity.value==='3'&&!posts,title+' 误改数量、提交或操作已关闭的订单');
   }
  });
  await check('普通材料和无组件回退',async()=>{
   config.features.orderPriceActions=true;config.preferences.orderPriceActions=defaultPrices;
   const content=listing({hrid:'material',level:0});content.querySelector('[class*="Item_enhancementLevel"]').remove();
   const controls=content.querySelector('[class*="priceInputs"]'),display=controls.querySelector('[class*="priceDisplay"]');
   display.textContent='1,200';display.onclick=()=>{const i=document.createElement('input');i.value=display.textContent;
    i.onblur=()=>{display.textContent=i.value;i.replaceWith(display)};display.replaceWith(i)};
   host.append(wrap(content));await pause(350);
   expect(!mooncakeGetOrderModalEnhancementLevel(content),'快捷按钮被当成强化等级');
   controls.querySelector('[data-mooncake-price-action="+10"]').click();await pause(500);
   expect(display.textContent==='1250'&&!posts,'普通材料调价错误');
   content.querySelector('[class*="MarketplacePanel_header"]').textContent='立即购买';await pause(200);
   controls.querySelector('[data-mooncake-price-action="+10"]').click();await pause(350);
   expect(display.textContent==='1300'&&!posts,'立即购买回退调价错误');
  });
 }
 await check('普通市场购买挂牌',async()=>{const content=listing();host.append(wrap(content));await pause(350);verify(content);expect(content.querySelector('[data-mooncake-order-hourly]').textContent==='+1.16M','价格或物品错误');});
 if(typeof mooncakeGetMarketPricingDependency==='function')await check('强化弹窗仅响应相关行情，未建立依赖时自动补算',async()=>{const content=listing();host.append(wrap(content));await pause(350);verify(content);const entry=mooncakeGetMarketPricingDependency('/items/clock');entry.complete=true;entry.dependencies.add('/items/material');const count=calculations;mooncakeRefreshOrderModalEconomics(mooncakeInvalidateItemPricing('/items/unrelated'));await pause(120);expect(calculations===count,'无关行情重复计算弹窗');mooncakeRefreshOrderModalEconomics(mooncakeInvalidateItemPricing('/items/material'));await pause(180);expect(calculations>count,'相关材料未更新弹窗');mooncakeResetMarketPricingDependencies();const updated=calculations;mooncakeRefreshOrderModalEconomics(new Set(['/items/unrelated']));await pause(180);expect(calculations>updated,'未知依赖被错误跳过');verify(content);});
 await check('原生双层市场与出售挂牌',async()=>{const content=listing({title:'出售挂牌'});host.append(market(content));await pause(350);verify(content,1);});
 await check('外层市场容器不读取或清理内层挂牌',async()=>{const content=listing();const outer=market(content,{generic:true,nativeWrapper:false});host.append(outer);await pause(350);verify(content);expect(!mooncakeFindOrderModalRoots().includes(outer),'错误识别为外层市场');});
 await check('其他弹窗不会遮蔽挂牌内容扫描',async()=>{const unrelated=wrap(document.createElement('h3'));unrelated.firstChild.textContent='物品详情';host.append(unrelated);const content=listing();host.append(market(content,{nativeWrapper:false}));await pause(350);verify(content);});
 await check('市场与挂牌均有通用弹窗外壳时不循环清理',async()=>{const content=listing();host.append(market(content,{generic:true}));await pause(350);const old=verify(content);const count=calculations;await pause(450);expect(verify(content)===old,'工时行被反复删除');expect(calculations===count,'计算/观察器循环');});
 await check('关闭并重新打开挂牌',async()=>{const content=listing();const panel=market(content);host.append(panel);await pause(350);verify(content);const owner=mooncakeFindOrderModalRoots().find(root=>root.contains(content)||root===content);content.parentElement.remove();await pause(180);expect(!mooncakeOrderModalObservers.has(owner),'关闭后观察器未清理');const next=listing({title:'出售挂牌'});panel.append(wrap(next));await pause(350);verify(next,1);});
 await check('同一批次新增和关闭弹窗均正确处理',async()=>{const old=listing();host.append(wrap(old));await pause(350);verify(old);const owner=mooncakeFindOrderModalRoots().find(root=>root.contains(old)||root===old);const next=listing();host.append(wrap(next));old.parentElement.remove();await pause(350);verify(next);expect(!mooncakeOrderModalObservers.has(owner),'同一批次关闭窗口漏清理');});
 await check('复用原窗口后仍观察价格变化',async()=>{const content=listing();const wrapper=wrap(content);host.append(wrapper);await pause(350);verify(content);wrapper.remove();await pause(180);host.append(wrapper);await pause(350);content.querySelector('[class*="MarketplacePanel_priceDisplay"]').firstChild.nodeValue='6,320,000';await pause(350);verify(content);expect(content.querySelector('[data-mooncake-order-hourly]').textContent==='+2.16M','复用窗口的价格更新失效');});
 await check('已有空挂牌内容异步填入表单',async()=>{const outer=wrap(document.createElement('h3'));outer.firstChild.textContent='市场';const content=document.createElement('div');content.className='MarketplacePanel_modalContent__fixture order';outer.append(content);host.append(outer);await pause(180);content.append(...listing().childNodes);await pause(350);verify(content);});
 await check('隐藏旧窗口及后台物品不污染当前窗口',async()=>{const hidden=wrap(listing({hrid:'background',level:15}));hidden.style.display='none';host.append(hidden);const content=listing();host.append(market(content));await pause(350);verify(content);expect(content.querySelector('[data-mooncake-order-hourly]').textContent==='+1.16M','读到了后台物品');expect(!hidden.querySelector('.mooncake-order-economics-row'),'修改了隐藏窗口');});
 await check('立即买卖弹窗仍显示对应工时',async()=>{const buy=listing({title:'立即购买'}),sell=listing({title:'立即出售'});host.append(market(buy),wrap(sell));await pause(350);verify(buy);verify(sell,1);});
 await check('旧版无独立内容容器的挂牌兼容',async()=>{const content=listing();content.className='order';host.append(wrap(content));await pause(350);verify(content);});
 await check('材料不显示强化信息，关闭时清理兑换线',async()=>{const content=listing({hrid:'material',level:0});host.append(market(content));await pause(350);expect(!content.querySelector('.mooncake-order-economics-row'),'给材料显示强化工时');expect(document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'兑换线未创建');content.parentElement.remove();await pause(200);expect(!document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'关闭后残留兑换线');expect(posts===0,'插件触发了发布操作');});
 await check('仓库打开的嵌套市场延迟显示后补上最优兑换',async()=>{
  const content=listing({hrid:'material',level:0}),warehouse=wrap(market(content));warehouse.style.display='none';
  host.append(warehouse);await pause(350);expect(!document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'隐藏窗口出现提示');
  warehouse.style.removeProperty('display');await pause(350);verifyGuide(content);
 });
 await check('材料图标异步更新后重新识别物品',async()=>{
  const content=listing({hrid:'unrelated',level:0});host.append(market(content));await pause(350);
  content.querySelector('use').setAttribute('href','/items.svg#material');await pause(350);verifyGuide(content);
 });
 await check('材料挂牌标题文字晚到时补上提示',async()=>{
  const content=listing({title:'正在打开',hrid:'material',level:0});host.append(market(content));await pause(350);
  content.querySelector('[class*="MarketplacePanel_header"]').firstChild.nodeValue='购买挂牌';await pause(350);verifyGuide(content);
 });
 await check('材料弹窗隐藏、复用和更换物品后正确清理与恢复',async()=>{
  const content=listing({hrid:'material',level:0}),warehouse=wrap(market(content));host.append(warehouse);await pause(350);verifyGuide(content);
  warehouse.hidden=true;await pause(350);expect(!document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'隐藏后残留提示');
  warehouse.hidden=false;await pause(350);verifyGuide(content);
  content.querySelector('use').setAttribute('href','/items.svg#unrelated');await pause(350);expect(!document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'更换普通材料后残留提示');
  content.querySelector('use').setAttribute('href','/items.svg#material');await pause(350);verifyGuide(content);
 });
 await check('兑换数据和报价延迟到达后更新最优状态',async()=>{
  const content=listing({hrid:'material',level:0});shopItems=null;marketQuotes={};host.append(market(content));await pause(350);
  expect(!document.querySelector('[data-mooncake-dungeon-token-listing-badge]'),'缺数据时显示了虚构提示');
  resetQuotes();mooncakeRefreshOrderModalEconomics();await pause(350);const badge=verifyGuide(content);
  marketQuotes['/items/rival'][0].b=5e6;mooncakeRefreshOrderModalEconomics();await pause(350);verifyGuide(content,'兑换线');
  marketQuotes['/items/rival'][0].b=4.5e6;mooncakeRefreshOrderModalEconomics();await pause(350);expect(verifyGuide(content)===badge,'行情更新反复重建提示');
 });
 await check('材料提示不会触发重复扫描或提交挂牌',async()=>{
  const content=listing({hrid:'material',level:0});host.append(market(content));await pause(350);const badge=verifyGuide(content);
  let mutations=0;const observer=new MutationObserver(records=>mutations+=records.length);observer.observe(badge,{childList:true,subtree:true,attributes:true});
  await pause(600);observer.disconnect();expect(mutations===0,'提示自身变化触发更新循环');expect(posts===0,'触发了挂牌提交');
 });
 host.replaceChildren(market(listing({hrid:'material',level:0})));await pause(350);document.getElementById('run').disabled=false;
 result.textContent+='\n'+(failures.length?'FAIL '+failures.length:'PASS ALL '+passed);}
const MOONCAKE_MARKET_INJECTED_SELECTOR='.fixture-injected';
const mooncakeIsQ7MarketNavigationClick=()=>false,mooncakeTouchListingTimeMarket=()=>{};
let jumps=0,refreshes=0,_pendingMarketJumpFollowupTimer=0,_marketClickGeneration=0,scans=0;
const scheduleMooncakeMarketJumpHelpers=()=>jumps++,ensureMooncakeMarketJumpHelpers=()=>jumps++;
const scheduleMooncakeMarketHistoryCard=()=>{},scheduleMarketplaceHourlyWageRefresh=()=>refreshes++;
if(typeof hookMarketplaceClick==='function'){
 const queryRoots=mooncakeQueryDocumentRoots;
 mooncakeQueryDocumentRoots=selector=>{scans++;return queryRoots(selector)};
 hookMarketplaceClick();
}
document.getElementById('run').onclick=run;hookMooncakeOrderModalEconomics();host.append(market(listing()));
})();</script></html>`;
const server=createServer((request,response)=>{response.setHeader('Cache-Control','no-store');response.setHeader('Content-Type','text/html; charset=utf-8');response.end(html);});
server.listen(0,'127.0.0.1',()=>console.log(`Order modal checks: http://127.0.0.1:${server.address().port}/`));
