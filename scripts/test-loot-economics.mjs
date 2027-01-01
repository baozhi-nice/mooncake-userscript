// Exercise the same production pricing and inference functions as the row and merge UI.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { source, functions } = await readEnhancementSource();
const item = '/items/knights_aegis', metal = '/items/knights_ingot', mirror = '/items/mirror_of_protection';
const market = { marketData: {
    [item]: { 0: { a: 100 }, 10: { a: 300 }, 11: { a: 400 }, 12: { a: 500 } },
    [metal]: { 0: { a: 7 }, 1: { a: 12 } }, [mirror]: { 0: { a: 2 } }
} };
let rate = 10;
const c = vm.createContext({
    isZH: true, MOONCAKE_MARKET_SELL_TAX_RATE: .04,
    getSuperEnhanceMinLevel: () => 5,
    getPlayerEnhanceParams: () => ({ conservation: rate }),
    getItemName: v => v,
    mooncakeGetMarketAskPrice: (id, m) => m.marketData[id]?.[0]?.a || 0,
    mooncakeGetPositivePrice: n => n > 0 ? n : 0, mooncakeTrackMarketPriceRead() {},
    mooncakeResolveGenericBaseItemPrice: () => ({price:100}),
    findBestProtectLevel: (id, level) => ({
        totalCost: 100+10*level, perActionCost: 1, minProtectCost: 2, protectionItemHrid: mirror, protectAt: 6
    }),
    Enhancelate: (id, target, p) => ({ actions:100, protectCount:p >= target ? 0 : 10 }),
    mooncakeLootLedgerFor: record => record?.fixture || null
});
vm.runInContext(source.slice(source.indexOf('const i18n ='),source.indexOf('const CONFIG_KEY =')),c);
vm.runInContext(source.slice(source.indexOf('const MOONCAKE_MARKET_BIN_GAP_UNIT_TIERS ='),source.indexOf('function mooncakeSnapMarketPrice(')),c);
for (const name of ['mooncakeGetMarketSellTaxRate','mooncakeGetMarketNetSaleUnitPrice',
    'formatNumber','mooncakeLootAmount','mooncakeLootCostSummary','mooncakeLootRowValuation',
    'mooncakeProtectionConsumption','getExpectedTotalCostToLevel','mooncakeResolveEnhancementStartItemPrice',
    'getMergeEquipmentUnitCost','getMergeFinalUnitValue','getActualProtectionInference',
    'analyzeEnhancementResult','applyPreferredTarget','mooncakeMergedLootDefaults','calculateMergedEnhancements',
    'mooncakeLootEconomics','mooncakeLootProtectionText','mooncakeLootConfirmedProtectionText','mooncakeLootBatchPlan','calculateMergeEconomics']) {
    assert(functions.has(name), name);
    vm.runInContext(functions.get(name), c);
}
const row = (startLevel,drops,targetLevel,success,protectAt,hrid=metal) => ({
    parsedData:{itemHrid:item,startLevel,drops,duration:1800,enhanceCount:Object.values(drops).reduce((a,b)=>a+b,0),
        protectionHrid:hrid,protectionLevel:0,rawRecord:{}},
    config:{targetLevel,success,protectAt}
});
const calc = r => c.mooncakeLootEconomics(r.parsedData,r.config,market);
// Exercise the popup entry point. The last segment alone looks like a +10
// completion, but the same item already visited +11 four times before that.
{
    const first = row(0, {0:2565,1:1445,2:741,3:408,4:195,5:162,6:107,7:57,8:39,9:22,10:11,11:4},12,false,7);
    const last = row(5, {0:842,1:475,2:248,3:118,4:63,5:49,6:38,7:26,8:16,9:8,10:1},10,true,7);
    first.parsedData.rawRecord.startTime = '2027-01-01T00:00:00Z';
    last.parsedData.rawRecord.startTime = '2027-01-01T07:00:00Z';
    first.parsedData.duration = 24282;
    last.parsedData.duration = 7880;
    const snapshot = structuredClone([first,last]);
    let entries, popup, preferences = [];
    Object.assign(c, {
        mooncakeMergedCalculationGeneration: 0, getMarketData: () => market,
        getGlobalPreferenceLevels: () => preferences, getSelectedEntries: () => entries.slice(),
        mooncakeWaitForEnhancementRoutePrewarm: async (_,level,options) => level >= 12 && options.isCurrent(),
        showMergeResultPopup: data => { popup = data; }
    });
    for (const order of [[last,first],[first,last]]) {
        entries = order.map(data => ({data}));
        popup = null;
        await c.calculateMergedEnhancements();
        assert.equal(popup.targetLevel,12);
        assert.equal(popup.success,false);
        assert.equal(popup.mergedDrops[11],4);
        assert.equal(popup.totalEnhanceCount,7640);
        const recorded = c.calculateMergeEconomics(popup,popup.targetLevel,popup.success,null,market);
        assert.equal(recorded.actualProtectCount,115);
        assert.equal(recorded.actualMaterialCost,7640);
        assert.equal(recorded.duration,32162);
        assert.equal(recorded.actualHourlyWage,null);
        const simulated = c.calculateMergeEconomics(popup,12,true,null,market,{simulateSuccess:true});
        assert.equal(simulated.finalValue,500);
        assert.equal(simulated.actualTotalCost,recorded.actualTotalCost);
        assert.equal(simulated.actualHourlyWage,(480-recorded.actualTotalCost)*3600/32162);
    }
    preferences = [10,13];
    await c.calculateMergedEnhancements();
    assert.equal(popup.targetLevel,13);
    assert.deepEqual([first,last],snapshot);

    const defaults = (rows,drops) => ({...c.mooncakeMergedLootDefaults(rows,drops,[])});
    const once = row(9,{9:2,11:1},11,true,7);
    const earlier = row(0,{9:2},10,false,7);
    assert.deepEqual(defaults([earlier,once],{9:4,11:1}),{targetLevel:11,success:true});
    assert.deepEqual(defaults([once,once],{9:4,11:2}),{targetLevel:12,success:false});
    assert.deepEqual(defaults([once,last],{...last.parsedData.drops,11:1}),{targetLevel:12,success:false});
    const downgrade = row(11,{10:1},12,false,7);
    assert.deepEqual(defaults([once,downgrade],{9:2,10:1,11:1}),{targetLevel:12,success:false});
    const cap = row(19,{20:1},20,true,7);
    assert.deepEqual(defaults([once,cap],{9:2,11:1,20:1}),{targetLevel:20,success:true});
    const manual = structuredClone(last);
    manual.config.hasCustomTarget = true;
    assert.deepEqual(defaults([first,manual],popup.mergedDrops),{targetLevel:10,success:true});
    const tracked = structuredClone(last);
    tracked.parsedData.rawRecord.fixture = {targetLevel:10,endLevel:10};
    assert.deepEqual(defaults([first,tracked],popup.mergedDrops),{targetLevel:12,success:false});
    const jump = row(9,{11:1},10,true,7);
    jump.parsedData.rawRecord.fixture = {targetLevel:10,endLevel:11};
    assert.deepEqual(defaults([earlier,jump],{9:2,11:1}),{targetLevel:10,success:true});
}
console.log('PASS chronological merge defaults, repeated peaks, preferences, explicit targets and unchanged spend');
const merge = (rows,options={}) => c.calculateMergeEconomics({
    rows,itemHrid:item, totalEnhanceCount:rows.reduce((n,r)=>n+r.parsedData.enhanceCount,0)
},rows.at(-1).config.targetLevel,rows.at(-1).config.success,null,market,options);
const one = row(9,{10:1},10,true,6);
assert.equal(calc(one).triggered,0);
assert.equal(merge([one]).actualProtectCount,0);
assert.equal(merge([one]).originalCost,190);
assert.equal(merge([one]).actualTotalCost,191);
assert.equal(merge([one]).profit,97);
assert.equal(merge([one]).actualHourlyWage,194);
assert.equal(merge([one]).expectedDuration,180000);
assert.equal(merge([one]).expectedHourlyWage,-1.3);
const jump = row(9,{11:1},10,true,6);
assert.equal(calc(jump).triggered,0);
assert.equal(merge([jump]).finalValue,400);
assert.equal(merge([jump]).expectedNet,288);
assert.equal(merge([jump]).actualHourlyWage,386);
const resume = merge([row(8,{9:1},10,false,6),jump]);
assert.equal(resume.originalCost,180);
assert.equal(resume.finalValue,400);
assert.equal(resume.actualHourlyWage,202);
assert.equal(merge([row(9,{8:1},10,true,6)]).actualHourlyWage,null,'known failure cannot be sold at +10');
assert.equal(calc(row(9,{8:1},10,false,6)).triggered,1);
assert.equal(calc(row(9,{0:1},10,false,10)).triggered,0);
assert.equal(calc(row(9,{8:1,9:1,10:1},12,false,8)).triggered,2);
assert.equal(calc(row(9,{8:1,9:1},12,false,8)).triggered,1);
const three = row(9,{8:1,9:1,10:1},10,true,8);
assert.equal(calc(three).triggered,1);
assert.equal(merge([three]).actualProtectCost,7);
assert.equal(calc(three).expectedProtectCost,63);
{
    const value = (r, prices=market, cost=c.mooncakeLootEconomics(r.parsedData,r.config,prices)) =>
        c.mooncakeLootRowValuation(r.parsedData,r.config,cost,prices,r.parsedData.startLevel>=5);
    const normal = row(0,{10:1},10,true,6,null);
    assert.equal(value(normal).netGain,187);
    assert.equal(value(normal,market,{...calc(normal),baseItemPrice:120}).netGain,167);
    assert.equal(value(one).netGain,97);
    assert.equal(value(jump).netGain,193,'use the actual blessed end level');
    const saved = structuredClone(three);
    saved.parsedData.rawRecord.fixture = {complete:true,covered:3,triggered:1,saved:1,endLevel:10};
    assert.equal(value(three).netGain,88);
    assert.equal(value(saved).netGain,95,'deduct the confirmed saving exactly once');
    for (const r of [normal,row(3,{10:1},10,true,6),one,jump,three,saved]) {
        assert.equal(value(r).netGain,merge([r]).profit,'single record and merge must agree');
    }
    const quote = q => ({marketData:{...market.marketData,[item]:{...market.marketData[item],10:q}}});
    assert.equal(value(one,quote({a:199})).netGain,0,'break-even after rounding down tax');
    assert.equal(value(one,quote({b:150})).netGain,-47);
    assert.equal(value(one,quote({})).netGain,null,'missing sale quote');
    assert.equal(value(three,{marketData:{[item]:market.marketData[item]}}).netGain,null,'missing protection price');
    assert.equal(value(row(0,{9:1},10,false,6)).netGain,null);
    const failed = value(row(9,{8:1},10,true,6));
    assert.equal(failed.netGain,null,'an observed loss cannot be priced as a successful sale');
    assert.equal(failed.gain,-18,'super enhancement keeps the before-tax change in details');
}
console.log('PASS mobile net gain, ordinary and super enhancement, known saves, losses and missing prices');
const noTime = row(9,{10:1},10,true,6);
noTime.parsedData.duration=0;
const incomplete = merge([three,noTime],{separate:true});
assert.equal(incomplete.actualHourlyWage,null);
assert.equal(incomplete.expectedHourlyWage,null);
assert.equal(incomplete.duration,null);
assert.equal(merge([one,three],{separate:true}).expectedDuration,240000);

