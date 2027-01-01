// ==UserScript==
// @name         WME Advanced Tools
// @namespace    https://github.com/eliramoshe/WME-Advanced-Tools
// @version      0.3.6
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
const version='0.3.6', name='WME Advanced Tools', key='wat.settings.v1';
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
 const box=el('details',undefined,root);el('summary','Segment A/B Reverser — Dry Run',box);
 el('p','Simulation only. No map edits or actions are created.',box);
 const result=el('pre','Select one or more segments.',box);result.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';
 let busy=false,environmentLogged=false;
 button(box,'Preview A/B reversal',async()=>{
 if(busy)return;busy=true;
 try{
 const sel=await sdk.Editing.getSelection();
 if(sel?.objectType!=='segment'||!sel.ids?.length)throw Error('Select one or more segments first');
 const model=window.W?.model,S=sdk.DataModel.Segments;
 if(!environmentLogged){const env={model:!!model,actionManager:!!model?.actionManager,roadGraph:!!model?.roadGraph,turnGraph:!!model?.turnGraph,houseNumbers:!!model?.segmentHouseNumbers};log('INFO','ab','Environment '+JSON.stringify(env));environmentLogged=true;}
 const report={mode:'simulation',selected:sel.ids.length,segments:[]};
 for(const id of sel.ids){
 const seg=await S.getById({segmentId:Number(id)}),raw=model?.segments?.getObjectById?.(Number(id)),r=raw?.attributes;
 if(!seg||!r){report.segments.push({id,blocked:'Missing SDK or internal segment'});continue;}
 const before={},after={},pairs=[['fromNodeID','toNodeID'],['fwdDirection','revDirection'],['fwdMaxSpeed','revMaxSpeed'],['fromLanesInfo','toLanesInfo'],['fwdLaneCount','revLaneCount'],['fwdFlags','revFlags'],['fwdToll','revToll'],['fwdTurnsLocked','revTurnsLocked'],['fromCrossroads','toCrossroads']];
 const summarize=v=>v===undefined?'undefined':v===null||['boolean','number','string'].includes(typeof v)?v:Array.isArray(v)?{type:'array',length:v.length}:{type:typeof v,keys:Object.keys(v).sort()};
 for(const [x,y] of pairs){before[x]=summarize(r[x]);before[y]=summarize(r[y]);after[x]=summarize(r[y]);after[y]=summarize(r[x]);}
 const coords=seg.geometry?.coordinates;
 const geometry=Array.isArray(coords)&&coords.length>=2?{points:coords.length,beforeStart:coords[0],beforeEnd:coords[coords.length-1],afterStart:coords[coords.length-1],afterEnd:coords[0],order:'reversed copy only'}:null;
 const checks={endpointSwap:r.fromNodeID===seg.fromNodeId&&r.toNodeID===seg.toNodeId&&r.fromNodeID!==r.toNodeID,physicalDirectionPreserved:typeof r.fwdDirection==='boolean'&&typeof r.revDirection==='boolean',geometryAvailable:!!geometry,permission:await S.hasPermissions({segmentId:Number(id)})};
 const unresolved=['turn graph consistency','server historical traffic','directional attribute semantics','geometry serialization'];
 if(seg.hasHouseNumbers)unresolved.push('house number side and position');
 if(seg.hasClosures)unresolved.push('closures');
 if(seg.hasRestrictions)unresolved.push('restrictions');
 if(seg.fromNodeLanesCount||seg.toNodeLanesCount)unresolved.push('lane guidance');
 if(seg.junctionId!=null)unresolved.push('junction box');
 if(r.pathIds?.length)unresolved.push('segment paths');
 if(r.virtualNodeIDs?.length)unresolved.push('virtual nodes');
 report.segments.push({id,before,after,geometry,checks,unresolved,applyAllowed:false});
 }
 result.textContent=JSON.stringify(report,null,2);log('INFO','ab',JSON.stringify(report));log('SUCCESS','ab','Simulation complete; no edits applied');
 }catch(e){result.textContent=e.message;log('WARNING','ab',e.message);}finally{busy=false;}
 });
}


