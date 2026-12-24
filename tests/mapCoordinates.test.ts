import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMapCoordinates,validCoordinates,inMapBounds} from '../src/services/mapCoordinates';
test('accept valid coordinates and explicit map links, reject invalid and suspicious hosts',()=>{
  assert.deepEqual(parseMapCoordinates('40.915, 29.21'),{lat:40.915,lng:29.21});
  assert.deepEqual(parseMapCoordinates('0; 0'),{lat:0,lng:0});
  assert.deepEqual(parseMapCoordinates('https://www.google.com/maps/@40.9,29.2,15z/data=!3d40.915!4d29.21'),{lat:40.915,lng:29.21});
  assert.deepEqual(parseMapCoordinates('https://www.openstreetmap.org/#map=15/40.915/29.21'),{lat:40.915,lng:29.21});
  assert.equal(parseMapCoordinates('https://maps.app.goo.gl/example'),null);
  assert.equal(parseMapCoordinates('https://google.com.evil.invalid/maps/@40.9,29.2,15z'),null);
  assert.equal(parseMapCoordinates('91, 200'),null);assert.equal(validCoordinates(NaN,1),false);
});
test('bounds support normal and wrapped longitude',()=>{
  assert.equal(inMapBounds(40,29,{north:41,south:39,east:30,west:28}),true);
  assert.equal(inMapBounds(40,31,{north:41,south:39,east:30,west:28}),false);
  assert.equal(inMapBounds(5,-179,{north:10,south:0,east:190,west:170}),true);
  assert.equal(inMapBounds(5,0,{north:10,south:0,east:190,west:170}),false);
});
