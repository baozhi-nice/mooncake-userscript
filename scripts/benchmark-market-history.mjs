import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { runInThisContext } from 'node:vm';

// Compare a saved pre-change userscript source to the current checkout.
// Optional --sample-file accepts a previously downloaded market histories response.
const sampleFile = process.argv.find(a => a.startsWith('--sample-file='))?.slice('--sample-file='.length);
const baselineFile = process.argv.find(a => a.startsWith('--baseline-file='))?.slice('--baseline-file='.length);
if (!baselineFile) throw new Error('Run node scripts/benchmark-market-history.mjs --baseline-file=path/to/previous/mooncake.js');
const supplied = sampleFile ? Object.values(JSON.parse(await readFile(sampleFile, 'utf8'))).flatMap(Object.values) : [];
const cutoff = supplied.reduce((latest, rows) => rows.reduce((t, row) => Math.max(t, Number(row?.time) || 0), latest), 0);
const now = cutoff ? cutoff * 1000 + 234 : 1798420000234;
const sec = Math.floor(now / 1000);
class FixedDate extends Date { static now() { return now; } }

function compile(source) {
    const slice = (start, end) => {
        const a = source.indexOf('    function ' + start + '('), b = source.indexOf('    function ' + end + '(', a);
        assert(a > 0 && b > a, start);
        return source.slice(a, b);
    };
    const calculations = slice('mooncakeGetMarketHistoryPriceStats', 'mooncakeFormatCompactNumber') +
        slice('mooncakeBuildMarketHistoryTimelinePoints', 'mooncakeBuildMarketHistoryTimelinePointDetail');
    return runInThisContext('(Date => { "use strict"; const MOONCAKE_MARKET_HISTORY_WINDOWS = [1,3,7];\n' + calculations +
        '\nreturn { processMarketHistory, mooncakeGetMarketHistoryPriceStats, mooncakeEstimateMarketHistorySideVolumes, ' +
        'mooncakeGetMarketHistoryHourlyVolume, mooncakeBuildMarketHistoryTimelinePoints, mooncakeBuildMarketHistoryTradeRecords }; })')(FixedDate);
}
const original = await readFile(baselineFile, 'utf8');
const before = compile(original);
const after = compile(await readFile(new URL('../src/mooncake.js', import.meta.url), 'utf8'));

let seed = 0x5217;
const rand = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
const sample = () => Array.from({length:168}, (_, i) => {
    const b = 250 + rand(45);
    return { time:sec - (167 - i) * 3600 - 681, v:rand(7) ? rand(100000) : 0, p:b + rand(10), a:b + 10, b };
});
const fixtures = Array.from({length:32}, sample);
const batches = { sorted: fixtures, reverse: fixtures.map(rows => rows.slice().reverse()),
    sparse: fixtures.map(rows => rows.map((row,i) => i % 16 ? {...row,p:0,v:0} : row)) };

const invalid = [null, undefined, -1, 0, false, '', '   ', '12.34', 'xyz', NaN, Infinity, -Infinity,
    Number.MAX_VALUE, Number.MIN_VALUE, 1e19, 1e-13, 0.01, 0.1, 365.1, 12.5, 9007199254740991];
const pick = () => invalid[rand(invalid.length)];
const cases = [[], [null, undefined, {}], ...supplied, ...Object.values(batches).flat().map(rows => rows.slice())];
const duplicate = sample();
cases.push([...duplicate, ...duplicate], duplicate.slice(1, 100), duplicate.filter((_, i) => i !== 80));
cases.push([{time:sec - 7200, a:108, b:91}, {time:sec, v:2, p:103}, {time:sec, v:3, p:103},
    {time:sec - 100, v:5, p:87}, {time:sec - 100, v:1, p:86}]);
for (let i = 0; i < 200; i++) {
    const rows = sample();
    for (let j = 0; j < rows.length; j++) {
        if (!rand(10)) rows[j] = null;
        else if (rand(2)) rows[j] = { time:rand(3) ? sec - rand(160) * 3600 + rand(10) / 10 : pick(),
            v:pick(), p:pick(), a:pick(), b:pick() };
    }
    rows.push({ time:sec + 1, v:5, p:2 }, { time:sec - 86400, v:1, p:9 },
        { time:sec - 86400 + .234, v:3, p:9 }, { time:sec - 86400 + .234, v:2, p:9 });
    cases.push(rows);
}
function compare(method, ...args) {
    const expected = before[method](...args), actual = after[method](...args);
    assert.deepStrictEqual(actual, expected, method);
}
for (const history of cases) {
    const rows = Object.freeze(history.map(row => row && Object.freeze({...row})));
    const points = rows.map(x => ({ time:x?.time, volume:x?.v, price:x?.p }));
    for (const includeTimeline of [false,true]) {
        const options = {includeTimeline, enhancementLevel: rand(21)};
        compare('processMarketHistory', rows, options);
        compare('mooncakeGetMarketHistoryPriceStats', rows, options);
    }
    compare('mooncakeEstimateMarketHistorySideVolumes', rows);
    compare('mooncakeGetMarketHistoryHourlyVolume', rows);
    compare('mooncakeBuildMarketHistoryTimelinePoints', points, 7, sec);
    compare('mooncakeBuildMarketHistoryTradeRecords', points, 7, sec);
}
console.log('PASS strict market history comparisons on ' + cases.length + ' histories (both display modes and individual helpers).');

const results = [];
for (const [order, group] of Object.entries(batches)) {
    for (const includeTimeline of [false, true]) {
        const opts = {includeTimeline, enhancementLevel:0};
        const calls = group.length * 24;
        const measure = api => {
            const t = performance.now();
            for (let i = 0; i < calls; i++) api.processMarketHistory(group[i % group.length], opts);
            return performance.now() - t;
        };
        const times = [[],[]];
        // Alternate which implementation runs first and discard two warm-up rounds.
        for (let i = 0; i < 9; i++) {
            for (const which of [i % 2, 1 - i % 2]) {
                const ms = measure(which ? after : before);
                if (i > 1) times[which].push(ms);
            }
        }
        const [a,b] = times.map(samples => samples.sort((x,y) => x-y)[3]);
        results.push({ order, includeTimeline, calls, beforeMs:+a.toFixed(2), afterMs:+b.toFixed(2), speedup:+(a/b).toFixed(2) });
    }
}
console.table(results);
