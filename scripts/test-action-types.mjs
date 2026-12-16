import assert from 'node:assert/strict';
import vm from 'node:vm';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

// Synthetic payloads following the action, item, skill, battle and labyrinth
// handlers in main.8add56c3 and main.a5d90f1e. Quantities are test inputs,
// independent of recipe balancing, rare-drop odds and server timing.
const version = await readEnhancementSource();
const { functions, source } = version;
const ws = source.match(/const BLT_WS_MESSAGE_TYPES = [\s\S]*?const BLT_WS_TYPE_PATTERN = [^;]+;/);
assert(ws);
const shouldParse = vm.runInNewContext(ws[0] + '\n' + functions.get('shouldParseBltWsMessage') + '\nshouldParseBltWsMessage');
const inventory = '/item_locations/inventory';
const stack = (id, count, level = 0, owner = '101') => ({
    itemLocationHrid: inventory, itemHrid: '/items/' + id, enhancementLevel: level, count,
    hash: [owner, inventory, '/items/' + id, level].join('::')
});
const skill = (name, experience) => ({ skillHrid: '/skills/' + name, level: name === 'enhancing' ? 156 : 100, experience });
const action = (path, id = 1, extra = {}) => ({ id, actionHrid: '/actions/' + path, ordinal: 0, isDone: false, ...extra });
const itemCount = (h, id, level = 0) => h.state().inventory.find(
    x => x.itemHrid === '/items/' + id && x.enhancementLevel === level)?.count;
function setup(first, items) {
    const h = createCharacterStateHarness(version);
    const snapshot = characterFixture('101');
    snapshot.characterItems = snapshot.characterItems.filter(x => x.itemLocationHrid !== inventory).concat(items);
    snapshot.characterActions = [first];
    h.setGame(snapshot);
    h.feed(snapshot);
    h.advance(160);
    const start = { ...h.counts };
    const send = packet => {
        assert(shouldParse(JSON.stringify(packet)), packet.type);
        assert.equal(h.feed(packet), true, packet.type);
    };
    const complete = (endCharacterAction, endCharacterItems, endCharacterSkills, extras = {}) =>
        send({ type:'action_completed', endCharacterAction, endCharacterItems, endCharacterSkills, ...extras });
    const verify = () => {
        h.advance(200);
        for (const key of ['syncReads', 'calculationRefreshes', 'signatureBuilds']) {
            assert.equal(h.counts[key], start[key], first.actionHrid + ' unnecessary ' + key);
        }
    };
    return { h, start, send, complete, verify, snapshot };
}

const rounds = 20;
for (const [path, output, ...inputs] of [
    ['milking/cow', 'milk'],
    ['foraging/egg', 'egg'],
    ['woodcutting/tree', 'log'],
    ['cheesesmithing/cheese', 'cheese', 'milk'],
    ['crafting/lumber', 'lumber', 'log'],
    ['tailoring/radiant_hat', 'radiant_hat', 'radiant_fabric', 'tailoring_essence'],
    ['cooking/donut', 'donut', 'wheat', 'sugar'],
    ['brewing/milking_tea', 'milking_tea', 'green_tea_leaf', 'milk'],
    ['alchemy/coinify', 'coin', 'cheese_boots', 'alchemy_essence']
]) {
    const kind = path.split('/')[0];
    const first = action(path, 1, kind === 'alchemy' ? { primaryItemHash: stack(inputs[0], rounds).hash } : {});
    const { h, complete, verify, start } = setup(first, inputs.map(id => stack(id, rounds)));
    for (let i=1; i<=rounds; i++) {
        const changed = inputs.map(id => stack(id, rounds - i));
        // Two credits for the same stack are cumulative end values in game order.
        changed.push(stack(output, i*2 - 1), stack(output, i*2));
        if (i % 5 === 0) changed.push(stack('large_artisans_crate', i/5));
        complete({ ...first, repeatCount: rounds-i }, changed, [skill(kind, 20+i)]);
        assert.equal(itemCount(h, output), i*2);
        for (const id of inputs) assert.equal(itemCount(h, id), i === rounds ? undefined : rounds-i);
        assert.equal(h.state().skills.find(x => x.skillHrid === '/skills/' + kind).experience, 20+i);
    }
    assert.equal(itemCount(h, 'large_artisans_crate'), 4);
    assert.equal(h.counts.inventoryRefreshes, start.inventoryRefreshes);
    verify();
    console.log('PASS', path, rounds, 'completions with repeated and new drops');
}

