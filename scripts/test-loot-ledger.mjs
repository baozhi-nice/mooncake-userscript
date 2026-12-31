import assert from 'node:assert/strict';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';

const version = await readEnhancementSource();
const gear = '/items/knights_aegis', shield = '/items/knights_ingot', coin = '/items/coin';
const belt = '/items/orions_belt_refined', inv = '/item_locations/inventory';
const time = second => new Date(1_000_000 + second * 1000).toISOString();
const stack = (hrid, level, count) => ({ itemHrid: hrid, enhancementLevel: level, count,
    itemLocationHrid: inv, hash: ['101', inv, hrid, level].join('::') });
const hash = (hrid, level = 0) => stack(hrid, level).hash;
const action = { id: 4, characterID: 101, isDone: false, currentCount: 0, ordinal: 0,
    actionHrid: '/actions/enhancing/enhance', primaryItemHash: hash(gear, 7), secondaryItemHash: hash(shield),
    characterLoadoutID: 9, enhancingProtectionMinLevel: 7, enhancingMaxLevel: 12, createdAt: time(-100) };

function record(levels, overrides = {}) {
    const drops = {};
    for (const n of levels) drops[gear + '::' + n] = (drops[gear + '::' + n] ?? 0) + 1;
    return { actionHrid: action.actionHrid, characterActionId: action.id, primaryItemHash: action.primaryItemHash,
        secondaryItemHash: action.secondaryItemHash, actionCount: levels.length, drops, startTime: time(0),
        endTime: time(4 * levels.length), ...overrides };
}
function setup(changes = {}, stock = 5, saved, before = 7) {
    const h = createCharacterStateHarness(version), c = h.context, effects = [];
    if (saved) for (const [k, v] of saved) h.storage.set(k, v);
    const current = { ...action, primaryItemHash: hash(gear, before), ...changes };
    const equipped = stack(belt, 20, 1);
    const snapshot = { ...characterFixture('101'), characterActions: [current],
        characterItems: [stack(gear, before, 1), stack(shield, 0, stock), stack(coin, 0, 1000), equipped],
        characterLoadoutMap: { 9: { id: 9, actionTypeHrid: '/action_types/enhancing',
            wearableMap: { '/item_locations/belt': equipped.hash }, talismanIdMap: { 1: 91 } } },
        characterTalismans: [{ id: 91, talismanTypeHrid: '/talisman_types/skilling', slotIndex: 1,
            modifiers: [{ hrid: '/talisman_modifiers/conservation', grade: 6 }] }] };
    c.itemDetailMap = { [gear]: { enhancementCosts: [{ itemHrid: coin, count: 1 }] } };
    c.mooncakeGearDefinitions = { itemDetailMap: c.itemDetailMap };
    c.config.features = { conservationEffect: true };
    c.mooncakeScheduleConservationEffect = (...args) => effects.push(args);
    h.setGame(snapshot);
    h.feed(snapshot);
    function step(count, from, to, remaining, extra = {}, more = []) {
        const changes = [stack(coin, 0, 1000 - count)];
        if (from !== to) changes.push(stack(gear, from, 0), stack(gear, to, 1));
        if (remaining != null) changes.push(stack(shield, 0, remaining));
        h.feed({ type: 'action_completed', endCharacterAction: { ...current, currentCount: count,
            primaryItemHash: hash(gear, to), updatedAt: time(4 * count), ...extra }, endCharacterItems: [...changes, ...more] });
    }
    return { ...h, effects, step, query: (levels, data) => {
        const result = c.mooncakeLootLedgerFor(record(levels, data));
        return result && { ...result };
    } };
}

const a = setup();
a.context.config.features.conservationEffect = false;
a.step(1,7,6);
a.step(1,7,6);
a.step(2,6,8);
a.step(3,8,7,4);
a.context.config.features.conservationEffect = true;
a.context.document.hidden = true;
a.step(4,7,6);
a.step(5,6,0);
a.step(6,0,0);
a.step(7,0,1);
const levels = [6,8,7,6,0,0,1];
const expected = { complete: true, covered: 7, triggered: 3, saved: 2, consumed: 1,
    protectAt: 7, targetLevel: 12, endLevel: 1 };
assert.deepEqual(a.query(levels), expected);
assert.deepEqual(a.effects, [], 'hidden and disabled still account for uses silently');
assert.equal(a.query(levels.slice(0, 5)), null, 'no future saves in stale snapshot');
for (const bad of [{ actionHrid:'/actions/alchemy/decompose' }, { characterActionId:5 },
    { primaryItemHash:hash(gear, 2) }, { secondaryItemHash:hash(gear) },
    { startTime:time(100), endTime:time(200) }, { endTime:time(10) },
    { drops:record([7,7,7,7,7,7,7]).drops }]) assert.equal(a.query(levels,bad), null);
const pending = a.query([...levels,2]);
assert.equal(pending.complete, false);
assert.equal(pending.endLevel, null);
assert.equal(pending.protectAt, null);
const key = 'mooncake.enhancing.v1.101';
assert(!a.storage.has(key));
a.listeners.get('pagehide')();
assert(a.storage.has(key));
for (const bad of [{firstTick:undefined}, {lastTick:undefined}, {created:undefined}, {start:undefined},
    {firstTick:1_030_000}, {lastTick:1_000_001}, {created:1_010_000}, {protectAt:891}, {targetLevel:-2},
    {startLevel:21}, {startLevel:undefined}, {endLevel:null}, {offset:2}]) {
    const cache = JSON.parse(a.storage.get(key));
    Object.assign(cache[0][1],bad);
    assert.equal(setup({},5,[[key,JSON.stringify(cache)]]).query(levels),null,'reject invalid cached ' + Object.keys(bad));
}
const b = setup({ currentCount: 7 },4,a.storage,1);
assert.deepEqual(b.query(levels),expected);
b.step(8,1,3);
assert.deepEqual(b.query([...levels,3]),{ ...expected, covered:8, endLevel:3 });
b.feed(characterFixture('102'));
assert.equal(b.query(levels),null);
console.log('PASS ledger counts paid and saved, disabled/hidden, blessing, unprotected reset, duplicate, pagehide, resume, ownership and snapshot identity');