// Three sessions, one hypothetical +13. The last observed failure remains a failure.
{
    const quotes = {marketData:{...market.marketData,[item]:{...market.marketData[item],13:{a:501},14:{a:900}}}};
    const rows = [row(9,{8:1,9:1,10:1},10,true,8),row(10,{11:1},11,true,7),row(11,{10:1},12,false,8,mirror)];
    const simulate = (parts=rows, prices=quotes, target=13) => c.calculateMergeEconomics({
        rows:parts,itemHrid:item,totalEnhanceCount:parts.reduce((n,r)=>n+r.parsedData.enhanceCount,0)
    },target,false,null,prices,{simulateSuccess:true});
    const before = merge(rows,{separate:true});
    const snapshot = structuredClone(rows);
    assert.equal(before.completedCount,2);
    assert.equal(before.finalValue,null);
    const result = simulate();
    assert.equal(result.simulateSuccess,true);
    assert.equal(result.completedCount,1);
    assert.equal(result.originalCost,190);
    assert.equal(result.costs[2].observedEnd,10);
    const paused = row(9,{8:1,9:1,10:1},12,false,8);
    assert.equal(calc(paused).actualProtectCount,2);
    assert.equal(simulate([paused,...rows.slice(1)]).costs[0].actualProtectCount,1,
        'use the next start at +10 to close the first interval');
    assert.equal(result.actualProtectCost,7+2);
    assert.equal(result.actualTotalCost,190+5+7+2);
    assert.equal(result.duration,5400);
    assert.equal(result.finalValue,501);
    assert.equal(result.netFinalValue,480);
    assert.equal(result.profit,276);
    assert.equal(result.actualHourlyWage,184);
    assert.equal(result.expectedActions,100);
    assert.equal(result.expectedDuration,108000);
    assert.equal(result.expectedTotalCost,190+100+63);
    assert.equal(result.expectedHourlyWage,127/30);

    const unfinished = row(11,{10:2,11:1},12,false,8,mirror);
    const resumed = [...rows.slice(0,2),unfinished];
    for (const target of [12,13,14]) {
        const last = simulate(resumed,quotes,target).costs[2];
        assert.equal(last.actualProtectCount,2,'a simulated end must not change inferred protection use');
        assert.equal(last.actualProtectCost,4);
    }
    const overshoot = row(12,{14:1},13,true,8);
    assert.equal(simulate([overshoot]).finalValue,501,'price the selected +13 even when the record jumped to +14');
    const missing = simulate(rows,market);
    assert.equal(missing.finalValue,null);
    assert.equal(missing.profit,null);
    assert.equal(missing.actualHourlyWage,null);
    assert.equal(missing.expectedHourlyWage,null);
    const untimed = structuredClone(rows);
    untimed[1].parsedData.duration = 0;
    const noDuration = simulate(untimed);
    assert.equal(noDuration.profit,276);
    assert.equal(noDuration.actualHourlyWage,null);
    assert.equal(noDuration.expectedHourlyWage,null);
    assert.deepEqual(rows,snapshot);
    assert.deepEqual(merge(rows,{separate:true}),before,'exiting simulation restores independent valuation');
}

