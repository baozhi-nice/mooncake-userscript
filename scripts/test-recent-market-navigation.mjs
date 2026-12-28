import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import vm from 'node:vm';

const source = await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8');
function block(from, to) {
    const start = source.indexOf(from), end = source.indexOf(to, start + 1);
    assert(start >= 0 && end > start, from);
    return source.slice(start, end);
}

const logic = [
    block('    delete config.preferences.recentMarketPinMode;', '    function mooncakeParseOrderPriceSequence('),
    block('    const MOONCAKE_RECENT_MARKET_NAV_ID =', '    const MOONCAKE_MOBILE_BAR_ID ='),
    block('    function mooncakeNormalizeItemIdToHrid(', '    function mooncakeHridFromUseNode('),
    block('    function mooncakeNormalizeEnhanceItemHrid(', '    function mooncakeEnhanceHridsMatch('),
    block('    let mooncakeRecentMarketItemsFallback =', '    function mooncakeGetRecentMarketItemLabel(')
].join('\n');

const historyKey = 'Mooncake_recentMarketNavigation_v1';
const sword = {itemHrid: '/items/sword', level: 12};
const axe = {itemHrid: '/items/axe', level: 4};
const tea = {itemHrid: '/items/tea', level: 0};
const milk = {itemHrid: '/items/milk', level: 0};
const stored = new Map([[historyKey, JSON.stringify([sword, axe, tea])]]);
function load(preferences = {recentMarketNavigationLimit: 3}) {
    const context = vm.createContext({
        config: {preferences},
        localStorage: {getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value)},
        scheduleMooncakeMarketJumpHelpers() {},
        mooncakeRefreshEnhancementSettingsPanel() {},
        saveConfig() { stored.set('preferences', JSON.stringify(preferences)); }
    });
    vm.runInContext(logic, context);
    return context;
}
let page = load();
const items = () => JSON.parse(JSON.stringify(page.mooncakeRecentMarketNavigationItems()));
const visit = item => page.mooncakeRememberRecentMarketItem(item.itemHrid, item.level);
const pin = item => page.mooncakeToggleRecentMarketPin(item);
assert.deepEqual(items(), [sword, axe, tea], 'old history works without pin settings');
pin(axe);
assert.deepEqual(items(), [axe, sword, tea], 'pinning is available immediately');
page = load({...JSON.parse(stored.get('preferences')), recentMarketPinMode: false});
assert(!Object.hasOwn(page.config.preferences, 'recentMarketPinMode'), 'the obsolete switch is removed on load');
assert.deepEqual(items(), [axe, sword, tea], 'retired false mode cannot hide saved pins');
pin(axe);
assert.deepEqual(items(), [sword, axe, tea], 'users with an old mode can unpin');
pin(axe);
assert.deepEqual(items(), [axe, sword, tea], 'users with an old mode can pin again');
visit(milk);
assert.deepEqual(items(), [axe, milk, sword]);
const higher = {...axe, level: 8};
visit(higher);
assert.deepEqual(items(), [axe, higher, milk], 'another level never overwrites a pinned level');
pin(higher);
visit(tea);
assert.deepEqual(items(), [axe, higher, tea]);
pin(tea);
visit(milk);
pin(milk);
assert.deepEqual(items(), [axe, higher, tea], 'full bar resists automatic and stale insertions');
assert.equal(page.mooncakeSetRecentMarketNavigationLimit('0'), false);
assert.equal(page.mooncakeSetRecentMarketNavigationLimit('21'), false);
assert.equal(page.mooncakeSetRecentMarketNavigationLimit('1'), true);
assert.deepEqual(items(), [axe]);
page = load(JSON.parse(stored.get('preferences')));
page.mooncakeSetRecentMarketNavigationLimit('3');
assert.deepEqual(items(), [axe, higher, tea], 'hidden pins survive reload and resizing');
pin(higher);
assert.deepEqual(items(), [axe, tea, milk]);
visit(sword);
assert.deepEqual(items(), [axe, tea, sword]);
stored.delete(historyKey);
page = load(JSON.parse(stored.get('preferences')));
assert.deepEqual(items(), [axe, tea], 'imported pins are visible without local history');
pin(axe);
pin(tea);
assert.deepEqual(items(), []);
console.log('PASS: always available market pins, legacy preferences, level selection, limit changes, reload, empty history.');

