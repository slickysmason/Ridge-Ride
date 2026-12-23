'use strict';

const heistStages = level => [
  {kind:'warmup', title:'Scout the road', cue:'Spin easy while you approach the honey stash.', seconds:90, low:.45, high:.65},
  ...Array.from({length:4}, (_,round) => [
    {kind:'sprint', round:round+1, title:'Sprint · Open a gap', cue:'Build a gap before the countdown ends.', seconds:level.seconds, low:level.ratio},
    ...(round < 3 ? [{kind:'recover', round:round+1, title:'Recover · Lose the teddy',
      cue:'Keep the pedals turning softly until the teddy gives up.', seconds:60, low:.35, high:.60}] : [])
  ]).flat(),
  {kind:'cooldown', title:'Cooldown · Honey secured', cue:'Spin easy back to safety.', seconds:60, low:.35, high:.55}
];

class HeistWorkout {
  static catchGap = 2.1;

  constructor(ftp,difficulty='medium') {
    this.ftp = ftp;
    this.difficulty=ftpArcadeLevel(difficulty);
    this.level=ftpArcadeLevels[this.difficulty];
    this.stages=heistStages(this.level);
    this.duration=this.stages.reduce((sum,stage)=>sum+stage.seconds,0);
    this.index = 0;
    this.elapsed = 0;
    this.phaseTime = 0;
    this.onTarget = 0;
    this.sprints = 0;
    this.recoveries = 0;
    this.gap = 8;
    this.lastResult = '';
    this.outcome = null;
  }

  get stage() { return this.outcome ? null : this.stages[this.index] ?? null; }
  get remaining() { return this.stage ? Math.max(0,this.stage.seconds - this.phaseTime) : 0; }

  get target() {
    if (!this.stage) return null;
    const {low,high} = this.stage;
    return {low:Math.round(this.ftp*low),high:high ? Math.round(this.ftp*high) : null};
  }

  accepts(watts) {
    const target = this.target;
    return Boolean(target && watts !== null && watts >= target.low && (target.high === null || watts <= target.high));
  }

  gapRate(watts) {
    if (this.stage?.kind === 'sprint') {
      const effort=Math.min(1.6,(watts ?? 0)/Math.max(1,this.target.low));
      return (this.level.teddyEscape-this.level.teddyGap)/this.stage.seconds+this.level.margin+3.25*(effort-1);
    }
    return this.stage?.kind === 'recover' ? .70 : 0;
  }

  timeToCatch(watts, chaseEnabled) {
    const rate=this.gapRate(watts);
    if (!chaseEnabled || this.stage?.kind!=='sprint' || rate>=0) return Infinity;
    const seconds=Math.max(0,(this.gap-HeistWorkout.catchGap)/-rate);
    return seconds<=this.remaining ? seconds : Infinity;
  }

  advance(seconds, watts, chaseEnabled=true) {
    while (this.stage && seconds > 0) {
      const stage = this.stage;
      const catchIn=this.timeToCatch(watts,chaseEnabled);
      const step = Math.min(seconds,this.remaining,catchIn);
      const onTarget = this.accepts(watts);
      if (onTarget) this.onTarget += step;
      this.gap = Math.max(HeistWorkout.catchGap,Math.min(32,this.gap + this.gapRate(watts) * step));
      this.elapsed += step;
      this.phaseTime += step;
      seconds -= step;
      if (catchIn<=step+1e-8) {
        this.outcome='caught';
        this.lastResult='Teddy got the honey back.';
        break;
      }
      if (this.remaining > 1e-7) break;
      const met = this.onTarget / stage.seconds >= .70 - 1e-8;
      if (stage.kind === 'sprint') {
        if(chaseEnabled && this.gap<this.level.teddyEscape-1e-7){
          this.outcome='caught';
          this.lastResult='The gap was too small. Teddy got the honey back.';
          break;
        }
        if (chaseEnabled || met) this.sprints++;
        this.lastResult = chaseEnabled || met ? 'Gap opened!' : 'Sprint complete.';
      }
      if (stage.kind === 'recover') {
        if (met) this.recoveries++;
        this.lastResult = met ? 'You lost the teddy!' : 'Recovery complete. Get ready for the next chase.';
      }
      this.index++;
      if (!this.stage) {
        this.elapsed = this.duration;
        this.outcome = 'escaped';
      }
      this.phaseTime = 0;
      this.onTarget = 0;
      this.gap = this.stage?.kind === 'recover' ? Math.max(7,Math.min(24,this.gap)) : this.level.teddyGap;
    }
  }

  chaser(point) {
    if (this.outcome==='caught') return {active:true,zone:{kind:'heist',start:0},elapsed:this.phaseTime,
      distance:Math.max(0,point.distance-HeistWorkout.catchGap),surge:1};
    const sprinting = this.stage?.kind === 'sprint';
    if (!sprinting && (this.stage?.kind !== 'recover' || this.gap >= 24)) return null;
    return {active:true, zone:{kind:'heist',start:0}, elapsed:this.phaseTime,
      distance:Math.max(0,point.distance-this.gap), surge:sprinting ? .42+.39*Math.sin(this.phaseTime*1.4) : .12};
  }
}
