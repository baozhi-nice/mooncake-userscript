import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { characterFixture } from './lib/character-state-harness.mjs';

// Self-contained offline fixture. No game connections or real character data.
function installFixture() {
    window.failures = [];
    addEventListener('error', e => failures.push(e.message));
    addEventListener('unhandledrejection', e => failures.push(String(e.reason)));
    window.WebSocket = class extends EventTarget { send() {} };
    window.LZString = {decompressFromUTF16: x => x};
    localStorage.setItem('initClientData', JSON.stringify({itemDetailMap:{}, actionDetailMap:{}, shopItemDetailMap:{}}));
    localStorage.setItem('MWITools_marketAPI_json', JSON.stringify({marketData: {'/items/milk': {0:{a:10,b:9}}}}));
    localStorage.setItem('i18nextLng','zh');
}

async function exercise(initial) {
    const output = document.getElementById('result');
    const wait = ms => new Promise(done => setTimeout(done,ms));
    const socket = new WebSocket();
    socket.addEventListener('message', e => JSON.parse(e.data));
    const send = obj => socket.dispatchEvent(new MessageEvent('message', { data:JSON.stringify(obj) }));
    const create = (cls, html='') => {
        const el = document.createElement('div');
        el.className = cls;
        el.innerHTML = html;
        return el;
    };
    const header = create('Header_loot');
    const panel = create('LootLogPanel_lootLogPanel__2013X');
    const list = create('LootLogPanel_actionLoots__3oTid');
    const row = i => create('LootLogPanel_actionLoot__32gl_',
        '<div><span>Milking ('+i+')</span></div><div>Start time: '+i+'</div><div class="LootLogPanel_itemDrops"><div class="Item_itemContainer"><span class="Item_count">12</span></div></div>');
    const history = Array.from({length:400},(_,i)=>row(i));
    list.append(...history);
    panel.append(list);
    document.body.append(header,panel);
    const actions = ['milking/cow','foraging/egg','woodcutting/tree','cheesesmithing/cheese',
        'crafting/lumber','tailoring/radiant_hat','cooking/donut','brewing/milking_tea',
        'alchemy/coinify','enhancing/enhance','combat/fly','labyrinth/explore'];
    initial.characterActions = [];
    window.mwi = {game:{state: initial}};
    send(initial);
    await wait(5100);
    const seen = new Set(history);
    let oldRows = 0, extraRows = 0, fullScans = 0;
    const visited = new Set();
    const nativeQuery = Element.prototype.querySelector;
    const nativeAll = Document.prototype.querySelectorAll;
    Element.prototype.querySelector = function(selector) {
        if (selector === 'div > span:not(.loot-log-index)') {
            if (seen.has(this)) oldRows++;
            else { extraRows++; visited.add(this); }
        }
        return nativeQuery.call(this, selector);
    };
    Document.prototype.querySelectorAll = function(selector) {
        if(selector === 'span, div, label') fullScans++;
        return nativeAll.call(this,selector);
    };
    const tag = create('Header_recentLoot','<div class="Item_itemContainer"><span>1</span></div>');
    try {
        for (const [i, path] of actions.entries()) {
            const skill = path.split('/')[0];
            const action = {id:i+1,ordinal:0,actionHrid:'/actions/'+path,isDone:false};
            if (skill === 'enhancing') action.primaryItemHash = 'one::/item_locations/inventory::/items/test_hat::3';
            const changed = initial.characterActions.map(a => ({...a,isDone:true}));
            initial.characterActions = [action];
            send({type:'actions_updated', endCharacterActions:[...changed,action]});
            const drop = {itemHrid:'/items/test_'+i, itemLocationHrid:'/item_locations/inventory',
                enhancementLevel:skill==='enhancing'?4:0, count:i+1};
            initial.characterItems.push(drop);
            if (skill === 'combat' || skill === 'labyrinth') send({type:'battle_updated',pMap:{},mMap:{}});
            if (skill === 'labyrinth') send({type:'labyrinth_updated',labyrinth:{currentFloor:2}});
            send({type:'action_completed', endCharacterAction:action,
                endCharacterItems:[drop], endCharacterSkills:[{skillHrid:'/skills/'+skill,level:50,experience:i+1}]});
            header.replaceChildren(tag.cloneNode(true));
            const latest = row(400+i);
            latest.querySelector('span').textContent = skill+' ('+(400+i)+')';
            list.append(latest);
            await wait(265);
        }
        const untouched = oldRows;
        const newReads = extraRows;
        const visitedCount = visited.size;
        const last = list.lastElementChild;
        visited.clear();
        last.querySelector('span').textContent = 'Crafting (909)';
        await wait(350);
        const reused = visited.has(last);
        visited.clear();
        const replacement = create('LootLogPanel_actionLoots__3oTid');
        replacement.append(row(500),row(501));
        list.replaceWith(replacement);
        await wait(350);
        const remount = visited.size === 2;
        const summary = {untouched,visitedCount,newReads,fullScans,reused,remount,failures:failures.slice(0,3)};
        const passed = visitedCount === actions.length && !oldRows && !fullScans && reused && remount && !failures.length;
        output.textContent=(passed ? 'PASS ALL ' : 'FAIL ') + JSON.stringify(summary);
    } finally {
        Element.prototype.querySelector = nativeQuery;
        Document.prototype.querySelectorAll = nativeAll;
    }
}

const file = process.argv.find(arg=>arg.startsWith('--file='))?.slice(7);
const script = await readFile(file || new URL('../dist/mooncake.user.js',import.meta.url));
assert(script.length);
const html = '<!doctype html><meta charset="utf-8"><script>('+installFixture+')()</script><script src="/fixture.js"></script>'+
    '<body><button id="run">Run</button><pre id="result"></pre><script>document.getElementById("run").onclick=()=>('+exercise+')('+JSON.stringify(characterFixture())+')</script></body></html>';
const server = createServer((req,res)=>{
    if (req.url === '/fixture.js') return res.writeHead(200,{'Content-Type':'application/javascript;charset=utf-8'}).end(script);
    if (req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8',
        'Content-Security-Policy':"default-src 'self'; connect-src 'none'; script-src 'self' 'unsafe-inline'; worker-src blob:; style-src 'unsafe-inline'; img-src data:"}).end(html);
});
server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/'));
