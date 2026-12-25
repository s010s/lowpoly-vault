import test from 'node:test';import assert from 'node:assert/strict';import {initialWheelPosition as pos} from '../initial-wheel-position.js';
const opts={count:1000,height:896,slot:128};
test('initial elected selection stays visible without disturbing browsing positions',()=>{
  assert.equal(pos({...opts,index:513,saved:77184}),65664);
  assert.equal(pos({...opts,index:513,saved:65536}),65536);
  assert.equal(pos({...opts,index:513,saved:65664}),65664);
  assert.equal(pos({...opts,index:513}),65664);
  assert.equal(pos({...opts,index:0,saved:80000}),0);
  assert.equal(pos({...opts,index:999,saved:0}),999*128);
  assert.equal(pos({...opts,index:513,saved:-50}),65664);
});
test('filtered-out or unmeasurable list and edge bounds',()=>{
  assert.equal(pos({...opts,index:-1,saved:700}),700);
  assert.equal(pos({...opts,index:-1,saved:999999}),999*128);
  assert.equal(pos({...opts,index:-1,count:0,saved:100}),0);
  assert.equal(pos({...opts,index:513,height:0,saved:77184}),65664);
  assert.equal(pos({...opts,index:0,count:1,saved:12345}),0);
  assert.equal(pos({...opts,index:513,saved:NaN}),65664);
});
