(function () {
  'use strict';

  // MEAS? can change function, SYST:ERR? consumes errors, WAV:DATA? is binary.
  const queries = new Set([
    '*IDN?', 'SYST:MOD?', 'SYST:TEMP?', 'SYST:ERR:COUN?', 'SYST:RAIL:STAT?',
    'UNIT:TEMP?', 'CONF?', 'FUNC?', 'FETC?', 'READ?', 'FETC:POW:ALL?', 'POW:COUP?',
    'SOUR:FUNC?', 'SOUR:FREQ?', 'SOUR:VOLT?', 'SOUR:VOLT:OFFS?', 'SOUR:FUNC:SQU:DCYC?',
    'OUTP?', 'TRIG:STAT?', 'TIM:SCAL?', 'CHAN1:SCAL?', 'ACQ:SRAT?', 'WAV:PRE?',
    'WAV:FORM?', 'WAV:POIN?', 'SCOP:MEAS:VPP?', 'SCOP:MEAS:VRMS?', 'SCOP:MEAS:FREQ?'
  ]);
  const modes = new Map([
    ['VOLT', ['直流电压', 'V']], ['VOLT:DC', ['直流电压', 'V']],
    ['VOLT:AC', ['交流电压', 'V']], ['VOLT:ACDC', ['交直流电压', 'V']],
    ['VOLT:AUTO', ['自动电压', 'V']], ['CURR', ['直流电流', 'A']],
    ['CURR:DC', ['直流电流', 'A']], ['CURR:AC', ['交流电流', 'A']],
    ['CURR:ACDC', ['交直流电流', 'A']], ['CURR:AUTO', ['自动电流', 'A']],
    ['RES', ['电阻', 'Ω']], ['CONT', ['通断', 'Ω']], ['DIOD', ['二极管', 'V']],
    ['CAP', ['电容', 'F']], ['FREQ', ['频率', 'Hz']], ['POW', ['有功功率', 'W']]
  ]);
  const powerLabels = ['P(W)', 'S(VA)', 'Q(var)', 'PF', 'Vrms(V)', 'Irms(A)', 'F(Hz)',
    'E(Wh)', 't(s)', 'Vdc(V)', 'Idc(A)', 'VAh', 'Burden(V)'];

  function invalid(message) {
    throw Object.assign(new Error(message), { fatal: true });
  }

  function number(text) {
    const value = Number(text);
    if (!Number.isFinite(value) || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/.test(text.trim()))
      invalid('SCPI 数值无效。');
    return value;
  }

  // Invariant G7 (display) / G9 (commands): scientific below 1E-04 or past precision.
  function general(value, precision) {
    if (value === 0) return Object.is(value, -0) ? '-0' : '0';
    const sign = value < 0 ? '-' : '';
    const magnitude = Math.abs(value);
    let [mantissa, exponent] = magnitude.toExponential(precision - 1).split('e');
    // JS rounds ties up; .NET rounds exact half-way cases to even.
    if (Number(mantissa.at(-1)) % 2) {
      const digits = magnitude.toExponential(100).split('e')[0].replace('.', '');
      if (/^50*$/.test(digits.slice(precision))) {
        mantissa = digits[0] + '.' + digits.slice(1, precision);
      }
    }
    const exp = Number(exponent);
    if (exp < -4 || exp >= precision)
      return sign + Number(mantissa) + 'E' + (exp < 0 ? '-' : '+') + String(Math.abs(exp)).padStart(2, '0');
    return sign + Number(mantissa + 'e' + exponent);
  }

  function display(text) {
    const n = number(text);
    return n === 9.9e37 ? 'OL' : n === 9.91e37 ? '无有效读数' : general(n, 7);
  }

  function unquote(text) {
    return text.trim().replace(/^"+|"+$/g, '');
  }

  function inRange({ shape, frequency, amplitude, offset, duty }) {
    return ['SIN', 'TRI', 'RAMP', 'SQU'].includes(shape) &&
      [frequency, amplitude, offset, duty].every(Number.isFinite) &&
      frequency >= 1 && frequency <= (shape === 'SQU' ? 10000000 : 50000) &&
      amplitude >= 0 && amplitude <= 3 && offset >= 0 && offset <= 3 && duty >= 0 && duty <= 100;
  }

  function timingMatches({ shape, frequency, duty }, actual) {
    let hzTolerance = frequency * 0.001;
    let dutyTolerance = shape === 'SQU' ? 1.26 : 0.011;
    // Above 50 kHz the PWM uses the nearest attainable frequency on a 200 MHz timer.
    if (frequency > 50000) {
      const clock = 200000000;
      let div = Math.floor(clock / frequency);
      if (clock / div - frequency > frequency - clock / (div + 1)) div++;
      frequency = clock / div;
      duty = Math.floor(div * Math.round(duty * 100) / 10000 + 0.5) * 100 / div;
      hzTolerance = frequency * 1e-6;
      dutyTolerance = 0.011;
    }
    return Math.abs(frequency - actual.frequency) <= hzTolerance &&
      Math.abs(duty - actual.duty) <= dutyTolerance;
  }

  class Dm40Instrument {
    constructor(link) {
      this.link = link;
    }

    async identify() {
      const identity = (await this.query('*IDN?')).trim();
      if (!/^Alientek,DM40[ABC],[0-9A-F]{24},opendm40 [!-+\x2d-~]+$/i.test(identity))
        invalid('未识别到 OpenDM40 A/B/C，请检查设备及 IDN 仿真设置。');
      return identity;
    }

    async readMeter() {
      const config = unquote(await this.query('CONF?'));
      if (!config.trim()) invalid('未返回测量档位。');
      const mode = config.split(' ')[0];
      const temperature = mode === 'TEMP' ? (await this.query('UNIT:TEMP?')).trim() : '';
      const value = display(await this.query('FETC?'));
      if (unquote(await this.query('FUNC?')) !== mode)
        throw new Error('读取时仪表已切档，请重新读表。');
      const [label, unit] = temperature === 'C' || temperature === 'F'
        ? ['温度', '°' + temperature] : modes.get(mode) ?? [config, ''];
      return label + '  ' + value + (unit && value !== 'OL' && value !== '无有效读数' ? ' ' + unit : '');
    }

    async readPower() {
      if (unquote(await this.query('FUNC?')) !== 'POW')
        throw new Error('请先在仪表上选择功率档。');
      const fields = (await this.query('FETC:POW:ALL?')).split(',');
      if (fields.length !== powerLabels.length) invalid('功率数据字段数不符。');
      return fields.map((field, i) => powerLabels[i] + '=' + display(field)).join('  ');
    }

    async readWave() {
      await this.link.write('WAV:POIN SCR');
      const p = (await this.query('WAV:PRE?')).split(',').map(number);
      if (p.length !== 10 || ![0, 1].includes(p[0]) || p[1] !== 0 || p[2] !== 400 ||
          p[3] !== 1 || p[4] <= 0 || p[7] === 0) invalid('屏幕波形前导信息无效。');
      const data = await this.link.block('WAV:DATA?');
      const stride = p[0] + 1;
      if (!(data instanceof Uint8Array) || data.length !== 400 * stride) invalid('波形数据长度不符。');
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const volts = new Array(400);
      for (let i = 0; i < volts.length; i++) {
        const code = stride === 1 ? data[i] : view.getUint16(i * 2, true);
        volts[i] = (code - p[9]) * p[7] + p[8];
        if (code > 1023 || !Number.isFinite(volts[i])) invalid('波形数据无效。');
      }
      const origin = p[5] - p[6] * p[4];
      if (!Number.isFinite(origin)) invalid('波形时间无效。');
      return { volts, step: p[4], origin };
    }

    async readGenerator() {
      const settings = {
        shape: (await this.query('SOUR:FUNC?')).trim(),
        frequency: number(await this.query('SOUR:FREQ?')),
        amplitude: number(await this.query('SOUR:VOLT?')),
        offset: number(await this.query('SOUR:VOLT:OFFS?')),
        duty: number(await this.query('SOUR:FUNC:SQU:DCYC?'))
      };
      // The two independent NR3 replies can round in opposite directions.
      if (!inRange(settings) || settings.offset < settings.amplitude / 2 - 1e-6 ||
          settings.offset > 3 - settings.amplitude / 2 + 1e-6) invalid('发生器回读超出范围。');
      return settings;
    }

    async readOutput() {
      return (await this.queryResult('OUTP?')).output;
    }

    async configure(settings) {
      const s = { ...settings };
      if (typeof s.shape === 'string') s.shape = s.shape.toUpperCase();
      if (!inRange(s) || !Number.isInteger(s.frequency) ||
          s.offset < s.amplitude / 2 || s.offset > 3 - s.amplitude / 2)
        throw new RangeError('波形、频率、幅度、偏置或占空比不合法。');
      if (s.frequency > 50000 && (s.amplitude !== 3 || s.offset !== 1.5))
        throw new RangeError('50 kHz 以上方波为固定逻辑电平，请使用 3 Vpp、偏置 1.5 V。');
      if (await this.readOutput()) throw new Error('请先关闭发生器输出。');

      // Clear the old offset constraint before changing Vpp, in a single message.
      await this.link.write('SOUR:FUNC ' + s.shape + ';SOUR:FREQ ' + s.frequency +
        ';SOUR:VOLT:OFFS AUTO;SOUR:VOLT ' + general(s.amplitude, 9) +
        ';SOUR:VOLT:OFFS ' + general(s.offset, 9) + ';SOUR:FUNC:SQU:DCYC ' + general(s.duty, 9));
      const actual = await this.readGenerator();
      if (await this.readOutput() || actual.shape !== s.shape || Math.abs(actual.amplitude - s.amplitude) > 1e-6 ||
          Math.abs(actual.offset - s.offset) > 1e-6 || !timingMatches(s, actual))
        invalid('发生器配置回读不符，请重新读取参数和输出状态。');
      return actual;
    }

    async setOutput(enabled) {
      if (typeof enabled !== 'boolean') throw new TypeError('输出状态必须为布尔值。');
      await this.link.write(enabled ? 'OUTP ON' : 'OUTP OFF');
      if (await this.readOutput() !== enabled) invalid('发生器输出状态回读不符。');
    }

    async query(command) {
      return (await this.queryResult(command)).reply;
    }

    async queryResult(command) {
      const key = typeof command === 'string' ? command.replace(/^ +| +$/g, '').toUpperCase().replace(/^:/, '') : '';
      if (!queries.has(key)) throw new TypeError('仅允许白名单内的单条只读 SCPI 查询。');
      const reply = await this.link.query(key);
      if (typeof reply !== 'string') invalid('SCPI 响应无效。');
      if (key !== 'OUTP?') return { reply };
      const state = reply.trim();
      if (state !== '1' && state !== '0') invalid('无法确认输出状态。');
      return { reply, output: state === '1' };
    }
  }

  globalThis.Dm40Instrument = Dm40Instrument;
})();
