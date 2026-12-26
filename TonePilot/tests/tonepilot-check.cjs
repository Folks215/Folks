'use strict';
// TonePilot 结题复测。用 Node.js 在 miniprogram 目录运行，无需账号、网络或第三方包。
const assert = require('node:assert/strict');
const load = name => require(process.cwd()+'/'+name);
const cloud = name => load('cloudfunctions/toneRecommend/'+name);
const {validateRequest,createHandler}=cloud('service');
const {createQuota}=cloud('quota');
const lib=cloud('device-library'), core=cloud('tone-core');
const {createGx100Tsl,getGx100ExportOptions}=load('utils/gx100-tsl');
const schema=load('data/gx100-tsl-schema');
const gx={id:'p1',role:'pedal',model:'BOSS GX-100',variant:'2.x'};
const amp={id:'amp',role:'amplifier',model:'Test Amp'};
const req={song:'Glass',artist:'Demo',devices:[gx],toneTarget:{section:'前奏',role:'分解和弦',description:'保留拨弦起音'}};
const mk=(name,fields)=>({deviceId:'p1',blockId:Object.keys(schema.effects).find(k=>schema.effects[k].name===name),
  status:'开启',enabled:true,name,parameters:Object.entries(fields).map(([name,value])=>({name,value}))});
