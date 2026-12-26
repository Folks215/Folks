const schema=require('../data/gx100-tsl-schema');
const gxModel=value=>/^(?:BOSS\s*)?GX[\s-]?100$/i.test(String(value||'').trim());
const norm=value=>String(value==null?'':value).toUpperCase().replace(/\s+/g,'').replace(/[‐‑–—]/g,'-').replace(/[“”″]/g,'"');
const head=value=>String(value||'').trim().split(/[（(]/)[0].split(/\s+\/\s*|\/(?=[\u4e00-\u9fff])/)[0].trim();
const hex=value=>value.toString(16).padStart(2,'0').toUpperCase();
function width(size){if(size===65543)return 2;if(size===65544)return 4;if(size===65547)return 2;if(size>=65536)return 1;return size;}
function put(bytes,field,value){
  const n=width(field.size),offset=field.offset;
  if(field.size<65536){
    if(value===0){for(let i=0;i<n;i++)bytes[offset+i]='00';return;}
    const text=String(value||'').padEnd(n,' ');
    for(let i=0;i<n;i++)bytes[offset+i]=hex(text.charCodeAt(i)>=32&&text.charCodeAt(i)<=126?text.charCodeAt(i):32);
    return;
  }
  let encoded=Number(value)+(field.bias||0);
  const bits=field.size===65547?7:field.size===65543||field.size===65544?4:7;
  if(!Number.isInteger(encoded)||encoded<0||encoded>=Math.pow(2,bits*n))throw Error('无法编码参数 '+field.name);
  for(let i=n-1;i>=0;i--){bytes[offset+i]=hex(encoded%Math.pow(2,bits));encoded=Math.floor(encoded/Math.pow(2,bits));}
}
function init(layout){const bytes=Array(Math.max(...layout.map(p=>p.offset+width(p.size)))).fill('00');for(const p of layout)put(bytes,p,p.initial);return bytes;}
function quantity(value,unit=''){
  const m=String(value).trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(kHz|Hz|ms|s|dB|%|cm)?$/i);
  if(!m)return null;
  let number=Number(m[1]),u=String(m[2]||unit||'').toLowerCase();
  if(u==='khz'){number*=1000;u='hz';}if(u==='s'){number*=1000;u='ms';}
  return {number,unit:u};
}
function sameLabel(label,param){
  if(norm(label)===norm(String(param.value)+(param.unit||''))||(!param.unit&&norm(label)===norm(param.value)))return true;
  const a=quantity(label),b=quantity(param.value,param.unit);
  return !!a&&!!b&&a.unit===b.unit&&Math.abs(a.number-b.number)<1e-7;
}
function labelValue(field,param){
  const {labels}=field;if(!labels)return null;
  // The parameter guide says MID; the editor labels the same gain-switch position MIDDLE.
  if(field.name==='GAIN SW'&&norm(param.value)==='MID')param={...param,value:'MIDDLE'};
  let index=-1;
  if(labels.list)index=labels.list.findIndex(label=>sameLabel(label,param));
  else {
    const n=labels.numeric,q=quantity(param.value,param.unit),base=quantity(n.start,n.unit),step=quantity(n.step,n.unit);
    if(q&&q.unit===base.unit){const at=(q.number-base.number)/step.number;if(Math.abs(at-Math.round(at))<1e-7&&at>=0&&at<n.count)index=Math.round(at);}
    if(index<0){const tail=labels.tail.findIndex(label=>sameLabel(label,param));if(tail>=0)index=n.count+tail;}
  }
  if(index<0)return null;
  if(field.machineToLabel){const machine=field.machineToLabel.indexOf(index);return machine<0?null:field.min+machine;}
  return field.min+index;
}
function closestLabel(field,param){
  const q=quantity(param.value,param.unit);if(!q||!field.labels)return null;
  const labels=field.labels.list||Array.from({length:field.labels.numeric.count},(_,i)=>String(field.labels.numeric.start+field.labels.numeric.step*i)+field.labels.numeric.unit).concat(field.labels.tail);
  const choices=labels.map((label,index)=>({label,index,q:quantity(label)})).filter(x=>x.q&&x.q.unit===q.unit);
  if(!choices.length||q.number<Math.min(...choices.map(x=>x.q.number))||q.number>Math.max(...choices.map(x=>x.q.number)))return null;
  choices.sort((a,b)=>Math.abs(a.q.number-q.number)-Math.abs(b.q.number-q.number)||a.index-b.index);
  const choice=choices[0];return {value:field.machineToLabel?field.min+field.machineToLabel.indexOf(choice.index):field.min+choice.index,label:choice.label};
}
function encodeValue(field,param,adjustments,context){
  if(field.unsupported)throw Error(field.name+'：'+field.unsupported);
  let value;
  if(field.labels){
    value=labelValue(field,param);
    if(value===null){
      const closest=closestLabel(field,param);
      if(closest&&closest.value>=field.min&&closest.value<=field.max){
        value=closest.value;
        adjustments.push(context+' '+field.name+'：'+param.value+(param.unit||'')+' → '+closest.label);
      }
    }
  }
  else {
    const q=quantity(param.value,param.unit),display=field.display;
    if(!q)throw Error(field.name+' 不是可导入的数值');
    if(display){
      const offset=quantity(display.offset,display.unit),scale=quantity(display.scale,display.unit);
      value=q.unit===offset.unit?(q.number-offset.number)/scale.number:null;
    }else value=q.number;
  }
  if(value===null||!Number.isFinite(value)||Math.abs(value-Math.round(value))>1e-7||value<field.min||value>field.max)
    throw Error(field.name+' 的值 '+param.value+(param.unit||'')+' 无法对应 GX-100 的实际刻度，请重新生成或调整该参数');
  return Math.round(value);
}
function devices(request){return Array.isArray(request.devices)?request.devices:[{id:'single',model:request.model,variant:request.variant}];}
function selectedEffects(request,result,device){
  const list=devices(request),effects=result.effects||[];
  return effects.filter(e=>e.deviceId===device.id||(!e.deviceId&&list.length===1));
}
function buildPatch(request,result,device){
  if(/^\s*(?:v(?:er(?:sion)?)?\.?\s*)?1(?:\.|$)/i.test(device.variant||''))throw Error('此导出适用于 GX-100 2.x，请先核对或更新固件');
  const effects=selectedEffects(request,result,device);
  if(!effects.length)throw Error('当前结果没有该 GX-100 的效果参数');
  if(effects.length>15)throw Error('GX-100 效果数量超过导出上限 15 个');
  const specs=effects.map(effect=>{
    const def=schema.effects[effect.blockId];
    if(!def)throw Error((effect.name||'此模块')+' 尚不支持自动导出，请使用串联的独立效果模块');
    if(['DIVIDER','SPLITTER','MIXER','PHRASE LOOP'].includes(def.name))throw Error(def.name+' 的路由尚不支持自动导出');
    return {effect,def};
  });
  if(specs.filter(s=>/AIRD.*PREAMP/.test(s.def.name)).length>2)throw Error('前级模块超过 GX-100 上限 2 个');
  const counts={};for(const s of specs)counts[s.def.type]=(counts[s.def.type]||0)+1;
  if(Object.values(counts).some(n=>n>9))throw Error('同类效果超过 GX-100 上限 9 个');
  const paramSet={'User_patch%common':init(schema.layouts.common),'User_patch%led':init(schema.layouts.led)};
  for(let n=1;n<=20;n++)paramSet['User_patch%assign('+n+')']=init(schema.layouts['assign(1)']);
  const efct=paramSet['User_patch%efct']=init(schema.layouts.efct);
  const name=patchName(request);
  put(paramSet['User_patch%common'],schema.layouts.common.find(p=>p.name==='Name'),name);
  for(const p of schema.layouts.efct){
    if(p.name==='ChainTopItem')put(efct,p,0);
    else if(/^ChainNextItem\d+$/.test(p.name)){const i=Number(p.name.replace('ChainNextItem',''));put(efct,p,i<effects.length-1?i+1:-1);}
  }
  const used={},adjustments=[];let parameterCount=0;
  for(let slot=0;slot<20;slot++){
    const bytes=paramSet['User_patch%fxItem('+(slot+1)+')']=init(schema.layouts['fxItem(1)']);
    const spec=specs[slot];if(!spec)continue;
    const {effect,def}=spec;
    bytes[0]=hex(def.type);bytes[1]=effect.enabled?'01':'00';
    used[def.type]=(used[def.type]||0)+1;bytes[2]=hex(counts[def.type]>1?used[def.type]:0);
    for(const f of def.fields)put(bytes,f,f.initial);
    if(!effect.enabled)continue;
    if(!Array.isArray(effect.parameters)||!effect.parameters.length)throw Error(def.name+' 缺少推荐参数');
    const offsets=new Set();
    for(const param of effect.parameters){
      const f=def.fields.find(p=>norm(p.name)===norm(head(param.name)));
      if(!f)throw Error(def.name+' 的 '+param.name+' 尚未建立准确的文件参数映射');
      if(offsets.has(f.offset))throw Error(def.name+' 的 '+param.name+' 重复，请重新生成');
      put(bytes,f,encodeValue(f,param,adjustments,(slot+1)+'. '+def.name));offsets.add(f.offset);parameterCount++;
    }
  }
  return {paramSet,name,parameterCount,effectCount:effects.length,adjustments};
}
function targetTag(request){
  const target=request.toneTarget||{};
  const section=target.section||'',role=target.role||'';
  const sections=[[/预副歌/,'PreChorus'],[/前奏/,'Intro'],[/主歌/,'Verse'],[/副歌/,'Chorus'],[/间奏/,'Interlude'],[/桥段/,'Bridge'],[/Solo/i,'Solo'],[/过门|转场/,'Fill'],[/Breakdown/i,'Breakdown'],[/尾奏/,'Outro'],[/整首/,'All']];
  const roles=[[/Solo|独奏主音/i,'Solo'],[/分解/,'Arp'],[/扫弦/,'Strum'],[/Riff/i,'Riff'],[/氛围/,'Ambient'],[/和声|双音/,'Harmony'],[/指弹/,'Finger'],[/Funk/i,'Funk'],[/Palm|重型/i,'Heavy'],[/低音/,'Bass'],[/旋律|主音/,'Lead'],[/伴奏/,'Rhythm']];
  const s=sections.find(([re])=>re.test(section)),r=roles.find(([re])=>re.test(role));
  return [section?(s?s[1]:'Custom'):'',role?(r?r[1]:'Custom'):''].filter(Boolean).join('_');
}
function patchName(request){
  const ascii=String(request.song||'').normalize('NFKD').replace(/[^\x20-\x7E]/g,'').trim()||'TonePilot GX100';
  const suffix=targetTag(request).slice(0,10);
  return suffix?ascii.slice(0,15-suffix.length)+'-'+suffix:ascii.slice(0,16);
}
function createGx100Tsl(request,result,deviceId){
  const target=devices(request).find(d=>gxModel(d.model)&&d.id===deviceId);
  if(!target)throw Error('请选择 BOSS GX-100 的输出结果');
  const patch=buildPatch(request,result,target);
  const fileName=('TonePilot_'+String(request.song||'GX100').replace(/[^A-Za-z0-9_-]/g,'_').replace(/^_+$|^$/,'GX100')+(targetTag(request)?'_'+targetTag(request):'')).slice(0,90)+'.tsl';
  const file={name:'TonePilot '+patch.name,formatRev:schema.formatRev,device:schema.device,data:[[{memo:'',paramSet:patch.paramSet}]]};
  return {fileName,content:JSON.stringify(file),effectCount:patch.effectCount,parameterCount:patch.parameterCount,adjustments:patch.adjustments};
}
function getGx100ExportOptions(request,result){
  if(!request||!result)return [];
  return devices(request).filter(d=>gxModel(d.model)).map(d=>{
    try{const file=createGx100Tsl(request,result,d.id);return {deviceId:d.id,label:'位置 '+(d.position||1)+' · GX-100',ready:true,effectCount:file.effectCount,parameterCount:file.parameterCount,adjustments:file.adjustments,error:''};}
    catch(error){return {deviceId:d.id,label:'位置 '+(d.position||1)+' · GX-100',ready:false,error:error.message};}
  });
}
module.exports={createGx100Tsl,getGx100ExportOptions};
