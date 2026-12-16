import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import vm from 'node:vm';

const projectRoot = resolve(import.meta.dirname, '..');
const source = await readFile(resolve(projectRoot, 'src', 'mooncake.js'), 'utf8');

assert.match(
    source,
    /if \(previousVirtualEnabled && !enabled\) \{\s*if \(!config\.features\) config\.features = \{\};\s*config\.features\.enhancingCommunityBuff = false;\s*\} else if \(profileCommunityBuffEnabled !== null\)/,
    'turning virtual configuration off must also turn the enhancement buff off before any profile value can apply'
);
assert.match(
    source,
    /else if \(profileCommunityBuffEnabled !== null\) \{\s*if \(!config\.features\) config\.features = \{\};\s*config\.features\.enhancingCommunityBuff = profileCommunityBuffEnabled;/,
    'applying a virtual profile must keep its explicit community-buff choice'
);

function block(from, to) {
    const start = source.indexOf(from), end = source.indexOf(to, start + from.length);
    assert(start >= 0 && end > start, `Missing ${from}`);
    return source.slice(start, end);
}

// Exercise the actual profile form and auto-save code with a local select.
const config = { virtual: { enabled: true, guild_shrine_speed_level: 5 }, features: {} };
const select = { options: [{ value: 'system' }, { value: '0' }], add(option) { this.options.push(option); } };
const document = {
    getElementById(id) { return controls.get(id); },
    querySelector(selector) { return controls.get(selector.slice(1)); }
};
const controls = new Map([['better-loot-tracker-guild-shrine-speed-level', select]]);
let gameData, refreshes = 0;
const context = vm.createContext({
    config, document, isZH: true, configPanel: document, currentMarketItem: null,
    Option: class { constructor(textContent, value) { Object.assign(this, { textContent, value }); } },
    getInitClientData: () => gameData,
    mooncakeGuildShrineMaxLevel: null,
    characterGuildShrineSpeed: { level: 5, bonus: 2.5 },
    mooncakeRefreshEnhancingCommunityBuffCalculations: () => refreshes++,
    mooncakeGetVirtualEnhancingCommunityBuffLevel: () => 'system',
    mooncakeReadVirtualEnhancingCommunityBuffControl: () => 'system',
    mooncakeIsEnhancingCommunityBuffEnabled: () => true,
    saveConfig() {}, mooncakeClearEnhancementCalculationCaches() {}, updateFabStyle() {}
});
const { ids, presets, autoSave } = vm.runInContext([
    block('    const DEFAULT_VIRTUAL_CONFIG =', '    const MOONCAKE_HOURLY_WAGE_TIER_KEYS'),
    block('    function mooncakeNormalizeGuildShrineLevel(', '    function mooncakeNormalizeVirtualEnhancingCommunityBuffLevel('),
    block('    function mooncakeGetGuildShrineMaxLevel(', '    function mooncakeRefreshEnhancingCommunityBuffCalculations('),
    block('        const autoSave = (profileValues = null)', '        const virtualPresetSelect ='),
    '({ ids: MOONCAKE_VIRTUAL_PROFILE_CONTROL_IDS, presets: MOONCAKE_VIRTUAL_EQUIPMENT_PRESETS, autoSave })'
].join('\n'), context);
for (const id of Object.values(ids)) {
    if (!controls.has(id)) controls.set(id, { value: '', checked: true });
}
assert.equal(ids.guild_shrine_speed_level, 'better-loot-tracker-guild-shrine-speed-level');
assert(presets.every(preset => preset.values.guild_shrine_speed_level === 'system'));
context.mooncakeRefreshGuildShrineControl();
assert.equal(select.value, '5');
assert.equal(select.options[0].textContent, '跟随游戏 · 5级（+2.5%）');
assert.equal(select.options[6].textContent, '5级（+2.5%）');
select.value = '0';
autoSave();
assert.equal(config.virtual.guild_shrine_speed_level, 0);
assert.equal(refreshes, 1, 'changing just the shrine must trigger a recalculation');
const saved = context.mooncakeSnapshotVirtualProfileValues();
assert.equal(saved.guild_shrine_speed_level, 0);
gameData = { guildShrineDetailMap: { '/guild_shrines/tempo': { maxLevel: 10 } } };
context.characterGuildShrineSpeed = { level: 6, bonus: 3 };
context.mooncakeRefreshGuildShrineControl();
assert.equal(select.options.length, 12);
assert.equal(select.options[0].textContent, '跟随游戏 · 6级（+3%）');
assert.equal(select.value, '0', 'live updates must not override a disabled shrine');
assert.equal(context.mooncakeGetEffectiveGuildShrineSpeed(config.virtual).bonus, 0);
context.mooncakeSetVirtualProfileFormValues({ enabled: true });
autoSave();
assert.equal(config.virtual.guild_shrine_speed_level, 'system', 'old profiles must clear fixed overrides');
assert.equal(context.mooncakeGetEffectiveGuildShrineSpeed(config.virtual).bonus, 3);
select.value = '5';
autoSave();
assert.equal(context.mooncakeGetEffectiveGuildShrineSpeed(config.virtual).bonus, 2.5);
context.mooncakeSetVirtualProfileFormValues(saved);
autoSave(saved);
assert.equal(config.virtual.guild_shrine_speed_level, 0);
for (const invalid of [null, undefined, false, '', '3.14', -1, 11, [], {}]) {
    assert.equal(context.mooncakeNormalizeGuildShrineLevel(invalid), 'system');
}

console.log('Virtual community buff and Tempo Shrine checks passed.');
