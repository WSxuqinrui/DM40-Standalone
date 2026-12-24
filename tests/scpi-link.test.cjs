'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/Dm40.Static/scpi-link.js');
const {open} = globalThis.Dm40Link;

function chooser(t, kind, device) {
  const api = new EventTarget();
  api[kind === 'usb' ? 'requestDevice' : 'requestPort'] = async options => {
    api.options = options;
    return device;
  };
  if (!globalThis.navigator) {
    globalThis.navigator = {};
    t.after(() => { delete globalThis.navigator; });
  }
  const nav = globalThis.navigator;
  const old = Object.getOwnPropertyDescriptor(nav, kind);
  Object.defineProperty(navigator, kind, {value:api, configurable:true});
  t.after(() => old ? Object.defineProperty(nav, kind, old) : delete nav[kind]);
  return api;
}

function usb(t) {
  const incoming = [], sent = [], calls = [];
  const alternate = {interfaceClass:254, interfaceSubclass:3, endpoints:[
    {type:'interrupt', direction:'in', endpointNumber:1},
    {type:'bulk', direction:'in', endpointNumber:4, packetSize:64},
    {type:'bulk', direction:'out', endpointNumber:5}
  ]};
  const device = {
    vendorId:0x1209, productId:0xd040,
    configuration:{interfaces:[
      {interfaceNumber:0, alternate:{...alternate, interfaceClass:8}},
      {interfaceNumber:2, alternate}
    ]},
    async open() { calls.push('open'); },
    async claimInterface(i) { calls.push('claim' + i); },
    async releaseInterface(i) { calls.push('release' + i); },
    async close() { calls.push('close'); },
    async transferOut(ep, bytes) {
      assert.equal(ep, 5);
      sent.push(Buffer.from(bytes));
      return {status:'ok', bytesWritten:bytes.length};
    },
    async transferIn(ep, size) {
      assert.equal(ep, 4);
      assert.equal(size % 64, 0);
      const b = incoming.shift();
      assert.ok(b && b.length <= size);
      return {status:'ok', data:new DataView(b.buffer, b.byteOffset, b.length)};
    }
  };
  function reply(tag, bytes, last) {
    const p = Buffer.alloc(12 + Math.ceil(bytes.length / 4) * 4);
    p.set([2, tag, 255 - tag]);
    p.writeUInt32LE(bytes.length, 4);
    p[8] = Number(last);
    p.set(Buffer.from(bytes), 12);
    incoming.push(p.subarray(0, 5), p.subarray(5, 13), p.subarray(13));
  }
  return {device, api:chooser(t, 'usb', device), reply, calls, sent, incoming, alternate};
}

test('USB: synchronous chooser, only USBTMC, short reads, EOM continuation, binary LF and padding', async t => {
  const {api, reply, calls, sent, incoming} = usb(t);
  const opening = open('usb');
  assert.deepEqual(api.options.filters, [{vendorId:0x1209, productId:0xd040, classCode:254, subclassCode:3}]);
  const link = await opening;
  reply(2, '#', false);
  incoming.push(Buffer.alloc(0));
  reply(3, [49, 51, 0, 255, 10, 10], true);
  assert.deepEqual(await link.block('WAV:DATA?'), Uint8Array.of(0, 255, 10));
  assert.deepEqual([...sent[0].subarray(0, 12)], [1,1,254,0,10,0,0,0,1,0,0,0]);
  assert.equal(sent[0].subarray(12).toString(), 'WAV:DATA?\n\0\0');
  assert.deepEqual([...sent[1]], [2,2,253,0,0,32,0,0,0,0,0,0]);
  reply(5, 'OK\n', true);
  assert.equal(await link.query('*IDN?'), 'OK');
  await link.close();
  assert.deepEqual(calls, ['open','claim2','release2','close']);
});

test('USB: full 8 KiB transfer followed by short EOM transfer', async t => {
  const {reply, incoming} = usb(t);
  const link = await open('usb');
  const payload = Buffer.alloc(9000, 10);
  const data = Buffer.concat([Buffer.from('#49000'), payload, Buffer.from('\n')]);
  reply(2, data.subarray(0, 8192), false);
  reply(3, data.subarray(8192), true);
  assert.deepEqual(Buffer.from(await link.block('WAV:DATA?')), payload);
  assert.equal(incoming.length, 0);
  await link.close();
});

