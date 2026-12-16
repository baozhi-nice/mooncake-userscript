import assert from 'node:assert/strict';
import { characterFixture, createCharacterStateHarness } from './lib/character-state-harness.mjs';
import { createEnhancementHarness, readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const version = await readEnhancementSource();
const h = createCharacterStateHarness(version);
const c = h.context;
const enhancing = '/action_types/enhancing';
const speed = flatBoost => ({ typeHrid: '/buff_types/action_speed', flatBoost });
const buffs = boost => ({
    [enhancing]: [speed(boost), { typeHrid: '/buff_types/efficiency', flatBoost: 0.5 }],
    '/action_types/milking': [speed(0.12)]
});
const update = guildActionTypeBuffsMap => h.feed({ type: 'guild_buffs_updated', guildActionTypeBuffsMap });
const live = () => c.mooncakeGetLiveGuildShrineSpeed();
const initial = { ...characterFixture(), guildActionTypeBuffsMap: buffs(0.025) };
h.feed(initial);
assert.equal(live().level, 5);
assert.equal(live().bonus, 2.5);
const snapshot = h.storage.get('snapshot');
const restored = createCharacterStateHarness(version);
restored.storage.set('snapshot', snapshot);
assert(restored.context.mooncakeRestoreCharacterSnapshot());
assert.equal(restored.context.mooncakeGetLiveGuildShrineSpeed().bonus, 2.5);
const refreshes = h.counts.calculationRefreshes;
update(buffs(0.025));
assert.equal(h.counts.calculationRefreshes, refreshes, 'unchanged guild data does not refresh pricing');
const originalSignature = c.mooncakeCharacterCalcSignature;
update(buffs(0.035));
assert.notEqual(c.mooncakeCharacterCalcSignature, originalSignature);
assert.equal(live().bonus, 3.5);
assert.equal(h.counts.calculationRefreshes, refreshes + 1);
update({ [enhancing]: [speed(0.01), speed(0.015), speed('bad')] });
assert.equal(live().bonus, 2.5);
update(undefined);
assert.equal(live().bonus, 0, 'full replacement without a map clears the previous buff');
update(buffs(0.025));
h.feed(characterFixture());
assert.equal(live().bonus, 0, 'same-character reconnect without a guild clears the buff');
h.setGame({ ...characterFixture(), guildActionTypeBuffsDict: buffs(0.015) });
assert(c.mooncakeSyncCharacterDataFromGameState());
assert.equal(live().level, 3);
h.setGame({ ...characterFixture(), guildActionTypeBuffsDict: null });
assert(c.mooncakeSyncCharacterDataFromGameState());
assert.equal(live().level, 0);
update(buffs(0.025));
c.mooncakeApplyCharacterData({ characterId: 'two' });
assert.equal(live().bonus, 0);

let refreshVirtual;
c.mooncakeScheduleCharacterDependentRefresh = opts => { refreshVirtual = opts.refreshVirtualCommunityBuff; };
c.config.virtual = { enabled: true, guild_shrine_speed_level: 5 };
update(buffs(0.01));
assert.equal(refreshVirtual, false);
assert.equal(c.mooncakeGetEffectiveGuildShrineSpeed(c.config.virtual).bonus, 2.5);
c.mooncakeGetVirtualRivalChoices = () => [{ choice: { values: {} } }];
update(buffs(0.015));
assert.equal(refreshVirtual, true, 'a rival using live buffs must update even if the primary level is fixed');
c.config.virtual.guild_shrine_speed_level = 'system';
c.mooncakeGetVirtualRivalChoices = () => [];
update(buffs(0.025));
assert.equal(refreshVirtual, true);

// Reproduce the +10 chaotic flail, protection from +7, with identical prices in both runs.
const { context: m } = createEnhancementHarness(version);
m.getBaseItemLevel = () => 95;
Object.assign(m.player, {
    enhancing_level: 152, enhancer_bonus: 7.9884, drink_concentration_bonus: 12.52,
    glove_bonus: 14.4, enhancers_top_speed: 12.9, enhancers_bottom_speed: 12.9,
    necklace_speed: 6.4, chance_cape_speed: 14.21
});
function calculate(shrineBonus, communityBonus = 0) {
    m.player.guild_shrine_speed_bonus = shrineBonus;
    m.player.community_enhancing_speed_bonus = communityBonus;
    const { actions, protectCount } = m.mooncakeSolveEnhancement({ stopAt: 10, protectAt: 7 },
        { itemLevel: 95, playerParams: m.player, successRates: m.SUCCESS_RATE }).ordinary;
    const seconds = m.calcEnhancingTimeSeconds('/items/chaotic_flail', actions);
    const materials = 18 * 616 + 8 * 4736 + 8 * 872 + 1692 + 4815;
    const cost = 246104038 + materials * actions + 8670000 * protectCount;
    return { actions, protectCount, cost, seconds: Math.floor(seconds), hourly: (550e6 * 0.96 - cost) * 3600 / seconds };
}
const off = calculate(0);
const on = calculate(c.mooncakeGetEffectiveGuildShrineSpeed(c.config.virtual).bonus);
for (const key of ['actions', 'protectCount', 'cost']) assert.equal(on[key], off[key]);
assert.equal(on.actions.toFixed(2), '2144.21');
assert.equal(on.protectCount.toFixed(2), '12.67');
assert.equal(off.seconds, 10651);
assert.equal(on.seconds, 10542);
assert.equal((off.hourly / 1e6).toFixed(2), '12.88');
assert.equal((on.hourly / 1e6).toFixed(2), '13.02');
assert.equal(calculate(2.5, 20.5).seconds, 9725, 'community and guild speed add once each');
console.log('Guild shrine data, virtual overrides and enhancement economics passed.');
