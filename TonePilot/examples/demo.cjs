'use strict';
// 本地示例。仅使用内置模块和项目代码，既不连接模型服务，也不访问设备。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {validateRequest} = require('../miniprogram/cloudfunctions/toneRecommend/service');
const library = require('../miniprogram/cloudfunctions/toneRecommend/device-library');
const core = require('../miniprogram/cloudfunctions/toneRecommend/tone-core');
const {createGx100Tsl} = require('../miniprogram/utils/gx100-tsl');

const args = process.argv.slice(2);
const save = args.includes('--save');
const positional = args.filter(value => value !== '--save');
const [bpm=120, highCut=6000, feedback=20] = positional.map(Number);
async function main() {
  if (positional.length > 3 || !Number.isInteger(bpm) || bpm < 40 || bpm > 250)
    throw Error('示例需要 40 到 250 之间的整数速度。用法：node examples/demo.cjs [BPM] [高切Hz] [反馈] [--save]');
  if (!Number.isFinite(highCut) || highCut < 20 || highCut > 12500)
    throw Error('高切频率应为 20 至 12500 Hz。');
  if (!Number.isInteger(feedback) || feedback < 0 || feedback > 100)
    throw Error('反馈量应为 0 至 100 的整数。');
  const time = Math.round(60000 / bpm * 0.75);
  const device = {id:'gx', role:'pedal', model:'BOSS GX-100', variant:'2.x'};
  const request = validateRequest({song:'Glass', artist:'Demo', devices:[device],
    toneTarget:{section:'前奏',role:'分解和弦',description:'清晰起音，附点八分音符回声'}});
  const {blocks} = library.resolve(device);
  function block(name, values) {
    const definition=blocks.find(b=>b.name===name);
    assert.ok(definition, '未找到设备模块 '+name);
    return {deviceId:device.id,blockId:definition.id,name,status:'开启',
      parameters:Object.entries(values).map(([name,value])=>({name,value}))};
  }
  const effects = [
    block('COMPRESSOR',{TYPE:'BOSS COMP',SUSTAIN:28,ATTACK:55,LEVEL:50,TONE:0,'DIRECT MIX':15}),
    block('DELAY',{TIME:time+'ms',FEEDBACK:feedback,'EFFECT LEVEL':18,'DIRECT LEVEL':100,
      'HIGH CUT':highCut+'Hz',CARRYOVER:'OFF'})
  ];
  const answers = [
    {section:'前奏',chainPlan:effects.map(({deviceId,blockId,status})=>({deviceId,blockId,status}))},
    {tone:'清音分解',section:'前奏',effects}
  ];
  const {result}=await core.generateRecommendation(request,async (_messages,settings)=>{
    const next=answers.shift();
    if(!next) throw Error('样例未通过项目校验，请核对映射版本。');
    console.log('本地模拟阶段',settings.phase);
    return JSON.stringify(next);
  });
  assert.deepEqual(result.effects.map(e=>e.blockId), effects.map(e=>e.blockId));
  const file=createGx100Tsl(request,result,device.id);
  const fields=JSON.parse(file.content).data[0][0].paramSet['User_patch%fxItem(2)'];
  const read=offset=>fields.slice(offset,offset+4).reduce((x,h)=>16*x+parseInt(h,16),0)-32768;
  assert.equal(read(3),time);
  assert.equal(read(7),feedback);
  console.log('信号链  吉他 → COMPRESSOR → DELAY');
  console.log('示例速度 '+bpm+' BPM，延迟按 45000 ÷ BPM 四舍五入为 '+time+' ms。');
  console.log('文件回读  TIME = '+read(3)+' ms，FEEDBACK = '+read(7));
  console.log('音色包  '+file.effectCount+' 个模块，'+file.parameterCount+' 个参数。');
  for (const item of file.adjustments) console.log('档位调整  '+item);
  if (save) {
    const dir=path.join(__dirname,'output');
    fs.mkdirSync(dir,{recursive:true});
    const name='TonePilot_Demo_'+bpm+'bpm_'+highCut+'Hz_F'+feedback+'.tsl';
    fs.writeFileSync(path.join(dir,name), file.content, {encoding:'utf8', flag:'wx'});
    console.log('已保存 examples/output/'+name+'。该样例未经过硬件验证。');
  } else {
    console.log('本次仅在内存中验证。添加 --save 可保存测试文件。');
  }
}
main().catch(e=>{
  console.error(e.code==='EEXIST'?'同名文件已存在，为避免覆盖，本次未写入。':e.message);
  process.exitCode=1;
});
