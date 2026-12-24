import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installViewportGestureGuard} from '../src/services/viewportGestureGuard';

test('Safari gesture guard cancels scaling, not touch or scrolling, and cleans up',()=>{
  const root=new EventTarget();
  const cleanup=installViewportGestureGuard(root as unknown as Document);
  for(const type of ['gesturestart','gesturechange']){const e=new Event(type,{cancelable:true}); assert.equal(root.dispatchEvent(e),false);assert.equal(e.defaultPrevented,true);}
  for(const type of ['touchstart','touchmove','pointermove','wheel','click']){const e=new Event(type,{cancelable:true});assert.equal(root.dispatchEvent(e),true);}
  cleanup();assert.equal(root.dispatchEvent(new Event('gesturestart',{cancelable:true})),true);
});
