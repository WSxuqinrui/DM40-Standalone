'use strict';
const csvHeader = 'Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm';
const maxSamples = 100000;
function stamp(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2,'0');
  return [d.getFullYear(), pad(d.getMonth()+1), pad(d.getDate())].join('-')+' '+clock(ms,true);
}
function parseCsv(csv) {
  const lines = csv.replace(/^\uFEFF/,'').split(/\r?\n/);
  if (lines.shift() !== csvHeader) throw Error('表头不匹配，请选择 DM40 导出的 CSV。');
  const rows = [];
  const safe = x => x.length <= 20 && !/^[=+@-]|[\s"<>]/.test(x);
  const numeric = x => /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(x) && Math.abs(Number(x)) <= 1e18;
  for (const [i,line] of lines.entries()) {
    if (!line.trim()) continue;
    const parts = line.split(',');
    const [date,n,unit,mode,range,a,b,alarm] = parts;
    const time = Date.parse(date.replace(' ','T'));
    if (parts.length !== 8 || !Number.isFinite(time) || time < 0 || stamp(time) !== date ||
        rows.at(-1)?.time > time || !numeric(n) || !Object.hasOwn(names,mode) ||
        !safe(unit) || !safe(range) || (a && !numeric(a)) || (b && !numeric(b)) || !safe(alarm)) {
      throw Error('CSV 第 '+(i+2)+' 行格式错误或时间倒序。');
    }
    const value = Number(n)*DM40Protocol.factor(unit);
    rows.push({time,si:Number(n),value,text:fmt(value),unit,mode,range,aux:[a,b,alarm]});
    if (rows.length > maxSamples) throw Error('最多可载入 100000 个样本。');
  }
  if (!rows.length) throw Error('没有可回放的样本。');
  return rows;
}
function downloadCsv(rows, name) {
  // The desktop CSV uses SI values even when the display unit has a prefix.
  const data = [csvHeader];
  for (const p of rows) {
    if (p.si == null) continue;
    data.push([stamp(p.time), +p.si.toPrecision(10), p.unit, p.mode, p.range, ...(p.aux || ['','',''])].join(','));
  }
  if (data.length === 1) return toast('没有有效数值可导出。');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\uFEFF',data.join('\r\n'),'\r\n'],{type:'text/csv;charset=utf-8'}));
  a.download = 'DM40-'+name+'-'+Date.now()+'.csv';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  if (rows.length >= data.length) toast('CSV 仅包含有效数值，已跳过过载读数。');
  return true;
}

class LocalSession {
  constructor() {
    this.bridge = {state:'disconnected'};
    this.capture = [];
    this.meter = new BrowserMeter(state=>this.change(state),m=>this.frame(m),()=>this.emit());
    this.load(DEMO,'demo');
    setInterval(()=>this.tick(),80);
  }
  reset(source) {
    this.source = source;
    this.playing = false;
    this.position = this.playhead = this.failures = 0;
    this.rows = [];
    this.duration = 0;
    this.speed = 1;
    this.deviceInfo = null;
    this.message = '';
    this.stats = {count:0};
    this.last = null;
    this.pending = [];
    this.packets = [];
    this.dirty = false;
  }
  load(csv,source) {
    if (this.bridge.state !== 'disconnected') return toast('请先断开仪表。');
    const rows = parseCsv(csv);
    if (!this.canReplace()) return;
    this.reset(source);
    this.bridge.error = '';
    this.rows = rows;
    this.duration = rows.at(-1).time-rows[0].time;
    this.seek(this.duration);
  }
  canReplace() {
    return !this.dirty || confirm('当前采集尚未导出，确认替换本次采集数据？');
  }
  change(state) {
    this.bridge = state;
    if (state.state === 'connected') {
      this.reset('live');
      this.emit(true);
    } else {
      if (state.state === 'disconnected') this.recording = false;
      this.emit();
    }
  }
  frame(m) {
    const time = Math.max(this.last?.time||0, Date.now());
    this.packets.push({time,hex:m.raw,ok:m.crcOk,valid:m.isValid});
    if (!m.crcOk) ++this.failures;
    if (m.crcOk && m.isValid) {
      this.deviceInfo = m;
      const p = {time,mode:m.kind,range:m.range,unit:m.displayUnit,text:m.valueText,value:m.displayValue,si:m.normValue};
      this.rows.push(p);
      this.dirty = true;
      if (this.recording && p.si != null) {
        this.capture.push(p);
        this.unsaved = true;
      }
      this.add(p);
      if (this.rows.length >= maxSamples) {
        this.meter.stop('已达到 100000 点上限，采集已停止，请导出 CSV。');
        return;
      }
    }
    // Throttle table and chart updates independently of BLE throughput.
    if (!this.flush) this.flush = setTimeout(()=>{this.flush = null;this.emit();},90);
  }
  add(p) {
    if (this.last?.mode !== p.mode || this.last.unit !== p.unit) this.stats = {count:0};
    this.last = p;
    const v = p.value, stats = this.stats;
    if (v != null) {
      if (!stats.count++) stats.min = stats.max = stats.mean = v;
      else {
        stats.min = Math.min(stats.min,v);
        stats.max = Math.max(stats.max,v);
        stats.mean += (v-stats.mean)/stats.count;
      }
    }
    this.pending.push(p);
  }
  advance(ms,reset=false) {
    this.playhead = Math.min(ms,this.duration);
    const until = this.rows[0].time + this.playhead;
    while (this.position < this.rows.length && this.rows[this.position].time <= until) {
      this.add(this.rows[this.position++]);
    }
    if (this.position === this.rows.length) this.playing = false;
    this.emit(reset);
  }
  seek(ms) {
    this.position = 0;
    this.last = null;
    this.pending = [];
    this.anchor = performance.now();
    this.advance(ms,true);
  }
  tick() {
    if (!this.playing) return;
    const now = performance.now();
    this.advance(this.playhead+(now-this.anchor)*this.speed);
    this.anchor = now;
  }
  emit(reset=false) {
    const {bridge,source,playing,speed,position,duration,playhead,deviceInfo,stats,failures,message,recording} = this;
    receive({bridge,source,playing,speed,position,duration,playhead,deviceInfo,stats,failures,message,recording,
      control:this.meter.control,
      reset, samples:this.pending, frames:this.packets, total:this.rows.length, recorded:this.capture.length});
    this.pending = [];
    this.packets = [];
  }
  action(key,{value,command}={}) {
    switch (key) {
      case 'control':
        if (this.source !== 'live' || this.bridge.state !== 'connected') throw Error('请先连接实时仪表。');
        this.meter.sendControl(command);
        this.emit();
        return true;
      case 'demo': return this.load(DEMO,'demo');
      case 'clear':
        this.reset('live');
        return this.emit(true);
      case 'record':
        if (this.unsaved && !confirm('上次录制尚未下载，确认覆盖？')) return;
        this.capture = [];
        this.unsaved = false;
        this.recording = true;
        break;
      case 'finish':
        this.recording = false;
        this.download('recording');
        break;
      case 'speed': this.speed = value; break;
      case 'seek': return this.seek(value);
      case 'pause': this.playing = false; break;
      case 'play':
        this.playing = true;
        this.anchor = performance.now();
        if (this.position === this.rows.length) return this.seek(0);
        break;
    }
    this.emit();
  }
  download(key) {
    const recording = key === 'recording';
    if (downloadCsv(recording ? this.capture : this.rows,key)) {
      if (recording) this.unsaved = false;
      else this.dirty = false;
    }
  }
}
