'use strict';
const $=id=>document.getElementById(id);
const text=(id,s)=>{const el=$(id);if(el.textContent!==s)el.textContent=s};
const visible=(id,on)=>$(id).hidden=!on;
const names={VDC:'直流电压',VAC:'交流电压','VDC+AC':'交直流电压',ADC:'直流电流',AAC:'交流电流','ADC+AC':'交直流电流',RES:'电阻',RES_ONLINE:'在线电阻',CAP:'电容',CONT:'通断',DIODE:'二极管',FREQ:'频率',TEMP:'温度'};
DM40I18n.mount();
const colors=DM40I18n.colors;
const clock=(t,ms=false)=>{const d=new Date(t);return d.toTimeString().slice(0,8)+(ms?'.'+String(d.getMilliseconds()).padStart(3,'0'):'')};
const duration=ms=>{const s=Math.floor(ms/1000);return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')};
const fmt=x=>Number.isFinite(x)?(Math.abs(x)>=1e6 || (Math.abs(x)<.0001&&x!==0)?x.toExponential(3):x.toFixed(8).replace(/(\.\d{4})0+$|0+$/, (end,fixed)=>fixed||'')):'—';
const row=(s,cls='')=>{let d=document.createElement('div');d.className=cls;d.textContent=s;return d};
const icons=()=>lucide.createIcons();
const chart=echarts.init($('chart'),null,{renderer:'canvas'});
let s,points=[],frames=[],freeze=false,paused=false,drag=false,tab='monitor',lastMode,alarmEvents=[],previous='',audio,toastTimer;
let toastSource,packetSummary,emptyPackets;
function toast(m){
 toastSource=typeof m==='function'?m:()=>DM40I18n.message(m);
 text('toast',toastSource());visible('toast',true);
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>{visible('toast',false);toastSource=null},3500);
}