const historic = row(0,{0:974,1:555,2:275,3:153,4:66,5:49,6:30,7:20,8:12,9:7,10:4,11:1},12,false,6);
assert.equal(calc(historic).triggered,46);
assert.equal(c.mooncakeLootProtectionText(calc(historic)), '保护数量 46 · 估计节用 4.6 个 ＜0.01M');
assert.equal(calc(historic).actualProtectCost,322);
assert.equal(merge([historic]).actualHourlyWage,null);
historic.config.protectAt=7;
assert.equal(calc(historic).triggered,28);
const split = merge([historic,three],{separate:true});
assert.equal(split.actualProtectCost,203);
assert.equal(split.actualProtectCount,29);
assert.equal(split.actualHourlyWage,null);
three.parsedData.protectionLevel=1;
assert.equal(calc(three).actualProtectCost,12);
three.parsedData.protectionLevel=2;
assert.equal(calc(three).actualProtectCost,null);
assert.equal(merge([three]).actualHourlyWage,null);
three.parsedData.protectionLevel=0;
const partial={complete:false,covered:10,triggered:3,consumed:2,saved:1};
historic.parsedData.rawRecord.fixture=partial;
assert.equal(calc(historic).actualProtectCount,27);
assert.equal(calc(historic).saved,1);
assert.equal(calc(historic).estimatedSaved,2.8,'do not add confirmed saves on top of the theoretical estimate');
assert.equal(c.mooncakeLootConfirmedProtectionText(calc(historic)),'已确认节用 1 个');
historic.parsedData.rawRecord.fixture={...partial,covered:2145};
assert.equal(calc(historic).triggered,4,'only one protection can be missing for one uncovered tick');
historic.parsedData.rawRecord.fixture={complete:true,covered:2146,triggered:50,consumed:42,saved:8};
assert.equal(calc(historic).actualProtectCount,42);
assert.equal(c.mooncakeLootConfirmedProtectionText(calc(historic)),'实扣 42 个 · 已确认节用 8 个');
assert.equal(calc(historic).estimatedSaved,5);
assert.equal(merge([historic]).actualProtectCost,294);
rate=0;
assert.equal(calc(historic).actualProtectCount,42);
assert.equal(c.mooncakeLootProtectionText(calc(historic)), '保护数量 50 · 估计节用 0 个 0.00M');
assert.equal(calc(historic).expectedProtectCost,70);
const another=row(9,{8:1,9:1,10:1},10,true,8,mirror);
const multi=merge([three,another],{multiMode:true,completedCount:2});
assert.equal(multi.actualProtectCost,9);
assert.equal(multi.originalCost,380);
assert.equal(multi.netFinalValue,576);
assert.equal(multi.actualHourlyWage,181);
assert.equal(merge([three,another],{separate:true}).actualHourlyWage,181);
const twoInOne = row(9,{8:2,9:2,10:2},10,true,8);
assert.equal(merge([twoInOne],{multiMode:true}).originalCost,380);
assert.equal(merge([twoInOne],{multiMode:true}).actualProtectCount,2);
assert.equal(merge([row(9,{8:1},10,false,8),twoInOne],{multiMode:true}).actualHourlyWage,null);

