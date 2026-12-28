import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';

const read = path => readFileSync(path, 'utf8');
const { anchors, updatedAtMs } = JSON.parse(read(new URL('../data/listing-time-anchors-v1.json', import.meta.url)));
const baseline = process.argv.find(x => x.startsWith('--baseline-file='))?.slice(16);
const source = read(new URL('../src/mooncake.js', import.meta.url));

// Exercise only local data handling. Network, IndexedDB, and timers are excluded.
function load(text) {
    const functions = text.match(/^    function mooncake\w*ListingTime\w*\([^\n]*\) \{[\s\S]*?^    \}/gm)
        .filter(code => /^    function mooncake(?:Normalize|Compare|Compact|Find|CanInsert|Remote|SortedPending|Rebuild|CaptureOwn|Serialize|Prepare|Merge)/.test(code));
    functions.push(...text.match(/^    function mooncake(?:EstimateListingCreatedAt|CaptureOwnListingAnchors)\([\s\S]*?^    \}/gm));
    const constants = text.match(/^    const MOONCAKE_LISTING_TIME_(?:MAX_ANCHORS|ACCEPT_AGE_MS|FUTURE_TOLERANCE_MS|RETENTION_MS|ACCURACY_WINDOW_MS) = .*;/gm);
    return compileFunction(`
        "use strict";
        ${constants.join('\n')}
        ${functions.join('\n')}
        let mooncakeListingTimeRemote, mooncakeListingTimePending, mooncakeListingTimeAnchors, mooncakeListingTimeRevision = 0;
        const mooncakeListingTimeEstimateCache = new Map();
        const mooncakeQueueListingTimePendingWrite = async () => false;
        const mooncakeListingTimeMarketTouched = false;
        function scheduleMarketplaceOrderBookHourlyWageRefresh() {}
        return {
            reset(rows, pending = []) {
                mooncakeListingTimeRemote = { anchors: rows };
                mooncakeListingTimePending = new Map(pending);
            },
            rebuild() {
                mooncakeRebuildListingTimeAnchors();
                return mooncakeListingTimeAnchors;
            },
            normalize: mooncakeNormalizeListingTimeAnchors,
            estimate: mooncakeEstimateListingCreatedAt,
            capture: mooncakeCaptureOwnListingAnchors,
            merge: mooncakePrepareListingTimeMerge,
            compact: mooncakeCompactListingTimeAnchors,
            serialize: mooncakeSerializeListingTimeFile
        };`, ['Date'])({now: () => updatedAtMs, parse: Date.parse});
}

const current = load(source);
const before = baseline && load(read(baseline));
const remote = Object.freeze([['2', 20], ['10', 40], ['999999999999999999999999', 100]]);
const pending = [['1', 5], ['2', 7], ['3', 28], ['4', 25], ['5', 42], ['6', 39], ['11', 41]];
current.reset(remote);
assert.deepEqual(current.rebuild(), remote);
assert.equal(current.estimate('3').quality, 'estimated');
current.reset(remote, pending);
const combined = [pending[0], remote[0], pending[2], pending[5], remote[1], pending[6], remote[2]];
assert.deepEqual(current.rebuild(), combined);
assert.equal(current.estimate('3').createdAtMs, 28);
const result = current.merge(remote, pending);
assert.deepEqual(result.merged, combined);
assert.deepEqual(result.settled, ['2', '4', '5']);
assert.deepEqual(result.accepted, ['1', '3', '6', '11']);
assert.equal(result.conflicts[0].reason, 'remote-id-conflict');
assert.deepEqual(current.compact(combined, new Set(['3', '999']), 3), [combined[0], pending[2], combined.at(-1)]);
assert.equal(current.compact(combined, new Set(['3']), 2), null);
assert.deepEqual(current.merge([['1', 1]], [['2', updatedAtMs]]).merged, [['2', updatedAtMs]]);
assert.deepEqual(current.normalize([[' 10 ', '4'], [2, 1], ['2', 1]]), [['2', 1], ['10', 4]]);
for (const bad of [null, [null], [['0', 1]], [['1', 0]], [['1', 5], ['2', 4]], [['2', 2], ['2', 3]]]) {
    assert.equal(current.normalize(bad), null);
}
assert.deepEqual(current.normalize(anchors), anchors);
assert.equal(current.serialize(anchors, updatedAtMs), JSON.stringify({schemaVersion: 1, updatedAtMs, anchors}) + '\n');
const own = Array.from({length: 25}, (_, i) => {
    const [id, createdTimestamp] = anchors[anchors.length - 1 - i * 3];
    return {id, createdTimestamp};
});
const fresh = {id: String(BigInt(own[0].id) + 1n), createdTimestamp: own[0].createdTimestamp + 100};
current.reset(anchors);
assert.equal(current.capture(own), 0);
assert.equal(current.capture([fresh]), 1);
assert.equal(current.capture([fresh]), 0);
assert.equal(current.estimate(fresh.id).createdAtMs, fresh.createdTimestamp);
console.log('Listing lookup, interpolation, cache invalidation, merge, retention and serialization checks passed.');
if (before) {
    let seed = 77;
    function random(limit) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed % limit;
    }
    for (let i = 0; i < 250; i++) {
        const base = [], extra = [];
        for (let j = 1; j < 100; j++) {
            const time = j * 60000000;
            if (random(3)) base.push([String(j), time]);
            if (random(3)) extra.push([String(j), Math.max(1, time + (random(6) - 3) * 60000000)]);
        }
        for (const api of [current, before]) api.reset(base, extra);
        assert.deepEqual(current.rebuild(), before.rebuild());
        assert.deepEqual(current.merge(base, extra), before.merge(base, extra));
        const keep = new Set(extra.slice(0, random(10)).map(([id]) => id));
        const limit = random(90);
        assert.deepEqual(current.compact(base, keep, limit), before.compact(base, keep, limit));
        assert.deepEqual(current.normalize([...extra, ...base]), before.normalize([...extra, ...base]));
        for (let j = 1; j <= 100; j++) assert.deepEqual(current.estimate(j), before.estimate(j));
    }
    assert.equal(current.serialize(anchors, updatedAtMs), before.serialize(anchors, updatedAtMs));
    console.log('250 differential batches and 25,000 duration estimates agree. Snapshot rows:', anchors.length);
    const additions = [[fresh.id, fresh.createdTimestamp]];
    const protectedIds = new Set(own.map(row => row.id));
    for (const [name, fn, batch] of [
        ['validate snapshot', h => h.normalize(anchors), 2],
        ['capture 25 existing listings', h => h.capture(own), 500],
        ['rebuild with one new listing', h => h.rebuild(), 5],
        ['compact by one row', h => h.compact(anchors, protectedIds, anchors.length - 1), 3],
        ['serialize snapshot', h => h.serialize(anchors, updatedAtMs), 1]
    ]) {
        for (const api of [current, before]) api.reset(anchors, additions);
        assert.deepEqual(fn(current), fn(before));
        const times = [[], []];
        for (let i = 0; i < 9; i++) {
            for (const k of i % 2 ? [0,1] : [1,0]) {
                const h = k ? current : before;
                const count = k ? batch : 1;
                const start = performance.now();
                for (let j = 0; j < count; j++) fn(h);
                times[k].push((performance.now() - start) / count);
            }
        }
        const [a, b] = times.map(group => group.sort((x, y) => x - y)[4]);
        console.log(`${name}: ${a.toFixed(4)} -> ${b.toFixed(4)} ms, ${(a / b).toFixed(2)}x`);
    }
}