{
    const boots = (level, count = 1) => stack('cheese_boots', count, level);
    const protect = n => stack('mirror_of_protection', n);
    const first = action('enhancing/enhance', 1, {
        primaryItemHash: boots(7).hash, secondaryItemHash: protect(1).hash,
        enhancingMaxLevel: 12, enhancingProtectionMinLevel: 7
    });
    const { h, complete, verify } = setup(first, [boots(7), boots(8, 2), boots(10), protect(2), stack('cheese', 4)]);
    // Exercise the real before/after result-level inference while the queue still sees the old inventory.
    vm.runInContext(['parseMooncakeEnhanceItemHash', 'mooncakeGetCompletedEnhanceResultLevel']
        .map(name => functions.get(name)).join('\n'), h.context);
    const observed = [];
    h.context.mooncakeWarehouseStageCompletedEnhanceAction = (a, updates) =>
        observed.push(h.context.mooncakeGetCompletedEnhanceResultLevel(a, updates));
    const attempts = [
        [7, 8, [boots(7, 0), boots(8, 3)]],
        [8, 7, [boots(8, 2), boots(7), protect(1)]],
        [7, 6, [boots(7, 0), boots(6), protect(0)]],
        [6, 0, [boots(6, 0), boots(0)]]
    ];
    for (const [i, [from, to, updates]] of attempts.entries()) {
        complete({ ...first, primaryItemHash: boots(from).hash }, [...updates, stack('cheese', 3-i)], [skill('enhancing', i+11)]);
        assert.equal(observed[i], to);
        assert.equal(itemCount(h, 'cheese_boots', 10), 1);
    }
    assert.equal(itemCount(h, 'cheese_boots', 8), 2);
    assert.equal(itemCount(h, 'cheese_boots', 0), 1);
    assert.equal(itemCount(h, 'mirror_of_protection'), undefined);
    verify();
    console.log('PASS enhancing, success, protected and unprotected failure, distinct levels');
}

for (const labyrinth of [false, true]) {
    const first = action(labyrinth ? 'labyrinth/explore' : 'combat/fly');
    const { h, send, complete, verify } = setup(first, [stack('donut', rounds)]);
    let active = first;
    for (let i=1; i<=rounds; i++) {
        const packets = [{ type:'battle_updated', battleId:i, pMap:{0:{}}, mMap:{0:{}} },
            {type:'battle_consumable_ability_updated', isGuildBattle:false}];
        if (labyrinth) packets.push({type:'labyrinth_room_progress', currentProgress:i, successRate:1,
            efficiency:1, progressPerAction:1, targetLevel:100, actionTimeMs:3000});
        if (i === 11) {
            if (labyrinth) packets.push({ type:'labyrinth_updated', labyrinth:{ currentFloor:2, pathData:[] } });
            const next = action(labyrinth ? 'labyrinth/explore' : 'combat/rat', 2);
            send({type:'actions_updated', endCharacterActions:[{...active, isDone:true}, next]});
            active = next;
        }
        for (const packet of packets) assert.equal(shouldParse(JSON.stringify(packet)), false, packet.type);
        send({type:'items_updated', endCharacterItems:[stack('donut', rounds-i)]});
        complete(active, [stack('coin', 10*i), stack('milk', i)], [skill('stamina', i), skill('attack', 2*i)],
            { endCharacterAbilities:[{abilityHrid:'/abilities/smash', experience:10*i}] });
        assert.equal(itemCount(h, 'donut'), i === rounds ? undefined : rounds-i);
        assert.equal(itemCount(h, 'coin'), i*10);
        assert.equal(itemCount(h, 'milk'), i);
        assert.deepEqual(h.state().actions, [active]);
    }
    assert.equal(h.state().skills.find(s => s.skillHrid === '/skills/attack').experience, 2*rounds);
    verify();
    console.log('PASS', first.actionHrid, rounds, 'completions, consumables, phase changes, ignored progress');
}

{
    const first = action('milking/cow');
    const { h, send, complete, start, snapshot } = setup(first, [stack('milk', 1)]);
    const next = action('foraging/egg', 2);
    send({type:'actions_updated', endCharacterActions:[{...first, isDone:true}, next]});
    const draws = h.counts.inventoryRefreshes;
    complete({...first, isDone:true}, [stack('milk', 2)], [skill('milking', 60)]);
    assert.deepEqual(h.state().actions, [next], 'a late completion reinserted a removed action');
    assert.equal(itemCount(h, 'milk'), 2);
    assert.equal(h.counts.inventoryRefreshes, draws);
    h.setGame({...snapshot, characterItems:[stack('egg', 5)], characterActions:[next]});
    send({type:'items_updated', endCharacterItems:[{...stack('egg', 1), count:undefined}]});
    send({type:'skills_updated', endCharacterSkills:[{skillHrid:'/skills/foraging'}]});
    h.advance(200);
    assert.equal(h.counts.syncReads, start.syncReads + 1);
    assert.equal(itemCount(h, 'egg'), 5);
    h.advance(61000);
    send({type:'items_updated', endCharacterItems:[stack('egg', 5)]});
    h.advance(200);
    assert.equal(h.counts.syncReads, start.syncReads + 2);
    const other = characterFixture('202');
    other.characterItems = [stack('egg', 1, 0, '202')];
    h.feed(other);
    h.advance(200);
    send({type:'items_updated', endCharacterItems:[stack('egg', 2, 0, '202')]});
    assert.equal(h.state().id, '202');
    assert.deepEqual(h.state().inventory, [stack('egg', 2, 0, '202')]);
    console.log('PASS late completion, incomplete update recovery, periodic sync, character switch');
}