const partial = setup({currentCount:2});
partial.step(3,7,6,4);
partial.step(6,6,7);
partial.step(7,7,6);
assert.deepEqual(partial.query([1,2,6,0,6,7,6]), { complete:false, covered:2, triggered:2,
    consumed:1, saved:1, endLevel:6, protectAt:null, targetLevel:null });
partial.step(3,7,6,4);
partial.step(4,6,7);
partial.step(5,7,6);
assert.equal(partial.effects.length,1,'late packets cannot replay effects');
assert.equal(partial.query([1,2,6,0,6,7,6]).covered,2);
for (const params of [{characterLoadoutID:8}, {characterID:102}, {enhancingProtectionMinLevel:8}, {enhancingMaxLevel:13},
    {primaryItemHash:hash(gear,6).replace('101::','102::')}, {secondaryItemHash:hash(gear)}]) {
    const h = setup();
    h.step(1,7,6,null,params);
    assert.equal(h.query([6]),null);
    assert.deepEqual(h.effects,[]);
}
const conflict=setup();
conflict.step(1,7,6,4,{},[stack(shield,0,5)]);
assert.equal(conflict.query([6]),null);
const segmented=setup();
segmented.step(1,7,6);
assert.equal(segmented.query([6],{startTime:time(90),endTime:time(94)}),null,
    'different start and end times prevent reusing a paused action id even with equal amounts');
for (const explicit of [true,false]) {
    const h = setup(explicit ? {startTime:time(0)} : {});
    h.step(1,7,6);
    h.step(2,6,7);
    h.step(3,7,6,null,{ updatedAt:time(104), startTime:explicit ? time(100) : undefined });
    assert.equal(h.effects.length,2);
    h.listeners.get('pagehide')();
    for (const ctx of [h,setup({},5,h.storage)]) {
        assert.deepEqual(ctx.query([6,7]),{ ...expected, covered:2, triggered:1, consumed:0, saved:1, endLevel:7 });
        assert.deepEqual(ctx.query([6],{startTime:time(100),endTime:time(104)}),
            { ...expected, covered:1, triggered:1, consumed:0, saved:1, endLevel:6 });
        assert.equal(ctx.query([6,7,6],{endTime:time(104)}), null, 'ambiguous interval');
    }
}
for (const missing of [{}, {enhancingProtectionMinLevel:undefined}, {enhancingMaxLevel:undefined}]) {
    const h = setup();
    h.step(1,7,6,null,{primaryItemHash:hash(gear,7),...missing});
    h.step(2,6,7,null,{primaryItemHash:hash(gear,6),...missing});
    h.step(3,7,6,null,{primaryItemHash:hash(gear,7),...missing});
    assert.deepEqual(h.query([6,7,6]),{ ...expected, covered:3, triggered:2, consumed:0, saved:2, endLevel:6 });
    assert.equal(h.effects.length,2,'pre-action hashes and missing unchanged fields');
}
console.log('PASS resumed action intervals, pre-action hashes, omitted settings, corrupt cached timestamps and levels');
const sameGear=setup({secondaryItemHash:hash(gear)});
sameGear.feed({type:'items_updated',endCharacterItems:[stack(gear,0,5)]});
sameGear.context.itemDetailMap[gear].enhancementCosts.push({itemHrid:gear,count:1});
sameGear.step(1,7,6,null,{},[stack(gear,0,4)]);
sameGear.step(2,6,7,null,{},[stack(gear,0,3)]);
sameGear.step(3,7,6,null,{},[stack(gear,0,1)]);
assert.deepEqual(sameGear.query([6,7,6],{secondaryItemHash:hash(gear)}),{ ...expected, covered:3,
    triggered:2, consumed:1, saved:1, endLevel:6 });
const broken=setup({},5,[[key,'not JSON']]);
broken.context.localStorage.setItem=()=>{throw Error('quota');};
broken.step(1,7,6,4);
broken.advance(31000);
assert.equal(broken.query([6]).consumed,1);
console.log('PASS gaps, mixed loadouts, contradictory stacks, late packets and corrupt/unavailable storage');

const burst=setup({},5,null,0);
let writes=0, scans=0;
burst.context.localStorage.setItem=()=>writes++;
const indices=burst.context.mooncakeGetInventoryStackIndices;
burst.context.mooncakeGetInventoryStackIndices=items=>{scans++;return indices(items);};
for(let n=1;n<=100;n++) burst.step(n,(n-1)%2,n%2);
assert.equal(scans,0,'ordinary hashes require no extra backpack scan');
assert.equal(writes,0);
burst.advance(31000);
assert.equal(writes,1);
assert.equal(burst.query(Array.from({length:100},(_,i)=>(i+1)%2),{primaryItemHash:hash(gear)}).covered,100);
const capped=setup();
for(let id=1;id<=60;id++) capped.context.mooncakeRecordEnhanceStep(action,
    {...action,id,currentCount:1},{hrid:gear,level:7},6,1,false);
capped.listeners.get('pagehide')();
assert.equal(JSON.parse(capped.storage.get(key)).length,50);
assert.equal(capped.query([6],{characterActionId:1}),null);
assert.equal(capped.query([6],{characterActionId:60}).consumed,1);
console.log('PASS 100 ordinary enhancement actions, no extra inventory index builds, one deferred write');