// Split sessions should not create extra bases. Manual counts affect only
// the finished items and their expected costs, never the historical ledger.
{
    const toNine = {1:1,2:1,3:1,4:1,5:1,6:1,7:1,8:1,9:1};
    const first = row(0,toNine,9,true,8);
    const second = row(9,{10:1},10,true,8);
    const third = row(0,{...toNine,10:1},10,true,8);
    const parts = [first,second,third];
    const auto = c.mooncakeLootBatchPlan(parts);
    assert.equal(auto.count,2);
    assert.deepEqual([...auto.ends],[0,1,1]);
    const grouped = merge(parts,{multiMode:true});
    assert.equal(grouped.completedCount,2);
    assert.equal(grouped.originalCost,200);
    assert.equal(grouped.duration,5400);
    assert.equal(grouped.expectedDuration,100*(3600/10 + 1800/10));
    assert.equal(merge(parts).originalCost,100);
    assert.equal(merge([third,second],{multiMode:true}).originalCost,290);
    assert.equal(merge([third,second],{multiMode:true,completedCount:3,simulateSuccess:true}).originalCost,390);
    assert.equal(merge([third,second],{multiMode:true,completedCount:1,simulateSuccess:true}).originalCost,100);
    const failed = row(9,{8:1},10,false,8);
    assert.equal(c.mooncakeLootBatchPlan([failed,failed]).canUsePeak,false);
    const repeated = row(9,{8:2,9:2,10:2},11,false,8);
    assert.equal(c.mooncakeLootBatchPlan([repeated]).count,2);
    const simulate = n => c.calculateMergeEconomics({rows:[repeated],itemHrid:item,totalEnhanceCount:6},
        12,true,null,market,{multiMode:true,simulateSuccess:true,completedCount:n});
    for (const n of [1,2,3,12]) {
        const value = simulate(n);
        assert.equal(value.originalCost,190*n);
        assert.equal(value.expectedTotalCost,(190+100+70)*n);
        assert.equal(value.netFinalValue,480*n);
        assert.equal(value.actualMaterialCost,6);
        assert.equal(value.actualProtectCount,2);
        assert.equal(value.actualProtectCost,14);
        assert.equal(value.duration,1800);
        assert.equal(value.actualHourlyWage,(290*n-20)*2);
    }
    for (const n of [0,-1,1.5,Infinity,NaN]) assert.equal(simulate(n),null);
    const held = merge([three],{multiMode:true,completedCount:2,simulateSuccess:true});
    const override = c.calculateMergeEconomics({itemHrid:item,rows:[three],totalEnhanceCount:3},
        12,true,10,market,{multiMode:true,completedCount:2,simulateSuccess:true});
    assert.equal(held.actualProtectCount,1);
    assert.equal(override.costs[0].protectAt,10);
    assert.equal(override.actualProtectCount,0);
    assert.equal(three.config.protectAt,8);
}
console.log('PASS batch detection, resumed segments, manual counts, mixed starts and protection overrides');
const bare=row(0,{0:1,1:1},2,false,2,null);
assert.equal(calc(bare).triggered,0);
assert.equal(calc(bare).expectedProtectCost,0);
const fallback={...three,parsedData:{...three.parsedData,protectionHrid:null,rawRecord:null}};
assert.equal(calc(fallback).actualProtectCost,2);
fallback.parsedData.drops={};
assert.equal(calc(fallback).actualProtectCount,null);
assert.equal(merge([fallback]).actualHourlyWage,null);

