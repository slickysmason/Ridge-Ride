'use strict';

const outbreakProfiles = {
  chase:{easy:.48,cap:Infinity},
  endurance:{easy:.53,cap:.75},
  tempo:{easy:.55,cap:.87},
  sweet:{easy:.55,cap:.94},
  interval:{easy:.51,cap:1.15}
};

const outbreakEnemies = [
  {name:'Walker',effort:1}, {name:'Runner',effort:1.025}, {name:'Horde',effort:1.06}
];

class OutbreakRun extends ArcadeSession {
  static escapeGap=36;
  constructor(ftp, options, extent) {
    super(options);
    this.ftp=ftp;
    this.options={...options,difficulty:ftpArcadeLevel(options.difficulty)};
    this.extent=extent;
    this.profile=outbreakProfiles[options.profile] ?? outbreakProfiles.chase;
    this.difficulty=ftpArcadeLevels[this.options.difficulty];
    this.safeZones=[.17,.41,.69,.89].map(position=>extent*position);
    const stationOrder=['shield','draft','turbo','freeze','mystery','time','decoy'];
    this.pickups=stationOrder.map((key,index)=>({key,station:extent*(.034+index*.139)}));
    this.visited=new Set();
    this.lap=0;
    this.index=0;
    this.enemyIndex=0;
    this.branch=options.branch;
    this.gap=this.difficulty.zombieGap;
    this.survival=0;
    this.trainingDistance=0;
    this.escapes=0;
    this.hordeEscapes=0;
    this.zones=0;
    this.safeIndex=0;
    this.wasGaining=false;
    this.warnedZone=null;
    this.change('warmup',options.warmup);
  }

  get enemy() { return outbreakEnemies[this.enemyIndex]; }
  get chaseTarget(){return Math.max(1,Math.round(this.ftp*Math.min(this.profile.cap,this.difficulty.ratio*this.enemy.effort)));}
  get target() {
    if (this.outcome) return null;
    const interval=['warning','pursuit','clear'].includes(this.phase);
    return interval ? this.chaseTarget : Math.round(this.ftp*this.profile.easy);
  }
  get objective() {
    return {
      warmup:'Warm up · Get ready',
      warning:this.enemy.name+' approaching',
      pursuit:'Open a gap before time runs out',
      clear:'Head for the safe zone',
      recovery:'Recovery · Spin easy',
      cooldown:'Cool down · Ride easy'
    }[this.phase];
  }

  forkAvailable(station) {
    return station>=courierFork.prompt && station<courierFork.start && !this.outcome;
  }

  selectBranch(branch,station) {
    if (!this.forkAvailable(station)) return false;
    this.branch=branch;
    return true;
  }

  nextSafe(station) {
    if (this.phase==='cooldown' || this.outcome) return null;
    const index=this.safeZones.findIndex(zone=>zone>station+1);
    return index>=0 ? {station:this.safeZones[index],wrap:false} : {station:this.safeZones[0],wrap:true};
  }

  activePickups(station) {
    if (this.phase==='cooldown' || this.outcome) return [];
    return this.pickups.filter(pickup=>pickup.station>=station-4 && pickup.station<station+110 && !this.visited.has(pickup.key));
  }

