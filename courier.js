'use strict';

const courierFork = { prompt: 197, start: 246, meet: 293, end: 519 };
const courierDifficulties = {
  easy: {clock:600, deadlineFactor:1.4, bonusFactor:1.25, hint:'10:00 to ride · More time on every order'},
  standard: {clock:360, deadlineFactor:1, bonusFactor:1, hint:'6:00 to ride · Standard order deadlines'},
  hard: {clock:270, deadlineFactor:.72, bonusFactor:.70, hint:'4:30 to ride · Tighter deadlines and smaller bonuses'}
};
const roughRoads = [[75,110],[454,481],[1090,1135],[1970,2035],[2500,2535]];
const courierDepot = { station:20, name:'Trailhead Depot', side:1 };
const courierStops = [
  {station:132, name:'Juniper Bakery', side:-1, seconds:65, bonus:12, cargo:'Wedding cake', fragile:1.25},
  {station:548, name:'Ridge Lookout', side:1, seconds:130, bonus:18, cargo:'Crate of eggs', fragile:1.5},
  {station:735, name:'Granite Lodge', side:-1, seconds:100, bonus:14, cargo:'Mysterious growling box', fragile:.8, growls:true},
  {station:1230, name:'Timber Camp', side:1, seconds:112, bonus:20},
  {station:1625, name:'Trailwatch Hut', side:-1, seconds:89, bonus:17},
  {station:chaseZone.gate, name:'Ranger Gate', side:1, seconds:57, bonus:15, landmark:true},
  {station:2375, name:'Pine Station', side:1, seconds:109, bonus:21, cargo:'Crate of glass bottles', fragile:1.1},
  {station:Route.extent, name:'Granite Ridge', side:1, seconds:95, bonus:17}
];

function hillsideLift(station) {
  const t = (station - courierFork.start) / (courierFork.end - courierFork.start);
  return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2;
}

const HillsideRoute = createRideRoute(Route.extent,
  station => Route.lateral(station) - 91 * hillsideLift(station),
  station => Route.elevation(station) + 1.05 * hillsideLift(station));

function onCourierBypass(route, station) {
  return route === HillsideRoute && station > courierFork.start && station < courierFork.end;
}

class CourierRun {
  constructor(difficulty = 'standard') {
    this.difficulty = difficulty;
    this.rules = courierDifficulties[difficulty];
    this.branch = 'cave';
    this.groupWaiting = false;
    this.routeChosen = false;
    this.clock = this.rules.clock;
    this.orderTime = null;
    this.index = -1;
    this.delivered = 0;
    this.onTime = 0;
    this.score = 0;
    this.result = null;
    this.notice = '';
    this.cargo = 100;
    this.delivery = null;
    this.rival = null;
    this.rivalResult = null;
  }

  get deliveredAll() {
    return this.delivered === courierStops.length;
  }

  get destination() {
    return this.index < 0 ? courierDepot : courierStops[this.index] ?? null;
  }

  canChoose(station) {
    return station >= courierFork.prompt && station < courierFork.start && !this.result;
  }

  choose(branch, station) {
    if (!this.canChoose(station) || (branch !== 'cave' && branch !== 'hill')) return false;
    this.branch = branch;
    this.groupWaiting = branch === 'hill';
    this.routeChosen = true;
    return true;
  }

  get package() {
    return this.index >= 0 ? this.destination : null;
  }

  stressCargo(speed, acceleration, point, ahead, seconds) {
    const order = this.package;
    if (!order?.fragile || this.result) return;
    const turn = Math.abs(Math.atan2(Math.sin(ahead.yaw - point.yaw), Math.cos(ahead.yaw - point.yaw)));
    const sideLoad = speed * speed * turn / 6;
    const rough = roughRoads.some(([start,end]) => point.station >= start && point.station < end);
    const stress = Math.max(0, sideLoad - .98) * 1.10
      + (rough ? Math.max(0,speed - 5.7) * .63 : 0) + Math.max(0,acceleration - .78) * 1.8;
    this.cargo = Math.max(0,this.cargo - order.fragile * stress * seconds);
  }

  hitCargo() {
    if (this.package?.fragile) this.cargo = Math.max(0,this.cargo - 32);
  }

  advanceRival(station, seconds) {
    if (station < courierFork.start || this.rivalResult) return;
    this.rival ??= {
      route: this.branch === 'hill' ? Route : HillsideRoute,
      distance: (this.branch === 'hill' ? Route : HillsideRoute).distanceAtStation(courierFork.start),
      speed: 6.2, phase: 0, finished: false
    };
    const bot = this.rival;
    const destination = courierStops[1].station;
    const finish = bot.route.distanceAtStation(destination);
    if (!bot.finished) {
      bot.speed = rollBike(bot.speed,{easy:2.25,standard:2.85,hard:3.65}[this.difficulty],bot.route.at(bot.distance).grade,seconds);
      bot.distance = Math.min(finish,bot.distance + bot.speed * seconds);
      bot.phase += seconds * 8.8;
      bot.finished = bot.distance >= finish;
    }
    if (station >= destination || bot.finished) {
      this.rivalResult = bot.finished && station < destination ? 'Rival won at Ridge Lookout'
        : bot.finished ? 'Ridge Lookout race tied' : 'You beat the rival';
      if (this.rivalResult === 'You beat the rival') this.score += 60;
    }
  }

  advance(station, seconds) {
    if (this.result) return;
    this.clock = Math.max(0,this.clock - seconds);
    if (this.orderTime !== null) this.orderTime = Math.max(0,this.orderTime - seconds);
    if (!this.clock) {
      this.result = 'Time’s up';
      return;
    }
    if (this.destination && station >= this.destination.station) {
      if (this.index < 0) {
        this.notice = 'Order picked up';
      } else {
        const stop = this.destination;
        this.delivered++;
        const onTime = this.orderTime > 0;
        const condition = stop.fragile ? Math.round(this.cargo) : null;
        const cargoBonus = condition === null ? 0 : Math.round(condition * .6);
        this.delivery = {onTime, name:stop.name, cargo:stop.cargo, condition, bonus:0};
        if (onTime) {
          this.onTime++;
          const bonus = Math.round(stop.bonus * this.rules.bonusFactor);
          this.clock += bonus;
          this.score += 100 + Math.ceil(this.orderTime) + cargoBonus;
          this.delivery.bonus = bonus;
          this.notice = 'On time · +' + bonus + ' s';
        } else {
          this.score += 35 + cargoBonus;
          this.notice = 'Delivered late';
        }
      }
      this.index++;
      this.cargo = 100;
      this.orderTime = this.destination ? Math.round(this.destination.seconds * this.rules.deadlineFactor) : null;
      if (!this.destination) this.result = 'All deliveries complete';
    }
  }
}

