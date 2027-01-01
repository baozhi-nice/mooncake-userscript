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
    querySelectorAll(selector) {
        if (selector === '[data-mooncake-virtual-config-input]') {
            return [...controls.values(), ...stones.flatMap(stone => stone.fields.flatMap(field => [field, field.nextElementSibling]))];
        }
        return selector === '[data-mooncake-stone]' ? stones : [];
    },
    querySelector(selector) { return selector === '[data-mooncake-talisman-editor]' ? editor : controls.get(selector.slice(1)); }
};
const makeSelect = () => ({ value: '', options: [], replaceChildren(...choices) { this.options = choices; this.value = ''; } });
const stones = Array.from({ length: 3 }, () => ({
    fields: Array.from({ length: 4 }, () => ({ ...makeSelect(), nextElementSibling: makeSelect() })),
    querySelectorAll() { return this.fields; }
}));
const summary = {}, warning = {};
const editor = {
    querySelectorAll: document.querySelectorAll,
    querySelector(selector) { return selector.includes('warning') ? warning : summary; }
};
const glove = '/items/explorers_gloves_refined', belt = '/items/orions_belt_refined';
const speed = '/talisman_modifiers/enhancing_speed', conservation = '/talisman_modifiers/conservation';
const controls = new Map([['better-loot-tracker-guild-shrine-speed-level', select]]);
let gameData, refreshes = 0;
const context = vm.createContext({
    config, document, isZH: true, configPanel: document, currentMarketItem: null,
    Option: class { constructor(textContent, value) { Object.assign(this, { textContent, value }); } },
    getInitClientData: () => gameData,
    mooncakeGearDefinitions: null, itemDetailMap: {},
    ITEM_ENHANCE_LEVEL_TO_BUFF_BONUS_MAP: {0: 0, 12: 38.4, 13: 44},
    MOONCAKE_ENHANCING_ACTION_TYPE_HRID: '/action_types/enhancing',
    markSelectedVirtualProfileAsModified() {}, clearTimeout, setTimeout,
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
    block('    const MOONCAKE_GLOVE_TYPES =', '    function mooncakeGetEnhancingTeaParams('),
    block('        const autoSave = (profileValues = null)', '        const virtualPresetSelect ='),
    '({ ids: MOONCAKE_VIRTUAL_PROFILE_CONTROL_IDS, presets: MOONCAKE_VIRTUAL_EQUIPMENT_PRESETS, autoSave })'
].join('\n'), context);
for (const id of Object.values(ids)) {
    if (!controls.has(id)) controls.set(id, { value: '', checked: true });
}
controls.set(ids.glove_hrid, makeSelect());
controls.set(ids.belt_hrid, makeSelect());
for (const field of document.querySelectorAll('[data-mooncake-virtual-config-input]')) {
    field.closest = () => true;
    field.addEventListener = (event, handler) => { field[event] = handler; };
}
vm.runInContext(block('        let autoSaveTimer = 0;', '        // 点击外部关闭'), context);
context.mooncakeRefreshVirtualGearControls(document);
assert.equal(editor.hidden, true);
assert.equal(stones[0].fields[0].options.length, 0, 'no belt should not render hundreds of modifier choices');
assert.equal(ids.guild_shrine_speed_level, 'better-loot-tracker-guild-shrine-speed-level');
assert.deepEqual([...context.mooncakeGetVirtualProfileChoiceValues()], ['built-in:bbc', 'built-in:rank_1_purpenflurb']);
config.virtualRivals = ['built-in:rank_3_dohnuts', 'built-in:bbc'];
assert.deepEqual([...context.mooncakeGetVirtualRivalProfileValues()], ['built-in:bbc']);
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

