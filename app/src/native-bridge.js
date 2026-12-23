/*
 * Ridge Ride native bridge (Android app only).
 *
 * The game is written for Chrome. Inside the packaged Android app it runs in Android's
 * web view instead, which is missing a few things the game relies on. This file fills them in
 * before any game script runs, so the game code itself doesn't change:
 *
 *  1. Bluetooth: a Web Bluetooth (navigator.bluetooth) implementation on top of Android's
 *     native Bluetooth, with a device chooser like Chrome's. Trainer (FTMS), power, cadence,
 *     heart rate and Zwift Play / Ride controllers all go through this.
 *  2. Server calls: requests to /api/... (accounts, Intervals.icu, coach) are sent natively to
 *     the Spacefast site, with cookies kept by Android, so sign-in works like on the website.
 *  3. Saving files: "download" links (ride exports, logs) open Android's share sheet, so a file
 *     can be saved to Downloads/Drive or sent straight to another app.
 *
 * On the website (Spacefast, desktop Chrome) none of this runs.
 */
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { BleClient, numberToUUID } from '@capacitor-community/bluetooth-le';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const SERVER = 'https://fresh-terrace.space.fast';

if (Capacitor.isNativePlatform()) {
  window.RidgeNative = { platform: Capacitor.getPlatform(), server: SERVER };
  installServerCalls();
  installDownloads();
  installBluetooth();
}

