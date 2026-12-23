'use strict';

// World X is east and world Z is south for the bundled GPX and scenery.
const rideMapLines = new WeakMap();
function getRideMapLine(route) {
  const mapped = route === SeminoleRoute || route === ReverseSeminoleRoute;
  const key = mapped ? SeminoleRoute : route;
  if (!rideMapLines.has(key)) {
    const count = Math.ceil(route.length / 10);
    const line = mapped ? seminoleData.track : Array.from({length:count+1},(_,i) => {
      const point = route.at(route.length*i/count);
      return [point.x,point.z];
    });
    const bounds = [Infinity,Infinity,-Infinity,-Infinity];
    for (const [x,z] of line) {
      bounds[0] = Math.min(bounds[0],x); bounds[1] = Math.min(bounds[1],z);
      bounds[2] = Math.max(bounds[2],x); bounds[3] = Math.max(bounds[3],z);
    }
    rideMapLines.set(key,{line,bounds,mapped});
  }
  return rideMapLines.get(key);
}

/* ---- Seminole as a map region -------------------------------------------------------
   The Seminole loop ships its own road and water tiles. The uploaded-GPX, Granite and
   Earth rides all paint through earthUI.map, so wrap those tiles in the shape it reads:
   a cell grid returning {roads:[{a,b,road}], water:[{points,polygon}]}. Same renderer,
   same colours, same full-route behaviour for every route. */
const seminoleTiles = new WeakMap();
const seminoleTrack = { points: seminoleData.track.map(([x,z]) => [x,z]) };
const SEMINOLE_CELL = 1400;
function seminoleRoadKind(kind) {
  if (kind === 'primary' || kind === 'secondary' || kind === 'motorway' || kind === 'tertiary') return 'main';
  if (kind === 'path' || kind === 'pier') return 'path';
  if (kind === 'rail') return null;
  return 'local';
}
function seminoleChunkTiles(chunk) {
  if (!seminoleTiles.has(chunk)) {
    const roads = [], water = [];
    for (const [,kind,,line] of chunk.roads) {
      const mapped = seminoleRoadKind(kind);
      if (!mapped) continue;
      for (let i = 0; i + 3 < line.length; i += 2)
        roads.push({a:[line[i],line[i+1]],b:[line[i+2],line[i+3]],road:{kind:mapped}});
    }
    for (const [,name,...rings] of chunk.water)
      for (const ring of rings) {
        const points = [];
        for (let i = 0; i + 1 < ring.length; i += 2) points.push([ring[i],ring[i+1]]);
        if (points.length > 2) water.push({points,polygon:true,name});
      }
    seminoleTiles.set(chunk,{roads,water});
  }
  return seminoleTiles.get(chunk);
}
let seminoleRegion = null;
function getSeminoleRegion() {
  if (seminoleRegion) return seminoleRegion;
  const cells = new Map(), tiles = new Map();
  for (const chunk of seminoleData.chunks) {
    const [west,north,east,south] = chunk.bounds;
    for (let i = Math.floor(west / SEMINOLE_CELL); i <= Math.floor(east / SEMINOLE_CELL); i++)
      for (let j = Math.floor(north / SEMINOLE_CELL); j <= Math.floor(south / SEMINOLE_CELL); j++) {
        const key = i + '_' + j;
        if (!cells.has(key)) cells.set(key,[]);
        cells.get(key).push(chunk);
      }
  }
  const tile = (i,j) => {
    const key = i + '_' + j;
    if (!cells.has(key)) return null;
    if (!tiles.has(key)) {
      const roads = [], water = [];
      for (const chunk of cells.get(key)) {
        const chunkTiles = seminoleChunkTiles(chunk);
        for (const road of chunkTiles.roads) roads.push(road);
        for (const shape of chunkTiles.water) water.push(shape);
      }
      tiles.set(key,{roads,water});
    }
    return tiles.get(key);
  };
  const [west,north,east,south] = seminoleData.bounds;
  seminoleRegion = {
    cells: SEMINOLE_CELL,
    index: { size: SEMINOLE_CELL, bounds: [west,north,east,south], outlines: [], places: [] },
    tile,
    segments: {
      *[Symbol.iterator]() {
        for (const chunk of seminoleData.chunks)
          for (const road of seminoleChunkTiles(chunk).roads) yield road;
      }
    }
  };
  return seminoleRegion;
}

/* Ride landmarks that live outside the tiles: the SAG stop, the school, the sprint boards
   and the two club stops. Drawn over the shared renderer at the same projection. */
