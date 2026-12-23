'use strict';

const ftpArcadeLevels=Object.freeze({
  easy:{label:'Easy',ratio:.62,seconds:30,teddyGap:13,teddyEscape:14,zombieGap:25,margin:.36},
  medium:{label:'Medium',ratio:.91,seconds:25,teddyGap:9,teddyEscape:15,zombieGap:21,margin:.25},
  hard:{label:'Hard',ratio:1.45,seconds:18,teddyGap:7,teddyEscape:17,zombieGap:17,margin:.20}
});

function ftpArcadeLevel(value){
  if(value==='casual')return 'easy';
  if(value==='nightmare')return 'hard';
  return Object.hasOwn(ftpArcadeLevels,value) ? value : 'medium';
}

const arcadePowerUps = Object.freeze({
  turbo:{name:'Turbo Boost',duration:8,color:0xffa13d,glyph:'⚡'},
  freeze:{name:'Freeze',duration:9,color:0x6fdbff,glyph:'❄'},
  shield:{name:'Shield',color:0x96e9a1,glyph:'⬟'},
  draft:{name:'Super Draft',duration:12,color:0xaff367,glyph:'»'},
  time:{name:'Extra Time',color:0xffe268,glyph:'+'},
  mystery:{name:'Mystery Box',color:0xbc93ff,glyph:'?'},
  decoy:{name:'Decoy',duration:8,color:0xff8096,glyph:'!' }
});

class ArcadeSession {
  constructor({lives=3,random=Math.random,auto=true}={}) {
    this.lives=lives;
    this.random=random;
    this.auto=auto;
    this.phase='warmup';
    this.remaining=0;
    this.elapsed=0;
    this.score=0;
    this.events=[];
    this.held=null;
    this.effects={};
    this.collected=0;
    this.outcome=null;
  }

  emit(text,kind='notice') { this.events.push({text,kind}); }
  drain() { return this.events.splice(0); }

  change(phase,seconds,text,kind) {
    this.phase=phase;
    this.remaining=seconds;
    if (text) this.emit(text,kind);
  }

  tick(seconds) {
    this.elapsed+=seconds;
    this.remaining=Math.max(0,this.remaining-seconds);
    for (const key of Object.keys(this.effects)) {
      if (Number.isFinite(this.effects[key])) {
        this.effects[key]-=seconds;
        if (this.effects[key]<=0) delete this.effects[key];
      }
    }
  }

  collect(key) {
    if (this.outcome || this.held || !arcadePowerUps[key]) return false;
    if (key==='mystery') {
      const prizes=Object.keys(arcadePowerUps).filter(id=>id!=='mystery');
      key=prizes[Math.min(prizes.length-1,Math.floor(this.random()*prizes.length))];
      this.emit('Mystery Box revealed '+arcadePowerUps[key].name+'!', 'pickup');
    } else this.emit('Power-up collected! '+arcadePowerUps[key].name+'.','pickup');
    this.held=key;
    this.collected++;
    this.score+=50;
    return true;
  }

  use() {
    if (!this.held || this.outcome) return false;
    const key=this.held;
    if (key==='time' && this.phase!=='pursuit') return false;
    this.held=null;
    if (key==='time') this.remaining+=15;
    else this.effects[key]=arcadePowerUps[key].duration ?? Infinity;
    this.emit(arcadePowerUps[key].name+' activated.','use');
    return true;
  }

  get speedMultiplier() { return 1 + (this.effects.turbo ? .22 : 0); }

  loseLife() {
    if (this.effects.shield) {
      delete this.effects.shield;
      this.emit('Shield blocked a zombie!','use');
      return;
    }
    this.lives--;
    if (!this.lives) this.outcome='caught';
    this.emit(this.lives ? 'Life lost. Keep pedaling!' : 'The outbreak got you.', 'caught');
  }
}

class ArcadeActions {
  constructor(handlers) { this.handlers=handlers; }
  dispatch(action) { return Boolean(this.handlers[action]?.()); }
}

