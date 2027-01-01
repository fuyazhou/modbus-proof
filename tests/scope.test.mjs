import test from 'node:test';
import assert from 'node:assert/strict';
import proof from '../docs/core.js';
const point = {unitId:1, fc:4, address:0, type:'uint16', order:'AB', scale:0.1, unit:'V'};
const custom = (...cases)=>proof.needsCustomReview({cases});
test('RTU scope counts distinct register interpretations, not repeated trials', () => {
  const ten=Array.from({length:10},(_,address)=>({...point,address}));
  assert.equal(custom(...ten),false);
  assert.equal(custom(...ten,{...point,id:'another',expected:50,transport:'rtu'}),false);
  for (const change of [{address:10},{unitId:2},{fc:3},{order:'BA'},{scale:1},{unit:'mV'},{type:'int16'}])
    assert.equal(custom(...ten,{...point,...change}),true);
});
test('any TCP case needs custom review',()=>{
  const tcp={...point,transport:'tcp'};
  assert.equal(custom(tcp),true);
  assert.equal(custom(point,tcp),true);
});