function actionInspectorUI(root){
 const box=el('details',undefined,root);el('summary','WME Action Inspector (read-only)',box);
 el('p','Start recording before a manual edit. Capture after each edit and Undo. Do not save test edits.',box);
 const status=el('p','Idle',box),records=[];let timer=null,last='',manager=null;const known=new WeakMap(),definitions={},seenTypes=new Set();let nextId=1,previous=[];const constructors=new Map();const wanted=['DisconnectSegment','ConnectSegment','UpdateSegmentGeometry','SetTurn','MultiAction','UpdateObject'];
 function describe(o,depth=0,seen=new WeakSet()){
 if(o==null||typeof o==='boolean'||typeof o==='number')return o;
 if(typeof o==='string')return o.slice(0,160);
 if(typeof o==='function')return '[function '+o.name+']';
 if(typeof o!=='object')return String(o);
 if(seen.has(o))return '[reference]';seen.add(o);
 const proto=Object.getPrototypeOf(o),type=proto?.constructor?.name||'Object';
 if(depth>=7)return {type,keys:Object.keys(o).slice(0,35)};
 if(Array.isArray(o))return o.slice(0,40).map(v=>describe(v,depth+1,seen));
 const out={type,keys:Object.keys(o).slice(0,50)};
 for(const k of out.keys){
 if(!/^(actions?|_actions|subActions|createNodes|snappedFeatures|keepNodesConnected|dontUpdateLanesAngles|keepHazardsInPlace|actionName|_turn|_previousTurn|_nodeID|_junctionID|_fromSegment|_toSegment|restrictions|lanes|instructionOpcode|attributes|newAttributes|oldAttributes|changes|options|geometry|oldGeometry|newGeometry|segment|node|object|turn|turnData|fromVertex|toVertex|direction|id|segmentID|nodeID|fromNodeID|toNodeID|state|coordinates|type|className|CLASS_NAME|data|params|payload|actionType|fwdDirection|revDirection)$/i.test(k))continue;
 const d=Object.getOwnPropertyDescriptor(o,k);if(d&&'value'in d)out[k]=describe(d.value,depth+1,seen);
 }
 return out;
 }
 function capture(label,force=false){
 if(!manager)throw Error('Start recording first');
 const list=manager.getActions();if(!Array.isArray(list))throw Error('Unexpected getActions result: '+typeof list);
 function inspectAction(x,depth=0){
 if(!x||typeof x!=='object'||depth>5)return null;
 let id=known.get(x);if(!id){id=nextId++;known.set(x,id);}
 const C=Object.getPrototypeOf(x)?.constructor,type=C?.name||'Unknown';
 if(wanted.includes(type)&&typeof C==='function'){if(!constructors.has(type))constructors.set(type,new Set());constructors.get(type).add(C);}
 if(!seenTypes.has(type)){seenTypes.add(type);definitions[type]={arity:C?.length,prototype:Object.getOwnPropertyNames(C?.prototype||{}),constructorSource:typeof C==='function'?Function.prototype.toString.call(C).slice(0,3500):null};}
 const children=Array.isArray(x.subActions)?x.subActions:Array.isArray(x.actions)?x.actions:[];
 return {id,type,details:{keys:Object.keys(x),arity:C?.length,flags:Object.fromEntries(['keepNodesConnected','dontUpdateLanesAngles','keepHazardsInPlace'].filter(k=>typeof x[k]==='boolean').map(k=>[k,x[k]]))},children:children.slice(0,40).map(y=>inspectAction(y,depth+1))};
 }
 const current=list.slice(-40).map(x=>inspectAction(x));
 const ids=current.map(x=>x?.id),signature=JSON.stringify(ids);
 if(force||signature!==last){last=signature;const added=current.filter(x=>!previous.includes(x?.id));const removed=previous.filter(id=>!ids.includes(id));previous=ids;records.push({time:new Date().toISOString(),label,count:list.length,stack:ids,added,removed});if(records.length>150)records.shift();status.textContent=(timer?'Recording':'Stopped')+' | '+records.length+' snapshots | '+list.length+' pending actions';}
 }
 function stop(){if(timer!==null)clearInterval(timer);timer=null;status.textContent='Stopped | '+records.length+' snapshots';}
 function safeCapture(label,force){try{capture(label,force);}catch(e){stop();log('WARNING','inspector',e.message);status.textContent=e.message;}}
 button(box,'Start Recording',()=>{if(timer!==null)return;try{manager=window.W?.model?.actionManager;if(typeof manager?.getActions!=='function')throw Error('ActionManager.getActions unavailable');last='';previous=[];capture('start',true);timer=setInterval(()=>safeCapture('change',false),250);status.textContent='Recording | '+records.length+' snapshots';}catch(e){stop();log('WARNING','inspector',e.message);status.textContent=e.message;}});
 const check=el('pre','No constructor check yet.',box);check.style.whiteSpace='pre-wrap';
 function constructorReport(){return wanted.map(type=>{const refs=[...(constructors.get(type)||[])];return {type,captured:refs.length,unique:refs.length===1,callable:refs.length===1&&typeof refs[0]==='function',prototypeMatches:refs.length===1&&refs[0].prototype?.constructor===refs[0],arity:refs.map(c=>c.length),methods:refs.map(c=>Object.getOwnPropertyNames(c.prototype||{})),legacyPathMatches:refs.map(c=>{try{return window.require('Waze/Action/'+type)===c;}catch(e){return false;}})};});}
 button(box,'Check captured constructors',()=>{try{const stack=manager?.getActions?.();const report={pendingActions:Array.isArray(stack)?stack.length:null,constructors:constructorReport(),invoked:false};check.textContent=JSON.stringify(report,null,2);log('INFO','inspector','Constructor check '+JSON.stringify(report));}catch(e){check.textContent=e.message;}});
 const label=el('input',undefined,box);label.placeholder='Step label (e.g. disconnect)';
 button(box,'Capture snapshot',()=>safeCapture(label.value.trim()||'manual',true));
 button(box,'Stop Recording',()=>{if(timer!==null)safeCapture('stop',true);stop();});
 button(box,'Clear Recording',()=>{stop();records.length=0;last='';previous=[];seenTypes.clear();constructors.clear();check.textContent='No constructor check yet.';for(const k of Object.keys(definitions))delete definitions[k];status.textContent='Idle | cleared';});
 button(box,'Export Actions',async()=>{try{const data={version,environment,wmeVersion:await wmeVersion(),definitions,records,constructorCheck:constructorReport(),pendingActions:manager?.getActions?.()?.length??null};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a',undefined,document.body);a.href=url;a.download='WME-Advanced-Tools-actions.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){log('ERROR','inspector',e.message);}});
 window.addEventListener('pagehide',stop,{once:true});
}


