'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/Dm40.Static/scpi.js');
const { Dm40Instrument } = globalThis;

const id = 'Alientek,DM40C,0123456789ABCDEF01234567,opendm40 0.2.0';
const sine = { shape: 'SIN', frequency: 1000, amplitude: 1.5, offset: 1.25, duty: 50 };
const pwm = { shape: 'SQU', frequency: 9500000, amplitude: 3, offset: 1.5, duty: 50 };
const fatal = { fatal: true };
const retry = error => error instanceof Error && !('fatal' in error);

function fake(overrides) {
  const trace = [];
  const values = {
    '*IDN?': id, 'CONF?': '"VOLT 6,0.001"', 'FETC?': '+1.25E+00', 'FUNC?': '"VOLT"',
    'FETC:POW:ALL?': '12,13,+9.91E37,0.9,12,1,50,1,300,12,1,1,0',
    'WAV:PRE?': '0,0,400,1,0.001,0.1,200,0.5,-1,128',
    'SOUR:FUNC?': 'SIN', 'SOUR:FREQ?': '1E3', 'SOUR:VOLT?': '1.5',
    'SOUR:VOLT:OFFS?': '1.25', 'SOUR:FUNC:SQU:DCYC?': '50', 'OUTP?': '0',
    ...overrides
  };
  const link = {
    payload: new Uint8Array(400),
    async query(line) {
      trace.push(line);
      const reply = values[line];
      return Array.isArray(reply) ? reply.shift() : reply;
    },
    async write(line) { trace.push(line); },
    async block(line) { trace.push(line); return this.payload; }
  };
  return { device: new Dm40Instrument(link), values, trace, link };
}

test('IDN only accepts OpenDM40 A/B/C with a 24-digit hex serial and single version', async () => {
  for (const model of 'ABC') {
    const identity = id.replace('DM40C', 'DM40' + model).toLowerCase();
    const { device, trace } = fake({ '*IDN?': ' ' + identity + ' ' });
    assert.equal(await device.identify(), identity);
    assert.deepEqual(trace, ['*IDN?']);
  }
  for (const value of ['', id.replace('DM40C', 'DM40X'), id.replace('opendm40', 'notopendm40'),
    'HEWLETT-PACKARD,34401A,0,opendm40 0.2.0', id + ',extra', id + ' extra',
    id.replace('0123', 'ZZ'), id.replace('0123', 'ZZZZ'), id.replace('0123', '123')])
    await assert.rejects(fake({ '*IDN?': value }).device.identify(), fatal);
});

test('meter checks mode after fetch, handles temperature, unknown modes and sentinel readings', async () => {
  const { device, values, trace } = fake();
  assert.equal(await device.readMeter(), '直流电压  1.25 V');
  values['CONF?'] = 'TEMP';
  values['UNIT:TEMP?'] = 'F';
  await assert.rejects(device.readMeter(), retry);
  assert.deepEqual(trace, ['CONF?', 'FETC?', 'FUNC?', 'CONF?', 'UNIT:TEMP?', 'FETC?', 'FUNC?']);
  values['FUNC?'] = 'TEMP';
  assert.equal(await device.readMeter(), '温度  1.25 °F');
  values['FETC?'] = '+9.91E37';
  assert.equal(await device.readMeter(), '温度  无有效读数');
  values['FETC?'] = '+9.9E37';
  assert.equal(await device.readMeter(), '温度  OL');
  values['CONF?'] = 'OTHER 1';
  values['FUNC?'] = 'OTHER';
  values['FETC?'] = '123.4';
  assert.equal(await device.readMeter(), 'OTHER 1  123.4');
  values['CONF?'] = '" "';
  await assert.rejects(device.readMeter(), fatal);
});

test('finite decimal replies only; invariant G7 precision, ties and scientific thresholds', async () => {
  const { device, values } = fake();
  for (const [input, expected] of [['1.23456789', '1.234568'], ['1234566.5', '1234566'],
    ['.0001', '0.0001'], ['-1E-5', '-1E-05'], ['1E7', '1E+07'], ['-0', '-0']]) {
    values['FETC?'] = input;
    assert.equal(await device.readMeter(), '直流电压  ' + expected + ' V');
  }
  for (const bad of ['', ' ', null, '0x12', '+.', 'NaN', 'Infinity', '1e400', '1.2V', '1,2']) {
    values['FETC?'] = bad;
    await assert.rejects(device.readMeter(), fatal);
  }
});