const delay=mk('DELAY',{TIME:'375ms',FEEDBACK:20,'EFFECT LEVEL':18,'DIRECT LEVEL':100,'HIGH CUT':'FLAT',CARRYOVER:'OFF'});
const comp=mk('COMPRESSOR',{TYPE:'BOSS COMP',SUSTAIN:28,ATTACK:55,LEVEL:50,TONE:0,'DIRECT MIX':15});
const change=(name,value)=>({...delay,parameters:delay.parameters.map(p=>p.name===name?{name,value}:p)});
const make=(effects=[delay],r=req)=>createGx100Tsl(r,{effects},'p1');
const plan={section:'前奏',chainPlan:[comp,delay].map(({deviceId,blockId,status})=>({deviceId,blockId,status}))};
const right={tone:'清音分解',section:'前奏',effects:[comp,delay]};
const missing={...right,effects:[comp,{...delay,parameters:delay.parameters.filter(p=>p.name!=='FEEDBACK')}]};
const base={env:{WECHAT_APP_ID:'demo',DEEPSEEK_API_KEY:'mock-only'},getIdentity:()=>({APPID:'demo',OPENID:'tester'}),log:()=>{}};
async function simulate(list,extra={}){
  let release=0,steps=[];
  const fn=createHandler({...base,acquire:async()=>async()=>{release++},
    callModel:async(messages,opt)=>{steps.push({n:messages.length,timeout:opt.timeoutMs,maxTokens:opt.maxTokens,last:messages.at(-1).content});
      const item=list.shift();assert.notEqual(item,undefined);return typeof item==='string'?item:JSON.stringify(item)},...extra});
  const out=await fn({request:req});
  return {out,steps,release};
}
function memory(){
  const data=new Map();
  const db={runTransaction:async cb=>cb({collection:()=>({doc:id=>({
    get:async()=>({data:data.get(id)||{}}),
    set:async v=>data.set(id,{...v.data}),update:async v=>data.set(id,{...data.get(id),...v.data})
  })})})};
  return {data,acquire:createQuota(db)};
}
const limits={perUser:1,total:2};
const eq=assert.deepEqual;
const rows=[];
async function test(id,title,f){
  try{let detail=await f();rows.push([id,title,'PASS',typeof detail==='string'?detail:'']);}
  catch(e){rows.push([id,title,'FAIL',e.message]);process.exitCode=1;}
}
function checkNumber(file,slot,offset){
  const buf=JSON.parse(file.content).data[0][0].paramSet['User_patch%fxItem('+slot+')'];
  return buf.slice(offset,offset+4).reduce((v,s)=>v*16+parseInt(s,16),0)-32768;
}
let page;
global.Page=p=>{page=p;p.setData=(d,done)=>{Object.assign(p.data,d);if(done)done()};};
const state={globalData:{}};
global.getApp=()=>state;
global.wx={navigateTo:o=>o.complete(),showToast:o=>{state.toast=o.title},pageScrollTo:()=>{}};
load('pages/index/index');
const home=page;
load('pages/result/result');
const resultPage=page;
async function run(){
  await test('A01','同型号交换后保留身份并重排位置',()=>{
    home.setData({slots:[{...gx,id:'X',variant:'A'},{...gx,id:'Y',variant:'B'}],song:'Glass',artist:'Demo'});
    home.moveSlot({currentTarget:{dataset:{id:'X',direction:1}}});home.submit();
    eq(state.globalData.request.devices.map(d=>[d.id,d.position,d.variant]),[['Y',1,'B'],['X',2,'A']]);
  });
  await test('A02','空位置拦截',()=>{home.setData({slots:[{id:'x',model:''}]});home.submit();assert.match(state.toast,/位置 1/);});
  await test('A03','实体音箱末位通过',()=>eq(validateRequest({...req,devices:[gx,amp]}).amplifier.position,2));
  await test('A04','拒绝前置实体音箱',()=>assert.throws(()=>validateRequest({...req,devices:[amp,gx]}),/末尾/));
  await test('A05','拒绝重复标识',()=>assert.throws(()=>validateRequest({...req,devices:[gx,gx]}),/重复/));
  await test('A06','拒绝401字目标描述',()=>assert.throws(()=>validateRequest({...req,toneTarget:{description:'清'.repeat(401)}}),/过长|超过/));
  await test('B01','身份不匹配在模型调用前终止',async()=>{const t=await simulate([],{getIdentity:()=>({APPID:'other',OPENID:'tester'})});eq([t.out.error.code,t.steps.length],['UNAUTHORIZED',0])});
  await test('B02','缺失密钥在模型调用前终止',async()=>{const t=await simulate([],{env:{WECHAT_APP_ID:'demo'}});eq([t.out.error.code,t.steps.length],['API_KEY_MISSING',0])});
  await test('B03','同一用户忙碌期间再次提交',async()=>{const {acquire}=memory();await acquire('A','r1',limits);await assert.rejects(acquire('A','r2',limits),{code:'REQUEST_BUSY'})});
  await test('B04','释放后个人限额仍有效',async()=>{const {acquire}=memory();await (await acquire('A','r1',limits))();await assert.rejects(acquire('A','r2',limits),{code:'USER_DAILY_LIMIT'})});
  await test('B05','两个用户用完总额后第三人被拒绝',async()=>{const {acquire}=memory();await acquire('A','r1',limits);await acquire('B','r2',limits);await assert.rejects(acquire('C','r3',limits),{code:'TOTAL_DAILY_LIMIT'})});
  await test('B06','旧请求无法释放较新的占用',async()=>{const {acquire,data}=memory();const release=await acquire('A','r1',limits);const record=[...data.values()].find(d=>d.requestId);record.requestId='r2';await release();assert.ok(record.busyUntil>Date.now());assert.ok([...data.values()].find(d=>d.requestId==='r2').busyUntil>Date.now())});
  await test('B07','模拟事务失败返回存储异常',async()=>{const acquire=createQuota({runTransaction:async()=>{throw Error('unavailable')}});await assert.rejects(acquire('A','r1',limits),{code:'USAGE_STORE_UNAVAILABLE'})});
  await test('C01','未知模块在规划阶段被拦截',()=>assert.throws(()=>lib.parsePlan(JSON.stringify({chainPlan:[{deviceId:'p1',blockId:'missing'}]}),req),/不存在/));
  await test('C02','损坏的规划只调用一次并释放占用',async()=>{const t=await simulate(['{broken']);eq([t.out.error.code,t.steps.length,t.release],['INCOMPLETE_PARAMETERS',1,1])});
  await test('C03','两次模拟返回完成规划填表及文件生成',async()=>{const t=await simulate([plan,right]);eq([t.out.ok,t.steps.length,t.release],[true,2,1]);const file=createGx100Tsl(req,t.out.result,'p1');eq([file.effectCount,file.parameterCount,checkNumber(file,2,3)],[2,12,375]);return '2 calls / 2 blocks / 12 parameters / 375 ms'});
  await test('C04','缺失反馈后列出缺项且单次校正成功',async()=>{const t=await simulate([plan,missing,right]);eq([t.out.ok,t.steps.length,t.release],[true,3,1]);assert.match(t.steps[2].last,/FEEDBACK/);eq(t.out.result.parameterCount,12);return '3 calls / FEEDBACK / 12 parameters'});
  await test('C05','连续缺项在第三次调用后停止',async()=>{const t=await simulate([plan,missing,missing]);eq([t.out.error.code,t.steps.length,t.release],['INCOMPLETE_PARAMETERS',3,1]);assert.match(t.out.error.message,/FEEDBACK/);return t.out.error.code});
  await test('C06','未知型号降低置信度',()=>{const r=lib.decorateResult({confidence:'高',effects:[]},{devices:[{...gx,model:'unknown demo'}]});eq([r.confidence,r.libraryCoverage[0].status],['低','unverified'])});
  await test('C07','旁路状态移除多余参数',()=>{const r=core.parseRecommendation(JSON.stringify({effects:[{...comp,status:'关闭'}]}),req);eq([r.enabledCount,r.parameterCount],[0,0])});
  await test('C08','对照实验记录反序模块是否被接受',async()=>{const t=await simulate([plan,{...right,effects:[delay,comp]}]);eq(t.out.ok,true);eq(t.out.result.effects.map(v=>v.name),['DELAY','COMPRESSOR']);return '观察到顺序未被强制校验，属于待改进项'});
  await test('D01','时间无单位被拒绝',()=>assert.throws(()=>make([change('TIME',375)]),/刻度/));
  await test('D02','秒和毫秒生成内容完全一致',()=>eq(make([change('TIME','0.375s')]).content,make().content));
  await test('D03','高切6000赫兹对齐至6300赫兹',()=>{const f=make([change('HIGH CUT','6kHz')]);assert.match(f.adjustments[0],/6.30kHz/);return f.adjustments[0]});
  await test('D04','反馈101越界被拒绝',()=>assert.throws(()=>make([change('FEEDBACK',101)]),/刻度/));
  await test('D05','同一字段重复写入被拒绝',()=>assert.throws(()=>make([{...delay,parameters:[...delay.parameters,delay.parameters[0]]}]),/重复/));
  await test('D06','拒绝1.0版本',()=>assert.throws(()=>make([delay],{...req,devices:[{...gx,variant:'1.0'}]}),/固件/));
  await test('D07','16个模块被拒绝',()=>assert.throws(()=>make(Array(16).fill(delay)),/15/));
  await test('D08','同类型10个模块被拒绝',()=>assert.throws(()=>make(Array(10).fill(delay)),/同类/));
  await test('D09','选择目标机时排除外置设备',()=>{const f=make([{...comp,deviceId:'ext'},delay],{...req,devices:[{...gx,id:'ext',model:'BOSS CS-3'},gx]});eq([f.effectCount,f.parameterCount,checkNumber(f,1,3)],[1,6,375])});
  await test('D10','回读时间和反馈数值',()=>{const f=make();eq([checkNumber(f,1,3),checkNumber(f,1,7)],[375,20]);return JSON.parse(f.content).data[0][0].paramSet['User_patch%fxItem(1)'].slice(3,11).join(' ')});
  await test('D11','演示部分字段也能单独生成文件',()=>{const f=make([{...delay,parameters:delay.parameters.slice(0,1)}]);eq(f.parameterCount,1);return '单独调用导出函数只填写 TIME 也能生成，须先执行上游完整性校验'});
  await test('D12','不支持的设备不显示音色包',()=>eq(getGx100ExportOptions({devices:[amp]},right),[]));
  const data={deviceId:'p1'};const evt={currentTarget:{dataset:data}};
  async function pageCall(mode){
    const trace=[];let content='';
    global.wx={env:{USER_DATA_PATH:'memory'},getFileSystemManager:()=>({writeFile:o=>{trace.push('write');content=o.data;o.success()}}),
      saveFileToDisk:o=>{trace.push('save');o.success()},showModal:()=>trace.push('modal')};
    if(mode!=='save')wx.shareFileMessage=o=>{trace.push('share');mode==='cancel'?o.fail({errMsg:'cancel'}):o.success()};
    resultPage.setData({request:req,result:{effects:[delay]}});
    await resultPage.exportGx100(evt);eq(content,make().content);eq(resultPage.data.exportingGx100,false);return trace;
  }
  await test('E01','模拟写入和文件分享',async()=>eq(await pageCall('share'),['write','share']));
  await test('E02','无分享接口时模拟保存到磁盘',async()=>eq(await pageCall('save'),['write','save']));
  await test('E03','取消分享不会自动改为保存或弹窗',async()=>eq(await pageCall('cancel'),['write','share']));
  const cat=load('data/catalog').map(c=>{const m=c.children.flatMap(x=>x.models);return [c.name,m.length,m.filter(model=>lib.resolve({model})).length,m.filter(model=>lib.resolve({model})?.strict).length]});
  const blocks=lib.resolve(gx).blocks, noMap=blocks.filter(b=>!schema.effects[b.id]).map(b=>b.name);
  const amps=load('data/amplifiers').map(c=>c.children.flatMap(x=>x.children).flatMap(y=>y.models).length);
  console.log(JSON.stringify({node:process.version,catalog:cat,amps,profiles:lib.data.profiles.length,blocks:blocks.length,mapped:Object.keys(schema.effects).length,noMap,tests:rows.length,pass:rows.filter(r=>r[2]==='PASS').length,rows},null,2));
}
run().catch(e=>{console.error(e);process.exitCode=1});
