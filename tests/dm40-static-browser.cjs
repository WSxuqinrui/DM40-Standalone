'use strict';
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

function fakeBluetooth() {
  const device = new EventTarget(), rx = new EventTarget();
  const state = window.fake = {writes:[],busy:false,overlap:false,device};
  device.name = 'DM40B';
  rx.startNotifications = async () => rx;
  const tx = {async writeValueWithoutResponse(bytes) {
    if (state.busy) state.overlap = true;
    state.busy = true;
    state.writes.push(bytes[3]);
    if (state.blockRead && bytes[3]===9) await new Promise(resolve=>state.release=resolve);
    await new Promise(resolve=>setTimeout(resolve,12));
    state.busy = false;
  }};
  const service = {async getCharacteristic(id) {
    if (id===0xfff1) return rx;
    if (id===0xfff3) return tx;
    throw Error('Characteristic mismatch');
  }};
  device.gatt = {
    async connect(){return this;},
    disconnect(){device.dispatchEvent(new Event('gattserverdisconnected'));},
    async getPrimaryService(id){if (id!==0xfff0) throw Error('Service mismatch');return service;}
  };
  state.send = (flag,scale,count,bad=false,status=5) => {
    const a = [0xdf,5,3,9,11,flag,status,0,0,scale,255,255,255,255,count&255,count>>8];
    a.push(((bad?1:0)-a.reduce((s,b)=>s+b))&255);
    rx.value = new DataView(Uint8Array.of(0,...a,0).buffer,1,a.length);
    rx.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  Object.defineProperty(navigator,'bluetooth',{value:{async requestDevice(opts) {
    if (state.cancel) throw new DOMException('Cancelled','NotFoundError');
    if (!opts.optionalServices.includes(0xfff0)) throw Error('Missing service');
    return device;
  }},configurable:true});
}

async function run() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1440,height:950}});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    page.on('dialog',d=>d.accept());
    page.setDefaultTimeout(4000);
    await page.addInitScript(fakeBluetooth);
    await page.goto(pathToFileURL(path.resolve(__dirname,'../DM40-Direct.html')).href);
    const read = id=>page.textContent('#'+id);
    const wait = (id,v)=>page.waitForFunction(([id,v])=>document.getElementById(id).textContent===v,[id,v]);
    const save = async id=>{
      const event = page.waitForEvent('download');
      await page.click(id);
      return await fs.readFile(await (await event).path(),'utf8');
    };
    await wait('count','64 个样本');
    await require('./appearance.cjs')(browser,page.url());
    for(const width of [1440,768,390,320]){
      await page.setViewportSize({width,height:900});
      await page.waitForTimeout(180);
      const result = await page.evaluate(()=>{
        const c = document.querySelector('#chart canvas');
        const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let mint=0;
        for(let i=0;i<data.length;i+=4) if(data[i]<130 && data[i+1]>180 && data[i+3]>155) ++mint;
        return [document.documentElement.scrollWidth<=innerWidth,mint>60];
      });
      assert.deepEqual(result,[true,true],'Layout at '+width);
    }
    assert.equal(await page.isDisabled('#switchMode'),true);
    assert.equal(await page.isDisabled('#holdMode'),true);
    await page.click('#scopeTab');
    await page.waitForSelector('#scopePlot canvas');
    assert.match(await read('scopeStats'),/1 kHz/);
    assert.match(await read('cursorDiff'),/Δt 1 ms/);
    // Detect precision regressions that round both millisecond markers to t=0.
    await page.waitForFunction(()=>{
      const c=document.querySelector('#scopePlot canvas');
      const px=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      for(let x=Math.floor(.43*c.width);x<.72*c.width;x++){
        let hits=0;
        for(let y=35;y<c.height-80;y++){
          const i=(y*c.width+x)*4;
          if(px[i]<110 && px[i+1]>190 && px[i+2]>140 && px[i+3]>40) hits++;
        }
        if(hits>24)return true;
      }
      return false;
    });
    await page.click('#fftView');
    assert.match(await read('scopeMeta'),/Hann/);
    await page.click('#timeView');
    await page.locator('#cursorA').press('ArrowRight');
    assert.match(await read('cursorDiff'),/ΔV/);
    const scopeFile=content=>page.setInputFiles('#oscFile',{name:'scope.csv',mimeType:'text/csv',buffer:Buffer.from(content)});
    await scopeFile('Time(ms),CH1(mV)\n0,500\n1,-500\n2,0\n3,0');
    await wait('scopeKind','本地 CSV');
    assert.match(await read('scopeStats'),/峰峰值1 V/);
    await scopeFile('Index,CH1\n0,3\n1,4\n2,5');
    await page.waitForSelector('#columnForm');
    await page.selectOption('#timeCol','-1');
    await page.fill('#stepUs','5');
    await page.click('#columnForm button');
    await page.waitForSelector('#columnForm',{state:'hidden'});
    assert.match(await read('scopeMeta'),/200 kHz/);
    await page.click('#monitor');
    const load = data=>page.setInputFiles('#file',{name:'test.csv',mimeType:'text/csv',buffer:Buffer.from(data)});
    await load([
      'Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm',
      '2026-01-01 12:00:00.000,1,A,ADC,AUTO,,,',
      '2026-01-01 12:00:01.000,2,V,VDC,AUTO,,,',
      '2026-01-01 12:00:02.000,3,V,VDC,AUTO,,,'
    ].join('\n'));
    await wait('signal','CSV 回放');
    await page.fill('#high','1');
    await page.click('#enabled');
    await page.locator('#seek').press('ArrowLeft');
    await wait('value','2.0000');
    assert.equal(await page.isChecked('#enabled'),true,'Seek within VDC should retain thresholds');
    await page.locator('#seek').press('Home');
    await wait('mode','直流电流');
    assert.equal(await page.isChecked('#enabled'),false);
    await page.click('#sample');
    await wait('count','64 个样本');
    await page.click('#play');
    await page.waitForTimeout(330);
    await page.click('#play');
    assert.notEqual(await read('count'),'64 个样本');
    await page.evaluate(()=>{fake.cancel=true});
    await page.click('#connect');
    await page.waitForSelector('#notice');
    assert.match(await read('notice'),/未选择/);
    await page.evaluate(()=>{fake.cancel=false});
    await page.click('#connect');
    await page.waitForFunction(()=>fake.writes.length>=2);
    assert.deepEqual(await page.evaluate(()=>fake.writes.slice(0,2)),[8,9]);
    await page.evaluate(()=>fake.send(8,8,30000));
    await wait('value','3.0000');
    await wait('mode','直流电压');
    // Hold the read write open so the AUTO request queues behind it. A physical
    // switch to capacitance while queued invalidates the old range command.
    await page.evaluate(()=>{fake.blockRead=true;fake.send(8,8,30000)});
    await page.waitForFunction(()=>!!fake.release);
    await page.click('#autoMode');
    await page.evaluate(()=>{fake.send(3,4,250);fake.blockRead=false;fake.release()});
    await page.waitForFunction(()=>!fake.busy);
    assert.equal(await page.evaluate(()=>fake.writes.includes(3)),false,'No queued AUTO write after mode change');
    assert.match(await read('controlStatus'),/未发送/);
    await page.evaluate(()=>fake.send(8,8,30000));
    await wait('mode','直流电压');
    await page.selectOption('#targetMode','res');
    await page.click('#switchMode');
    await page.waitForFunction(()=>fake.writes.includes(6)&&!fake.busy);
    assert.equal(await page.isDisabled('#holdMode'),true);
    await page.evaluate(()=>fake.send(0x32,24,10000));
    await wait('mode','电阻');
    assert.equal(await page.isEnabled('#holdMode'),true);
    await page.click('#holdMode');
    await page.waitForFunction(()=>fake.writes.includes(4)&&!fake.busy);
    await page.evaluate(()=>fake.send(8,8,30000,false,133));
    await wait('mode','直流电压');
    assert.equal(await page.getAttribute('#holdMode','aria-pressed'),'true');
    await page.click('#relative');
    await page.waitForFunction(()=>fake.writes.includes(5)&&!fake.busy);
    assert.match(await read('controlStatus'),/REL/);
    await page.click('#clear');
    await page.evaluate(()=>fake.send(8,8,30000));
    await wait('mode','直流电压');
    await page.fill('#high','2');
    await page.click('#enabled');
    assert.match(await read('alarmLog'),/超上限/);
    await page.click('#record');
    await page.click('#freeze');
    const frozen=await page.evaluate(()=>chart.getOption().series[0].data);
    await page.click('#preferences');
    await page.selectOption('#language','en');
    await page.check('[name=theme][value=light]');
    assert.equal(await read('signal'),'Live');
    assert.equal(await read('record'),'Stop recording');
    assert.match(await read('alarmLog'),/Above limit/);
    assert.deepEqual(await page.evaluate(()=>chart.getOption().series[0].data),frozen);
    await page.selectOption('#language','zh-CN');
    await page.check('[name=theme][value=dark]');
    await page.click('#preferencesClose');
    await page.evaluate(()=>{
      fake.send(0,4,12500);
      fake.send(10,24,10000);
      fake.send(10,24,20000,true);
    });
    await wait('mode','电阻');
    assert.equal(await read('unit'),'kΩ');
    assert.equal(await read('value'),'1.0000');
    assert.equal(await read('count'),'1 个样本');
    assert.equal(await page.isChecked('#enabled'),false);
    await page.evaluate(()=>fake.send(10,24,65535));
    await wait('value','OL');
    assert.equal(await read('count'),'1 个样本');
    await page.click('#packets');
    assert.match(await read('rawList'),/CRC ERR/);
    await page.click('#monitor');
    const csv=await save('#record');
    assert.match(csv,/,0.125,mV,VDC,/);
    assert.match(csv,/,1000,kΩ,RES,/);
    assert.equal(csv.trim().split('\n').length,3);
    await page.evaluate(()=>fake.device.gatt.disconnect());
    await wait('signal','已断开');
    assert.equal(await read('value'),'OL');
    assert.equal((await save('#export')).trim().split('\n').length,4);
    await load(csv);
    await wait('signal','CSV 回放');
    await wait('value','1.0000');
    assert.equal(await save('#export'),csv);
    await load('invalid');
    await page.waitForFunction(()=>document.getElementById('toast').textContent.includes('表头'));
    assert.equal(await read('value'),'1.0000');
    assert.equal(await page.evaluate(()=>fake.overlap),false);
    await page.evaluate(()=>Object.defineProperty(navigator,'bluetooth',{value:undefined}));
    await page.click('#connect');
    assert.match(await read('notice'),/不支持/);
    assert.deepEqual(errors,[]);
    console.log('Offline UI, responsive canvas, BLE mock, alarms, CSV and disconnect passed.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