test('power requires POW before fetching exactly thirteen ordered fields', async () => {
  const { device, values, trace } = fake();
  await assert.rejects(device.readPower(), retry);
  assert.deepEqual(trace, ['FUNC?']);
  values['FUNC?'] = '"POW"';
  assert.equal(await device.readPower(), 'P(W)=12  S(VA)=13  Q(var)=无有效读数  PF=0.9  Vrms(V)=12  ' +
    'Irms(A)=1  F(Hz)=50  E(Wh)=1  t(s)=300  Vdc(V)=12  Idc(A)=1  VAh=1  Burden(V)=0');
  values['FETC:POW:ALL?'] = '1,2';
  await assert.rejects(device.readPower(), fatal);
});

test('screen capture scales BYTE and little-endian WORD from unaligned views', async () => {
  const { device, values, trace, link } = fake();
  link.payload.set([128, 130]);
  const wave = await device.readWave();
  assert.deepEqual(trace, ['WAV:POIN SCR', 'WAV:PRE?', 'WAV:DATA?']);
  assert.equal(wave.step, 0.001);
  assert.equal(wave.origin, -0.1);
  assert.equal(wave.volts.length, 400);
  assert.deepEqual(wave.volts.slice(0, 2), [-1, 0]);
  values['WAV:PRE?'] = '1,0,400,1,1E-6,0,0,0.25,1,512';
  link.payload = new Uint8Array(802).subarray(1, 801);
  link.payload.set([2, 2, 1, 3]);
  assert.deepEqual((await device.readWave()).volts.slice(0, 2), [1.5, 65.25]);
  link.payload[799] = 4;
  await assert.rejects(device.readWave(), fatal);
  link.payload = new Uint8Array(799);
  await assert.rejects(device.readWave(), fatal);
});

test('bad preambles stop before block; nonfinite derived wave values are fatal', async () => {
  for (const pre of ['', '0,2,400,1,1,0,0,1,0,0', '0,0,400,1,NaN,0,0,1,0,0',
    '0,0,399,1,1,0,0,1,0,0', '0,0,400,1,0,0,0,1,0,0', '0,0,400,1,1,0,0,0,0,0']) {
    const { device, trace } = fake({ 'WAV:PRE?': pre });
    await assert.rejects(device.readWave(), fatal);
    assert.deepEqual(trace, ['WAV:POIN SCR', 'WAV:PRE?']);
  }
  for (const pre of ['0,0,400,1,1E308,0,2,1,0,0', '0,0,400,1,1,0,0,1E308,0,2'])
    await assert.rejects(fake({ 'WAV:PRE?': pre }).device.readWave(), fatal);
});

test('single canonical read-only query; no writes, control characters or side effects', async () => {
  const { device, trace } = fake();
  assert.equal(await device.query(' :sour:freq? '), '1E3');
  for (const bad of [null, 'OUTP ON', '*IDN?;OUTP ON', 'READ?\r\n', 'MEAS:VOLT?', 'WAV:DATA?',
    'SYST:ERR?', 'DBG:BOOT?', 'OUTP?\0', '::OUTP?', '\tREAD?', 'READ?\n'])
    await assert.rejects(device.query(bad), retry);
  assert.deepEqual(trace, ['SOUR:FREQ?']);
});

test('manual OUTP? reports the same state as the generator without a second query', async () => {
  const { device, trace } = fake({ 'OUTP?': ['1', '0', '?'] });
  assert.deepEqual(await device.queryResult(' :outp? '), { reply: '1', output: true });
  assert.deepEqual(await device.queryResult('OUTP?'), { reply: '0', output: false });
  assert.deepEqual(await device.queryResult('FETC?'), { reply: '+1.25E+00' });
  await assert.rejects(device.queryResult('OUTP?'), fatal);
  assert.deepEqual(trace, ['OUTP?', 'OUTP?', 'FETC?', 'OUTP?']);
});

test('generator readback rejects inconsistent amplitude and offset but allows NR3 rounding', async () => {
  for (const offset of ['0.74', '2.26']) {
    const { device } = fake({ 'SOUR:VOLT:OFFS?': offset });
    await assert.rejects(device.readGenerator(), fatal);
  }
  const { device } = fake({ 'SOUR:VOLT?': '2.222223', 'SOUR:VOLT:OFFS?': '1.111111' });
  assert.equal((await device.readGenerator()).amplitude, 2.222223);
});

