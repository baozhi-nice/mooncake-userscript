// Local manual fixture. Run node scripts/test-loot-panel.mjs and open the printed URL.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { Script } from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { source, functions } = await readEnhancementSource();
function section(first, after) {
    const start = source.indexOf(first), end = source.indexOf(after, start);
    assert(start >= 0 && end > start, first);
    return source.slice(start, end);
}

// Load the actual UI, event handlers and parsers, including their closure state.
const production = [
    section('const i18n =', 'const CONFIG_KEY ='),
    section('const LOOT_LOG_PANEL_SELECTOR =', 'const ALCHEMY_PRICE_MODES ='),
    section('function getGlobalPreferenceLevels(', 'function getMaterialEquipmentJumpLevel('),
    section('const selectedEnhancements =', '// Hook WebSocket'),
    section('const mooncakeLootSource =', 'let mooncakeLootItemMenu ='),
    section('function renderGlobalSettingsPanel(', 'let _lootObserver ='),
    section('const MOONCAKE_MARKET_BIN_GAP_UNIT_TIERS =', 'function mooncakeSnapMarketPrice('),
    ...[
        'getLootLogContainer', 'setupRefreshButtonHook', 'findLootLogNativeToolbar', 'setupLootLogStickyToolbars',
        'mooncakeHandleCharacterWebSocketMessage', 'mooncakeNormalizeEnhancementLootItemName',
        'analyzeEnhancementResult', 'applyPreferredTarget', 'parsePreferenceLevels', 'mooncakeEscapeHtml',
        'mooncakeGetMarketNetSaleUnitPrice', 'mooncakeGetMarketSellTaxRate', 'mooncakeGetPositivePrice',
        'mooncakeIsTraineeCharm', 'mooncakeGetMarketPriceObject', 'mooncakeGetMarketAskPrice',
        'getExpectedTotalCostToLevel', 'mooncakeResolveEnhancementStartItemPrice', 'mooncakeProtectionConsumption',
        'mooncakeGetHourlyWageDisplayParts', 'mooncakeFormatHourlyWageWithStyle', 'formatNumberWithStyle'
    ].map(name => { assert(functions.has(name), name); return functions.get(name); })
].join('\n');

