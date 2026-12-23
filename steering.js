'use strict';

// Steering, Zwift-style. Your Zwift Play paddles steer (left paddle left, right paddle right, the
// further you push the faster you move across the road); the keyboard's A and D keys do too, and the
// arrow keys during a race. Until you steer, the game picks your line for you; once you do, your line
// is yours for the rest of the ride (group rides and pacelines keep placing you automatically).
const ridgeSteering=(()=>{
  const paddles={L:0,R:0}, keys={left:false,right:false};
  let manual=false, lane=null, used=0, listeners=[];
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  // -1 (full left) … +1 (full right).
  function input(){
    let s=0;
    // A little dead zone so a resting paddle never drifts you.
    const amount=v=>Math.abs(v)<12 ? 0 : Math.min(1,(Math.abs(v)-12)/70);
    s-=amount(paddles.L);
    s+=amount(paddles.R);
    if(keys.left)s-=1;
    if(keys.right)s+=1;
    return clamp(s,-1,1);
  }
  function touched(){
    used=performance.now();
    if(!manual){manual=true;for(const fn of listeners)fn('manual');}
  }
  return {
    paddle(side,value){
      if(!(side in paddles))return;
      paddles[side]=Number(value) || 0;
      if(Math.abs(paddles[side])>=12)touched();
    },
    key(direction,down){
      if(!(direction in keys))return;
      keys[direction]=down;
      if(down)touched();
    },
    input,
    get manual(){return manual;},
    // Where you want to be across the road, moved by your steering this step. 0 is the road's centre,
    // positive is to your right. Returns null while the game is still steering for you.
    lane(current,dt,half){
      if(!manual)return null;
      if(lane===null)lane=current;
      lane=clamp(lane+input()*2.6*dt,-half,half);
      return lane;
    },
    // A new ride, a reset or a group ride taking over: hand the line back to the game.
    release(){manual=false;lane=null;paddles.L=paddles.R=0;keys.left=keys.right=false;},
    on(fn){listeners.push(fn);},
    get recent(){return performance.now()-used<1500;}
  };
})();
window.ridgeSteering=ridgeSteering;
