import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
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

const normalizePrice = extractFunction('mooncakeNormalizeMarketPersonalTradePrice');
const normalizeEntry = extractFunction('mooncakeNormalizeMarketPersonalTradeHistoryEntry');
const normalizeRecord = extractFunction('mooncakeNormalizeMarketPersonalTradeRecord');
const applyRecord = extractFunction('mooncakeApplyMarketPersonalTradeRecord');
const pruneHistory = extractFunction('mooncakePruneMarketPersonalTradeHistory');
const sandbox = {
    MOONCAKE_MARKET_PERSONAL_TRADE_HISTORY_MAX_ENTRIES: 500,
    Date: { now: () => 9_999 },
    Number,
    Math,
    Object
};

vm.runInNewContext(`
    ${normalizePrice}
    ${normalizeEntry}
    ${normalizeRecord}
    ${applyRecord}
    ${pruneHistory}
    globalThis.testApi = {
        normalizeRecord: mooncakeNormalizeMarketPersonalTradeRecord,
        applyRecord: mooncakeApplyMarketPersonalTradeRecord,
        pruneHistory: mooncakePruneMarketPersonalTradeHistory
    };
`, sandbox);

const sale = sandbox.testApi.normalizeRecord({
    itemHrid: '/items/test_sword',
    enhancementLevel: 12,
    price: 123_456_789.9,
    filledQuantity: 1,
    isSell: true
}, 1_000);
assert.deepEqual(JSON.parse(JSON.stringify(sale)), {
    key: '/items/test_sword:12',
    side: 'sell',
    price: 123_456_789,
    timestamp: 1_000
}, 'a filled sale must retain its item, enhancement level, and settled price');

const purchase = sandbox.testApi.normalizeRecord({
    itemHrid: '/items/test_sword',
    enhancementLevel: 12,
    price: 120_000_000,
    filledQuantity: 2,
    isSell: false
}, 2_000);
assert.equal(purchase.side, 'buy', 'a filled buy must be identified separately from a sale');
assert.equal(
    sandbox.testApi.normalizeRecord({ itemHrid: '/items/test_sword', price: 1, filledQuantity: 0, isSell: true }, 3_000),
    null,
    'unfilled or cancelled listings must not become trade history'
);

const history = {};
sandbox.testApi.applyRecord(history, sale);
sandbox.testApi.applyRecord(history, purchase);
assert.deepEqual(JSON.parse(JSON.stringify(history['/items/test_sword:12'])), {
    sell: 123_456_789,
    sellAt: 1_000,
    buy: 120_000_000,
    buyAt: 2_000,
    updatedAt: 2_000
}, 'latest buy and sell prices must coexist for the same market item');

const oversizedHistory = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [
    `/items/item_${index}:0`,
    { buy: index + 1, buyAt: index, updatedAt: index }
]));
const pruned = sandbox.testApi.pruneHistory(oversizedHistory);
assert.equal(Object.keys(pruned).length, 500, 'persistent trade history must remain bounded');
assert.ok(!('/items/item_0:0' in pruned), 'the oldest history entry must be discarded first');

assert.match(
    source,
    /mooncakeRecordMarketPersonalTradeHistory\(obj\.marketListings, obj\.endMarketListings\)/,
    'both active and completed listing collections must feed personal trade history'
);
assert.match(
    source,
    /MOONCAKE_MOOKET_OVERLAY_ID = 'mooket_safe_overlay'/,
    'MoonCake must identify mooket before rendering duplicate trade history'
);
assert.match(
    source,
    /'market-personal-trade-history'/,
    'Settings Center must expose a personal trade history toggle'
);
assert.match(
    source,
    /isZH \? '最近成交价' : 'Recent trade prices'/,
    'the Settings Center trade history toggle must use the concise recent-price label'
);
assert.doesNotMatch(
    source,
    /我的最近：/,
    'the market trade price display must not prepend an unnecessary personal-history label'
);

console.log('Market personal trade history checks passed.');

if (!process.argv.includes('--serve')) process.exit(0);

