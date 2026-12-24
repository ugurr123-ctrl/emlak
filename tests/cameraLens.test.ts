import test from 'node:test';
import assert from 'node:assert/strict';
import {findUltraWide,findStandardRear,acceptsHalfZoom,effectiveCameraZoom,isUltraWideLabel} from '../src/services/cameraLens';
test('ultra wide detected only from explicit physical label, not device order',()=>{
  assert.equal(findUltraWide([{deviceId:'a',label:'Back Camera'},{deviceId:'b',label:'Front Camera'}]),undefined);
  const devices=[{deviceId:'c',label:'Back Telephoto Camera'},{deviceId:'b',label:'Back Ultra Wide Camera'},{deviceId:'a',label:'Back Camera'}];
  assert.equal(findUltraWide(devices)?.deviceId,'b');assert.equal(findStandardRear(devices)?.deviceId,'a');
  assert.equal(isUltraWideLabel('Arka Ultra Geniş Kamera'),true);
  assert.equal(findUltraWide([{deviceId:'x',label:'Front Ultra Wide Camera'}]),undefined);
  assert.equal(findUltraWide([{deviceId:'',label:'Ultra Wide Camera'}]),undefined);
});
test('hardware half-zoom only if exact factor supported, then digital multiplier is honest',()=>{
  assert.equal(acceptsHalfZoom({min:1,max:5,step:.1}),false);
  assert.equal(acceptsHalfZoom({min:0.5,max:4,step:.1}),true);
  assert.equal(acceptsHalfZoom({min:.3,max:4,step:.3}),false);
  assert.equal(acceptsHalfZoom(undefined),false);
  assert.equal(effectiveCameraZoom(.5,1),.5);assert.equal(effectiveCameraZoom(.5,2),1);
});