if (process.argv.includes('--serve')) {
    const ui = [
        source.match(/^    const MOONCAKE_RECENT_MARKET_ENHANCEMENT_MARKER_ATTR = .+;$/m)[0],
        block('    function mooncakeStyleJumpButton(', '    function mooncakeCreateMarketStockNavigationControls('),
        block('    let mooncakeItemsSpriteBase =', '    let mooncakeRecentMarketItemsFallback ='),
        block('    function mooncakeGetRecentMarketItemLabel(', '    function mooncakeGetMiscSpriteBase('),
        block('    function mooncakeCreateSettingsRow(', '    function mooncakeCreateEnhancementSettingsToggle('),
        block('    function mooncakeCreateEnhancementSettingsTextInputRow(', '    function mooncakeCreateEnhancementSettingsHourlyInputRow('),
        block('    function mooncakeBindSettingsInput(', '    function mooncakeCreateSettingsHourlyInput('),
        block('    function mooncakeCreateRecentMarketSettingsRow(', '    function mooncakeCreateOrderPriceSettings(')
    ].join('\n');
    const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>最近访问测试</title>
<style>
body{background:#131419;color:#eff3ff;margin:12px;font:14px system-ui}
main{width:680px;max-width:100%;margin:auto}
button,input{border-radius:4px;background:#414d88;color:white;border:1px solid #7281bd;padding:7px;cursor:pointer}
[data-mooncake-enhancement-settings-row],[data-mooncake-enhancement-settings-row-control]{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0}
small{display:block;color:#bbcae8}section{margin:12px 0}output{display:block;margin:8px 0}
</style>
<main>
<svg width="0" height="0">${['sword','axe','tea','milk'].map((id,i) =>
    '<symbol id="'+id+'" viewBox="0 0 24 24"><text x="3" y="20" font-size="18">'+['🗡️','🪓','🍵','🥛'][i]+'</text></symbol>').join('')}</svg>
<div id="settings"></div>
<div class="MarketplacePanel_marketplacePanel__fixture">
    <div class="MarketplacePanel_itemFilterContainer__fixture"><input class="Input_inputContainer__fixture" placeholder="市场搜索"></div>
</div>
<section id="visits"></section>
<button id="check">运行固定检查</button>
<output id="status"></output>
</main>
<script>
const isZH = true, config = {preferences:JSON.parse(localStorage.getItem('preferences') || '{"recentMarketNavigationLimit":3}')};
const saveConfig = () => localStorage.setItem('preferences',JSON.stringify(config.preferences));
const mooncakeIsMarketplaceModalDescendant = () => false, mooncakeIsPhoneMarketUi = () => false;
const mooncakeIsVisibleElement = element => !!element?.getClientRects().length;
const mooncakeApplyEnhancementLevelStyleNode = () => {}, mooncakeRefreshEnhancementSettingsPanel = () => {};
const getItemName = hrid => ({sword:'剑',axe:'斧',tea:'茶',milk:'牛奶'})[hrid.split('/').pop()];
const output = document.querySelector('#status');
let target = null, jumps = 0;
function scheduleMooncakeMarketJumpHelpers() { mooncakeEnsureRecentMarketNavigation(null,target?.itemHrid,target?.level); }
function visit(item) { target = item; scheduleMooncakeMarketJumpHelpers(); }
function mooncakeOpenMarketplaceForHrid(itemHrid, level) {
    jumps++;
    visit({itemHrid,level});
    output.value = '跳转到 ' + mooncakeGetRecentMarketItemLabel(target);
    return true;
}
${logic}
${ui}
const [sword,axe,tea,milk,higher] = ${JSON.stringify([sword,axe,tea,milk,higher])};
function reset() {
    Object.assign(config.preferences,{recentMarketPins:[],recentMarketNavigationLimit:3});
    saveConfig();
    mooncakeSaveRecentMarketItems([sword,axe,tea]);
    target=null; mooncakeRemoveRecentMarketNavigation();
    render();
}
function render() {
    document.querySelector('#settings').replaceChildren(mooncakeCreateRecentMarketSettingsRow());
    scheduleMooncakeMarketJumpHelpers();
}
for (const item of [sword,axe,tea,milk,higher]) {
    const button = document.createElement('button');
    button.textContent = mooncakeGetRecentMarketItemLabel(item);
    button.onclick = () => visit(item);
    document.querySelector('#visits').append(button);
}
if (!localStorage.getItem('preferences')) reset(); else render();
document.querySelector('#check').onclick = async () => {
    const expect = (ok, message) => { if (!ok) throw Error(message); };
    const pins = () => [...document.querySelectorAll('[data-mooncake-pin-pair] button[aria-pressed]')];
    const open = () => [...document.querySelectorAll('[data-mooncake-pin-pair] button:not([aria-pressed])')];
    const changeLimit = value => {
        const input = document.querySelector('#settings input[type=number]');
        input.value = value;
        input.dispatchEvent(new Event('change'));
    };
    const center = button => {
        const r = button.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        expect(r.width>0 && r.height>0 && button.contains(hit), '按钮中心被遮挡');
        return hit;
    };
    try {
        reset(); jumps=0;
        expect(!document.querySelector('#settings select'),'不应再出现固定模式选择');
        expect(pins().length===3 && open().length===3,'默认每个图标都应有独立图钉');
        center(open()[0]); center(pins()[0]);
        const icon = open()[0].getBoundingClientRect(), pin = pins()[0].getBoundingClientRect();
        expect(pin.left > icon.left + icon.width/2 && pin.top <= icon.top + 1,'图钉应靠右上角，避开物品中心');
        pins()[1].click();
        expect(!jumps && pins()[0].title==='取消固定 斧 +4','点图钉不能触发跳转');
        visit(milk); visit(higher); pins()[1].click(); visit(tea);
        expect(pins().map(p=>p.title).join('|')==='取消固定 斧 +4|取消固定 斧 +8|固定 茶','固定项和动态项错误');
        center(open()[0]).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
        await Promise.resolve();
        expect(jumps===1 && target.level===4 && target.itemHrid===axe.itemHrid &&
            config.preferences.recentMarketPins.length===2,'图标应跳转到指定等级且不改变固定状态');
        changeLimit(1);
        expect(pins().length===1 && pins()[0].title==='取消固定 斧 +4','调小数量未保留首个固定项');
        config.preferences=JSON.parse(localStorage.getItem('preferences'));
        mooncakeRemoveRecentMarketNavigation(); render();
        changeLimit(3);
        expect(pins()[1].title==='取消固定 斧 +8','刷新后调回数量应恢复隐藏的固定项');
        center(pins()[0]).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
        expect(jumps===1 && config.preferences.recentMarketPins.length===1 && pins()[0].title==='取消固定 斧 +8',
            '取消固定不应触发跳转或影响其他固定项');
        expect(pins()[0].getAttribute('aria-pressed')==='true','保留项的固定标记错误');
        expect(document.body.scrollWidth <= document.body.clientWidth,'页面横向溢出');
        output.value='通过。可刷新检查固定项是否保留。';
    } catch(error) { output.value='失败：'+error.message; }
};
</script></html>`;
    const server = createServer((request, response) => {
        response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
        response.end(html);
    });
    server.listen(0, '127.0.0.1', () => console.log('Recent market fixture: http://127.0.0.1:' + server.address().port));
}