$('connect').onclick=()=>{
 if(openDmBusy())return toast('请先在 OpenDM40 页断开连接。');
 const b = session.bridge;
 if(b.state==='disconnected'){
  if(session.canReplace())session.meter.start();
 }else if(b.state!=='connected'||confirm(tr('断开仪表并停止采集？本次数据仍可导出。')))session.meter.stop();
};
$('sample').onclick=()=>action('demo');
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 if(f.size>16777216)return toast('CSV 文件不能大于 16 MB');
 try{session.load(await f.text(),'csv')}catch(e){toast(e.message)}
};
function action(key,options){return session.action(key,options)}
function download(key){session.download(key)}
$('export').onclick=()=>download('export');$('save').onclick=()=>download('recording');
$('record').onclick=()=>action(s.recording?'finish':'record');
$('clear').onclick=()=>{if(confirm(tr('清空本次实时缓存和统计？未导出的实时读数将丢失。')))action('clear')};
$('play').onclick=()=>action(s.playing?'pause':'play');
$('speed').onchange=e=>action('speed',{value:+e.target.value});
$('seek').oninput=e=>{drag=true;text('elapsed',duration(+e.target.value))};
$('seek').onchange=async e=>{await action('seek',{value:+e.target.value});drag=false;render()};
$('freeze').onclick=()=>{freeze=!freeze;frozenPoints=freeze?points.slice():null;text('freeze',tr(freeze?'继续波形':'暂停波形'));if(!freeze)plot(true)};
$('span').onchange=()=>plot(true);
$('home').onclick=()=>plot(true);
$('expand').onclick=()=>{document.querySelector('.wave').classList.toggle('full');expandTitle();chart.resize()};
document.onkeydown=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){document.querySelector('.wave').classList.remove('full');expandTitle()}};
for(const id of ['monitor','scopeTab','packets','openProtocol'])$(id).onclick=()=>{
 tab=id;
 visible('instrument',id==='monitor');visible('scopePanel',id==='scopeTab');
 const scpi=id==='openProtocol';
 visible('meterBar',id!=='scopeTab'&&!scpi);
 visible('connect',!scpi);
 openDmPage(scpi);
 if(id==='scopeTab')openScope();
 visible('dashboard',id==='monitor');visible('raw',id==='packets');
 for(const n of ['monitor','scopeTab','packets','openProtocol'])$(n).classList.toggle('on',n===id);
 if(id==='monitor'){chart.resize();plot(!freeze,true)}else if(id==='packets')raw();
};
$('filter').oninput=raw;
$('stoplog').onclick=()=>{paused=!paused;text('stoplog',tr(paused?'继续':'暂停'));if(!paused)raw()};
function raw(){
 if(paused||!s)return;
 const q=$('filter').value.replace(/\s/g,'').toUpperCase();
 packetSummary=[frames.length,s.failures];
 const rows=frames.filter(f=>f.hex.replace(/\s/g,'').includes(q)).reverse();
 $('rawList').replaceChildren(...rows.map(f=>row(clock(f.time,true)+'  RX  '+f.hex+'   '+(!f.ok?'CRC ERR':f.valid?'OK':'OTHER'),f.ok?'':'warn')));
 emptyPackets=rows.length?'':q?'没有匹配的帧':'暂无蓝牙接收报文';
 packetLabels();
}
function packetLabels(){
 if(packetSummary)text('packetInfo',tr('缓存 {0} 帧 · 校验失败 {1}',...packetSummary));
 if(emptyPackets)text('rawList',tr(emptyPackets));
}
const limits=()=>['low','high'].map(k=>$(k).value===''?null:+$(k).value);
function status(p){
 if(p.value==null)return '过载';
 if(!$('enabled').checked||p.mode!==points.at(-1)?.mode||p.unit!==points.at(-1)?.unit)return '正常';
 const [lo,hi]=limits();
 return hi!=null&&p.value>hi?'超上限':lo!=null&&p.value<lo?'低于下限':'正常';
}
function testAlarm(p){
 const st=status(p);
 if($('enabled').checked&&st!=='正常'&&st!==previous){
  alarmEvents.unshift({at:clock(p.time),status:st,reading:p.text+' '+p.unit});
  alarmEvents.length=Math.min(50,alarmEvents.length);
  if(audio&&$('sound').checked){
   let tone=audio.createOscillator(),amp=audio.createGain();amp.gain.value=.09;tone.frequency.value=850;tone.connect(amp).connect(audio.destination);tone.start();tone.stop(audio.currentTime+.18);
  }
 }
 previous=st;
}
$('sound').onchange=async()=>{if($('sound').checked){try{audio??=new AudioContext();await audio.resume()}catch{$('sound').checked=false;toast('浏览器不支持提示音')}}};
for(const id of ['low','high','enabled'])$(id).onchange=()=>{
 const [lo,hi]=limits();
 if($('enabled').checked&&((lo==null&&hi==null)||(lo!=null&&hi!=null&&lo>=hi))){
  $('enabled').checked=false;toast('请设置有效限值，下限应低于上限');
 }
 previous='';if(points.length)testAlarm(points.at(-1));render();plot(true);
};

