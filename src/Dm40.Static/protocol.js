(function () {
  'use strict';

  const factors = new Map([
    ['µA', 1e6], ['μA', 1e6], ['µF', 1e6], ['μF', 1e6],
    ['mV', 1e3], ['uA', 1e6], ['mA', 1e3], ['kΩ', 1e-3], ['MΩ', 1e-6],
    ['kHz', 1e-3], ['nF', 1e9], ['uF', 1e6], ['mF', 1e3], ['%', 100]
  ]);

  function factor(unit) {
    return factors.get(unit) ?? 1;
  }

  function scale(unit, decimals, signed = true) {
    return { unit, decimals, signed, divisor: 10 ** decimals };
  }

  // Each table maps the even scale byte to its display unit and decimal places.
  const volts = {
    0x04: scale('mV', 2), 0x08: scale('V', 4), 0x18: scale('V', 4),
    0x16: scale('V', 3), 0x14: scale('V', 2), 0x12: scale('V', 1)
  };
  const amps = {
    0x04: scale('uA', 2), 0x02: scale('uA', 1), 0x16: scale('mA', 3),
    0x14: scale('mA', 2), 0x28: scale('A', 4), 0x26: scale('A', 3)
  };
  const ohms = {
    0x04: scale('Ω', 2), 0x02: scale('Ω', 1), 0x18: scale('kΩ', 4),
    0x16: scale('kΩ', 3), 0x14: scale('kΩ', 2),
    0x28: scale('MΩ', 4), 0x26: scale('MΩ', 3)
  };
  const hertz = {
    0x06: scale('Hz', 3), 0x04: scale('Hz', 2), 0x02: scale('Hz', 1),
    0x18: scale('kHz', 4), 0x16: scale('kHz', 3), 0x14: scale('kHz', 2)
  };
  const farads = {
    0x06: scale('nF', 3), 0x04: scale('nF', 2), 0x02: scale('nF', 1),
    0x16: scale('uF', 3), 0x14: scale('uF', 2), 0x12: scale('uF', 1),
    0x26: scale('mF', 3), 0x24: scale('mF', 2)
  };
  const percent = scale('%', 1, false);

  const selectors = new Map();
  function mode(kind, base, autoIndex, plus, primary, secondary, third) {
    for (let i = 0; i <= autoIndex + Number(plus); i++) {
      const range = i < autoIndex ? null : i === autoIndex ? 'AUTO' : 'AUTO+';
      selectors.set(base + 8 * i, { kind, range, primary, secondary, third });
    }
  }
  mode('VDC',        0x00, 5, true,  volts);
  mode('VAC',        0x40, 5, true,  volts, percent, hertz);
  mode('VDC+AC',     0x80, 5, true,  volts, volts, volts);
  mode('ADC',        0x01, 6, true,  amps);
  mode('AAC',        0x41, 6, true,  amps, percent, hertz);
  mode('ADC+AC',     0x81, 6, true,  amps, amps, amps);
  mode('RES',        0x02, 6, false, ohms);
  mode('RES_ONLINE', 0x42, 6, false, ohms);
  mode('CAP',        0x03, 0, false, farads);
  mode('DIODE',      0x04, 0, false, volts, scale('Ω', 1));
  mode('CONT',       0x44, 0, false, ohms);
  mode('FREQ',       0x05, 0, false, hertz, percent);
  mode('TEMP',       0x45, 0, false, scale('°C', 1), scale('°F', 1, false),
    scale('°C INT', 1, false));

  function reading(bytes, channel, spec) {
    if (!spec) return null;
    const code = bytes[bytes.length - 8 - channel];
    // Fixed-step channels ignore the scale magnitude.
    const step = spec.unit ? spec : spec[code & 0xfe];
    if (!step) return null;
    const pos = bytes.length - 3 - 2 * channel;
    const count = bytes[pos] | (bytes[pos + 1] << 8);
    const overload = count === 0xffff;
    const negative = step.signed && (code & 1);
    const value = overload ? null : (negative ? -count : count) / step.divisor;
    const text = overload ? 'OL' : value.toFixed(step.decimals);
    return { step, value, text, overload };
  }

  function checksum(bytes) {
    return -bytes.reduce((sum, byte) => sum + byte, 0) & 0xff;
  }

  const hex = Array.from({ length: 256 }, (_, n) => n.toString(16).padStart(2, '0').toUpperCase());
  const header = [0xdf, 0x05, 0x03, 0x09];

  function parse(bytes) {
    const result = {
      crcOk: bytes.length >= 17 && checksum(bytes) === 0,
      isValid: false, raw: Array.from(bytes, b => hex[b]).join(' '),
      kind: '', range: '', displayUnit: '', valueText: '',
      displayValue: null, normValue: null, overload: false,
      batteryLevel: bytes[6] & 7, charging: !!(bytes[6] & 8),
      hold: !!(bytes[6] & 0x80), locked: !!(bytes[6] & 0x40),
      secondaryText: '', secondaryUnit: '', thirdText: '', thirdUnit: ''
    };
    if (!result.crcOk || !header.every((b, i) => bytes[i] === b)) return result;
    const selected = selectors.get(bytes[5]);
    if (!selected) return result;
    const main = reading(bytes, 0, selected.primary);
    if (!main) return result;
    const second = reading(bytes, 1, selected.secondary);
    const third = reading(bytes, 2, selected.third);
    const fullCount = selected.kind === 'CAP' ? 6000 : 60000;
    const unit = main.step.unit;
    return {
      ...result, isValid: true, kind: selected.kind,
      range: selected.range ?? (fullCount / main.step.divisor + unit),
      displayUnit: unit, valueText: main.text, displayValue: main.value,
      normValue: main.overload ? null : main.value / factor(unit),
      overload: main.overload,
      secondaryText: second?.text ?? '', secondaryUnit: second?.step.unit ?? '',
      thirdText: third?.text ?? '', thirdUnit: third?.step.unit ?? ''
    };
  }

  const modeCommands = new Map([
    ['vdc', 0x28], ['vac', 0x68], ['adc', 0x31], ['aac', 0x71], ['res', 0x32],
    ['cap', 0x03], ['diode', 0x04], ['cont', 0x44], ['hz', 0x05], ['temp', 0x45]
  ]);

  function control(op, arg, matches) {
    const frame = Uint8Array.of(0xaf, 5, 3, op, 1, arg, 0);
    frame[6] = checksum(frame);
    return { frame, matches };
  }

  function rangeMatch(kind, automatic) {
    return m => m.isValid !== false && m.kind === kind && typeof m.range === 'string' &&
      m.range.length > 0 && m.range.startsWith('AUTO') === automatic;
  }

  function controlCommand(command, currentKind) {
    if (modeCommands.has(command)) {
      const arg = modeCommands.get(command);
      return control(6, arg, rangeMatch(selectors.get(arg).kind, true));
    }
    if (command === 'hold-on' || command === 'hold-off') {
      const on = command === 'hold-on';
      return control(4, Number(on), m => m.isValid !== false && m.hold === on);
    }
    if (command === 'auto-on' || command === 'auto-off') {
      const on = command === 'auto-on';
      return control(3, Number(on), rangeMatch(currentKind, on));
    }
    if (command === 'rel') return control(5, 1, null);
    throw new Error('Unsupported DM40 command: ' + command);
  }

  globalThis.DM40Protocol = {
    parse, factor, controlCommand,
    cmdId: Uint8Array.of(0xaf, 5, 3, 8, 0, 0x41),
    cmdRead: Uint8Array.of(0xaf, 5, 3, 9, 0, 0x40)
  };
})();