/* ------------------------------------------------------------------ helpers */

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
function base64ToBytes(text) {
  const binary = atob(text.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function bodyBytes(body) {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return new TextEncoder().encode(body);
  if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString());
  if (body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (body instanceof FormData) return new Uint8Array(await new Response(body).arrayBuffer());
  return new TextEncoder().encode(String(body));
}

/* ------------------------------------------------------------ server calls */

function installServerCalls() {
  const webFetch = window.fetch.bind(window);
  window.RidgeNative.webFetch = webFetch;

  window.fetch = async function ridgeFetch(input, init = {}) {
    const request = input instanceof Request ? input : null;
    let url;
    try { url = new URL(request ? request.url : String(input), location.href); } catch { return webFetch(input, init); }
    // Packed game data (Florida map tiles, street index): the app ships *.gz files as *.gz.bin
    // because Android's packaging would otherwise unpack and rename them (see prepare-web.mjs).
    if (url.origin === location.origin && url.pathname.endsWith('.gz')) {
      url.pathname += '.bin';
      return webFetch(request ? new Request(url.href, request) : url.href, init);
    }
    // Only the game's own server routes go native (relative /api/... or the Spacefast address);
    // game files, map data and other sites load normally.
    const ours = url.origin === location.origin || url.origin === SERVER;
    if (!ours || !url.pathname.startsWith('/api/')) return webFetch(input, init);

    const method = String(init.method ?? request?.method ?? 'GET').toUpperCase();
    const headers = {};
    new Headers(request?.headers ?? undefined).forEach((value, key) => { headers[key] = value; });
    new Headers(init.headers ?? undefined).forEach((value, key) => { headers[key] = value; });
    let source = init.body;
    if (source === undefined && request && method !== 'GET' && method !== 'HEAD') source = await request.clone().arrayBuffer();
    if (source instanceof FormData) {
      // Let the browser build the multipart body and boundary, then send those bytes.
      const encoded = new Response(source);
      headers['content-type'] = encoded.headers.get('content-type');
      source = await encoded.arrayBuffer();
    } else if (source instanceof URLSearchParams) {
      headers['content-type'] ??= 'application/x-www-form-urlencoded;charset=UTF-8';
    } else if (typeof source === 'string') {
      headers['content-type'] ??= 'text/plain;charset=UTF-8';
    } else if (source instanceof Blob && source.type) {
      headers['content-type'] ??= source.type;
    }
    const bytes = await bodyBytes(source);
    if (bytes && !headers['content-type']) headers['content-type'] = 'application/octet-stream';
    // The server only accepts changes (sign-in, sync, coach) that come from its own site, which
    // browsers prove with the Origin header. Native requests don't send one, so say it here.
    for (const key of Object.keys(headers)) if (key.toLowerCase() === 'origin') delete headers[key];
    headers.Origin = SERVER;

    const signal = init.signal ?? request?.signal;
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError');
    const call = CapacitorHttp.request({
      url: SERVER + url.pathname + url.search,
      method, headers,
      // 'file' sends the exact bytes (base64-decoded natively), so JSON, text and binary all arrive intact.
      ...(bytes ? { data: bytesToBase64(bytes), dataType: 'file' } : {}),
      responseType: 'arraybuffer',
      connectTimeout: 15000,
      readTimeout: 120000
    });
    const reply = signal
      ? await Promise.race([call, new Promise((_, reject) => signal.addEventListener('abort',
          () => reject(new DOMException('The operation was aborted.', 'AbortError')), { once: true }))])
      : await call;

    const replyHeaders = new Headers();
    let contentType = '';
    for (const [key, value] of Object.entries(reply.headers ?? {})) {
      if (/^content-type$/i.test(key)) contentType = String(value);
      try { replyHeaders.append(key, String(value)); } catch { /* forbidden header names */ }
    }
    // Native HTTP returns JSON already parsed, error pages as text, everything else as base64.
    let payload;
    if (reply.data === undefined || reply.data === null || reply.data === '') payload = new Uint8Array(0);
    else if (/json/i.test(contentType)) payload = new TextEncoder().encode(typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.data));
    else if (reply.status >= 400 || typeof reply.data !== 'string') payload = new TextEncoder().encode(typeof reply.data === 'string' ? reply.data : JSON.stringify(reply.data));
    else payload = base64ToBytes(reply.data);
    const empty = [101, 204, 205, 304].includes(reply.status);
    const response = new Response(empty ? null : payload, { status: reply.status, headers: replyHeaders });
    Object.defineProperty(response, 'url', { value: url.href });
    return response;
  };
}

/* ------------------------------------------------------------------ saving */

function toast(text) {
  const note = document.createElement('div');
  note.textContent = text;
  Object.assign(note.style, {
    position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 2147483647,
    background: 'rgba(17,22,20,.94)', color: '#fff', font: '600 15px system-ui,sans-serif', padding: '12px 18px',
    borderRadius: '12px', boxShadow: '0 8px 30px rgba(0,0,0,.35)', maxWidth: '80vw', textAlign: 'center'
  });
  document.body.appendChild(note);
  setTimeout(() => note.remove(), 3200);
}

async function saveAndShare(href, name) {
  try {
    const blob = await (await window.RidgeNative.webFetch(href)).blob();
    const safe = (name || 'ridge-ride-file').replace(/[\\/:*?"<>|]+/g, '-');
    const written = await Filesystem.writeFile({
      path: 'exports/' + safe,
      data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())),
      directory: Directory.Cache,
      recursive: true
    });
    await Share.share({ title: safe, dialogTitle: 'Save or send ' + safe, files: [written.uri] });
  } catch (error) {
    if (!/cancel/i.test(String(error?.message ?? error))) toast('Couldn’t save the file: ' + (error?.message ?? error));
  }
}

function installDownloads() {
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && /^(blob|data):/.test(this.href)) {
      saveAndShare(this.href, this.getAttribute('download'));
      return;
    }
    return click.call(this);
  };
  // Download links the rider taps directly (not created by code).
  document.addEventListener('click', event => {
    const link = event.target?.closest?.('a[download]');
    if (!link || !/^(blob|data):/.test(link.href)) return;
    event.preventDefault();
    saveAndShare(link.href, link.getAttribute('download'));
  }, true);
}

/* --------------------------------------------------------------- Bluetooth */

