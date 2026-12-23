'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/Dm40.Static/protocol.js');
const { parse, factor, cmdId, cmdRead, controlCommand } = globalThis.DM40Protocol;

function seal(bytes) {
  bytes[bytes.length - 1] = 0;
  bytes[bytes.length - 1] = -bytes.reduce((a, b) => a + b, 0);
  return bytes;
}

// Assemble the tail in wire order, independently of the parser's offsets.
function sample(flag, main = [0x04, 123], second = [0, 0], third = [0, 0], extra = []) {
  return seal(Uint8Array.of(
    0xdf, 5, 3, 9, 0, flag, 0xcd, ...extra,
    third[0], second[0], main[0],
    third[1], third[1] >> 8, second[1], second[1] >> 8, main[1], main[1] >> 8, 0
  ));
}

test('classic global API, exact raw bytes, flags and signed reading from a subarray', () => {
  const bytes = sample(0, [0x05, 1234]);
  const padded = Uint8Array.of(0xff, ...bytes, 0xff);
  assert.deepEqual(parse(padded.subarray(1, -1)), {
    crcOk: true, isValid: true, raw: 'DF 05 03 09 00 00 CD 00 00 05 00 00 00 00 D2 04 68',
    kind: 'VDC', range: '600mV', displayUnit: 'mV', valueText: '-12.34',
    displayValue: -12.34, normValue: -0.01234, overload: false,
    batteryLevel: 5, charging: true, hold: true, locked: true,
    secondaryText: '', secondaryUnit: '', thirdText: '', thirdUnit: ''
  });
  for (let i = 0; i < 256; ++i) {
    bytes[6] = i;
    const m = parse(seal(bytes));
    assert.deepEqual([m.batteryLevel, m.charging, m.locked, m.hold],
      [i % 8, !!(i & 8), !!(i & 64), !!(i & 128)]);
  }
});

test('every selector, including reserved indices and AUTO+ boundaries', () => {
  const expected = new Map();
  for (const [kind, base, manual, plus] of [
    ['VDC', 0, 5, true], ['VAC', 0x40, 5, true], ['VDC+AC', 0x80, 5, true],
    ['ADC', 1, 6, true], ['AAC', 0x41, 6, true], ['ADC+AC', 0x81, 6, true],
    ['RES', 2, 6], ['RES_ONLINE', 0x42, 6], ['CAP', 3, 0],
    ['DIODE', 4, 0], ['CONT', 0x44, 0], ['FREQ', 5, 0], ['TEMP', 0x45, 0]
  ]) {
    for (let i = 0; i < manual; i++) expected.set(base + 8 * i, [kind, 'manual']);
    expected.set(base + 8 * manual, [kind, 'AUTO']);
    if (plus) expected.set(base + 8 * (manual + 1), [kind, 'AUTO+']);
  }
  for (let flag = 0; flag < 256; ++flag) {
    const m = parse(sample(flag));
    assert.equal(m.isValid, expected.has(flag), flag.toString(16));
    if (!m.isValid) continue;
    const [kind, range] = expected.get(flag);
    assert.equal(m.kind, kind);
    assert.equal(m.range, range === 'manual' ? '600' + m.displayUnit : range);
  }
});

test('scale tables, precision, SI conversion, sign bit and undefined scales', () => {
  const units = {
    mV: 1000, V: 1, uA: 1e6, mA: 1000, A: 1, 'Ω': 1, 'kΩ': 1e-3, 'MΩ': 1e-6,
    Hz: 1, kHz: 1e-3, nF: 1e9, uF: 1e6, mF: 1000, '°C': 1
  };
  for (const [unit, multiplier] of Object.entries(units)) assert.equal(factor(unit), multiplier);
  for (const [flags, specs] of [
    [[0, 0x40, 0x80, 4], '04:mV 08:V 18:V 16:V 14:V 12:V'],
    [[1, 0x41, 0x81], '04:uA 02:uA 16:mA 14:mA 28:A 26:A'],
    [[2, 0x42, 0x44], '04:Ω 02:Ω 18:kΩ 16:kΩ 14:kΩ 28:MΩ 26:MΩ'],
    [[5], '06:Hz 04:Hz 02:Hz 18:kHz 16:kHz 14:kHz'],
    [[3], '06:nF 04:nF 02:nF 16:uF 14:uF 12:uF 26:mF 24:mF']
  ]) {
    const table = new Map(specs.split(' ').map(s => s.split(':')));
    for (const flag of flags) {
      for (let scale = 0; scale < 256; ++scale) {
        const m = parse(sample(flag, [scale, 1200]));
        const unit = table.get((scale & 0xfe).toString(16).padStart(2, '0'));
        assert.equal(m.isValid, !!unit, [flag, scale].join(':'));
        if (!unit) continue;
        const decimals = (scale & 14) / 2;
        const value = (scale % 2 ? -1200 : 1200) / 10 ** decimals;
        assert.equal(m.displayUnit, unit);
        assert.equal(m.displayValue, value);
        assert.equal(m.valueText, value.toFixed(decimals));
        assert.ok(Math.abs(m.normValue * units[unit] - value) < 1e-10);
        if (!m.range.startsWith('AUTO')) assert.equal(m.range, 60000 / 10 ** decimals + unit);
      }
    }
  }
});