  advance(seconds, point, watts, cadence) {
    if (seconds<=0 || this.outcome) return;
    const station=point.station;
    this.tick(seconds);
    if (this.phase!=='warmup' && this.phase!=='cooldown') this.survival+=seconds;
    if (this.phase!=='warmup' && this.phase!=='cooldown' && this.phase!=='pursuit' &&
      this.escapes>0 && this.survival>=this.options.duration) {
      this.change('cooldown',this.options.cooldown,'You survived! Easy spin to cool down.','safe');
    }
    if (this.phase==='cooldown') {
      if (!this.remaining) this.outcome='survived';
      return;
    }
    const safe=this.nextSafe(station);
    if (safe && !safe.wrap && this.warnedZone!==safe.station && safe.station-station<125
        && ['warning','pursuit','clear'].includes(this.phase)) {
      this.warnedZone=safe.station;
      this.emit('Safe zone ahead!','warning');
    }
    if (!this.held) {
      const pickup=this.pickups.find(item=>Math.abs(item.station-station)<2.5 && !this.visited.has(item.key));
      if (pickup && this.collect(pickup.key)) this.visited.add(pickup.key);
    }

    let zoneReached=false;
    while (this.safeIndex<this.safeZones.length && station>=this.safeZones[this.safeIndex]) {
      this.safeIndex++;
      zoneReached=true;
    }
    if (zoneReached && this.phase==='clear') {
      this.zones++;
      this.score+=200;
      this.change('recovery',30,'Recovery zone reached. The zombies forgot their helmets.','safe');
      return;
    }
    if (this.auto && this.held && this.phase==='pursuit') {
      const lowGap=this.gap<12;
      const tactical=['shield','freeze','decoy'].includes(this.held);
      if (tactical ? lowGap : this.held==='time' ? this.remaining<8 : true) this.use();
    }

    if (this.remaining===0 && (this.phase==='warmup' || this.phase==='recovery')) {
      if (this.phase==='recovery') this.index++;
      this.enemyIndex=this.index<3 ? this.index : Math.min(2,Math.floor(this.random()*3));
      this.change('warning',6,['Zombies approaching!','Runner approaching!','The horde is approaching!'][this.enemyIndex],'warning');
    } else if (this.phase==='warning' && this.remaining===0) {
      this.gap=this.difficulty.zombieGap;
      this.wasGaining=false;
      this.change('pursuit',this.difficulty.seconds,'The chase is on. Build a gap before time runs out!','warning');
    } else if (this.phase==='pursuit') {
      const effort=Math.min(1.65,(watts??0)/this.target);
      const cadenceHelp=cadence>=72 && cadence<=105 ? .08 : 0;
      const surge=this.enemyIndex ? .13*Math.max(0,Math.cos(this.elapsed*1.5))**3 : 0;
      const forkTerrain=station>courierFork.start && station<courierFork.end ? this.branch==='hill' ? -.08 : .09 : 0;
      const distraction=(this.effects.freeze ? .83 : 0)+(this.effects.decoy ? .65 : 0);
      const gain=(OutbreakRun.escapeGap-this.difficulty.zombieGap)/this.difficulty.seconds+this.difficulty.margin;
      this.gap=Math.min(OutbreakRun.escapeGap,this.gap+seconds*(gain+3.45*(effort-1)+cadenceHelp-surge-forkTerrain+distraction));
      if (this.gap<=2.8) {
        this.loseLife();
        this.gap=this.difficulty.zombieGap;
        this.wasGaining=false;
        this.change('recovery',24);
      } else if (this.gap>=OutbreakRun.escapeGap) {
        this.escapes++;
        if (this.enemyIndex===2) this.hordeEscapes++;
        this.score+=125;
        this.change('clear',12,this.enemy.name==='Horde' ? 'You escaped the horde!' : 'You escaped the '+this.enemy.name.toLowerCase()+'!','safe');
      } else if (!this.remaining) {
        this.loseLife();
        this.change('recovery',24);
      } else if (!this.wasGaining && this.gap<8) {
        this.wasGaining=true;
        this.emit(this.enemy.name==='Horde' ? 'The horde is gaining on you!' : 'They’re gaining on you!','warning');
      }
    } else if (this.phase==='clear' && !this.remaining) {
      this.change('recovery',30,'Spin easy. You have a moment to recover.','safe');
    }
  }

  nextLap() {
    this.lap++;
    this.visited.clear();
    this.safeIndex=0;
    this.warnedZone=null;
    this.branch=this.options.branch;
  }

  chaser(point) {
    if (this.phase!=='pursuit' || this.outcome || point.distance<=this.gap) return null;
    return {
      active:true, zone:{kind:'outbreak'}, distance:point.distance-this.gap,
      count:this.enemyIndex===2 ? 3 : 1, variant:this.enemyIndex, elapsed:this.elapsed
    };
  }
}