// Standard names the game uses with Web Bluetooth, mapped to their 16-bit numbers.
const gattNames = {
  // services
  generic_access: 0x1800, generic_attribute: 0x1801, device_information: 0x180a, heart_rate: 0x180d,
  battery_service: 0x180f, cycling_speed_and_cadence: 0x1816, cycling_power: 0x1818, fitness_machine: 0x1826,
  // characteristics
  device_name: 0x2a00, battery_level: 0x2a19, model_number_string: 0x2a24, serial_number_string: 0x2a25,
  firmware_revision_string: 0x2a26, hardware_revision_string: 0x2a27, software_revision_string: 0x2a28,
  manufacturer_name_string: 0x2a29, heart_rate_measurement: 0x2a37, body_sensor_location: 0x2a38,
  csc_measurement: 0x2a5b, csc_feature: 0x2a5c, sensor_location: 0x2a5d, cycling_power_measurement: 0x2a63,
  cycling_power_feature: 0x2a65, cycling_power_control_point: 0x2a66, fitness_machine_feature: 0x2acc,
  treadmill_data: 0x2acd, indoor_bike_data: 0x2ad2, training_status: 0x2ad3,
  supported_resistance_level_range: 0x2ad6, supported_power_range: 0x2ad8, fitness_machine_control_point: 0x2ad9,
  fitness_machine_status: 0x2ada
};
function uuid(value) {
  if (typeof value === 'number') return numberToUUID(value);
  const text = String(value).trim().toLowerCase();
  if (text in gattNames) return numberToUUID(gattNames[text]);
  if (/^(0x)?[0-9a-f]{4}$/.test(text)) return numberToUUID(parseInt(text.replace(/^0x/, ''), 16));
  if (/^[0-9a-f]{8}$/.test(text)) return text + '-0000-1000-8000-00805f9b34fb';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text)) return text;
  throw new TypeError(`Invalid Bluetooth UUID: ${value}`);
}
const toDataView = value => value instanceof DataView ? value
  : value instanceof ArrayBuffer ? new DataView(value)
  : new DataView(value.buffer, value.byteOffset, value.byteLength);
const notFound = what => new DOMException(`No ${what} matching the requested UUID found on the device.`, 'NotFoundError');

let ready = null;
function bleReady() {
  ready ??= (async () => {
    await BleClient.initialize({ androidNeverForLocation: true });
    if (!(await BleClient.isEnabled())) {
      try { await BleClient.requestEnable(); } catch { /* rider said no */ }
      if (!(await BleClient.isEnabled())) { ready = null; throw new DOMException('Bluetooth is turned off.', 'NotFoundError'); }
    }
  })();
  return ready;
}