function receive(data){
 s=data;
 if(s.reset){
  points=s.samples.slice(-chartLimit);frames=[];previous='';alarmEvents=[];freeze=false;frozenPoints=null;paused=false;
  text('freeze',tr('暂停波形'));text('stoplog',tr('暂停'));
 }
 let switched=false;
 const tail=s.samples.at(-1);
 // On seek, earlier modes in the history are not new mode transitions.
 for(const p of s.reset?s.samples.slice(-1):s.samples){
  const key=p.mode+'|'+p.unit;
  if(lastMode&&key!==lastMode){
   switched=true;previous='';alarmEvents=[];
   $('enabled').checked=false;$('low').value='';$('high').value='';
  }
  lastMode=key;
  if(!s.reset)points.push(p);
  testAlarm(p);
 }
 if(switched&&!s.reset){
  freeze=false;frozenPoints=null;text('freeze',tr('暂停波形'));
  toast(()=>tr('已切换到{0}，阈值已复位',tr(names[tail.mode]||tail.mode)));
 }
 if(points.length>chartLimit)points.splice(0,points.length-chartLimit);
 frames=frames.concat(s.frames).slice(-250);
 render(s.reset||!!tail);if(s.reset||tail)plot(s.reset||switched);
 if(tab==='packets')raw();
}
function render(refreshReadings=true){
 if(!s)return;
 const b=s.bridge,connected=b.state==='connected',live=s.source==='live',p=points.at(-1),unit=p?.unit||'',stats=s.stats;
 const label={connected:'断开仪表',disconnected:'连接仪表',connecting:'取消连接',scanning:'选择仪表'};
 const connectLabel=tr(label[b.state]);
 $('connect').querySelector('span').textContent=connectLabel;
 $('connect').setAttribute('aria-label',connectLabel);

 $('connect').title=connected?tr('断开 {0}',b.device):tr('通过 Web Bluetooth 连接 DM40');
 text('signal',tr(live?(connected?'实时采集':b.state==='connecting'?'正在连接':'已断开'):s.source==='demo'?'示例回放':'CSV 回放'));
 $('signal').classList.toggle('active',live&&connected);
 text('src',live?(connected?b.device:tr('已停止采集')):(s.source==='demo'?'replay-test.csv':'CSV')+' · '+s.position+' / '+s.total);
 text('notice',DM40I18n.message(s.message||b.error||''));visible('notice',!!(s.message||b.error));
 visible('playbar',!live);visible('livebar',live);visible('record',connected);visible('save',s.recorded&&!s.recording);
 visible('sample',s.source!=='demo'&&b.state==='disconnected');
 $('import').disabled=b.state!=='disconnected';$('export').disabled=!points.length;
 $('record').classList.toggle('busy',s.recording);$('record').querySelector('span').textContent=tr(s.recording?'停止录制':'录制');
 visible('clear',live&&!s.recording&&!!p);
 text('liveinfo',s.recording?tr('正在录制 · {0} 点',s.recorded):connected?tr('蓝牙采集 · {0} 点',s.total):tr('保留最后读数'));
 if(!live){
  $('play').title=tr(s.playing?'暂停':'播放');
  if($('play').dataset.playing!==String(s.playing)){
   $('play').dataset.playing=s.playing;
   $('play').innerHTML=s.playing?'<i data-lucide="pause"></i>':'<i data-lucide="play"></i>';icons();
  }
  if(!drag){$('seek').max=Math.max(s.duration,1);$('seek').value=s.playhead;text('elapsed',duration(s.playhead))}
  text('duration',duration(s.duration));$('speed').value=s.speed===.5?'.5':String(s.speed);
 }
 text('mode',tr(p?names[p.mode]||p.mode:'等待读数'));text('kind',p?.mode||'');text('range',p?.range||'');text('unit',unit);
 text('value',p?.text||'----');$('value').classList.toggle('warn',!!p&&status(p)!=='正常');
 updateControl(true);
 const d=s.deviceInfo;
 text('battery',d?(tr('电量 {0}/5',d.batteryLevel)+(d.charging?' · '+tr('充电中'):'')):'');
 $('secondary').replaceChildren(row(d?[d.hold?'HOLD':'',d.locked?'LOCK':'',d.secondaryText+d.secondaryUnit,d.thirdText+d.thirdUnit].filter(Boolean).join(' '):live?'BLE':'CSV'),row(p?clock(p.time,true):'--:--:--'));
 // Preserve table rows on playback ticks without new readings.
 if(!refreshReadings)return;
 text('count',tr('{0} 个样本',stats.count));
 for(const k of ['max','min','mean','delta']){
  const v=stats.count?fmt(k==='delta'?stats.max-stats.min:stats[k]):'—';
  const em=document.createElement('em');em.textContent=' '+unit;$(k).replaceChildren(v,em);$(k).title=v+' '+unit;
 }
 text('recent',tr('最近 {0} 条',Math.min(100,points.length)));
 const lines=points.slice(-100).reverse().map(pt=>{
  const line=document.createElement('tr'),st=status(pt);
  for(const v of [clock(pt.time,true),tr(names[pt.mode]||pt.mode),pt.text+' '+pt.unit,pt.range,tr(st)])line.insertCell().textContent=v;
  if(st!=='正常')line.lastChild.className='warn';return line;
 });
 $('lines').replaceChildren(...lines);
 document.querySelectorAll('#bounds span').forEach(el=>el.textContent=unit);
 text('alarms',!$('enabled').checked?tr('未启用'):tr('已启用 · {0} 条',alarmEvents.length));
 $('alarmLog').replaceChildren(...(alarmEvents.length?alarmEvents.map(e=>row(e.at+'  '+tr(e.status)+'  '+e.reading)):[tr('暂无报警事件')]));
 fit();
}
function fit(){
 const w=$('value').parentElement.clientWidth-$('unit').offsetWidth-13;
 if(w>0)$('value').style.fontSize=Math.min(67,Math.floor(w/(Math.max(4,$('value').textContent.length)*.61)))+'px';
}
let frozenPoints=null;
function plot(reset=false,repaint=false){
 if(tab!=='monitor'||(freeze&&!repaint))return;
 const displayedPoints=frozenPoints??points;
 const p=displayedPoints.at(-1),windowMs=+$('span').value*1000;
 let start=displayedPoints.length;
 while(start>0){
  const x=displayedPoints[start-1];if(x.mode!==p.mode||x.unit!==p.unit||(windowMs&&p.time-x.time>windowMs))break;start--;
 }
 const values=displayedPoints.slice(start).map(x=>[x.time,x.value]);
 const valuesOnly=values.map(v=>v[1]).filter(v=>v!==null);
 const marks=$('enabled').checked?limits().filter(v=>v!=null):[];
 const ys=valuesOnly.concat(marks);let lo=ys.length?Math.min(...ys):0,hi=ys.length?Math.max(...ys):1;
 const pad=hi===lo?(Math.abs(lo)*.005||.001):(hi-lo)*.19;
 const unit=p?.unit||'';
 const axis={axisLine:{show:false},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:colors.grid,type:'dashed'}},axisLabel:{color:colors.muted,fontFamily:'Consolas, monospace',fontSize:12,hideOverlap:true}};
 if(reset)chart.clear();
 chart.setOption({
  animation:false,grid:{top:25,left:6,right:22,bottom:9,containLabel:true},
  tooltip:{trigger:'axis',confine:true,renderMode:'richText',backgroundColor:colors.card,borderColor:colors.grid,textStyle:{color:colors.fg},formatter:a=>a.length?clock(a[0].value[0],true)+'\n'+fmt(a[0].value[1])+' '+unit:''},
  dataZoom:[{type:'inside',filterMode:'filter',zoomOnMouseWheel:true,moveOnMouseMove:true}],
  xAxis:{...axis,type:'time',splitNumber:$('chart').clientWidth>500?6:3,axisLabel:{...axis.axisLabel,formatter:t=>clock(t),margin:14}},
  yAxis:{...axis,type:'value',min:lo-pad,max:hi+pad,splitNumber:5,axisLabel:{...axis.axisLabel,formatter:n=>Number(n.toPrecision(7)).toString(),margin:12}},
  series:[{type:'line',showSymbol:values.length===1,symbol:'circle',symbolSize:6,clip:true,sampling:'lttb',data:values,
  lineStyle:{width:2.3,color:colors.trace},itemStyle:{color:colors.trace},
  areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:colors.trace+'55'},{offset:1,color:colors.trace+'04'}])},
  markLine:{symbol:'none',silent:true,lineStyle:{color:colors.red},label:{position:'insideEndTop',color:colors.red},data:marks.map(yAxis=>({yAxis}))}}]
 });
}
function expandTitle(){ $('expand').title=tr(document.querySelector('.wave').classList.contains('full')?'收起波形':'展开波形') }
window.addEventListener('dm40-settings',()=>{
 render();expandTitle();packetLabels();
 text('freeze',tr(freeze?'继续波形':'暂停波形'));
 text('stoplog',tr(paused?'继续':'暂停'));
 if(!$('toast').hidden)text('toast',toastSource());
 text('sync',tr('纯网页版 · 本地处理'));
 if(tab==='monitor'){chart.resize();plot(false,true)}
});
new ResizeObserver(()=>{if(tab==='monitor'){chart.resize();fit()}}).observe($('chart'));

icons();
const session=new LocalSession();
$('sync').className='ok';
text('sync',tr('纯网页版 · 本地处理'));
text('clock',clock(Date.now()));
setInterval(()=>text('clock',clock(Date.now())),1000);
window.addEventListener('beforeunload',e=>{
 if(session.dirty||session.unsaved){e.preventDefault();e.returnValue=true}
});
window.addEventListener('pagehide',()=>session.meter.stop());