function reversalPreflightUI(root){
 const box=el('details',undefined,root);el('summary','A/B reversal preflight',box);
 el('p','Read-only full geometry and turn mapping. No edits, no recording required.',box);
 const out=el('pre','Select one simple segment.',box);out.style.cssText='white-space:pre-wrap;max-height:350px;overflow:auto';
 let last=null,busy=false;
 const clone=x=>JSON.parse(JSON.stringify(x));
 const call=(o,k,...args)=>{if(typeof o?.[k]!=='function')throw Error('Missing '+k);return o[k](...args);};
 button(box,'Build reversal plan',async()=>{
 if(busy)return;busy=true;last=null;
 try{
 const selection=await sdk.Editing.getSelection();
 if(selection?.objectType!=='segment'||selection.ids?.length!==1)throw Error('Select exactly one segment');
 const id=Number(selection.ids[0]),model=window.W?.model,raw=model?.segments?.getObjectById?.(id),r=raw?.attributes;
 if(!r)throw Error('Internal segment unavailable');
 const seg=await sdk.DataModel.Segments.getById({segmentId:id});
 const graph=call(model,'getTurnGraph'),stack=model.actionManager.getActions();
 const blockers=['Execution not implemented','Server historical traffic preservation unverified'];
 if(stack.length)blockers.push('Pending edits');
 if(!await sdk.DataModel.Segments.hasPermissions({segmentId:id}))blockers.push('Insufficient permissions');
 const g=clone(call(raw,'getGeometry'));
 if(g.type!=='LineString'||!Array.isArray(g.coordinates)||g.coordinates.length<2||!g.coordinates.every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite)))throw Error('Unsupported geometry');
 const reversed=clone(g);reversed.coordinates.reverse();
 const pairs=[['fromNodeID','toNodeID'],['fwdDirection','revDirection'],['fwdMaxSpeed','revMaxSpeed'],['fwdLaneCount','revLaneCount'],['fwdFlags','revFlags'],['fwdToll','revToll'],['fwdTurnsLocked','revTurnsLocked'],['fromLanesInfo','toLanesInfo'],['fromCrossroads','toCrossroads']];
 const before={},after={};for(const [a,b] of pairs){if(a in r&&b in r){before[a]=clone(r[a]??null);before[b]=clone(r[b]??null);after[a]=before[b];after[b]=before[a];}else blockers.push('Missing attribute pair '+a+'/'+b);}
 if(r.fromNodeID===r.toNodeID||r.fromNodeID==null||r.toNodeID==null)blockers.push('Invalid endpoints');
 for(const [k,v] of Object.entries({houseNumbers:r.hasHNs||seg?.hasHouseNumbers,closures:r.hasClosures||seg?.hasClosures,restrictions:r.restrictions?.length||seg?.hasRestrictions,lanes:r.fwdLaneCount||r.revLaneCount,junction:r.junctionID||seg?.junctionId,paths:r.pathIds?.length,virtualNodes:r.virtualNodeIDs?.length}))if(v)blockers.push(k);
 const turns=[],nodes=[];
 for(const nodeId of [r.fromNodeID,r.toNodeID]){
 const node=model.nodes.getObjectById(nodeId);if(!node)throw Error('Endpoint not loaded: '+nodeId);
 const ids=call(node,'getAttribute','segIDs');if(!Array.isArray(ids)||!ids.includes(id))throw Error('Node membership inconsistent');
 nodes.push({nodeId,segmentIds:ids.slice()});
 for(const from of ids)for(const to of ids){
 if(from!==id&&to!==id)continue;
 const a=model.segments.getObjectById(from),b=model.segments.getObjectById(to);if(!a||!b)throw Error('Connected segment not loaded');
 const t=call(graph,'getTurnThroughNode',node,a,b);if(!t)throw Error('Turn unavailable');
 const vertex=v=>({segmentId:call(v,'getSegmentID'),forward:call(v,'isForward')});
 const f=vertex(call(t,'getFromVertex')),q=vertex(call(t,'getToVertex')),d=call(t,'getTurnData');
 const flip=v=>({...v,forward:v.segmentId===id?!v.forward:v.forward});
 const data={allowed:call(d,'isAllowed'),unknown:call(d,'isUnknown'),instruction:call(d,'getInstructionOpcode'),restrictions:call(d,'getRestrictions').map(x=>call(x,'toJSON')),lanes:call(d,'getLaneData')?.toJSON?.()??null,guidance:call(d,'getTurnGuidance')?.toJSON?.()??null,mapEntities:(call(d,'getMapEntitiesGuidance')||[]).map(x=>call(x,'toJSON')),path:call(d,'hasSegmentPath')};
 if(data.path||data.restrictions.length||data.lanes||data.guidance||data.mapEntities.length)blockers.push('Complex turn at '+nodeId);
 turns.push({nodeId,before:{from:f,to:q},after:{from:flip(f),to:flip(q)},data,turnMethods:Object.getOwnPropertyNames(Object.getPrototypeOf(t)),vertexMethods:Object.getOwnPropertyNames(Object.getPrototypeOf(call(t,'getFromVertex')))});
 }}
 const constructors={};for(const type of ['MultiAction','UpdateObject','SetTurn','ConnectSegment','DisconnectSegment','UpdateSegmentGeometry']){try{const path=type==='SetTurn'?'Waze/Model/Graph/Actions/SetTurn':'Waze/Action/'+type;const c=window.require(path);constructors[type]={available:typeof c==='function',arity:c?.length,methods:Object.getOwnPropertyNames(c?.prototype||{}),source:typeof c==='function'?String(c).slice(0,3500):null};}catch(e){constructors[type]={available:false};}}
 last={version,id,environment,pendingActions:stack.length,nodes,before,after,geometry:{before:g,after:reversed},turns,constructors,blockers:[...new Set(blockers)],applyAllowed:false};
 out.textContent=JSON.stringify(last,null,2);log('SUCCESS','ab','Preflight built: '+turns.length+' turns; no edits applied');
 }catch(e){out.textContent=e.message;log('WARNING','ab','Preflight: '+e.message);}finally{busy=false;}
 });
 button(box,'Export reversal plan',()=>{if(!last){out.textContent='Build a successful plan first.';return;}const url=URL.createObjectURL(new Blob([JSON.stringify(last,null,2)],{type:'application/json'}));const a=el('a',undefined,document.body);a.href=url;a.download='WME-AB-reversal-plan.json';a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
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
try{reversalPreflightUI(root);}catch(e){log('ERROR','ab',e.message);}
try{actionInspectorUI(root);}catch(e){log('ERROR','inspector',e.message);}
el('h4','Diagnostics',root);
checkbox(root,'Debug logging',settings.debug,v=>{settings.debug=v;save();log('INFO','settings','Debug '+v);});
const select=el('select',undefined,root);['ALL','DEBUG','INFO','SUCCESS','WARNING','ERROR','CRITICAL'].forEach(v=>{const o=el('option',v,select);o.value=v;});select.onchange=()=>{level=select.value;render();};
moduleSelect=el('select',undefined,root);const all=el('option','All modules',moduleSelect);all.value='ALL';moduleSelect.onchange=()=>{moduleFilter=moduleSelect.value;render();};counter=el('div','',root);const search=el('input',undefined,root);search.placeholder='Filter logs';search.oninput=()=>{filter=search.value.toLowerCase();render();};
output=el('pre','',root);output.style.cssText='max-height:220px;overflow:auto;white-space:pre-wrap;background:#18202a;color:#eee;padding:8px;font-size:11px';
button(root,'Export JSON',()=>report('json'));button(root,'Export TXT',()=>report('txt'));const pause=button(root,'Pause display',()=>{paused=!paused;pause.textContent=paused?'Resume display':'Pause display';render();});button(root,'Clear log',()=>{logs.length=0;warnings=errors=0;paused=false;pause.textContent='Pause display';render();});button(root,'Refresh status',refresh);
const about=el('details',undefined,root);el('summary','About / Changelog',about);el('p','WME version: '+await wmeVersion(),about);el('p','0.3.6: read-only reversal preflight and full turn mapping.',about);el('p','0.3.5: session-local constructor capture and compact action records.',about);el('p','0.3.4: nested action inspection and stack deltas.',about);el('p','0.3.3: read-only Action Inspector.',about);el('p','0.3.2: read-only A/B simulation and compact diagnostics.',about);el('p','0.3.1: deeper read-only action and segment model inspection.',about);el('p','0.2.3: Stop requests drawing cancellation via Escape; preserves pending edits.',about);el('p','0.2.2: editable next number, Skip/Back, optional duplicate skipping and continuous loop.',about);el('p','0.2.1: automatic RPP locking, minimum level 3.',about);el('p','0.2.0: first RPP alpha and SDK version detection.',about);el('p','0.1.1: environment, log filters, counters, zoom logging, exports and compact layout.',about);el('p','0.1.0: read-only foundation.',about);button(about,'Check for updates',()=>{window.open('https://github.com/eliramoshe/WME-Advanced-Tools/blob/main/WME-Advanced-Tools.meta.js','_blank','noopener,noreferrer');});el('p','Compare the published version with the installed version, or use Tampermonkey’s update check. No automatic map save.',about);
log('SUCCESS','core','Initialized '+version+' | '+environment+' | '+browser);await refresh();
for(const [eventName,eventHandler] of [['wme-map-zoom-changed',()=>{void refresh().then(()=>log('DEBUG','wme','Zoom changed: '+zoom));}],['wme-selection-changed',()=>log('DEBUG','wme','Selection changed')],['wme-save-finished',e=>log('INFO','wme','Save finished: '+String(e?.success??e?.detail?.success??'unknown'))]]){try{await sdk.Events.on({eventName,eventHandler});}catch(e){log('WARNING','core',eventName+': '+e.message);}}
}catch(e){log('CRITICAL','core',e.stack||e.message);const b=el('div',name+' initialization failed. See F12 console.',document.body);b.style.cssText='position:fixed;bottom:10px;right:10px;z-index:99999;background:#fff0f0;color:#900;padding:10px';}
}
void start();
})();