// Render the actual badge code in a local market header. The game removes
// marketMetadata entirely when this item's price band is unavailable.
const start = source.indexOf('function mooncakeRemoveMarketPersonalTradeHistoryDisplay(');
const end = source.indexOf('function mooncakeScheduleMarketPersonalTradeHistoryDisplay(', start);
assert.ok(start >= 0 && end > start, 'Missing personal trade history display functions');
const html = String.raw`<!doctype html><html lang="zh-CN">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>市场最近成交价检查</title>
<style>
body{background:#141725;color:#dae2ff;font:14px system-ui;margin:12px}
button{padding:6px 12px;border:0;background:#4357af;color:white;border-radius:4px;cursor:pointer}
#result{white-space:pre-wrap}
#info{display:grid;grid-template-columns:1fr auto 1fr;grid-template-rows:auto auto;align-items:end;
    background:#1d253a;padding:28px 0 50px;margin:12px 0}
#item{position:relative;grid-column:2;grid-row:2;width:fit-content;margin:2px auto -30px;
    background:#313c62;border-radius:6px;padding:10px}
#metadata{grid-column:1/-1;grid-row:1;display:flex;justify-content:center;white-space:nowrap;font-size:13px}
#MooncakeMarketHistoryCard{position:absolute;left:calc(100% + 120px);top:-20px;
    background:#2c375c;border-radius:6px;padding:8px;width:160px}
@media(max-width:760px){#MooncakeMarketHistoryCard{display:none}#metadata{font-size:11px}}
</style>
<button id="run">重新检查</button> <button id="toggle">切换可交易区间</button>
<div class="MarketplacePanel_marketplacePanel__fixture">
  <div class="MarketplacePanel_infoContainer__fixture" id="info">
    <div class="MarketplacePanel_currentItem__fixture" id="item">
      <span id="name"></span><div id="MooncakeMarketHistoryCard">交易卡片</div>
    </div>
  </div>
</div>
<pre id="result" role="status"></pre>
<script>(()=>{
const isZH = true;
const MOONCAKE_MARKET_PERSONAL_TRADE_HISTORY_ATTR = 'data-mooncake-market-personal-trade-history';
const MOONCAKE_MARKET_PERSONAL_TRADE_HISTORY_ENABLED_KEY = 'enabled';
const MOONCAKE_MOOKET_CONFIG_KEY = 'mooket_config', MOONCAKE_MOOKET_OVERLAY_ID = 'mooket_safe_overlay';
const settings = new Map(), localStorage = { getItem: key => settings.get(key) ?? null };
const mooncakeEnsureMarketPersonalTradeHistoryLoaded = () => ({
    '/items/test_sword:0': {buy: 20e6},
    '/items/test_sword:12': {sell: 980e6, buy: 910e6},
    '/items/ore:0': {sell: 1500}
});
${normalizePrice}
${normalizeEntry}
${extractFunction('mooncakeIsMarketPersonalTradeHistoryEnabled')}
${extractFunction('mooncakeIsMooketMarketPersonalTradeHistoryEnabled')}
${extractFunction('mooncakeFormatMarketHistoryPrice')}
${source.slice(start, end)}

const get = id => document.getElementById(id);
const info = get('info'), item = get('item'), result = get('result');
const metadata = document.createElement('div');
metadata.id = 'metadata';
metadata.className = 'MarketplacePanel_marketMetadata__fixture';
metadata.innerHTML = '<div class="MarketplacePanel_tradableRange__fixture"><span class="MarketplacePanel_metadataLabel__fixture">可交易区间：</span>850M – 1B</div>';
const rangeLabel = metadata.querySelector('span');
const rangeText = rangeLabel.firstChild;
const mooket = document.createElement('div');
mooket.id = MOONCAKE_MOOKET_OVERLAY_ID;
const both = '卖 980M / 买 910M';

function check(ok, message) { if (!ok) throw Error(message); }
function verify(expected, hrid = '/items/test_sword', level = 12) {
    get('name').textContent = hrid.split('/').pop() + ' +' + level;
    const nativeText = rangeText.data;
    // A second refresh with the same game nodes must not duplicate the badge.
    for (let i = 0; i < 2; i++) mooncakeEnsureMarketPersonalTradeHistoryDisplay(item, hrid, level);
    const badges = document.querySelectorAll('[data-mooncake-market-personal-trade-history="1"]');
    check(badges.length === (expected ? 1 : 0), '最近成交价缺失、重复或未清理');
    check(rangeText.parentNode === rangeLabel && rangeText.data === nativeText, '原生区间被改写');
    check(get('MooncakeMarketHistoryCard').parentNode === item, '交易卡片被移动');
    if (!expected) return;
    const badge = badges[0];
    check(badge.textContent === expected, '成交价不符 ' + badge.textContent);
    if (metadata.isConnected) {
        const anchor = rangeLabel.className ? rangeLabel : rangeText;
        check(badge.nextSibling === anchor && !badge.hasAttribute('data-mooncake-trade-standalone'), '有区间时未恢复原位置');
    } else {
        check(badge.parentNode === info && badge.dataset.mooncakeTradeStandalone === '1', '无区间时未使用独立行');
    }
    const box = badge.getBoundingClientRect(), bounds = info.getBoundingClientRect();
    check(box.width && box.height && box.left >= bounds.left - 1 && box.right <= bounds.right + 1, '成交价不可见或超出容器');
    check(box.bottom <= item.getBoundingClientRect().top + 1, '遮挡物品图标');
    const card = get('MooncakeMarketHistoryCard').getBoundingClientRect();
    check(!card.width || box.right <= card.left, '遮挡交易卡片');
}
function run() {
    result.textContent = '';
    settings.clear();
    mooket.remove();
    metadata.remove();
    try {
        verify(both);
        info.append(metadata); verify(both);
        metadata.remove(); verify(both);
        info.append(metadata); verify(both);
        result.textContent += 'PASS 无区间、开启、关闭和再次开启\n';
        rangeText.data = '取引範囲：'; verify(both);
        rangeLabel.className = '';
        rangeText.data = 'Tradable range: '; verify(both);
        rangeText.data = '可交易区间：'; verify(both);
        rangeLabel.className = 'MarketplacePanel_metadataLabel__fixture';
        result.textContent += 'PASS 原生标签和旧版中英文区间\n';
        verify('买 20M', '/items/test_sword', 0);
        metadata.remove();
        verify('卖 1500', '/items/ore', 0);
        verify('', '/items/unknown', 0);
        verify(both);
        result.textContent += 'PASS 强化等级、单边成交、切换物品和无记录\n';
        document.body.append(mooket); verify('');
        settings.set('mooket_config', '{"showTradeHistory":false}'); verify(both);
        mooket.remove();
        settings.set('enabled', '0'); verify('');
        settings.clear(); verify(both);
        result.textContent += 'PASS Mooket 互斥和功能开关\nPASS ALL';
    } catch (error) {
        result.textContent += 'FAIL ' + error.message;
        throw error;
    }
}
get('run').onclick = run;
get('toggle').onclick = () => {
    if (metadata.isConnected) metadata.remove(); else info.append(metadata);
    verify(both);
};
run();
})();</script></html>`;
const server = createServer((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(html);
});
server.listen(0, '127.0.0.1', () => console.log(`Personal trade history checks: http://127.0.0.1:${server.address().port}/`));
