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
    return {mode:'easy',low:0,high:easy};
  }
  if(line.leading){
    const pull=effort*RotatingPaceline.pullFactor*(warmup ? warmup.pace**2.35 : 1)*mass;
    return {mode:'pull',low:pull*.94,high:pull*1.06};
  }
  const spacing=RotatingPaceline.spacing;
  // The shelter you get sitting at the normal gap; if you've drifted back you need a bit more to close.
  const sheltered=Math.max(plan.draft,.20*RotatingPaceline.wheelDraft(spacing,0));
  // Sitting a little too far back asks for a touch more; overlapping the wheel asks for a touch less.
  const gap=Number.isFinite(plan.gap) ? plan.gap : spacing;
  const closing=Math.max(-.3,Math.min(.6,(gap-spacing)*.15));
  const need=holdPower(line.speed+closing,grade,gap>spacing+1 ? plan.draft : sheltered,mass);
  const band=Math.max(10,need*.08);
  return {mode:'follow',low:Math.max(0,need-band),high:need+band};
}

class EffortBar {
  constructor(root) {
    this.root=root;
    this.fill=root.querySelector('.effort-zones');
    this.marker=root.querySelector('.effort-marker');
    this.label=root.querySelector('.effort-label');
    this.detail=root.querySelector('.effort-detail');
    this.reset();
  }

  reset() {
    this.filtered=null;
    this.target=null;
    this.wasted=0;
    this.last=null;
    this.root.hidden=true;
  }

  // target: {mode,low,high} or null. `active` is false while paused.
  update(now,watts,target,active) {
    const dt=this.last===null ? 0 : Math.min(1,Math.max(0,(now-this.last)/1000));
    this.last=now;
    if(!target || !Number.isFinite(watts)){this.root.hidden=true;return;}
    const blend=tau=>1-Math.exp(-dt/tau);
    this.filtered=this.filtered===null ? watts : this.filtered+(watts-this.filtered)*blend(2.4);
    if(!this.target || this.target.mode!==target.mode)this.target={...target};
    else{
      // A steady target is easier to ride to than one that twitches with every bump.
      this.target.low+=(target.low-this.target.low)*blend(3);
      this.target.high+=(target.high-this.target.high)*blend(3);
    }
    const {mode}=target,low=this.target.low,high=this.target.high,power=this.filtered;
    if(active && mode==='follow')this.wasted+=Math.max(0,power-high)*dt;

    let state,text;
    if(mode==='easy'){
      state='easy';
      text='Drifting back · ease off';
    }else if(power<low){
      state='low';
      text=Math.round(low-power)+' W under · '+(mode==='pull' ? 'pull target ' : 'hold ')+Math.round(low)+'–'+Math.round(high)+' W';
    }else if(power<=high){
      state='optimal';
      text=(mode==='pull' ? 'Strong pull · ' : 'Optimal · ')+Math.round(low)+'–'+Math.round(high)+' W';
    }else if(mode==='pull'){
      state='push';
      text='Pushing the pace · +'+Math.round(power-high)+' W';
    }else{
      state='high';
      text=Math.round(power-high)+' W wasted · hold '+Math.round(low)+'–'+Math.round(high)+' W';
    }

    const top=Math.max(high*1.5,low+80,power*1.08);
    const pct=value=>Math.max(0,Math.min(100,value/top*100)).toFixed(1)+'%';
    this.root.hidden=false;
    this.root.dataset.state=state;
    this.fill.style.setProperty('--low',pct(low));
    this.fill.style.setProperty('--high',pct(high));
    this.marker.style.left=pct(power);
    if(this.label.textContent!==text)this.label.textContent=text;
    const kj=this.wasted/1000;
    const detail=Math.round(power)+' W'+(kj>=.5 ? ' · '+kj.toFixed(1)+' kJ wasted this ride' : '');
    if(this.detail.textContent!==detail)this.detail.textContent=detail;
  }
}