const script = `
'use strict';
const isZH = true, mooncakeCharacterId = '900', MOONCAKE_MARKET_SELL_TAX_RATE = .04;
const ALCHEMY_PRICE_MODES = ['ask_bid','bid_ask','ask_ask','bid_bid'];
const config = {preferences:{preferenceLevels:'',superEnhanceMinLevel:5,alchemyPriceMode:'ask_bid'}};
const item='/items/knights_aegis', metal='/items/knights_ingot', mirror='/items/mirror_of_protection';
const names = {[item]:'骑士盾', [metal]:'骑士之锭', [mirror]:'保护之镜'};
const market = {marketData:{
    [item]:{0:{a:100},10:{a:300},11:{a:400},12:{a:500}}, [metal]:{0:{a:7}}, [mirror]:{0:{a:2}}
}};
const getItemName = id=>names[id], getItemHrid = name=>Object.keys(names).find(k=>names[k]===name);
const getMarketData = ()=>market, getPlayerEnhanceParams = ()=>({conservation:10});
const mooncakeResolveGenericBaseItemPrice = ()=>({price:100});
const findBestProtectLevel = (id,level)=>({totalCost:100+10*level,perActionCost:1,
    minProtectCost:2,protectionItemHrid:mirror,protectAt:6});
const Enhancelate = (id,target,p)=>({actions:100,protectCount:p>=target?0:10});
const mooncakeEnsureEnhancementRoutePrewarm = ()=>({ready:true}), mooncakeWaitForEnhancementRoutePrewarm = async()=>true;
const mooncakeDeferVisibleRefresh = ()=>false, mooncakeTrackMarketPriceRead = ()=>{}, saveConfig = ()=>{};
const mooncakeLootLedgerFor = record=> record.characterActionId===1 && document.querySelector('#saved').checked
    ? {complete:true,covered:3,triggered:1,consumed:0,saved:1,endLevel:10,protectAt:6,targetLevel:10} : null;

${production}

const hash=(id,level)=>[mooncakeCharacterId,'/item_locations/inventory',id,level].join('::');
const records=[metal,mirror,null].map((protection,index)=>{
    const at=Date.UTC(2026,0,1,10-index);
    return {characterActionId:index+1, actionHrid:'/actions/enhancing/enhance',
        primaryItemHash:hash(item,9),secondaryItemHash:protection?hash(protection,0):'',
        startTime:new Date(at).toISOString(),endTime:new Date(at+(protection?1800000:0)).toISOString(),
        actionCount:protection?3:1,drops:protection?{[item+'::8']:1,[item+'::9']:1,[item+'::10']:1}:{[item+'::10']:1}};
});
const list=getLootLogContainer();
for(const row of records){
    const el=document.createElement('article');
    el.className=LOOT_LOG_ITEM_SELECTOR.slice(1);
    el.innerHTML='<div><span>强化 - 骑士盾 +9 ('+row.actionCount+')</span></div>'+
        '<div>开始时间: '+new Date(row.startTime).toLocaleString()+'</div>'+
        (row.actionCount===3?'<div>持续时间: 30m</div>':'<div>无时长样本</div>')+
        '<div class="LootLogPanel_itemDrops__2h0ov">'+Object.keys(row.drops).map(k=>
            '<div class="Item_itemContainer__x7kH1"><div class="Item_item__test">'+
            '<svg width="20" height="22"><use href="#knights_aegis"/></svg>'+
            '<span class="Item_count__1HVvv">1</span><div class="Item_enhancementLevel__19g-e">+'+k.split('::')[1]+'</div></div></div>'
        ).join('')+'</div>';
    list.append(el);
}
mooncakeHandleCharacterWebSocketMessage({type:'loot_log_updated',lootLog:records.slice().reverse()});
processLootLogs();
for(const row of list.querySelectorAll(LOOT_LOG_ITEM_SELECTOR)){
    if(!parseEnhancementLoot(row)?.rawRecord || !row.querySelector('.enhancement-add-to-merge'))
        throw Error('原始记录未匹配或单行未渲染');
}
document.querySelector('#controls').onchange=()=>{
    market.marketData[metal][0].a=document.querySelector('#missing').checked?0:7;
    processLootLogs({force:true});
};
document.querySelector('#status').textContent='已匹配 3 条模拟记录';
`;

new Script(script);
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>掉落记录离线测试</title>
<style>
body{font:14px/1.55 system-ui,sans-serif;background:#171922;color:#e1e5f0;max-width:980px;margin:auto;padding:16px}
h1{font-size:19px}button,select{background:#333746;color:inherit;border:1px solid #616677;border-radius:4px;cursor:pointer}
article{margin-top:10px;padding:8px;border-radius:6px;background:#292c3b}
#controls,label{display:flex;flex-wrap:wrap;gap:6px 12px}#controls{margin-bottom:12px}#status{color:#92e8b8}
[class*=LootLogPanel_itemDrops],[class*=Item_item__]{display:flex;align-items:center;gap:6px}
[class*=Item_item__]{background:#414761;border-radius:4px;padding:4px 6px}
</style>
<body><svg width="0" height="0" style="position:absolute"><path id="knights_aegis" fill="#b8daf5" d="M1 4L10 1 19 4V12L10 21 1 12Z"/></svg>
<h1>掉落与经验记录 · 离线测试</h1>
<div id="controls"><output id="status">等待渲染</output><label><input type="checkbox" id="saved">首条确认节用一次</label>
<label><input type="checkbox" id="missing">骑士之锭缺价</label></div>
<section class="LootLogPanel_lootLogPanel__2013X">
<div><button class="Button_button__1Fe9z">刷新</button> <button onclick="location.reload()">重置测试</button></div>
<div class="LootLogPanel_actionLoots__3oTid"></div></section>
<script>window.addEventListener('error',e=>document.querySelector('#status').textContent=e.message)</script>
<script>${script}</script></body></html>`;

createServer((req,res)=>{
    if(req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self'"});
    res.end(html);
}).listen(0,'127.0.0.1',function(){console.log('Loot panel: http://127.0.0.1:'+this.address().port+'/');});
