// ==UserScript==
// @name         WME Advanced Tools
// @namespace    https://github.com/eliramoshe/WME-Advanced-Tools
// @version      0.3.1
// @description  WME residential place tools and diagnostics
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
const version='0.3.1', name='WME Advanced Tools', key='wat.settings.v1';
if(window.__watLoaded) return;
window.__watLoaded=true;
const modules=['Residential Place Batch Creator','Segment A/B Reverser','Parallel Geometry','GPS Geometry Alignment','Smart Place Merger'];
let settings={debug:false,modules:{},rppLockLevel:3}, sdk, output, status, filter='', level='ALL';
const logs=[];
const environment=location.hostname==='beta.waze.com'?'Beta':'Production';
let paused=false, moduleFilter='ALL', counter, moduleSelect, zoom=null, warnings=0, errors=0;
const browser=/Edg\//.test(navigator.userAgent)?'Edge':/Firefox\//.test(navigator.userAgent)?'Firefox':/Chrome\//.test(navigator.userAgent)?'Chrome':'Other';
async function wmeVersion(){try{return await sdk.getWMEVersion()||'Unknown';}catch(e){return 'Unknown';}}
try { const saved=JSON.parse(localStorage.getItem(key)||'null'); if(saved && typeof saved==='object') settings={debug:saved.debug===true,modules:saved.modules||{},rppLockLevel:Number.isInteger(saved.rppLockLevel)&&saved.rppLockLevel>=3&&saved.rppLockLevel<=6?saved.rppLockLevel:3}; } catch(e){console.warn(name,e);}
function log(l,m,msg){if(l==='DEBUG'&&!settings.debug)return;if(l==='WARNING')warnings++;if(l==='ERROR'||l==='CRITICAL')errors++;logs.push({time:new Date().toISOString(),level:l,module:m,message:String(msg)});if(logs.length>250)logs.shift();console[l==='ERROR'||l==='CRITICAL'?'error':l==='WARNING'?'warn':'log'](name,m,msg);render();}
function render(){if(counter)counter.textContent='Warnings: '+warnings+' | Errors: '+errors+' | Entries: '+logs.length;if(moduleSelect){for(const m of new Set(logs.map(x=>x.module))){if(!Array.from(moduleSelect.options).some(o=>o.value===m)){const o=el('option',m,moduleSelect);o.value=m;}}}if(paused)return;if(output)output.textContent=logs.filter(x=>(level==='ALL'||x.level===level)&&(moduleFilter==='ALL'||x.module===moduleFilter)&&JSON.stringify(x).toLowerCase().includes(filter)).map(x=>x.time+' '+x.level+' '+x.module+' '+x.message).join('\n');}
function save(){try{localStorage.setItem(key,JSON.stringify(settings));}catch(e){log('ERROR','settings',e.message);}}
function el(tag,text,parent){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(parent)parent.append(x);return x;}
function button(parent,text,fn){const b=el('button',text,parent);b.type='button';b.addEventListener('click',fn);return b;}
function checkbox(parent,text,checked,fn){const label=el('label',undefined,parent);label.style.display='block';const c=el('input',undefined,label);c.type='checkbox';c.checked=checked;label.append(document.createTextNode(' '+text));c.addEventListener('change',()=>fn(c.checked));}
async function refresh(){try{zoom=await sdk.Map.getZoomLevel();status.textContent=environment+' | '+browser+' | SDK connected | Zoom '+zoom;}catch(e){status.textContent='SDK connected | v'+version;log('WARNING','core',e.message);}}
async function report(format='json'){try{const data={version,environment,wmeVersion:await wmeVersion(),sdkVersion:await sdk.getSDKVersion?.(),zoom,warnings,errors,exportedAt:new Date().toISOString(),browser:navigator.userAgent,settings,sdkConnected:!!sdk,logs};const url=URL.createObjectURL(new Blob([format==='txt'?JSON.stringify({...data,logs:undefined},null,2)+'\n\n'+logs.map(x=>x.time+' '+x.level+' '+x.module+' '+x.message).join('\n'):JSON.stringify(data,null,2)],{type:format==='txt'?'text/plain':'application/json'}));const a=el('a',undefined,document.body);a.href=url;a.download='WME-Advanced-Tools-diagnostics.'+format;a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);log('SUCCESS','diagnostics','Report exported');}catch(e){log('ERROR','diagnostics',e.message);}}

