import assert from 'node:assert/strict'
import { allocateBundleStock, stockComponentKey } from '../lib/sku/bundle-stock.ts'
const row=(key,qty,extra={})=>({itemNo:key,singleNo:'0001',modelName:key,colorCode:'02',size:'095',stockQty:String(qty),...extra})
const A=row('A',11), B=row('B',7), C=row('C',1)
assert.deepEqual(allocateBundleStock([[A,A]],'equal'),[5])
assert.deepEqual(allocateBundleStock([[A,A]],'partner'),[5])
assert.deepEqual(allocateBundleStock([[A,A,A]],'partner'),[3])
assert.deepEqual(allocateBundleStock([[A,B]],'partner'),[7])
assert.deepEqual(allocateBundleStock([[C,C]],'equal'),[0])
assert.deepEqual(allocateBundleStock([[row('A',0),B]],'equal'),[0])
assert.deepEqual(allocateBundleStock([[row('A',-2),B]],'partner'),[0])
assert.deepEqual(allocateBundleStock([[row('A','Infinity'),B]],'partner'),[0])
assert.equal(stockComponentKey(A),stockComponentKey(row('different-pair',8,{modelName:'a',size:'95',colorCode:'2'})))
assert.deepEqual(allocateBundleStock([[A,row('different-pair',8,{modelName:'a',size:'95',colorCode:'2'})]],'partner'),[4])
assert.deepEqual(allocateBundleStock([[A,row('A',11,{modelName:'B'})]],'partner'),[0])
function verify(combinations,mode){
  const out=allocateBundleStock(combinations,mode)
  const consumed=new Map(),stock=new Map()
  for(let i=0;i<combinations.length;i++){
    assert.ok(Number.isSafeInteger(out[i])&&out[i]>=0)
    for(const r of combinations[i]){
      const k=stockComponentKey(r)
      stock.set(k,Math.min(stock.get(k)??Infinity,Math.max(0,Math.floor(Number(r.stockQty)))))
      consumed.set(k,(consumed.get(k)??0)+out[i])
    }
  }
  for(const [k,v] of consumed) assert.ok(v<=stock.get(k),`${k}: ${v} > ${stock.get(k)}`)
  assert.deepEqual(allocateBundleStock(combinations,mode),out)
  return out
}
for(let a=0;a<=20;a++)for(let b=0;b<=15;b++)for(let c=0;c<=8;c++){
  const x=row('A',a),y=row('B',b),z=row('C',c)
  const pairs=[[x,x],[x,y],[x,z],[y,y],[y,z],[z,z]]
  verify(pairs,'equal')
  verify([[x,x,z],[x,y,z],[y,y,z],[x,z,z],[y,z,z]],'partner')
}
assert.equal(verify([[C,row('D',1)],[C,row('E',1)],[row('D',1),row('E',1)]],'equal').reduce((a,b)=>a+b,0),1)
console.log('PASS: 1+1 and repeated-component unit conversion, aliases, conflicting pairs, zero stock, deterministic stock conservation across 6,048 combinations of stock scenarios')