test('variable length, fixed units, unsigned fields and independent auxiliary scales', () => {
  for (const [flag, main, second, third, expected] of [
    [0x68, 0x18, 1, 0x19, ['0.0123', 'V', '45.6', '%', '-0.0789', 'kHz']],
    [0x71, 0x17, 1, 0x06, ['-0.123', 'mA', '45.6', '%', '0.789', 'Hz']],
    [5, 0x04, 1, 6, ['1.23', 'Hz', '45.6', '%', '', '']],
    [4, 0x16, 0xff, 6, ['0.123', 'V', '-45.6', 'Ω', '', '']],
    [0x45, 0xff, 1, 1, ['-12.3', '°C', '45.6', '°F', '78.9', '°C INT']],
    [0x80, 0x08, 0x05, 0x12, ['0.0123', 'V', '-4.56', 'mV', '78.9', 'V']],
    [0x81, 0x02, 0x29, 0x26, ['12.3', 'uA', '-0.0456', 'A', '0.789', 'A']],
    [0x80, 0x18, 0xff, 0x04, ['0.0123', 'V', '', '', '7.89', 'mV']]
  ]) {
    const m = parse(sample(flag, [main, 123], [second, 456], [third, 789], [1, 2, 3, 4]));
    assert.equal(m.isValid, true);
    assert.deepEqual([m.valueText, m.displayUnit, m.secondaryText, m.secondaryUnit,
      m.thirdText, m.thirdUnit], expected);
  }
});

test('overload sentinel is distinct from the largest numeric count', () => {
  const m = parse(sample(0x40, [5, 65535], [0, 65535], [4, 65535]));
  assert.deepEqual([m.isValid, m.overload, m.displayValue, m.normValue, m.valueText,
    m.secondaryText, m.thirdText], [true, true, null, null, 'OL', 'OL', 'OL']);
  assert.equal(parse(sample(0, [4, 65534])).valueText, '655.34');
});

test('reject truncation, wrong header, broken checksum and invalid primary fields', () => {
  const frame = sample(0x28);
  for (let n = 0; n < 17; n++) assert.equal(parse(frame.slice(0, n)).isValid, false);
  for (let i = 0; i < 4; ++i) {
    const bytes = frame.slice();
    bytes[i] ^= 1;
    assert.equal(parse(seal(bytes)).isValid, false);
  }
  frame[4] ^= 1;
  assert.equal(parse(frame).crcOk, false);
  for (const bytes of [frame, sample(0xff), sample(0, [0xff, 65535])]) {
    assert.equal(parse(bytes).isValid, false);
    assert.equal(parse(bytes).normValue, null);
  }
});

function checkCommand(name, op, arg) {
  const { frame, matches } = controlCommand(name, 'VDC');
  assert.deepEqual(frame, Uint8Array.of(0xaf, 5, 3, op, 1, arg, 0x48 - op - arg));
  return matches;
}

test('request bytes and mode acknowledgements require automatic range and matching kind', () => {
  assert.deepEqual(cmdId, Uint8Array.of(0xaf, 5, 3, 8, 0, 0x41));
  assert.deepEqual(cmdRead, Uint8Array.of(0xaf, 5, 3, 9, 0, 0x40));
  for (const [name, arg] of Object.entries({
    vdc: 0x28, vac: 0x68, adc: 0x31, aac: 0x71, res: 0x32,
    cap: 3, diode: 4, cont: 0x44, hz: 5, temp: 0x45
  })) {
    const matches = checkCommand(name, 6, arg);
    const m = parse(sample(arg));
    assert.equal(matches(m), true);
    assert.equal(matches({ ...m, range: 'AUTO+' }), true);
    assert.equal(matches({ ...m, range: '6V' }), false);
    assert.equal(matches({ ...m, kind: 'RES_ONLINE' }), false);
  }
});

test('hold, auto, relative and unsupported commands', () => {
  for (const on of [true, false]) {
    const suffix = on ? '-on' : '-off';
    const hold = checkCommand('hold' + suffix, 4, +on);
    assert.equal(hold({ hold: true }), on);
    assert.equal(hold({ hold: false }), !on);
    const auto = checkCommand('auto' + suffix, 3, +on);
    assert.equal(auto(parse(sample(0x30))), on);
    assert.equal(auto(parse(sample(0))), !on);
    assert.equal(auto(parse(sample(on ? 0x68 : 0x40))), false);
    assert.equal(hold(parse(sample(0xff))), false);
  }
  assert.equal(checkCommand('rel', 5, 1), null);
  for (const name of ['unknown', 'constructor', 'toString', 'rel-off']) {
    assert.throws(() => controlCommand(name, 'VDC'), Error);
  }
});
