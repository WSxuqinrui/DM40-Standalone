'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const header = 'Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm';
const time = '2026-01-01 12:00:00.';
function replay(lines) {
  const env = {
    DEMO: [header, ...lines].join('\n'),
    names: {VDC:1, ADC:1, CAP:1}, fmt: String, BrowserMeter: class {},
    clock: t => new Date(t).toTimeString().slice(0,8) + '.' + String(t%1000).padStart(3,'0'),
    now:0, performance:{now:()=>env.now}, setInterval(){}, setTimeout(){},
    receive: data => {env.state = data},
    Blob, URL: {createObjectURL(blob){env.csv = blob}},
    document: {body:{append(){}},createElement:()=>({click(){},remove(){}})}
  };
  const source = ['protocol.js','session.js'].map(file =>
    fs.readFileSync(path.resolve(__dirname,'../src/Dm40.Static',file),'utf8')).join('\n');
  env.session = vm.runInNewContext(source + '\nnew LocalSession()',env);
  return env;
}

test('CSV respects both micro symbols and exports the full original precision after seeking', async () => {
  const lines = [
    time+'000,0.00001234567890123,µA,ADC,AUTO,1.25,-2,high',
    time+'001,0.000002,μA,ADC,AUTO,,,',
    time+'002,0.000003,µF,CAP,AUTO,,,',
    time+'003,0.000004,μF,CAP,AUTO,,,'
  ];
  const env = replay(lines);
  env.session.seek(0);
  env.session.download('export');
  assert.equal((await env.csv.text()).trim().split('\r\n').slice(1).join('\n'), lines.join('\n'));
  assert.deepEqual(Array.from(env.session.rows,p=>p.value),[12.34567890123,2,3,4]);
});

test('seeking a large recording sends only the chart window with full segment statistics', () => {
  const lines = Array.from({length:100000}, (_,i) =>
    time+String(Math.floor(i/100)).padStart(3,'0')+','+i+(i<1001?',A,ADC':',V,VDC')+',AUTO,,,');
  const env = replay(lines);
  const {session} = env;
  for (const ms of [999, 511, 0, 10, 12, 500, 999]) {
    session.seek(ms);
    const frame=env.state.samples;
    const end=(ms+1)*100, first=end>1001?1001:0;
    assert.equal(session.position,end);
    assert.equal(session.stats.count,end-first);
    assert.equal(session.stats.mean,(first+end-1)/2);
    assert.equal(session.stats.min,first);
    assert.equal(session.stats.max,end-1);
    assert.equal(frame.length,Math.min(6000,end));
    assert.equal(frame.at(-1).value,end-1);
  }
});

test('failed connections leave the previous packets intact, successful ones include initial CRC errors', () => {
  const env = replay([time+'000,1,V,VDC,AUTO,,,']);
  const {session} = env;
  const invalid={raw:'FF',crcOk:false,isValid:false};
  session.change({state:'connecting'});
  session.frame(invalid);
  session.change({state:'disconnected'});
  assert.equal(env.state.failures,0);
  assert.equal(env.state.frames.length,0);
  assert.equal(env.state.total,1);
  session.change({state:'connecting'});
  session.frame(invalid);
  session.change({state:'connected'});
  assert.equal(env.state.failures,1);
  assert.equal(env.state.frames[0].hex,'FF');
  session.frame({raw:'00',crcOk:true,isValid:true,kind:'VDC',normValue:null,displayValue:null});
  assert.equal(session.dirty,false,'Overload alone has no exportable value');
  session.frame({raw:'01',crcOk:true,isValid:true,kind:'VDC',normValue:0,displayValue:0});
  assert.equal(session.dirty,true);
});

test('replay applies a speed change only to subsequent time and includes the last partial tick', () => {
  const env=replay([time+'000,1,V,VDC,AUTO,,,',time+'150,2,V,VDC,AUTO,,,',time+'999,3,V,VDC,AUTO,,,']);
  env.session.action('play');
  env.now=60;
  env.session.action('speed',{value:2});
  env.now=100;
  env.session.tick();
  assert.equal(env.state.playhead,140);
  assert.equal(env.state.position,1);
  env.now=115;
  env.session.action('pause');
  assert.equal(env.state.playhead,170);
  assert.equal(env.state.position,2);
  assert.equal(env.state.playing,false);
});
