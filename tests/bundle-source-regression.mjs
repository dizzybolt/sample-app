import assert from 'node:assert/strict'
import { checkBundleSource, isBundleLookupBlocked } from '../lib/sku/bundle-source.ts'
const map=(item_no,sku='M1_02_095')=>({id:item_no,item_no,single_no:'0001',sku,model_name:'M1',color_code:'02',color_name:'Black',size_code:'095'})
const source=(item_no,sku='M1_02_095',option_type='3',supply_status='1',linked_product_code=null)=>({item_no,single_no:'0001',sku,option_type,supply_status,linked_product_code})
const check=checkBundleSource([map('1'),map('2'),map('3'),map('4'),map('5'),map('6','SET_M1_02_095'),map('7'),map('8')],
  [source('1'),source('2','M2_02_095'),source('4','M1_02_095','1'),source('5','M1_02_095','3','3'),source('6','SET_M1_02_095'),source('7','M1_02_095','3','2'),source('8','M1_02_095','3','1','100-0001:1')])
assert.deepEqual(check.mappings.map(x=>x.item_no),['1','7'])
assert.deepEqual(check.excluded,{missing:1,changed:1,inactiveOrIndirect:4})
assert.equal(checkBundleSource([map('1')],[]).mappings.length,0)
console.log('PASS: bundle source exact match, changed/absent pair, set/indirect/unused guard, out-of-stock direct option')

assert.equal(isBundleLookupBlocked([{lookupBlocked:false}],false),false)
assert.equal(isBundleLookupBlocked([{lookupBlocked:false}],true),true)
assert.equal(isBundleLookupBlocked([{lookupBlocked:false},{lookupBlocked:true}],false),true)
assert.equal(isBundleLookupBlocked([{lookupBlocked:false},{lookupBlocked:false}],false),false)
console.log('PASS: pending/failed lookup blocks all bundle output, including partial multi-group results')
