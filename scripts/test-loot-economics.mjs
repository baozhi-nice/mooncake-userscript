// Exercise the same production pricing and inference functions as the row and merge UI.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readEnhancementSource } from './lib/enhancement-cache-harness.mjs';

const { functions } = await readEnhancementSource();
const item = '/items/knights_aegis', metal = '/items/knights_ingot', mirror = '/items/mirror_of_protection';
const market = { marketData: {
    [item]: { 0: { a: 100 }, 10: { a: 300 }, 11: { a: 400 }, 12: { a: 500 } },
    [metal]: { 0: { a: 7 }, 1: { a: 12 } }, [mirror]: { 0: { a: 2 } }
} };
let rate = 10;
const c = vm.createContext({
    isZH: true, t: {}, MOONCAKE_MARKET_SELL_TAX_RATE: .04,
    getSuperEnhanceMinLevel: () => 5,
    getPlayerEnhanceParams: () => ({ conservation: rate }),
    getItemName: v => v, formatNumber: String,
    mooncakeGetMarketAskPrice: (id, m) => m.marketData[id]?.[0]?.a || 0,
    mooncakeGetPositivePrice: n => n > 0 ? n : 0, mooncakeTrackMarketPriceRead() {},
    mooncakeResolveGenericBaseItemPrice: () => ({price:100}),
    findBestProtectLevel: (id, level) => ({
        totalCost: 100+10*level, perActionCost: 1, minProtectCost: 2, protectionItemHrid: mirror, protectAt: 6
    }),
    Enhancelate: (id, target, p) => ({ actions:100, protectCount:p >= target ? 0 : 10 }),
    mooncakeLootLedgerFor: record => record?.fixture || null
});
for (const name of ['mooncakeGetMarketSellTaxRate','mooncakeGetMarketNetSaleUnitPrice',
    'mooncakeProtectionConsumption','getExpectedTotalCostToLevel','mooncakeResolveEnhancementStartItemPrice',
    'getMergeEquipmentUnitCost','getMergeFinalUnitValue','getActualProtectionInference',
    'mooncakeLootEconomics','mooncakeLootProtectionText','calculateMergeEconomics']) {
    assert(functions.has(name), name);
    vm.runInContext(functions.get(name), c);
}
const row = (startLevel,drops,targetLevel,success,protectAt,hrid=metal) => ({
    parsedData:{itemHrid:item,startLevel,drops,duration:1800,enhanceCount:Object.values(drops).reduce((a,b)=>a+b,0),
        protectionHrid:hrid,protectionLevel:0,rawRecord:{}},
    config:{targetLevel,success,protectAt}
});
const calc = r => c.mooncakeLootEconomics(r.parsedData,r.config,market);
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
const noTime = row(9,{10:1},10,true,6);
noTime.parsedData.duration=0;
const incomplete = merge([three,noTime],{separate:true});
assert.equal(incomplete.actualHourlyWage,null);
assert.equal(incomplete.expectedHourlyWage,null);
assert.equal(incomplete.duration,null);
assert.equal(merge([one,three],{separate:true}).expectedDuration,240000);
const historic = row(0,{0:974,1:555,2:275,3:153,4:66,5:49,6:30,7:20,8:12,9:7,10:4,11:1},12,false,6);
assert.equal(calc(historic).triggered,46);
assert.match(c.mooncakeLootProtectionText(calc(historic)),/节用 —/);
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
assert.match(c.mooncakeLootProtectionText(calc(historic)),/节用 ≥1/);
historic.parsedData.rawRecord.fixture={...partial,covered:2145};
assert.equal(calc(historic).triggered,4,'only one protection can be missing for one uncovered tick');
historic.parsedData.rawRecord.fixture={complete:true,covered:2146,triggered:50,consumed:42,saved:8};
assert.equal(calc(historic).actualProtectCount,42);
assert.match(c.mooncakeLootProtectionText(calc(historic)),/实扣 42 · 节用 8/);
assert.equal(merge([historic]).actualProtectCost,294);
rate=0;
assert.equal(calc(historic).actualProtectCount,42);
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
const bare=row(0,{0:1,1:1},2,false,2,null);
assert.equal(calc(bare).triggered,0);
assert.equal(calc(bare).expectedProtectCost,0);
const fallback={...three,parsedData:{...three.parsedData,protectionHrid:null,rawRecord:null}};
assert.equal(calc(fallback).actualProtectCost,2);
fallback.parsedData.drops={};
assert.equal(calc(fallback).actualProtectCount,null);
assert.equal(merge([fallback]).actualHourlyWage,null);
console.log('PASS loot row/merge, super, real distribution, protection identity, partial and complete records, mixed prices, missing quotes, hourly and tax');