// Apply both presets through the same form and save path as the dropdown.
const expectedStones = [
    ['conservation', 'enhancing_speed'],
    ['epiphany', 'enhancing_experience'],
    ['enhancing_speed', 'enhancing_experience']
].map(stone => stone.map(name => ({ hrid: '/talisman_modifiers/' + name, grade: 6 })));
for (const { id, values } of presets) {
    context.mooncakeSetVirtualProfileFormValues(values);
    autoSave(values);
    assert.equal(config.virtual.enhancing_level, id === 'bbc' ? 158 : 164);
    assert.equal(config.virtual.glove_hrid, glove);
    assert.equal(config.virtual.glove_level, 14);
    assert.equal(config.virtual.belt_hrid, belt);
    assert.equal(config.virtual.belt_level, 12);
    assert.equal(config.virtual.guild_shrine_speed_level, 7);
    assert.equal(context.mooncakeGetEffectiveGuildShrineSpeed(config.virtual).bonus, 3.5);
    assert.deepEqual(JSON.parse(JSON.stringify(config.virtual.talismans)), expectedStones);
    assert.equal(warning.textContent, '');
    assert.match(summary.textContent, /3 槽.*29\.8944%.*20\.7831%.*节用 \+10\.3916%/);
    config.virtual.talismans[0][0].grade = 1;
    assert.equal(values.talismans[0][0].grade, 6, 'edits must not change the built-in profile');
}

const equipped = {
    enabled: true, glove_hrid: glove, glove_level: 18, belt_hrid: belt, belt_level: 13,
    enhancer_type: 'divine', enhancer_level: 9, chance_cape_type: 'normal', chance_cape_level: 17,
    talismans: [[{hrid: speed, grade: 6}, {hrid: conservation, grade: 4}], [], [{hrid: speed, grade: 4}, {hrid: conservation, grade: 6}]]
};
context.mooncakeSetVirtualProfileFormValues(equipped);
autoSave(equipped);
assert.equal(editor.hidden, false);
assert.equal(config.virtual.glove_hrid, glove);
assert.equal(config.virtual.belt_level, 13);
assert.deepEqual(JSON.parse(JSON.stringify(config.virtual.talismans)), equipped.talismans);
assert.match(summary.textContent, /3 槽.*31\.104%.*17\.0435%.*节用 \+10\.4883%/);
assert.equal(stones[0].fields[1].options.find(opt => opt.value === speed).disabled, true);
assert.equal(stones[1].fields[1].options.find(opt => opt.value === speed).disabled, false);
assert.equal(stones[1].fields[1].nextElementSibling.disabled, true);
const snapshot = context.mooncakeSnapshotVirtualProfileValues();
for (const key of ['enhancer_type', 'enhancer_level', 'glove_hrid', 'glove_level', 'belt_hrid', 'belt_level', 'chance_cape_type', 'chance_cape_level']) {
    assert.equal(snapshot[key], equipped[key], `the paired gear control must round-trip ${key}`);
}
for (const cape of ['none', 'refined', 'normal']) {
    controls.get(ids.chance_cape_type).value = cape;
    controls.get(ids.chance_cape_type).change();
    assert.equal(config.virtual.chance_cape_type, cape);
    assert.equal(config.virtual.chance_cape_level, 17, 'changing the cape should preserve its level');
}
stones[0].fields[0].nextElementSibling.value = '3';
const beforeGearChange = refreshes;
stones[0].fields[0].nextElementSibling.input();
context.mooncakeRefreshVirtualGearControls(document);
stones[0].fields[0].nextElementSibling.change();
assert.equal(refreshes, beforeGearChange + 1);
assert.equal(snapshot.talismans[0][0].grade, 6);
assert.equal(config.virtual.talismans[0][0].grade, 3, 'late game data must preserve pending edits');
controls.get(ids.belt_hrid).value = '/items/talisman_belt';
controls.get(ids.belt_hrid).change();
assert.equal(config.virtual.talismans.length, 1);
context.mooncakeSetVirtualProfileFormValues({...equipped, talismans:[[{hrid:'/talisman_modifiers/unavailable',grade:4}]]});
autoSave();
assert.equal(config.virtual.talismans[0][0].grade, 4);
assert.match(warning.textContent, /⚠/);
context.mooncakeSetVirtualProfileFormValues({enabled:true, glove_level:-1});
autoSave();
assert.equal(config.virtual.glove_hrid, '/items/enchanted_gloves');
assert.equal(config.virtual.glove_level, -1);
assert.equal(config.virtual.belt_hrid, '');
assert.equal(config.virtual.talismans.length, 0);
assert.equal(editor.hidden, true);
controls.get(ids.belt_hrid).value = belt;
controls.get(ids.belt_hrid).change();
assert.equal(stones[0].fields[0].value, '', 'choosing a legacy profile must clear hidden draft data');
assert.equal(stones[0].fields[0].options.length > 1, true);
assert.equal(warning.textContent, '');
console.log('Virtual enhancer, glove, belt, cape and talisman controls passed.');