function paintSeminoleMarks(ctx, width, height, center, radius) {
  const scale = Math.min(width,height) / (radius * 2);
  const x = east => width / 2 + (east - center[0]) * scale;
  const z = south => height / 2 + (south - center[1]) * scale;
  const ratio = Math.min(2,devicePixelRatio || 1);
  const inside = (px,pz) => px >= 0 && px <= width && pz >= 0 && pz <= height;
  const quiet = width < 330;
  const label = (text,px,pz,align) => {
    if (quiet) return;
    ctx.font = 'bold ' + (10 * ratio) + 'px system-ui';
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3 * ratio;
    ctx.strokeStyle = '#17251e';
    ctx.strokeText(text,px,pz);
    ctx.fillStyle = '#e9f1e4';
    ctx.fillText(text,px,pz);
  };

  ctx.fillStyle = '#b3e7ff';
  for (const stop of seminoleStops.slice(0,2)) {
    const point = SeminoleRoute.at(stop.distance), px = x(point.x), pz = z(point.z);
    if (!inside(px,pz)) continue;
    ctx.beginPath(); ctx.arc(px,pz,2.7 * ratio,0,2 * Math.PI); ctx.fill();
  }

  for (const sprint of seminoleSprints) {
    const start = ReverseSeminoleRoute.at(sprint.start), finish = ReverseSeminoleRoute.at(sprint.finish);
    for (const [point,color] of [[start,'#d6ff76'],[finish,'#ffbd71']]) {
      const px = x(point.x), pz = z(point.z);
      if (!inside(px,pz)) continue;
      const size = 3 * ratio;
      ctx.fillStyle = color;
      ctx.fillRect(px - size,pz - size,size * 2,size * 2);
    }
  }

  const sag = SeminoleRoute.at(elCheapoSagDistance), sagX = x(sag.x), sagY = z(sag.z);
  if (inside(sagX,sagY)) {
    ctx.beginPath();
    ctx.arc(sagX,sagY,4 * ratio,0,2 * Math.PI);
    ctx.fillStyle = '#ffd286'; ctx.fill();
    ctx.strokeStyle = '#17251e'; ctx.lineWidth = ratio; ctx.stroke();
    const left = sagX < width / 2;
    label('El Cheapo SAG',sagX + (left ? 7 : -7) * ratio,sagY - 6 * ratio,left ? 'left' : 'right');
  }

  const schoolX = x(enterpriseSchool.x), schoolY = z(enterpriseSchool.z);
  if (inside(schoolX,schoolY)) {
    ctx.fillStyle = '#badcff';
    ctx.fillRect(schoolX - 2.5 * ratio,schoolY - 2.5 * ratio,5 * ratio,5 * ratio);
    ctx.font = 'bold ' + (10 * ratio) + 'px system-ui';
    const textWidth = ctx.measureText('Enterprise Elementary').width;
    const preferred = schoolX < width / 2 ? schoolX + 7 * ratio : schoolX - textWidth - 7 * ratio;
    const labelX = Math.max(5 * ratio,Math.min(preferred,width - textWidth - 5 * ratio));
    label('Enterprise Elementary',labelX,schoolY - 6 * ratio,'left');
  }
}

