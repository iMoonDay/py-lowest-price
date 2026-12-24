import test from 'node:test'
import assert from 'node:assert/strict'
import { Lowest } from '../src/live.ts'
import { priceGap } from '../src/gap.ts'
import { recordCheck } from '../src/history.ts'
const row = (keyPrice,stock=1,ccy='CNY') => ({keyPrice,stock,ccy})

test('ties stop immediately, and one seller with several keys counts once', () => {
  assert.deepEqual(new Lowest().add([row(3,4),row(3),row(8)],false),{amount:300,second:300})
  assert.deepEqual(new Lowest().add([row(3,4)],true),{amount:300})
  const book = new Lowest()
  assert.equal(book.add([row(1,0),row(2,10)],false),undefined)
  assert.equal(book.add([row(3,0),row(3,1,'USD'),row('bad')],false),undefined)
  assert.deepEqual(book.add([row(4)],false),{amount:200,second:400})
  const invalid = new Lowest()
  invalid.add([row(5)], false)
  assert.throws(()=>invalid.add([row(4)], true),/Unsorted/)
})
test('gap boundaries in cents, ties and old data',()=>{
  for (const [amount, second, level] of [
    [40,50],[150,200,'clear'],[100,300,'extreme'],[400,500,'clear'],
    [1500,2000,'clear'],[7900,9900,'extreme'],[8500,10000,'clear'],
    [19000,20000],[7900,7900],[120,150,'clear'],[121,150],
    [4500,5000,'clear'],[4501,5000],[65,100,'clear'],[130,200,'extreme'],
    [4000,5000,'extreme'],[4001,5000,'clear'],[100],[100,70]
  ]) assert.equal(priceGap({amount,second})?.level,level, String(amount))
})
test('history stores both amounts even for equal offers',async()=>{
  let saved
  const checked=await recordCheck('1:subid:2',{key:{amount:100,second:100}},async (_,point)=>{saved=point;return true})
  assert.equal(saved.second,100)
  assert.equal(checked.matchesLow,true)
})