test('USB: timeout before open completes, release late handle without claiming', async t => {
  const {device, calls} = usb(t);
  let finish;
  device.open = () => new Promise(resolve => { finish = resolve; });
  t.mock.timers.enable({apis:['setTimeout']});
  const pending = assert.rejects(open('usb'), /超时/);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(30000);
  await pending;
  finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['close']);
});

test('USB: reject wrong PID, wrong subclass or missing bulk OUT', async t => {
  const {device, calls, alternate} = usb(t);
  device.productId++;
  await assert.rejects(open('usb'));
  device.productId--;
  alternate.interfaceSubclass = 2;
  await assert.rejects(open('usb'));
  alternate.interfaceSubclass = 3;
  alternate.endpoints.pop();
  await assert.rejects(open('usb'));
  assert.deepEqual(calls, ['open','close','open','close']);
});

for (const [name, tag, data] of [['wrong tag',9,'a\n'], ['early EOM',2,'#14ab\n']]) {
  test('USB: ' + name, async t => {
    const {reply} = usb(t);
    let lost = 0;
    const link = await open('usb', () => lost++);
    reply(tag, data, true);
    await assert.rejects(link.block('WAV:DATA?'), /USBTMC/);
    await link.close();
    assert.equal(lost, 1);
  });
}

function serial(t) {
  let source;
  const writes = [];
  const port = {
    getInfo:() => ({bluetoothServiceClassId:'00001101-0000-1000-8000-00805f9b34fb'}),
    async open(options) { assert.equal(options.baudRate, 115200); },
    readable:new ReadableStream({start(controller) { source = controller; }}),
    writable:new WritableStream({write(b) { writes.push(Buffer.from(b).toString()); }}),
    async close() { this.closed = true; }
  };
  return {api:chooser(t, 'serial', port), port, writes,
    feed(s) { for (const b of Buffer.from(s)) source.enqueue(Uint8Array.of(b)); }};
}

test('SPP: bytewise text and definite blocks, one outstanding exchange, manual close', async t => {
  const {api, feed, port} = serial(t);
  let lost = 0;
  const opening = open('serial', () => lost++);
  assert.deepEqual(api.options.filters, [{bluetoothServiceClassId:0x1101}]);
  const link = await opening;
  const pending = link.query('READ?');
  await assert.rejects(link.write('OUTP ON'));
  feed('123\r\n');
  assert.equal(await pending, '123');
  feed('#203\nx\n\n');
  assert.deepEqual(await link.block('WAV:DATA?'), Uint8Array.of(10,120,10));
  feed('#10\n');
  assert.equal((await link.block('LOG:DATA?')).length, 0);
  await link.close();
  assert.equal(lost, 0);
  assert.ok(port.closed && !port.readable.locked && !port.writable.locked);
});

test('SPP: six generator writes share one LF, enforce segment and line limits', async t => {
  const {writes} = serial(t);
  const link = await open('serial');
  const line = 'SOUR:FUNC SIN;SOUR:FREQ 1000;SOUR:VOLT:OFFS AUTO;SOUR:VOLT 2;SOUR:VOLT:OFFS 0;SOUR:FUNC:SQU:DCYC 50';
  await link.write(line);
  const max = Array(4).fill('A'.repeat(63)).join(';');
  await link.write(max + '\n');
  for (const bad of [max + 'X', 'OUTP ON;' + 'A'.repeat(65), 'A;;B', 'A\nB', 'A;B?'])
    await assert.rejects(link.write(bad));
  await assert.rejects(link.query('A?;B?'));
  await assert.rejects(link.block('A;B?'));
  assert.deepEqual(writes, [line + '\n', max + '\n']);
  await link.close();
});

for (const reason of ['disconnect', 'timeout', 'close']) {
  test('SPP: pending read interrupted by ' + reason, async t => {
    const {api, port} = serial(t);
    let lost = 0;
    const link = await open('serial', () => lost++);
    if (reason === 'timeout') t.mock.timers.enable({apis:['setTimeout']});
    const pending = assert.rejects(link.query('READ?'));
    await new Promise(resolve => setImmediate(resolve));
    if (reason === 'timeout') t.mock.timers.tick(30000);
    if (reason === 'disconnect') api.dispatchEvent(Object.assign(new Event('disconnect'), {port}));
    if (reason === 'close') await link.close();
    await pending;
    await link.close();
    assert.equal(lost, reason === 'close' ? 0 : 1);
    assert.ok(port.closed && !port.readable.locked && !port.writable.locked);
    await assert.rejects(link.write('OUTP ON'));
  });
}