function createRideMap(canvas) {
  const background = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const base = background.getContext('2d');
  let layout, lastPoint;

  function drawBackground(data, width, height, scale, x, z, ratio, follow) {
    base.fillStyle = '#182820';
    base.fillRect(0,0,width,height);
    const project = (east,south) => [width/2 + (east-x)*scale,height/2 + (south-z)*scale];
    const west = x-width/(2*scale), east = x+width/(2*scale);
    const north = z-height/(2*scale), south = z+height/(2*scale);
    const path = (flat, closed=false) => {
      base.moveTo(...project(flat[0],flat[1]));
      for (let i=2; i<flat.length; i+=2) base.lineTo(...project(flat[i],flat[i+1]));
      if (closed) base.closePath();
    };

    base.beginPath();
    data.line.forEach(([x,z],index)=>{
      const pixel = project(x,z);
      if (index === 0) base.moveTo(...pixel);
      else base.lineTo(...pixel);
    });
    base.lineCap = base.lineJoin = 'round';
    base.strokeStyle = '#13271a';
    base.lineWidth = ratio * 5;
    base.stroke();
    base.strokeStyle = '#caff72';
    base.lineWidth = ratio * 2.5;
    base.stroke();
    return project;
  }

  function paintPlain(route, point, follow) {
    const ratio = Math.min(devicePixelRatio,2);
    const width = Math.round(canvas.clientWidth*ratio), height = Math.round(canvas.clientHeight*ratio);
    if (width < 25 || height < 25) return;
    const data = getRideMapLine(route);
    const [west,north,east,south] = data.bounds;
    const scale = follow ? Math.min(width,height)/(data.mapped ? 750 : 370)
      : Math.min((width-24*ratio)/Math.max(1,east-west),(height-24*ratio)/Math.max(1,south-north));
    const recenter = follow && layout &&
      (Math.abs(point.x-layout.x)*scale > .17*width || Math.abs(point.z-layout.z)*scale > .17*height);
    if (!layout || layout.data!==data || layout.follow!==follow || layout.width!==width ||
        layout.height!==height || layout.ratio!==ratio || recenter) {
      if (canvas.width!==width || canvas.height!==height) { canvas.width=width; canvas.height=height; }
      if (background.width!==width || background.height!==height) { background.width=width; background.height=height; }
      const x = follow ? point.x : (west+east)/2;
      const z = follow ? point.z : (north+south)/2;
      layout = {data,width,height,ratio,follow,x,z,project:drawBackground(data,width,height,scale,x,z,ratio,follow)};
      lastPoint = null;
    }
    if (lastPoint && lastPoint.x===point.x && lastPoint.z===point.z && lastPoint.yaw===point.yaw) return;
    lastPoint=point;
    ctx.drawImage(background,0,0);
    const [x,z] = layout.project(point.x,point.z);
    ctx.save();
    ctx.translate(x,z);
    ctx.rotate(-point.yaw);
    ctx.beginPath();
    ctx.moveTo(0,-9*ratio); ctx.lineTo(5.6*ratio,5*ratio);
    ctx.lineTo(0,3*ratio); ctx.lineTo(-5.6*ratio,5*ratio);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 2*ratio; ctx.strokeStyle = '#101b16';
    ctx.fillStyle = '#d6ff7c'; ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  /* Seminole rides through the shared earth renderer, so its map reads exactly like an
     uploaded GPX or Granite/Earth ride: real roads, water, route line and full-route fit. */
  let mapLayer = null, lastMarker = '';

  /* Roads, water and route line are static for a given view, so each view is painted once
     into an offscreen layer and then blitted with a fresh marker on top. Rebuilding a
     layer is the expensive part; a blit is cheap enough to run every frame on a tablet. */
  function paintedLayer(width, height, ratio, center, radius, worldPreview, key) {
    if (mapLayer && mapLayer.key === key) return mapLayer;
    const layer = mapLayer?.canvas ?? document.createElement('canvas');
    layer.style.cssText = 'position:fixed;left:-9999px;top:0;pointer-events:none;width:' +
      width + 'px;height:' + height + 'px;';
    if (!layer.isConnected) document.body.append(layer);
    earthUI.map(layer,center,radius,null,null,getSeminoleRegion(),seminoleTrack,worldPreview);
    const lctx = layer.getContext('2d');
    lctx.setTransform(ratio,0,0,ratio,0,0);
    paintSeminoleMarks(lctx,width,height,center,radius);
    lctx.setTransform(1,0,0,1,0,0);
    mapLayer = { key, canvas:layer, center, radius };
    return mapLayer;
  }

  function blitLayer(layer, point, ratio, width, height) {
    if (canvas.width !== layer.canvas.width || canvas.height !== layer.canvas.height) {
      canvas.width = layer.canvas.width; canvas.height = layer.canvas.height;
    }
    ctx.setTransform(1,0,0,1,0,0);
    ctx.drawImage(layer.canvas,0,0);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const scale = Math.min(width,height) / (layer.radius * 2);
    drawMarker(width/2 + (point.x - layer.center[0]) * scale,
      height/2 + (point.z - layer.center[1]) * scale,-point.yaw,ratio);
    ctx.setTransform(1,0,0,1,0,0);
  }

  function drawMarker(x, y, yaw, ratio) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(yaw);
    ctx.beginPath();
    ctx.moveTo(0,-9*ratio); ctx.lineTo(6*ratio,6*ratio);
    ctx.lineTo(0,3*ratio); ctx.lineTo(-6*ratio,6*ratio);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2*ratio;
    ctx.strokeStyle = '#111e18';
    ctx.fillStyle = '#d6ff7c';
    ctx.stroke(); ctx.fill();
    ctx.restore();
  }

  function paintMapped(route, point, follow) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width < 25 || height < 25) return;
    const ratio = Math.min(2,devicePixelRatio || 1);
    // Skip a frame that would look identical to the last one.
    const markerKey = width + 'x' + height + '|' + follow + '|' + Math.round(point.x) + '|' +
      Math.round(point.z) + '|' + point.yaw.toFixed(3);
    if (markerKey === lastMarker) return;
    lastMarker = markerKey;

    if (!follow) {
      const [west,north,east,south] = seminoleData.bounds;
      const shortest = Math.min(width,height);
      const radius = Math.max(40,.5*shortest*Math.max((east-west)/Math.max(1,width-28),(south-north)/Math.max(1,height-44)));
      const center = [(west+east)/2,(north+south)/2 + 18*radius/Math.max(1,shortest)];
      const key = 'o|' + width + 'x' + height + 'x' + ratio;
      blitLayer(paintedLayer(width,height,ratio,center,radius,true,key),point,ratio,width,height);
      return;
    }

    // Snap the follow view to a grid so the layer survives a few seconds of riding and
    // only the marker moves; crossing a cell boundary repaints the layer once.
    const radius = 320, snap = 120;
    const center = [Math.round(point.x / snap) * snap,Math.round(point.z / snap) * snap];
    const key = 'f|' + width + 'x' + height + 'x' + ratio + '|' + center[0] + '|' + center[1];
    blitLayer(paintedLayer(width,height,ratio,center,radius,false,key),point,ratio,width,height);
  }

  function paint(route, point, follow) {
    if (route === SeminoleRoute || route === ReverseSeminoleRoute) paintMapped(route, point, follow);
    else paintPlain(route, point, follow);
  }

  return {paint};
}
