(() => {
  'use strict';
  const root = document.getElementById('openTab');
  const el = id => root.querySelector('#od-' + id);
  const icon = name => '<i data-lucide="' + name + '"></i>';
  const button = (action, symbol, title, cls = '') =>
    `<button type="button" data-action="${action}" class="${cls}">${icon(symbol)}${title}</button>`;
  const shapes = { SIN:'正弦波', SQU:'方波', TRI:'三角波', RAMP:'斜坡波' };
  const fields = [
    ['frequency', '频率 · Hz', 1, 10000000, 1],
    ['amplitude', '幅度 · Vpp', 0, 3, 'any'],
    ['offset', '偏置 · V', 0, 3, 'any'],
    ['duty', '占空比 · %', 0, 100, 'any']
  ];
  const automatic = (name, label) =>
    `<label class="row"><input type="checkbox" role="switch" data-auto="${name}">${label}</label>`;

  function mount() {
    root.innerHTML = `
      <div class="bar">
        <div class="row"><h2>OpenDM40</h2><span id="od-status" class="badge"></span>
          <small id="od-time"></small></div>
        <div class="row od-links">
          <select id="od-resource" aria-label="仪表资源"></select>
          ${button('connect','plug','选择设备','accent')}
          ${button('disconnect','unplug','断开')}

        </div>
      </div>
      <div id="od-device" class="muted"></div>
      <div id="od-error" class="warn" role="alert"></div>
      <div class="od-grid">
        <article class="od-meter">
          <div class="title"><h2>${icon('gauge')}万用表</h2><small id="od-meterAt"></small>${button('meter','refresh-cw','读表')}</div>
          <div id="od-meter"></div>
          <div class="title"><h2>${icon('zap')}功率</h2><small id="od-powerAt"></small>${button('power','refresh-cw','读取功率')}</div>
          <div id="od-power"></div>
          ${automatic('meter','定时读表 · 1 秒')}
        </article>
        <article class="od-scope">
          <div class="title"><h2>${icon('activity')}示波波形</h2>
            <div class="row">${button('wave','refresh-cw','读取波形')}${button('csv','download','CSV')}</div>
          </div>
          <div id="od-plot" role="img" aria-label="电压随时间变化的波形"></div>
          <div class="title"><small id="od-meta"></small>${automatic('wave','自动刷新 · 2 秒')}</div>
        </article>
        <article class="od-generator">
          <div class="title"><h2>${icon('audio-waveform')}信号发生器</h2><span id="od-output" class="badge"></span></div>
          <div id="od-actual" class="muted"></div>
          <form id="od-form">
            <div class="od-fields">
              <label>波形<select id="od-shape" required>
                ${Object.entries(shapes).map(([k,v]) => `<option value="${k}">${v} · ${k}</option>`).join('')}
              </select></label>
              ${fields.map(([key,title,min,max,step]) => `<label>${title}<input id="od-${key}" type="number" min="${min}" max="${max}" step="${step}" required></label>`).join('')}
            </div>
            <small id="od-limit"></small>
            <div class="row">
              ${button('generator','refresh-cw','读取参数')}
              <button data-action="configure" type="submit">${icon('sliders-horizontal')}应用参数</button>
              ${button('on','power','开启输出','od-on')}${button('off','power-off','关闭输出','od-off')}
            </div>
          </form>
        </article>
        <article class="od-scpi">
          <div class="title"><h2>${icon('square-terminal')}SCPI 查询</h2><small>只读</small></div>
          <form id="od-query" class="row">
            <input id="od-command" aria-label="只读 SCPI 命令" value="*IDN?" maxlength="64" required autocomplete="off" spellcheck="false">
            <button type="submit" data-action="query">${icon('send')}查询</button>
          </form>
          <div id="od-reply"></div>
        </article>
      </div>`;
    lucide.createIcons();
    root.querySelectorAll('button[type=button]').forEach(b => b.onclick = () => run(b.dataset.action));
    for (const [form, action] of [['form','configure'], ['query','query']]) {
      el(form).onsubmit = event => { event.preventDefault(); run(action); };
    }
    root.querySelectorAll('[data-auto]').forEach(toggle => toggle.onchange = () => {
      const checked = toggle.checked;
      stopAuto();
      if (checked) {
        auto = toggle.dataset.auto;
        run(auto);
      }
      controls();
    });
    el('shape').onchange = controls;
    el('frequency').oninput = controls;
    const ports = el('resource');
    if (navigator.usb?.requestDevice) ports.add(new Option('USB · USBTMC', 'usb'));
    if (navigator.serial?.requestPort) ports.add(new Option('蓝牙 · SPP 串口', 'serial'));
    if (!ports.length || !window.isSecureContext) {
      ports.replaceChildren(new Option('直连接口不可用', ''));
    }
    DM40I18n.bind(root);
    if (!ports.value) showError('需要支持 WebUSB 或 Web Serial 的桌面浏览器和安全上下文。');
    ports.onchange = controls;
    new ResizeObserver(() => { if (active && chart) chart.resize(); }).observe(el('plot'));
  }

  let active = false, busy = false, epoch = 0;
  let state = {}, chart, timer, auto = '';

  let analogDraft, backgroundCount = 0;
  const logicLevel = g => g.shape === 'SQU' && g.frequency > 50000;
  const summary = g => `${tr(shapes[g.shape])} (${g.shape}) · ${g.frequency} Hz · ` +
    (logicLevel(g) ? tr('逻辑电平 0 至 3 V（3 Vpp，偏置 1.5 V）') : tr('{0} Vpp · 偏置 {1} V', g.amplitude, g.offset)) +
    (g.shape === 'SQU' ? ' · ' + tr('占空比 {0}%', g.duty) : '');

  let errors = [];
  function showError(...messages) {
    errors = messages.filter(Boolean);
    el('error').textContent = errors.map(DM40I18n.message).join(' ');
  }

  function limitText() {
    const shape = el('shape').value;
    const fixed = logicLevel({shape, frequency:el('frequency').valueAsNumber});
    el('limit').textContent = tr(shape !== 'SQU' ? '频率上限 50 kHz' :
      fixed ? '高频方波固定为 3 Vpp，偏置 1.5 V' : '方波最高 10 MHz，超过 50 kHz 固定为 0 至 3 V');
  }

  function limits() {
    const shape = el('shape').value;
    const fixed = logicLevel({shape, frequency:el('frequency').valueAsNumber});
    el('frequency').max = shape === 'SQU' ? 10000000 : 50000;
    if (fixed) {
      analogDraft ??= [el('amplitude').value, el('offset').value];
      el('amplitude').value = 3;
      el('offset').value = 1.5;
      el('amplitude').disabled = el('offset').disabled = true;
    } else if (analogDraft) {
      [el('amplitude').value, el('offset').value] = analogDraft;
      analogDraft = null;
    }
    limitText();
  }

  function stopAuto() {
    clearTimeout(timer);
    auto = '';
    root.querySelectorAll('[data-auto]').forEach(t => t.checked = false);
  }

  function controls() {
    const connected = !!state.connected;
    const locked = !active || busy || !connected;
    const resource = el('resource');
    resource.disabled = busy || connected;
    root.querySelectorAll('[data-action]').forEach(b => {
      const a = b.dataset.action;
      b.disabled = locked;

      if (a === 'connect') b.disabled = busy || connected || !resource.value;
      if (a === 'csv') b.disabled = !state.wave?.volts.length;
      if (a === 'configure') b.disabled = locked || state.output !== false || !state.generator;
      if (a === 'on') b.disabled = locked || state.output === true;
      if (a === 'disconnect') b.hidden = !state.connected;
      if (a === 'connect') b.hidden = !!state.connected;
    });
    root.querySelectorAll('[data-auto]').forEach(t => {
      t.checked = auto === t.dataset.auto;
      t.disabled = locked && !t.checked;
    });
    el('shape').disabled = locked || state.output !== false || !state.generator;
    for (const [key] of fields) el(key).disabled = el('shape').disabled ||
      (key === 'duty' && el('shape').value !== 'SQU');
    limits();
    el('command').disabled = !connected;
    root.setAttribute('aria-busy', String(busy));
  }

  function render(next, resetForm) {
    if (state.session !== next.session || !next.connected) {
      stopAuto();
      resetForm = true;
    }
    state = next;
    const { generator } = state;
    if (resetForm || !generator) {
      analogDraft = null;
      el('shape').value = generator?.shape || 'SIN';
      for (const [key] of fields) el(key).value = generator?.[key] ?? '';
    }
    paint();
  }

  const resourceName = name => name === 'OpenDM40 蓝牙 SPP' ? tr(name) : name;

  // Keep the original readings and SCPI reply for future locale changes.
  function paint() {
    const { connected, identity, resource, meter, power, wave, generator, output, reply, updatedAt } = state;
    const { locale } = DM40I18n;
    const stamp = time => time ? new Date(time).toLocaleTimeString(locale,{hour12:false}) : '';
    const reading = value => value ? value.replace(/^[\p{Script=Han}]+(?=  )|无有效读数/gu, s => tr(s)) : tr('暂无读数');
    el('status').textContent = tr(connected ? '已连接' : '未连接');
    el('status').classList.toggle('od-ok', connected);
    el('device').textContent = [resourceName(resource), identity].filter(Boolean).join(' · ');
    el('time').textContent = updatedAt ? tr('更新于 {0}', new Date(updatedAt).toLocaleString(locale)) : '';
    el('meterAt').textContent = stamp(state.meterAt);
    el('powerAt').textContent = stamp(state.powerAt);
    el('meter').textContent = reading(meter);
    el('power').textContent = reading(power);
    el('reply').textContent = reply || tr('暂无应答');
    el('output').textContent = tr(output == null ? '输出未知' : output ? '输出已开启' : '输出已关闭');
    el('output').classList.toggle('warn', output === true);
    el('actual').textContent = generator ? stamp(state.generatorAt) + ' ' + tr('回读：{0}', summary(generator)) : tr('暂无回读参数');
    draw(wave);
    if (wave) el('meta').textContent += ' · ' + stamp(state.waveAt);
  }

  window.addEventListener('dm40-settings', () => {
    if (!el('status')) return;
    showError(...errors);
    limitText();
    paint();
  });

  function draw(wave) {
    const plot = el('plot');
    if (!wave?.volts.length) {
      chart?.dispose();
      chart = null;
      plot.textContent = tr('暂无波形');
      el('meta').textContent = '';
      return;
    }
    if (!chart) {
      plot.textContent = '';
      chart = echarts.init(plot);
    }
    const {volts, origin, step} = wave;
    const span = step * volts.length;
    const [scale, unit] = span < 0.001 ? [1e6,'µs'] : span < 1 ? [1e3,'ms'] : [1,'s'];
    const {muted, line, mint, card, fg, gold} = DM40I18n.colors;
    const axis = {
      type:'value', nameTextStyle:{color:muted},
      axisLabel:{color:muted, hideOverlap:true, formatter:v => String(+v.toPrecision(6))},
      splitLine:{lineStyle:{color:line}}, axisLine:{onZero:false,lineStyle:{color:muted}}
    };
    chart.setOption({
      animation:false, grid:{left:6,right:34,top:32,bottom:8,containLabel:true},
      tooltip:{trigger:'axis', confine:true, renderMode:'richText',
        backgroundColor:card, borderColor:line, textStyle:{color:fg}, axisPointer:{lineStyle:{color:gold}},
        formatter:items => items.length ? `${+items[0].value[0].toPrecision(7)} ${unit}   ${items[0].value[1]} V` : ''},
      xAxis:{...axis,name:unit,min:'dataMin',max:'dataMax',splitNumber:plot.clientWidth < 480 ? 3 : 7},
      yAxis:{...axis,name:'V',scale:true,splitNumber:5},
      series:[{type:'line',showSymbol:volts.length === 1,lineStyle:{width:1.6},color:mint,
        data:volts.map((v,i) => [(origin + i * step) * scale, v])}]
    });
    el('meta').textContent = tr('{0} 点 · 点间隔 {1} {2}', volts.length, +(step * scale).toPrecision(6), unit);
  }

  function download() {
    const {volts, origin, step} = state.wave;
    const csv = ['time_s,voltage_V', ...volts.map((v,i) => (origin + i * step) + ',' + v)].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    a.download = 'OpenDM40-' + Date.now() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  let link, device, connection = 0;
  window.openDmBusy = () => !!link || busy;

  async function disconnect(...messages) {
    connection++;
    const old = link;
    device = link = null;
    stopAuto();
    render({}, true);
    showError(...messages);
    controls();
    await old?.close().catch(() => {});
  }

  async function connect() {
    if (session.bridge.state !== 'disconnected') throw Error('请先断开原厂 BLE 连接。');
    const id = ++connection;
    // The native device picker must start in the click handler, before any await.
    const port = await Dm40Link.open(el('resource').value, () => {
      if (id === connection) disconnect('仪表已断开，请核实实际输出。');
    });
    if (id !== connection || !active) {
      await port.close();
      return;
    }
    link = port;
    const io = {};
    for (const name of ['query','block','write']) {
      io[name] = async line => {
        if (connection !== id) throw Error('连接已变化。');
        try { return await port[name](line); }
        catch (error) { throw Object.assign(Error(error.message), {fatal:true}); }
      };
    }
    const instrument = new Dm40Instrument(io);
    try {
      const identity = await instrument.identify();
      if (id !== connection) return;
      device = instrument;
      render({connected:true, identity, resource:port.name, session:id}, true);
    } catch (error) {
      await disconnect();
      throw error;
    }
  }

  function parameters() {
    const g = {shape:el('shape').value};
    for (const [key] of fields) g[key] = el(key).valueAsNumber;
    if (logicLevel(g)) Object.assign(g, {amplitude:3, offset:1.5});
    if (g.shape !== 'SQU') g.duty = state.generator.duty;
    if (g.offset < g.amplitude / 2 || g.offset > 3 - g.amplitude / 2)
      throw Error('偏置 ± 幅度的一半必须在 0 至 3 V 内。');
    return g;
  }

  async function run(action) {
    if (!active || busy) return;
    if (action === 'csv' && state.wave) return download();
    if (root.querySelector('[data-action="' + action + '"]')?.disabled) return;
    const id = connection, page = epoch, before = backgroundCount;
    const valid = () => active && !document.hidden && page === epoch &&
      before === backgroundCount && id === connection;
    const meter = device;
    clearTimeout(timer);
    busy = true;
    controls();
    showError();
    try {
      if (action === 'connect') return await connect();
      if (action === 'disconnect') {
        if (state.output === false || confirm(tr('断开连接不会关闭信号输出，确认继续？'))) await disconnect();
        return;
      }
      if (!meter) return;
      const next = {...state};
      const now = () => new Date().toISOString();
      const refreshGenerator = async () => {
        next.generator = await meter.readGenerator();
        next.output = await meter.readOutput();
        next.generatorAt = now();
      };
      switch (action) {
        case 'meter': next.meter = await meter.readMeter(); next.meterAt = now(); break;
        case 'power': next.power = await meter.readPower(); next.powerAt = now(); break;
        case 'wave': next.wave = await meter.readWave(); next.waveAt = now(); break;
        case 'query': Object.assign(next, await meter.queryResult(el('command').value)); break;
        case 'generator': await refreshGenerator(); break;
        case 'configure': {
          const g = parameters();
          if (!valid() || !confirm(tr('确认写入发生器参数？') + '\n' + summary(g)) || !valid()) return;
          next.generator = await meter.configure(g);
          next.output = false; // configure verified OUTP? with these settings.
          next.generatorAt = now();
          break;
        }
        case 'on': {
          stopAuto();
          await refreshGenerator();
          if (!valid()) return;
          render(next, true);
          if (next.output) return;
          const g = next.generator;
          if (!confirm([tr('已确认接线和负载允许以下信号，开启输出？'), resourceName(next.resource),
            tr('设备回读：{0}', summary(g))].join('\n')) || !valid()) return;
          const actual = await meter.readGenerator();
          if (Object.keys(g).some(k => g[k] !== actual[k]) || await meter.readOutput())
            throw Error('仪表参数或状态已变化，请重新读取。');
          if (!valid()) return;
          await meter.setOutput(true);
          next.output = true;
          break;
        }
        case 'off': await meter.setOutput(false); next.output = false; break;
        default: return;
      }
      if (connection === id) render({...next,updatedAt:now()}, ['generator','configure','on'].includes(action));
    } catch (error) {
      stopAuto();
      const msg = error.name === 'NotFoundError' ? '已取消选择或未发现设备。' : error.message;
      if (error.fatal && id === connection) await disconnect(msg, '请检查仪表实际状态并重新连接。');
      else {
        if (device && ['on','off','configure','generator'].includes(action))
          render({...state,output:null,generator:null}, true);
        showError(msg, connection !== id && !link && action !== 'connect' ? '请核实仪表实际输出。' : '');
      }
    } finally {
      busy = false;
      controls();
      if (auto && valid()) timer = setTimeout(() => run(auto), auto === 'meter' ? 1000 : 2000);
    }
  }

  window.openDmPage = show => {
    root.hidden = !show;
    if (active === show) return;
    active = show;
    epoch++;
    stopAuto();
    if (!active) return;
    if (!el('status')) mount();
    render(state, true);
    controls();
  };
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) backgroundCount++;
    stopAuto();
    controls();
  });
  window.addEventListener('pagehide', () => {
    if (link || busy) disconnect('页面已离开，请重新连接并核实仪表实际输出。');
  });
})();
