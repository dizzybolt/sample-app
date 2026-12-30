import assert from 'node:assert/strict'
import { getInventoryImageTarget, getImageTarget, resolveProductImage, fetchProductImageMap } from '../lib/product-images.ts'
import { otpDelivery } from '../lib/auth/otp.ts'
const normal = getInventoryImageTarget('TEST123_1_090')
const set = getInventoryImageTarget('TEST123_090')
const mapped = getInventoryImageTarget('OTHER_02_090', {model_name:'TEST123',color_code:'01'})
assert.equal(getImageTarget(normal).imageKey,'TEST123_01')
assert.equal(getImageTarget(set).imageKey,'TEST123')
assert.equal(getImageTarget(mapped).imageKey,'TEST123_01')
const map = new Map([['TEST123','model-url'],['TEST123_01','color-url']])
assert.equal(resolveProductImage(map,normal),'color-url')
assert.equal(resolveProductImage(map,set),'model-url')
assert.equal(resolveProductImage(map,getInventoryImageTarget('UNKNOWN_01_090')),null)
const queries=[]
const mock={from(name){let scope,keys;return {select(){return this},eq(key,value){if(key==='image_scope')scope=value;return this},in(key,values){keys=values;queries.push({name,scope,key,keys});return Promise.resolve({data:scope==='MODEL'?[{model_name:'TEST123',image_url:'model-url'}]:[{image_key:'TEST123_01',image_url:'color-url'}],error:null})}}}}
const loaded=await fetchProductImageMap(mock,[normal,set,mapped])
assert.equal(resolveProductImage(loaded,normal),'color-url')
assert.equal(resolveProductImage(loaded,set),'model-url')
assert.equal(queries.length,2)
assert.equal(otpDelivery(null),'accepted')
assert.equal(otpDelivery({status:429,code:'over_email_send_rate_limit'}),'retry')
assert.equal(otpDelivery({code:'over_request_rate_limit'}),'retry')
assert.equal(otpDelivery({status:500,code:'unexpected_failure'}),'unavailable')
console.log('PASS: inventory mapped/unmapped/set SKU image fallback, actual lookup, OTP success/rate-limit/service-error classification')