function nearestPoint(p,segments){
 const scale=Math.cos(p[1]*Math.PI/180), k=111195;let best=null;
 for(const seg of segments){const cs=seg.geometry?.coordinates||[];for(let i=1;i<cs.length;i++){
 const a=cs[i-1],b=cs[i],x=(a[0]-p[0])*scale,y=a[1]-p[1],dx=(b[0]-a[0])*scale,dy=b[1]-a[1],den=dx*dx+dy*dy;
 if(!den)continue;const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/den)),d=Math.hypot(x+t*dx,y+t*dy)*k;
 if(!best||d<best.distance)best={distance:d,id:seg.id,point:{type:'Point',coordinates:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]}};
 }}return best;
}
function rppUI(root){
 const box=el('details',undefined,root);box.open=true;el('summary','Residential Place Batch Creator (Alpha)',box);
 const panel=el('div',undefined,box);panel.style.cssText='padding:8px;border:1px solid #aaa;border-radius:5px';
 let street=null,busy=false,stop=false,drawing=false;
 async function draw(){if(stop)throw Error('Stopped');drawing=true;try{return await sdk.Map.drawPoint();}finally{drawing=false;}}
 function escapeStop(e){if(busy&&e.key==='Escape'){stop=true;note.textContent='Stopping placement';}}
 document.addEventListener('keydown',escapeStop,true);
 const info=el('p','Select one named road segment, then load its address.',panel);
 const note=el('div','',panel);note.setAttribute('role','status');
 function field(label,value){const l=el('label',label+' ',panel);l.style.display='block';const i=el('input',undefined,l);i.type='number';i.value=value;i.style.width='75px';return i;}
 const number=field('Next house number',1),step=field('Increment (+/-)',2);
 const controls=el('div',undefined,panel);
 let committing=false;
 function validNumber(n){return Number.isSafeInteger(n)&&n>0;}
 function shift(sign){if(committing)return;const n=Number(number.value),i=Number(step.value),next=n+sign*i;if(validNumber(n)&&Number.isSafeInteger(i)&&i!==0&&validNumber(next)){number.value=String(next);number.dispatchEvent(new Event('input'));log('INFO','rpp','Next number changed to '+next);}}
 const skip=button(controls,'Skip',()=>shift(1)),back=button(controls,'Back',()=>shift(-1));
 const autoLabel=el('label',undefined,panel);autoLabel.style.display='block';const auto=el('input',undefined,autoLabel);auto.type='checkbox';autoLabel.append(document.createTextNode(' Auto-skip existing addresses'));
 number.addEventListener('input',()=>{if(busy&&!committing)note.textContent='Next building: '+street.label+' '+number.value;});
 for(const event of ['keydown','keyup','keypress'])number.addEventListener(event,e=>e.stopPropagation());
 const lockLabel=el('label','Lock level (minimum 3) ',panel);lockLabel.style.display='block';const lock=el('select',undefined,lockLabel);for(let i=3;i<=6;i++){const o=el('option',String(i),lock);o.value=String(i);}lock.value=String(settings.rppLockLevel);lock.onchange=()=>{settings.rppLockLevel=Number(lock.value);save();log('INFO','rpp','Preferred lock level '+lock.value);};
 const mode=el('select',undefined,panel);for(const [v,t] of [['single','Continuous: confirm each point'],['rapid','Rapid: click repeatedly']]){const o=el('option',t,mode);o.value=v;}
 const snap=el('select',undefined,panel);for(const [v,t] of [['street','Snap to same street'],['manual','Manual entry point']]){const o=el('option',t,snap);o.value=v;}
 const load=button(panel,'Use selected road',async()=>{if(busy)return;try{street=null;const sel=await sdk.Editing.getSelection();if(sel?.objectType!=='segment'||sel.ids.length!==1)throw Error('Select exactly one road segment');const addr=await sdk.DataModel.Segments.getAddress({segmentId:Number(sel.ids[0])});if(!addr.street?.id||!addr.street.name||!addr.city?.name)throw Error('Road must have a named city and street');street={id:addr.street.id,label:addr.city.name+' / '+addr.street.name};info.textContent=street.label;note.textContent='Address loaded';log('INFO','rpp','Loaded street ID '+street.id);}catch(e){info.textContent='No address loaded';note.textContent=e.message;log('WARNING','rpp',e.message);}});
 const start=button(panel,'Start placing',async()=>{
 if(busy)return;if(!street){note.textContent='Load a street first';return;}
 const n=Number(number.value),inc=Number(step.value);if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(inc)||!inc){note.textContent='Use a positive integer house number and nonzero integer increment';return;}
 const lockLevel=Number(lock.value);if(!Number.isInteger(lockLevel)||lockLevel<3||lockLevel>6){note.textContent='Invalid lock level';return;}try{const user=await sdk.State.getUserInfo();if(!Number.isInteger(user?.rank)||user.rank<lockLevel-1)throw Error('Editor rank insufficient or unavailable for lock level '+lockLevel);}catch(e){note.textContent=e.message;log('WARNING','rpp',e.message);return;}if(busy)return;
 const addr={...street},rapid=mode.value==='rapid',manual=snap.value==='manual';
 busy=true;stop=false;[load,start,step,mode,snap,lock,auto].forEach(x=>x.disabled=true);halt.disabled=false;
 try{
 do{
 committing=false;number.disabled=skip.disabled=back.disabled=false;
 const V=sdk.DataModel.Venues,S=sdk.DataModel.Segments;
 async function existingNumbers(){const nums=new Set();for(const v of (await V.getAll()).filter(x=>x.isResidential)){if(stop)break;const va=await V.getAddress({venueId:String(v.id)});if(va.street?.id===addr.id)nums.add(String(va.houseNumber));}return nums;}
 if(auto.checked){const nums=await existingNumbers();let next=Number(number.value);while(validNumber(next)&&nums.has(String(next))){log('INFO','rpp','Auto-skipped existing address '+next);next+=inc;}if(!validNumber(next))throw Error('No valid next house number');number.value=String(next);}
 if(stop)break;const shown=Number(number.value);if(!validNumber(shown))throw Error('Invalid next house number');
 if(await sdk.Map.getZoomLevel()<18)throw Error('Zoom to 18 or closer before placing');
 note.textContent='Click building for '+addr.label+' '+shown+' (Esc to cancel)';
 let geometry;try{geometry=await draw();}catch(e){log('INFO','rpp','Drawing ended: '+e.message);break;}
 if(stop)break;
 if(!geometry||geometry.type!=='Point'||!geometry.coordinates?.every(Number.isFinite))throw Error('Invalid building point');
 const hn=Number(number.value);if(!validNumber(hn)){note.textContent='Invalid house number; click again after correcting';continue;}
 committing=true;number.disabled=skip.disabled=back.disabled=true;
 const nums=await existingNumbers();if(stop)break;
 if(nums.has(String(hn))){log('WARNING','rpp','Existing address '+hn+'; no point created');if(auto.checked){number.value=String(hn+inc);}else{window.alert('Address '+addr.label+' '+hn+' already exists. No point was created. Change the next number or use Skip, then click the next building.');}continue;}
 let entry;
 if(manual){note.textContent='Click entry point (Esc to cancel)';try{entry=await draw();}catch(e){break;}if(stop)break;}
 else{const candidates=(await S.getAll()).filter(x=>x.isDrivable&&x.primaryStreetId===addr.id);const best=nearestPoint(geometry.coordinates,candidates);if(!best||best.distance>100)throw Error('No same-street drivable segment within 100 m; use manual entry');entry=best.point;log('DEBUG','rpp','Snap segment '+best.id+' distance '+best.distance.toFixed(1)+' m');}
 if(!entry||entry.type!=='Point'||!entry.coordinates?.every(Number.isFinite))throw Error('Invalid entry point');
 if(stop)break;
 if(!rapid&&!window.confirm('Create residential point '+addr.label+' '+hn+'?'))continue;
 if(stop)break;
 let id=null;
 try{
 id=String(await V.addVenue({category:'RESIDENTIAL',geometry}));
 await V.updateAddress({venueId:id,addressData:{streetId:addr.id,houseNumber:String(hn)}});
 await V.replaceNavigationPoints({venueId:id,navigationPoints:[{point:entry,isEntry:true,isExit:false,isPrimary:true,name:''}]});
 const check=await V.getAddress({venueId:id});if(check.street?.id!==addr.id||String(check.houseNumber)!==String(hn))throw Error('Address verification failed');
 const before=await V.getById({venueId:id});if(!Number.isInteger(before?.lockRank))throw Error('Cannot verify initial lock rank');if(before.lockRank<lockLevel-1)await V.updateVenue({venueId:id,lockRank:lockLevel-1});const after=await V.getById({venueId:id});if(!Number.isInteger(after?.lockRank)||after.lockRank<lockLevel-1)throw Error('Lock verification failed; inspect pending edit before saving');log('SUCCESS','rpp','Verified lock level '+(after.lockRank+1)+' for venue '+id);
 }catch(e){if(id!==null)log('ERROR','rpp','Partial edit may remain for venue '+id+'; inspect and undo in WME before saving');throw e;}
 log('SUCCESS','rpp','Created unsaved RPP '+id+' street '+addr.id+' number '+hn);number.value=String(hn+inc);note.textContent='Created '+hn+'; review in WME before saving';
 }while(!stop);
 }catch(e){note.textContent=e.message;log('ERROR','rpp',e.stack||e.message);}
 finally{busy=false;committing=false;number.disabled=skip.disabled=back.disabled=false;[load,start,step,mode,snap,lock,auto].forEach(x=>x.disabled=false);halt.disabled=true;if(stop)note.textContent='Stopped. Review pending edits.';}
 });
 const halt=button(panel,'Stop',async()=>{if(!busy)return;stop=true;note.textContent='Stopping placement';log('INFO','rpp','Stop requested');if(!drawing)return;
 try{const target=document.activeElement;if(target instanceof HTMLElement)target.blur();
 const dest=document.body;for(const type of ['keydown','keyup']){const e=new KeyboardEvent(type,{key:'Escape',code:'Escape',keyCode:27,which:27,bubbles:true,cancelable:true,composed:true});dest.dispatchEvent(e);}
 await new Promise(r=>setTimeout(r,300));if(drawing){note.textContent='Press Esc to exit WME drawing mode';log('WARNING','rpp','Synthetic Escape did not settle drawing');}
 }catch(e){note.textContent='Press Esc to exit WME drawing mode';log('WARNING','rpp','Stop cancellation: '+e.message);}
 });halt.disabled=true;
 el('p','No automatic save. Duplicate checks cover loaded residential places only. Review entry points manually in WME.',panel);
}


