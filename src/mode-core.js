(function(global){
  'use strict';
  var MODES={
    endless:Object.freeze({id:'endless',story:false,achievements:false,items:false,easterEggs:false}),
    story:Object.freeze({id:'story',story:true,achievements:true,items:true,easterEggs:true})
  };
  function getMode(id){return MODES[id]||null}
  function isStory(id){return id==='story'}
  function createItemState(){return{clearanceUsed:false,hourglassUsed:false,hourglassRemaining:0,swapUsed:false}}
  function copy(state){return{clearanceUsed:Boolean(state.clearanceUsed),hourglassUsed:Boolean(state.hourglassUsed),hourglassRemaining:Math.max(0,Number(state.hourglassRemaining)||0),swapUsed:Boolean(state.swapUsed)}}
  function markItemUsed(state,itemId){
    var next=copy(state);
    if(itemId==='clearance')next.clearanceUsed=true;
    else if(itemId==='hourglass')next.hourglassUsed=true;
    else if(itemId==='swap')next.swapUsed=true;
    else return state;
    return next;
  }
  function startHourglass(state){var next=markItemUsed(state,'hourglass');next.hourglassRemaining=8000;return next}
  function tickHourglass(state,elapsed,active){var next=copy(state);if(active)next.hourglassRemaining=Math.max(0,next.hourglassRemaining-Math.max(0,Number(elapsed)||0));return next}
  global.TetrisModeCore={MODES:MODES,HOURGLASS_DURATION:8000,getMode:getMode,isStory:isStory,createItemState:createItemState,markItemUsed:markItemUsed,startHourglass:startHourglass,tickHourglass:tickHourglass};
}(typeof globalThis!=='undefined'?globalThis:this));
