import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';
import { createMarketDependencyHarness } from './lib/market-dependency-harness.mjs';

const argument = name => process.argv.find(value => value.startsWith(`--${name}=`))?.slice(name.length + 3);
const baseline = await readEnhancementSource(argument('baseline') || '4f73d9a', argument('baseline-file'));
const current = await readEnhancementSource();
const targets = ['/items/equipment', '/items/equipment_refined', '/items/other_equipment'];
const scenarios = [
    ['warm-repeat', () => {}],
    ['unrelated-quotes', (h, index) => h.update('/items/unrelated', 200 + index)],
    ['recursive-material-quotes', (h, index) => h.update('/items/raw', 2e6 + index * 1e5)],
    ['candidate-protection-quotes', (h, index) => h.update('/items/protection_b', 1e6 + index * 1e5)],
    ['same-price-order-updates', h => h.update('/items/equipment', 100e6)]
];
const snapshot = h => targets.map(item => {
    const pair = h.pair(item, 14);
    return JSON.parse(JSON.stringify(pair));
});
// Warm mathjs before timing. Harness construction and source parsing are
// outside the measured interval; count actual production route/cost calls.
snapshot(createMarketDependencyHarness(current));
const samples = new Map(scenarios.map(([name]) => [name, { baseline: [], current: [] }]));
for (let round = 0; round < 3; round++) {
    for (const [name, change] of scenarios) {
        const outputs = {};
        for (const label of round % 2 ? ['current', 'baseline'] : ['baseline', 'current']) {
            const h = createMarketDependencyHarness(label === 'baseline' ? baseline : current);
            const results = [snapshot(h)];
            const started = performance.now();
            const counters = { ...h.counts };
            for (let index = 0; index < 12; index++) {
                change(h, index);
                results.push(snapshot(h));
            }
            samples.get(name)[label].push({
                ms: performance.now() - started,
                candidateBuilds: h.counts.candidateBuilds - counters.candidateBuilds,
                routeSelections: h.counts.routeSelections - counters.routeSelections,
                recipeCosts: h.counts.recipeCosts - counters.recipeCosts
            });
            outputs[label] = results;
        }
        assert.deepEqual(outputs.current, outputs.baseline, `${name}: output differs from ${baseline.label}`);
    }
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const rows = [...samples].map(([scenario, groups]) => ({
    scenario,
    ...Object.fromEntries(Object.entries(groups).map(([label, values]) => [label, {
        candidateBuilds: median(values.map(value => value.candidateBuilds)),
        routeSelections: median(values.map(value => value.routeSelections)),
        recipeCosts: median(values.map(value => value.recipeCosts)),
        medianMs: Number(median(values.map(value => value.ms)).toFixed(2))
    }]))
}));
assert.equal(rows.find(row => row.scenario === 'unrelated-quotes').current.candidateBuilds, 0);
assert(rows.find(row => row.scenario === 'recursive-material-quotes').current.candidateBuilds > 0, 'relevant quotes must still rebuild routes');
const report = {
    baseline: baseline.label, candidate: current.label, rounds: 3, updatesPerScenario: 12,
    note: 'Synthetic production-function benchmark with fixed metadata and live quote payloads. Cold initialization and DOM/game rendering are excluded; elapsed times do not represent game FPS.',
    outputsEqual: true, rows
};
if (process.argv.includes('--metrics')) {
    const harnesses = [baseline, current].map(version => {
        const h = createMarketDependencyHarness(version);
        vm.runInContext(version.functions.get('calcHourlyWageAndMetrics'), h.context);
        h.context.mooncakeEvaluateEnhancementEconomics = () => ({});
        return h;
    });
    const calls = 400, rounds = 5;
    report.metrics = { calls, rounds, note: 'Orderbook pricing only. Color evaluation stubbed. No JSON serialization timed.', rows: [] };
    for (const level of [12, 14]) {
        for (const operation of ['pair', 'repeat', 'changing-price']) {
            const times = [[], []];
            for (let round = 0; round < rounds; round++) {
                const sums = [];
                for (const index of round % 2 ? [1, 0] : [0, 1]) {
                    const h = harnesses[index], c = h.context;
                    const read = i => operation === 'pair'
                        ? h.pair(targets[0], level, 1960e6).selected.hourlyWage
                        : c.calcHourlyWageAndMetrics(targets[0], level, c.getMarketData(),
                            1960e6 + (operation === 'changing-price' ? i * 1e6 : 0)).hourlyWage;
                    for (let i = 0; i < 10; i++) read(i);
                    let sum = 0;
                    const started = performance.now();
                    for (let i = 0; i < calls; i++) sum += read(round * calls + i);
                    times[index].push(performance.now() - started);
                    sums[index] = sum;
                }
                assert(Number.isFinite(sums[0]));
                assert.equal(sums[0], sums[1], `${operation} +${level}`);
            }
            const [baselineMs, currentMs] = times.map(values => Number(median(values).toFixed(2)));
            report.metrics.rows.push({ level, operation, baselineMs, currentMs });
        }
    }
}
if (argument('output')) await writeFile(argument('output'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