function abUI(root){
 const box=el('details',undefined,root);el('summary','Segment A/B Reverser — diagnostics',box);
 el('p','Deep read-only feasibility check. No segment changes.',box);
 const result=el('pre','Select one or more segments.',box);result.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';
 let busy=false;
 button(box,'Inspect selected segments',async()=>{
 if(busy)return;busy=true;
 try{
 const sel=await sdk.Editing.getSelection();
 if(sel?.objectType!=='segment'||!sel.ids?.length)throw Error('Select one or more segments first');
 const S=sdk.DataModel.Segments;
 const report={selected:sel.ids.length,internal:{W:typeof window.W,model:typeof window.W?.model,actionManager:typeof window.W?.model?.actionManager,require:typeof window.require},segments:[]};
 const paths=['Waze/Action/UpdateObject','Waze/Action/UpdateSegmentGeometry','Waze/Action/ConnectSegment','Waze/Action/DisconnectSegment','Waze/Action/MultiAction','Waze/Model/Graph/Actions/SetTurn','Waze/Model/Graph/TurnData'];
 report.internal.modules={};
 for(const p of paths){try{report.internal.modules[p]=typeof window.require==='function'?typeof window.require(p):'loader unavailable';}catch(e){report.internal.modules[p]='unavailable';}}

 const describe=(obj)=>{const out=[];for(let p=obj,i=0;p&&i<4;p=Object.getPrototypeOf(p),i++){out.push(Object.getOwnPropertyNames(p).filter(k=>k!=='constructor').sort());}return out;};
 report.internal.actionDetails={};
 for(const p of paths){try{const C=window.require(p);if(typeof C==='function')report.internal.actionDetails[p]={arity:C.length,prototype:describe(C.prototype),source:Function.prototype.toString.call(C).slice(0,6000)};}catch(e){}}
 const model=window.W?.model;
 report.internal.modelKeys=Object.keys(model||{}).sort();
 report.internal.managerMethods=describe(model?.actionManager);
 try{const registry=window.require?.s?.contexts?Object.values(window.require.s.contexts).flatMap(c=>Object.keys(c.defined||{})):[];report.internal.relatedModules=registry.filter(k=>/reverse|segment.*(action|geometry)|(?:connect|disconnect).*segment|house.?number/i.test(k)).slice(0,200);}catch(e){report.internal.registryError=e.message;}

 for(const id of sel.ids){const seg=await S.getById({segmentId:Number(id)});if(!seg){report.segments.push({id,missing:true});continue;}
 const data={id,fields:Object.keys(seg).sort(),attributes:{}};
 for(const k of ['fromNodeId','toNodeId','fromNodeID','toNodeID','isAtoB','isBtoA','fwdDirection','revDirection','hasClosures','hasHouseNumbers','hasRestrictions','fromNodeLanesCount','toNodeLanesCount','junctionId','rank','lockRank','fwdSpeedLimit','revSpeedLimit'])if(seg[k]!==undefined)data.attributes[k]=seg[k];
 data.geometryPoints=seg.geometry?.coordinates?.length??null;
 data.isTwoWay=seg.isTwoWay;data.isDrivable=seg.isDrivable;data.roadType=seg.roadType;
 try{const raw=model?.segments?.getObjectById?.(Number(id));if(raw){data.internalFields=Object.keys(raw.attributes||{}).sort();data.internalMethods=describe(raw);data.internalDirection={};for(const k of ['fromNodeID','toNodeID','fromNodeId','toNodeId','fwdDirection','revDirection','fwdSpeedLimit','revSpeedLimit']){const v=raw.attributes?.[k];if(typeof v==='number'||typeof v==='boolean')data.internalDirection[k]=v;}}}catch(e){data.internalError=e.message;}
 try{data.hasPermissions=await S.hasPermissions({segmentId:Number(id)});}catch(e){data.permissionError=e.message;}
 report.segments.push(data);}
 result.textContent=JSON.stringify(report,null,2);log('INFO','ab',JSON.stringify(report));log('SUCCESS','ab','Read-only inspection complete');
 }catch(e){result.textContent=e.message;log('WARNING','ab',e.message);}finally{busy=false;}
 });
}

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
const title=el('h3',name+' · '+version+' Alpha',root);title.style.cssText='font-size:17px;margin:0 0 6px';
status=el('div','Connecting',root);
el('p','RPP alpha: explicit creation only. Review edits before saving in WME.',root);
const planned=el('details',undefined,root);el('summary','Planned modules (3)',planned);
modules.slice(2).forEach(m=>checkbox(planned,m+' (not implemented)',settings.modules[m]===true,v=>{settings.modules[m]=v;save();log('INFO','settings',m+': '+v);}));
try{rppUI(root);}catch(e){log('ERROR','rpp',e.stack||e.message);}
try{abUI(root);}catch(e){log('ERROR','ab',e.stack||e.message);}
el('h4','Diagnostics',root);
checkbox(root,'Debug logging',settings.debug,v=>{settings.debug=v;save();log('INFO','settings','Debug '+v);});
const select=el('select',undefined,root);['ALL','DEBUG','INFO','SUCCESS','WARNING','ERROR','CRITICAL'].forEach(v=>{const o=el('option',v,select);o.value=v;});select.onchange=()=>{level=select.value;render();};
moduleSelect=el('select',undefined,root);const all=el('option','All modules',moduleSelect);all.value='ALL';moduleSelect.onchange=()=>{moduleFilter=moduleSelect.value;render();};counter=el('div','',root);const search=el('input',undefined,root);search.placeholder='Filter logs';search.oninput=()=>{filter=search.value.toLowerCase();render();};
output=el('pre','',root);output.style.cssText='max-height:220px;overflow:auto;white-space:pre-wrap;background:#18202a;color:#eee;padding:8px;font-size:11px';
button(root,'Export JSON',()=>report('json'));button(root,'Export TXT',()=>report('txt'));const pause=button(root,'Pause display',()=>{paused=!paused;pause.textContent=paused?'Resume display':'Pause display';render();});button(root,'Clear log',()=>{logs.length=0;warnings=errors=0;paused=false;pause.textContent='Pause display';render();});button(root,'Refresh status',refresh);
const about=el('details',undefined,root);el('summary','About / Changelog',about);el('p','WME version: '+await wmeVersion(),about);el('p','0.3.1: deeper read-only action and segment model inspection.',about);el('p','0.2.3: Stop requests drawing cancellation via Escape; preserves pending edits.',about);el('p','0.2.2: editable next number, Skip/Back, optional duplicate skipping and continuous loop.',about);el('p','0.2.1: automatic RPP locking, minimum level 3.',about);el('p','0.2.0: first RPP alpha and SDK version detection.',about);el('p','0.1.1: environment, log filters, counters, zoom logging, exports and compact layout.',about);el('p','0.1.0: read-only foundation.',about);button(about,'Check for updates',()=>{window.open('https://github.com/eliramoshe/WME-Advanced-Tools/blob/main/WME-Advanced-Tools.meta.js','_blank','noopener,noreferrer');});el('p','Compare the published version with the installed version, or use Tampermonkey’s update check. No automatic map save.',about);
log('SUCCESS','core','Initialized '+version+' | '+environment+' | '+browser);await refresh();
for(const [eventName,eventHandler] of [['wme-map-zoom-changed',()=>{void refresh().then(()=>log('DEBUG','wme','Zoom changed: '+zoom));}],['wme-selection-changed',()=>log('DEBUG','wme','Selection changed')],['wme-save-finished',e=>log('INFO','wme','Save finished: '+String(e?.success??e?.detail?.success??'unknown'))]]){try{await sdk.Events.on({eventName,eventHandler});}catch(e){log('WARNING','core',eventName+': '+e.message);}}
}catch(e){log('CRITICAL','core',e.stack||e.message);const b=el('div',name+' initialization failed. See F12 console.',document.body);b.style.cssText='position:fixed;bottom:10px;right:10px;z-index:99999;background:#fff0f0;color:#900;padding:10px';}
}
void start();
})();