test('invalid settings cannot touch the link', async () => {
  const { device, trace } = fake();
  for (const patch of [{ shape: 'SIN;OUTP ON' }, { frequency: 0 }, { frequency: 1.1 },
    { frequency: 50001 }, { shape: 'SQU', frequency: 10000001 }, { frequency: NaN },
    { amplitude: -1 }, { amplitude: 3.01 }, { offset: 0.74 }, { offset: 2.26 },
    { offset: Infinity }, { duty: -1 }, { duty: 101 }, { duty: '50' }, { amplitude: null },
    { shape: 'SQU', frequency: 1000000 }])
    await assert.rejects(device.configure({ ...sine, ...patch }), retry);
  await assert.rejects(device.configure(null), retry);
  await assert.rejects(device.setOutput('0'), retry);
  assert.deepEqual(trace, []);
});

test('configure gates on output, writes one compound message and verifies all readbacks', async () => {
  const { device, values, trace } = fake({ 'OUTP?': ['1', '?', '0', '0'] });
  await assert.rejects(device.configure(sine), retry);
  await assert.rejects(device.configure(sine), fatal);
  assert.deepEqual(trace.splice(0), ['OUTP?', 'OUTP?']);
  assert.deepEqual(await device.configure({ ...sine, shape: 'sin' }), sine);
  assert.deepEqual(trace, ['OUTP?', 'SOUR:FUNC SIN;SOUR:FREQ 1000;SOUR:VOLT:OFFS AUTO;SOUR:VOLT 1.5;SOUR:VOLT:OFFS 1.25;SOUR:FUNC:SQU:DCYC 50',
    'SOUR:FUNC?', 'SOUR:FREQ?', 'SOUR:VOLT?', 'SOUR:VOLT:OFFS?', 'SOUR:FUNC:SQU:DCYC?', 'OUTP?']);
  assert.deepEqual(await device.readGenerator(), sine);
  values['OUTP?'] = ['0', '1'];
  await assert.rejects(device.configure(sine), fatal);
  values['OUTP?'] = '0';
  await assert.rejects(device.configure({ ...sine, offset: 1 }), fatal);
  values['SOUR:FREQ?'] = '50001';
  await assert.rejects(device.readGenerator(), fatal);
});

test('G9 wire precision and DAC square timing tolerances', async () => {
  const { device, trace, values } = fake({ 'SOUR:FUNC?': 'SQU', 'SOUR:FREQ?': '1001',
    'SOUR:VOLT?': '1E-05', 'SOUR:VOLT:OFFS?': '1.23456789', 'SOUR:FUNC:SQU:DCYC?': '51.25' });
  const settings = { ...sine, shape: 'SQU', amplitude: 0.00001, offset: 1.234567891 };
  await device.configure(settings);
  assert.match(trace[1], /;SOUR:VOLT 1E-05;SOUR:VOLT:OFFS 1\.23456789;/);
  values['SOUR:FUNC:SQU:DCYC?'] = '51.27';
  await assert.rejects(device.configure(settings), fatal);
});

test('PWM verifies nearest timer divisor and quantized duty', async () => {
  const { device, values } = fake({ 'SOUR:FUNC?': 'SQU', 'SOUR:VOLT?': '3',
    'SOUR:VOLT:OFFS?': '1.5', 'SOUR:FREQ?': '9.523810E6', 'SOUR:FUNC:SQU:DCYC?': '52.38' });
  assert.deepEqual(await device.configure(pwm), { ...pwm, frequency: 9523810, duty: 52.38 });
  await assert.rejects(device.configure({ ...pwm, frequency: 10000000 }), fatal);
  values['SOUR:FUNC:SQU:DCYC?'] = '50';
  await assert.rejects(device.configure(pwm), fatal);
});

test('each output change requires matching readback', async () => {
  const { device, trace } = fake({ 'OUTP?': ['0', '1', '0'] });
  await assert.rejects(device.setOutput(true), fatal);
  await device.setOutput(true);
  await device.setOutput(false);
  assert.deepEqual(trace, ['OUTP ON', 'OUTP?', 'OUTP ON', 'OUTP?', 'OUTP OFF', 'OUTP?']);
});