// A historical row with 24 inferred protection triggers, at the recorded ask.
const flail = row(0,{0:2000,1:1096,2:562,3:283,4:118,5:53,6:41,7:22,8:7,9:2},12,false,7);
market.marketData[metal][0].a=8.67e6;
market.marketData[mirror][0].a=10.32e6;
rate=10;
const label = r => c.mooncakeLootProtectionText(calc(r));
assert.equal(label(flail),'保护数量 24 · 估计节用 2.4 个 20.81M');
assert.equal(calc(flail).actualProtectCost,208.08e6);
const mixed=merge([flail,another],{separate:true});
assert.equal(c.mooncakeLootProtectionText(mixed),'保护数量 25 · 估计节用 2.5 个 21.84M');
assert.equal(mixed.estimatedSavings,21.84e6);
assert.equal(merge([twoInOne],{multiMode:true}).estimatedSaved,.2);
assert.equal(label(bare),'未选保护');
const paid = merge([three,another],{separate:true});
rate=7.5;
assert.equal(label(flail),'保护数量 24 · 估计节用 1.8 个 15.61M');
assert.equal(merge([three,another],{separate:true}).actualHourlyWage,paid.actualHourlyWage);
assert.equal(calc(row(9,{8:1},10,false,8,'/items/philosophers_mirror')).estimatedSaved,0);
flail.parsedData.protectionLevel=2;
assert.equal(label(flail),'保护数量 24 · 估计节用 1.8 个 —');
assert.equal(merge([flail,another],{separate:true}).estimatedSavings,null);
rate=undefined;
assert.equal(label(flail),'保护数量 24 · 估计节用 —');
console.log('PASS theoretical savings, confirmed debits, mixed prices, missing rates and quotes, unchanged realized hourly');
console.log('PASS loot row/merge, super, real distribution, protection identity, partial and complete records, mixed prices, missing quotes, hourly and tax');

