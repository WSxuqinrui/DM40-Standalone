'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const fs = require('node:fs/promises');

function fakePort() {
  const api = new EventTarget();
  const values = window.values = {
    '*IDN?':'Alientek,DM40C,000000000000000000000000,opendm40 0.4.1',
    'CONF?':'VOLT 6,0.001','FUNC?':'VOLT','FETC?':'1.235',
    'WAV:PRE?':'0,0,400,1,0.00001,-0.002,0,0.01,0,128',
    'FETC:POW:ALL?':'12,13,5,0.92,12,1,50,1,300,12,1,1,0',
    'SOUR:FUNC?':'SIN','SOUR:FREQ?':'1000','SOUR:VOLT?':'1',
    'SOUR:VOLT:OFFS?':'1.5','SOUR:FUNC:SQU:DCYC?':'50','OUTP?':'0'
  };
  window.sent = [];
  const port = {
    getInfo:()=>({bluetoothServiceClassId:0x1101}),
    async open() {
      let reader;
      this.readable = new ReadableStream({start(c){reader=c}});
      this.writable = new WritableStream({write(bytes) {
        const line=new TextDecoder().decode(bytes).trim();
        window.sent.push(line);
        if (line === 'WAV:DATA?') {
          reader.enqueue(new TextEncoder().encode('#3400'));
          reader.enqueue(Uint8Array.from({length:400},(_,i)=>128+80*Math.sin(i*Math.PI/50)));
          reader.enqueue(Uint8Array.of(10));
        } else if (line.endsWith('?')) {
          if (!Object.hasOwn(values,line)) throw Error('Unexpected query '+line);
          reader.enqueue(new TextEncoder().encode(values[line]+'\n'));
        } else {
          for (const command of line.split(';')) {
            const [key,v] = command.split(' ');
            values[key+'?'] = key==='OUTP' ? (v==='ON'?'1':'0') : v;
          }
        }
      }});
    },
    async close(){window.closedPort=true;}
  };
  api.requestPort=async()=>port;
  Object.defineProperty(navigator,'serial',{value:api});
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const p=await browser.newPage({viewport:{width:1440,height:950}});
    const errors=[];
    p.setDefaultTimeout(4000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',req=>{if(/^https?:/.test(req.url())) errors.push(req.url())});
    p.on('dialog',d=>d.accept());
    await p.addInitScript(fakePort);
    await p.goto(pathToFileURL(resolve(__dirname,'../DM40-Direct.html')).href);
    const click=async k=>{
      await p.click('[data-action='+k+']');
      await p.waitForSelector('#openTab[aria-busy=false]');
    };
    await p.click('#openProtocol');
    await p.selectOption('#od-resource','serial');
    assert.ok(await p.isDisabled('[data-action=on]'));
    await click('connect');
    assert.deepEqual(await p.evaluate(()=>sent),['*IDN?']);
    await click('meter');
    assert.match(await p.textContent('#od-meter'),/1.235 V/);
    await p.evaluate(()=>values['FUNC?']='POW');
    await click('power');
    assert.match(await p.textContent('#od-power'),/P\(W\)=12/);
    await click('wave');
    assert.ok(await p.evaluate(()=>{
      const c=document.querySelector('#od-plot canvas');
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      return pixels.some((v,i)=>i%4===1&&v>220);
    }));
    const file=p.waitForEvent('download');
    await click('csv');
    const csv=await fs.readFile(await (await file).path(),'utf8');
    assert.equal(csv.trim().split('\n').length,401);
    await click('generator');
    await p.selectOption('#od-shape','SQU');
    await p.fill('#od-frequency','100000');
    assert.ok(await p.isDisabled('#od-offset'));
    await p.fill('#od-frequency','2000');
    const beforeSettings=await p.evaluate(()=>sent.length);
    await p.click('#preferences');
    await p.selectOption('#language','de');
    await p.check('[name=theme][value=ocean]');
    await p.click('#preferencesClose');
    assert.equal(await p.inputValue('#od-frequency'),'2000');
    assert.equal(await p.inputValue('#od-shape'),'SQU');
    assert.match(await p.textContent('#od-meter'),/1.235 V/);
    assert.doesNotMatch(await p.textContent('#od-output'),/\p{Script=Han}/u);
    assert.equal(await p.evaluate(()=>sent.length),beforeSettings);
    await p.click('#preferences');
    await p.selectOption('#language','zh-CN');
    await p.check('[name=theme][value=dark]');
    await p.click('#preferencesClose');
    const beforeConfigure=await p.evaluate(()=>sent.length);
    await click('configure');
    assert.equal(await p.evaluate(()=>sent.length)-beforeConfigure,8);
    assert.match(await p.textContent('#od-actual'),/2000 Hz/);
    await p.evaluate(()=>values['OUTP?']='1');
    await p.fill('#od-command',' :outp? ');
    await click('query');
    assert.equal(await p.textContent('#od-output'),'输出已开启');
    assert.ok(await p.isDisabled('[data-action=configure]'));
    assert.ok(await p.isDisabled('[data-action=on]'));
    await p.evaluate(()=>values['OUTP?']='0');
    await click('query');
    assert.equal(await p.textContent('#od-output'),'输出已关闭');
    await p.fill('#od-command','*IDN?');
    await click('on');
    assert.equal(await p.evaluate(()=>values['OUTP?']),'1');
    await click('off');
    assert.equal(await p.evaluate(()=>values['OUTP?']),'0');
    await click('query');
    assert.match(await p.textContent('#od-reply'),/opendm40/);
    await p.mouse.move(0,0);
    for (const width of [1440,1000,890,390,320]){
      await p.setViewportSize({width,height:950});
      await p.waitForTimeout(150);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
      if (process.env.DM40_SCREENSHOTS && [1440,390].includes(width))
        await p.screenshot({path:resolve(process.env.DM40_SCREENSHOTS,'opendm-'+width+'.png'),fullPage:true});
    }
    await p.fill('#od-command','*IDN?;OUTP ON');
    await click('query');
    assert.equal(await p.evaluate(()=>sent.filter(s=>s.includes('OUTP ON')).length),1);
    await p.click('#monitor');
    await p.click('#connect');
    assert.match(await p.textContent('#toast'),/OpenDM40/);
    await p.click('#openProtocol');
    await click('disconnect');
    assert.ok(await p.evaluate(()=>closedPort));
    await p.evaluate(()=>values['*IDN?']='other hardware');
    await click('connect');
    assert.ok(await p.isDisabled('[data-action=on]'));
    assert.match(await p.textContent('#od-error'),/未识别/);
    assert.deepEqual(errors,[]);
    console.log('Offline SPP, waveform, CSV, generator, isolation and identity guards passed.');
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
