'use strict';

const caveBearZone = {start:392,gate:478,warning:24,kind:'cave'};
const soapboxZone = {start:1930,gate:2085,warning:40,kind:'soapbox'};

class BearChase {
  constructor(arcade = false) {
    this.zones = arcade ? [caveBearZone,chaseZone,soapboxZone] : [chaseZone];
    this.index = 0;
    this.zone = this.zones[0];
    this.arm();
  }

  arm() {
    this.state = 'armed';
    this.distance = 0;
    this.speed = 0;
    this.elapsed = 0;
    this.surge = 0;
  }

  get active() { return this.state === 'chasing'; }

  advance(point,tick,difficulty = 'standard',bypass = false) {
    while (this.index + 1 < this.zones.length && this.state !== 'chasing' && this.state !== 'caught'
        && (point.station > this.zone.gate + 6 || this.zone.kind === 'cave' && bypass)) {
      this.zone = this.zones[++this.index];
      this.arm();
    }
    if (this.state === 'armed') {
      if (point.station < this.zone.start || point.station >= this.zone.gate) return false;
      this.state = 'chasing';
      this.distance = Math.max(0,point.distance - 18);
      this.speed = this.zone.kind === 'soapbox' ? 7.8 : 6.4;
    }
    if (!this.active) return false;
    if (point.station >= this.zone.gate) {
      this.state = 'escaped';
      return true;
    }
    this.elapsed += tick;
    const pace = {easy:7.35,standard:8.45,hard:9.65}[difficulty];
    this.surge = Math.max(0,Math.cos((this.elapsed - 2.3) * Math.PI / 3)) ** 2;
    if (this.zone.kind === 'soapbox') {
      const acceleration = -9.81 * point.grade - .065 - .0016 * this.speed ** 2;
      this.speed = Math.max(2.5,this.speed + acceleration * tick * (1 + .12 * (pace - 7.35)));
    } else {
      const targetSpeed = pace + this.surge * 1.55;
      this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-tick * 1.55));
    }
    this.distance += this.speed * tick;
    if (point.distance - this.distance <= 3.2) {
      this.state = 'caught';
      return true;
    }
    return false;
  }

  recover() {
    this.state = 'recovered';
  }

  approaching(point) {
    return this.state === 'armed' && point.station >= this.zone.start - this.zone.warning && point.station < this.zone.start;
  }
}

