'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.resolve(__dirname,file),'utf8');
const dest = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname,'../../DM40-Direct.html');
const web = '../Dm40.Web/wwwroot/';
const sources = [
  ...['lucide-LICENSE','echarts-LICENSE','echarts-NOTICE'].map(f=>'/*\n'+read('../../third-party/'+f+'.txt').replaceAll('*/','* /')+'\n*/'),
  read(web+'lucide.min.js'),read(web+'echarts.min.js'),
  'const DEMO = '+JSON.stringify(read('../../replay-test.csv'))+';',
  ...['i18n-ui.js','i18n-scope.js','i18n-errors.js','i18n-opendm.js','protocol.js','bluetooth.js','session.js','scope-data.js','instruments.js','scpi-link.js','scpi.js','opendm.js','ui.js'].map(read)
];
const html = read('index.template.html')
  .replace('<!-- SETTINGS -->',()=>'<script>\n'+read('i18n.js')+'\n</script>')
  .replace('/* STYLES */',()=>read(web+'app.css')+'\n'+read(web+'opendm.css')+'\n'+read(web+'appearance.css'))
  .replace('<!-- BUNDLE -->',()=>sources.map(s=>'<script>\n'+s.replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n'));
fs.writeFileSync(dest,html);
console.log(dest,Buffer.byteLength(html),'bytes');