class RidgeCharacteristic extends EventTarget {
  constructor(service, info) {
    super();
    this.service = service;
    this.uuid = info.uuid;
    const p = info.properties ?? {};
    this.properties = {
      broadcast: !!p.broadcast, read: !!p.read, writeWithoutResponse: !!p.writeWithoutResponse, write: !!p.write,
      notify: !!p.notify, indicate: !!p.indicate, authenticatedSignedWrites: !!p.authenticatedSignedWrites,
      reliableWrite: !!p.reliableWrite, writableAuxiliaries: !!p.writableAuxiliaries
    };
    this.value = null;
    this.oncharacteristicvaluechanged = null;
  }
  get #ids() { return [this.service.device.id, this.service.uuid, this.uuid]; }
  async readValue() {
    this.value = await BleClient.read(...this.#ids);
    return this.value;
  }
  writeValue(value) { return this.properties.write || !this.properties.writeWithoutResponse ? this.writeValueWithResponse(value) : this.writeValueWithoutResponse(value); }
  async writeValueWithResponse(value) { await BleClient.write(...this.#ids, toDataView(value)); }
  async writeValueWithoutResponse(value) { await BleClient.writeWithoutResponse(...this.#ids, toDataView(value)); }
  async startNotifications() {
    await BleClient.startNotifications(...this.#ids, value => {
      this.value = value;
      const event = new Event('characteristicvaluechanged', { bubbles: false });
      this.dispatchEvent(event);
      this.oncharacteristicvaluechanged?.call(this, event);
    });
    return this;
  }
  async stopNotifications() {
    try { await BleClient.stopNotifications(...this.#ids); } catch { /* already gone */ }
    return this;
  }
  async getDescriptor() { throw notFound('descriptor'); }
}

class RidgeService {
  constructor(device, info) {
    this.device = device;
    this.uuid = info.uuid;
    this.isPrimary = true;
    this.characteristics = info.characteristics.map(item => new RidgeCharacteristic(this, item));
  }
  async getCharacteristic(id) {
    const wanted = uuid(id);
    const found = this.characteristics.find(item => item.uuid === wanted);
    if (!found) throw notFound('Characteristics');
    return found;
  }
  async getCharacteristics(id) {
    if (id === undefined) return [...this.characteristics];
    const wanted = uuid(id);
    const found = this.characteristics.filter(item => item.uuid === wanted);
    if (!found.length) throw notFound('Characteristics');
    return found;
  }
}

class RidgeGattServer {
  constructor(device) { this.device = device; this.connected = false; this.services = null; }
  async connect() {
    await bleReady();
    if (this.connected) return this;
    await BleClient.connect(this.device.id, () => {
      this.connected = false;
      this.services = null;
      const event = new Event('gattserverdisconnected');
      this.device.dispatchEvent(event);
      this.device.ongattserverdisconnected?.call(this.device, event);
    }, { timeout: 12000 });
    this.connected = true;
    this.services = (await BleClient.getServices(this.device.id)).map(item => new RidgeService(this.device, item));
    return this;
  }
  disconnect() {
    if (!this.connected) return;
    this.connected = false;
    BleClient.disconnect(this.device.id).catch(() => {});
  }
  #need() { if (!this.connected || !this.services) throw new DOMException('GATT Server is disconnected. Cannot retrieve services.', 'NetworkError'); }
  async getPrimaryService(id) {
    this.#need();
    const wanted = uuid(id);
    const found = this.services.find(item => item.uuid === wanted);
    if (!found) throw notFound('Services');
    return found;
  }
  async getPrimaryServices(id) {
    this.#need();
    if (id === undefined) return [...this.services];
    const wanted = uuid(id);
    const found = this.services.filter(item => item.uuid === wanted);
    if (!found.length) throw notFound('Services');
    return found;
  }
}

const deviceCache = new Map();
const rememberedKey = 'ridge-native-bluetooth-devices';
class RidgeDevice extends EventTarget {
  constructor(id, name) {
    super();
    this.id = id;
    this.name = name || undefined;
    this.gatt = new RidgeGattServer(this);
    this.ongattserverdisconnected = null;
    this.watchingAdvertisements = false;
  }
  async forget() {
    this.gatt.disconnect();
    const kept = remembered().filter(item => item.id !== this.id);
    localStorage.setItem(rememberedKey, JSON.stringify(kept));
  }
  async watchAdvertisements() { this.watchingAdvertisements = true; }
}
function deviceFor(id, name) {
  let device = deviceCache.get(id);
  if (!device) deviceCache.set(id, device = new RidgeDevice(id, name));
  else if (name && !device.name) device.name = name;
  return device;
}
function remembered() {
  try { return JSON.parse(localStorage.getItem(rememberedKey) ?? '[]'); } catch { return []; }
}
function remember(device) {
  const list = remembered().filter(item => item.id !== device.id);
  list.unshift({ id: device.id, name: device.name ?? '' });
  localStorage.setItem(rememberedKey, JSON.stringify(list.slice(0, 20)));
}

// Web Bluetooth filter rules: a device matches if it matches any one filter, and matches a filter
// if every part of it matches (services, name, name prefix, manufacturer data).
function matchesFilter(result, filter) {
  const name = result.localName ?? result.device?.name ?? '';
  if (filter.name !== undefined && name !== filter.name) return false;
  if (filter.namePrefix !== undefined && !name.startsWith(filter.namePrefix)) return false;
  if (filter.services?.length) {
    const advertised = (result.uuids ?? []).map(item => item.toLowerCase());
    if (!filter.services.every(item => advertised.includes(uuid(item)))) return false;
  }
  if (filter.manufacturerData?.length) {
    for (const rule of filter.manufacturerData) {
      const data = result.manufacturerData?.[String(rule.companyIdentifier)];
      if (!data) return false;
      if (rule.dataPrefix) {
        const prefix = rule.dataPrefix instanceof Uint8Array ? rule.dataPrefix : new Uint8Array(toDataView(rule.dataPrefix).buffer);
        const mask = rule.mask ? (rule.mask instanceof Uint8Array ? rule.mask : new Uint8Array(toDataView(rule.mask).buffer)) : null;
        if (data.byteLength < prefix.length) return false;
        for (let i = 0; i < prefix.length; i++) {
          const m = mask ? mask[i] : 0xff;
          if ((data.getUint8(i) & m) !== (prefix[i] & m)) return false;
        }
      }
    }
  }
  return true;
}
function matches(result, options) {
  if (options.acceptAllDevices) return true;
  return (options.filters ?? []).some(filter => matchesFilter(result, filter));
}

function chooser(options) {
  return new Promise((resolve, reject) => {
    const found = new Map();
    const shade = document.createElement('div');
    shade.setAttribute('role', 'dialog');
    shade.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:rgba(6,10,9,.62);display:flex;align-items:center;justify-content:center;font:15px system-ui,sans-serif';
    shade.innerHTML = `
      <div style="width:min(460px,92vw);max-height:80vh;display:flex;flex-direction:column;background:#141a18;color:#eef3ef;border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.5);overflow:hidden">
        <div style="padding:18px 20px 6px;font-weight:700;font-size:18px">Choose a Bluetooth device</div>
        <div data-status style="padding:0 20px 10px;color:#9fb0a7;font-size:13px">Looking for devices… make sure yours is awake (pedal or press a button).</div>
        <div data-list style="overflow:auto;padding:0 10px;min-height:84px"></div>
        <div style="display:flex;justify-content:flex-end;gap:10px;padding:14px 16px">
          <button data-cancel style="font:600 15px system-ui;padding:10px 18px;border-radius:10px;border:1px solid #3b4843;background:transparent;color:#eef3ef">Cancel</button>
        </div>
      </div>`;
    const list = shade.querySelector('[data-list]');
    const status = shade.querySelector('[data-status]');
    let done = false;
    const finish = async (device, error) => {
      if (done) return;
      done = true;
      try { await BleClient.stopLEScan(); } catch { /* not scanning */ }
      shade.remove();
      if (device) resolve(device); else reject(error);
    };
    const paint = () => {
      list.replaceChildren(...[...found.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999)).map(result => {
        const name = result.localName || result.device.name || 'Unnamed device';
        const row = document.createElement('button');
        row.type = 'button';
        row.style.cssText = 'display:flex;width:100%;justify-content:space-between;align-items:center;gap:12px;padding:14px 12px;margin:2px 0;border:0;border-radius:10px;background:#1d2522;color:#eef3ef;font:600 16px system-ui;text-align:left';
        const bars = result.rssi === undefined ? '' : result.rssi > -60 ? '▂▄▆█' : result.rssi > -75 ? '▂▄▆' : result.rssi > -88 ? '▂▄' : '▂';
        row.innerHTML = '<span></span><span style="color:#7fd19b;font-size:13px;letter-spacing:1px"></span>';
        row.firstChild.textContent = name;
        row.lastChild.textContent = bars;
        row.addEventListener('click', () => {
          const device = deviceFor(result.device.deviceId, name === 'Unnamed device' ? undefined : name);
          remember(device);
          finish(device);
        });
        return row;
      }));
      status.textContent = found.size ? 'Tap your device.' : 'Looking for devices… make sure yours is awake (pedal or press a button).';
    };
    shade.querySelector('[data-cancel]').addEventListener('click', () =>
      finish(null, new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError')));
    document.body.appendChild(shade);
    bleReady().then(() => BleClient.requestLEScan({ allowDuplicates: false }, result => {
      if (done || !result?.device?.deviceId) return;
      if (!matches(result, options)) return;
      if (options.acceptAllDevices && !(result.localName || result.device.name)) return;
      found.set(result.device.deviceId, result);
      paint();
    })).catch(error => finish(null, error instanceof DOMException ? error
      : new DOMException(String(error?.message ?? error), 'NotFoundError')));
  });
}

function installBluetooth() {
  const bluetooth = new EventTarget();
  bluetooth.requestDevice = (options = {}) => {
    if (!options.acceptAllDevices && !(options.filters?.length)) return Promise.reject(new TypeError('Either filters or acceptAllDevices must be set.'));
    return chooser(options);
  };
  // Devices picked before (remembered across app restarts) so the game can reconnect them
  // automatically, like Chrome's getDevices().
  bluetooth.getDevices = async () => remembered().map(item => deviceFor(item.id, item.name));
  bluetooth.getAvailability = async () => {
    try { await BleClient.initialize({ androidNeverForLocation: true }); return true; } catch { return false; }
  };
  Object.defineProperty(navigator, 'bluetooth', { value: bluetooth, configurable: true });
}
