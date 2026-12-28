'use strict';

// Power needed (W) for a rider of `mass` kg to hold `speed` on `grade` with a given draft.
// Same physics as rollBike, solved for equilibrium.
function holdPower(speed,grade,draft,mass) {
  const angle=Math.atan(grade);
  const resist=9.81*(Math.sin(angle)+.004*Math.cos(angle))+bikeAirDrag(speed)*(1-draft);
  return Math.max(0,mass*Math.max(speed,0)*resist/bikeDrivetrainEfficiency);
}

// The watt range that keeps you in your place in a rotating pace line.
// mode: follow (on a wheel), pull (on the front), easy (drifting back after a pull).
function pacelineEffortTarget(line,plan,point,route,mass,effort,warmup) {
  if(!line.bots.length)return null;
  const grade=smoothedGrade(route,point.distance);
  if(plan.rolling || line.rollingOff){
    const easy=holdPower(Math.max(0,line.speed-line.peelSpeed),grade,0,mass);
    return {mode:'easy',low:0,high:Math.max(50,easy)};
  }
  if(line.leading){
    const pull=effort*RotatingPaceline.pullFactor*(warmup ? warmup.pace**2.35 : 1)*mass;
    const band=Math.max(25,pull*.12);
    return {mode:'pull',low:Math.max(0,pull-band),high:pull+band};
  }
  const spacing=RotatingPaceline.spacing;
  // The shelter you get sitting at the normal gap; if you've drifted back you need a bit more to close.
  const sheltered=Math.max(plan.draft,.20*RotatingPaceline.wheelDraft(spacing,0));
  // Sitting a little too far back asks for a touch more; overlapping the wheel asks for a touch less.
  const gap=Number.isFinite(plan.gap) ? plan.gap : spacing;
  const closing=Math.max(-.3,Math.min(.6,(gap-spacing)*.15));
  const need=holdPower(line.speed+closing,grade,gap>spacing+1 ? plan.draft : sheltered,mass);
  const band=Math.max(25,need*.12);
  return {mode:'follow',low:Math.max(0,need-band),high:Math.max(need,holdPower(line.speed,0,sheltered,mass))+band};
}

// Shows whether your watts hold your place in the group. In the clean layout it lives inside the
// power box (`tile`): the number changes color, one or two words sit beside it, and the strip under it
// swaps from your power zones to red / green / orange. Other layouts get a slim bar of their own (`root`).
// Green always fills the middle of the strip, whatever the target is.
class EffortBar {
  constructor(root,tile=null) {
    this.root=root;
    this.tile=tile;
    this.marks=[root.querySelector('.effort-marker')];
    this.labels=[root.querySelector('.effort-label')];
    if(tile){
      const strip=document.createElement('div');
      strip.className='zw-hold';
      strip.innerHTML='<b></b>';
      tile.querySelector('.zw-zones').append(strip);
      // The watts where green starts and ends, right under those two points on the strip.
      const range=document.createElement('div');
      range.className='zw-hold-range';
      range.innerHTML='<span></span><span></span>';
      tile.querySelector('.zw-zones').after(range);
      this.ends=[...range.children];
      const word=document.createElement('span');
      word.className='zw-hold-word';
      tile.querySelector('.zw-power').append(word);
      this.marks.push(strip.firstChild);
      this.labels.push(word);
    }
    this.reset();
  }

  hide() {
    this.root.hidden=true;
    if(this.tile?.dataset.hold)delete this.tile.dataset.hold;
  }

  reset() {
    this.filtered=null;
    this.target=null;
    this.last=null;
    this.shown=[null,null];
    this.hide();
  }

  // target: {mode,low,high} or null.
  update(now,watts,target) {
    const dt=this.last===null ? 0 : Math.min(1,Math.max(0,(now-this.last)/1000));
    this.last=now;
    if(!target || !Number.isFinite(watts)){this.hide();return;}
    const blend=tau=>1-Math.exp(-dt/tau);
    this.filtered=this.filtered===null ? watts : this.filtered+(watts-this.filtered)*blend(2.4);
    if(!this.target || this.target.mode!==target.mode){this.target={...target};this.shown=[null,null];}
    else{
      // A steady target is easier to ride to than one that twitches with every bump.
      this.target.low+=(target.low-this.target.low)*blend(3);
      this.target.high+=(target.high-this.target.high)*blend(3);
    }
    const {mode}=target,low=this.target.low,high=this.target.high,power=this.filtered;
    const by=watts=>Math.max(5,Math.round(watts/5)*5);        // in fives, so the number doesn't flicker
    const state=power<low ? 'low' : power<=high ? 'optimal' : 'high';
    const text=state==='low' ? 'Up '+by(low-power) : state==='high' ? 'Ease '+by(power-high) : mode==='easy' ? 'Drift back' : 'Good';

    // Red, green and orange keep their size; the marker moves evenly inside each.
    const share=state==='low' ? 30*power/Math.max(low,1) : state==='optimal' ? 30+40*(power-low)/Math.max(high-low,1) :
      70+30*Math.min(1,(power-high)/Math.max(100,high*.6));
    const left=Math.max(1.5,Math.min(98.5,share)).toFixed(1)+'%';
    this.root.hidden=false;
    this.root.dataset.state=state;
    if(this.tile && this.tile.dataset.hold!==state)this.tile.dataset.hold=state;
    for(const mark of this.marks)if(mark.style.left!==left)mark.style.left=left;
    // In fives, and only once it has really moved, so the numbers hold still while you ride to them.
    this.ends?.forEach((end,i)=>{
      const value=i ? high : low;
      if(this.shown[i]===null || Math.abs(value-this.shown[i])>=4)this.shown[i]=Math.round(value/5)*5;
      const words=mode==='easy' && !i ? '' : String(this.shown[i]);
      if(end.textContent!==words)end.textContent=words;
    });
    for(const label of this.labels)if(label.textContent!==text)label.textContent=text;
  }
}