// Reproduce the displayed shield costs using a fixed ask and a sample 10% saving rate.
const shield = row(0,{0:2489,1:1379,2:671,3:355,4:159,5:116,6:76,7:46,8:30,9:19,10:12,11:4,12:1},12,true,6);
const perActionCost = 250.852e6 / 5357;
market.marketData[metal][0].a = 3.872e6;
rate = 10;
c.findBestProtectLevel = () => ({ perActionCost, protectAt:6 });
c.Enhancelate = () => ({ actions:187.914e6 / perActionCost, protectCount:382.068e6 / 3.872e6 / .9 });
const summary = (cost, success=true) => c.mooncakeLootCostSummary(cost,success,'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();
const sample = calc(shield);
assert.equal(sample.triggered,115);
assert.equal(summary(sample),'材料 250.852M（x 1.33） 保护 445.28M（x 1.17） 估计节用 11.5 个（44.53M） 总成本 696.132M（x 1.22） 高于期望 126.15M');
assert.match(summary({...sample,actualTotalCost:500e6},false),/总成本 500M（x 0\.88） 目前低于期望 69\.982M/);
assert.match(summary({...sample,actualTotalCost:sample.expectedTotalCost}),/（x 1\.00） 与期望持平$/);
assert.match(summary({...sample,expectedProtectCost:0}),/保护 445\.28M（期望 0）/);
assert.match(summary({...sample,actualProtectCost:0,complete:true}),/保护 0（x 0\.00）/);
assert.match(summary({...sample,actualMaterialCost:1}),/材料 1（x ＜0\.01）/);
assert.match(summary(calc(bare)),/未选保护/);
assert.doesNotMatch(summary({...sample,expectedTotalCost:Infinity,expectedProtectCost:NaN}),/Infinity|NaN|高于期望|低于期望/);
shield.parsedData.rawRecord.fixture={complete:true,covered:5357,triggered:115,consumed:105,saved:10};
assert.match(summary(calc(shield)),/保护 406\.56M.*估计节用 11\.5 个（44\.53M） 总成本 657\.412M（x 1\.15） 高于期望 87\.43M/);
market.marketData[metal][0].a = 0;
assert.match(summary(calc(shield)),/保护 — 估计节用 11.5 个（—） 总成本 —$/);
console.log('PASS loot row cost ratios, total comparison, incomplete records, zero and missing expectations, savings deducted only once');
