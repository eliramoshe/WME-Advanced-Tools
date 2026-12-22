// ==UserScript==
// @name         WME Advanced Tools
// @namespace    https://github.com/eliramoshe/WME-Advanced-Tools
// @version      0.1.0
// @description  Read-only WME foundation and diagnostics
// @author       eliramoshe
// @match        https://www.waze.com/editor*
// @match        https://www.waze.com/*/editor*
// @match        https://beta.waze.com/editor*
// @match        https://beta.waze.com/*/editor*
// @exclude      https://www.waze.com/editor/sdk/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/eliramoshe/WME-Advanced-Tools/main/WME-Advanced-Tools.meta.js
// @downloadURL  https://raw.githubusercontent.com/eliramoshe/WME-Advanced-Tools/main/WME-Advanced-Tools.user.js
// ==/UserScript==
(() => {
'use strict';
const version='0.1.0', name='WME Advanced Tools', key='wat.settings.v1';
if(window.__watLoaded) return;
window.__watLoaded=true;
const modules=['Residential Place Batch Creator','Segment Direction Manager','Parallel Geometry','GPS Geometry Alignment','Smart Place Merger'];
let settings={debug:false,modules:{}}, sdk, output, status, filter='', level='ALL';
const logs=[];
try { const saved=JSON.parse(localStorage.getItem(key)||'null'); if(saved && typeof saved==='object') settings={debug:saved.debug===true,modules:saved.modules||{}}; } catch(e){console.warn(name,e);}
function log(l,m,msg){if(l==='DEBUG'&&!settings.debug)return;logs.push({time:new Date().toISOString(),level:l,module:m,message:String(msg)});if(logs.length>250)logs.shift();console[l==='ERROR'||l==='CRITICAL'?'error':l==='WARNING'?'warn':'log'](name,m,msg);render();}
function render(){if(output)output.textContent=logs.filter(x=>(level==='ALL'||x.level===level)&&JSON.stringify(x).toLowerCase().includes(filter)).map(x=>x.time+' '+x.level+' '+x.module+' '+x.message).join('\n');}
function save(){try{localStorage.setItem(key,JSON.stringify(settings));}catch(e){log('ERROR','settings',e.message);}}
function el(tag,text,parent){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(parent)parent.append(x);return x;}
function button(parent,text,fn){const b=el('button',text,parent);b.type='button';b.addEventListener('click',fn);return b;}
function checkbox(parent,text,checked,fn){const label=el('label',undefined,parent);label.style.display='block';const c=el('input',undefined,label);c.type='checkbox';c.checked=checked;label.append(document.createTextNode(' '+text));c.addEventListener('change',()=>fn(c.checked));}
async function refresh(){try{status.textContent='SDK connected | v'+version+' | Zoom '+await sdk.Map.getZoomLevel();}catch(e){status.textContent='SDK connected | v'+version;log('WARNING','core',e.message);}}
async function report(){try{const data={version,exportedAt:new Date().toISOString(),browser:navigator.userAgent,settings,sdkConnected:!!sdk,logs};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a',undefined,document.body);a.href=url;a.download='WME-Advanced-Tools-diagnostics.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);log('SUCCESS','diagnostics','Report exported');}catch(e){log('ERROR','diagnostics',e.message);}}
async function start(){
try{
for(let i=0;i<120&&!window.SDK_INITIALIZED;i++)await new Promise(r=>setTimeout(r,500));
if(!window.SDK_INITIALIZED)throw Error('SDK initialization unavailable');
await window.SDK_INITIALIZED;
sdk=window.getWmeSdk({scriptId:'eliramoshe-wme-advanced-tools',scriptName:name,mode:'async'});
await sdk.Events.once({eventName:'wme-ready'});
const {tabLabel,tabPane}=await sdk.Sidebar.registerScriptTab();
tabLabel.textContent='Advanced Tools';
const root=el('div',undefined,tabPane);root.id='wat-root';root.style.cssText='padding:12px;font:13px/1.6 system-ui,sans-serif;overflow-wrap:anywhere';
el('h3',name+' '+version+' Alpha',root);
status=el('div','Connecting',root);
el('p','Read-only foundation. No map edits. Module switches save preferences only.',root);
el('h4','Planned modules',root);
modules.forEach(m=>checkbox(root,m+' (not implemented)',settings.modules[m]===true,v=>{settings.modules[m]=v;save();log('INFO','settings',m+': '+v);}));
el('h4','Diagnostics',root);
checkbox(root,'Debug logging',settings.debug,v=>{settings.debug=v;save();log('INFO','settings','Debug '+v);});
const select=el('select',undefined,root);['ALL','DEBUG','INFO','SUCCESS','WARNING','ERROR','CRITICAL'].forEach(v=>{const o=el('option',v,select);o.value=v;});select.onchange=()=>{level=select.value;render();};
const search=el('input',undefined,root);search.placeholder='Filter logs';search.oninput=()=>{filter=search.value.toLowerCase();render();};
output=el('pre','',root);output.style.cssText='max-height:220px;overflow:auto;white-space:pre-wrap;background:#18202a;color:#eee;padding:8px;font-size:11px';
button(root,'Export diagnostics',report);button(root,'Clear log',()=>{logs.length=0;render();});button(root,'Refresh status',refresh);
el('p','Updates are managed by Tampermonkey. No automatic map save.',root);
log('SUCCESS','core','Initialized '+version);await refresh();
for(const [eventName,eventHandler] of [['wme-map-zoom-changed',()=>void refresh()],['wme-selection-changed',()=>log('DEBUG','wme','Selection changed')],['wme-save-finished',e=>log('INFO','wme','Save finished: '+String(e?.success??e?.detail?.success??'unknown'))]]){try{sdk.Events.on({eventName,eventHandler});}catch(e){log('WARNING','core',eventName+': '+e.message);}}
}catch(e){log('CRITICAL','core',e.stack||e.message);const b=el('div',name+' initialization failed. See F12 console.',document.body);b.style.cssText='position:fixed;bottom:10px;right:10px;z-index:99999;background:#fff0f0;color:#900;padding:10px';}
}
void start();
})();
