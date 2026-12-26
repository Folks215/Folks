const catalog = require('../../data/catalog');
const ampCatalog = require('../../data/amplifiers');
const ampModes = ['无音箱', '按分类选择音箱', '自定义音箱'];
const sectionOptions = ['自动判断', '前奏（Intro）', '主歌（Verse）', '预副歌（Pre-Chorus）', '副歌（Chorus）', '间奏（Interlude）', '桥段（Bridge）', 'Solo 段', '过门 / 转场', 'Breakdown 段', '尾奏（Outro）', '整首通用', '自定义'];
const roleOptions = ['自动判断', '节奏伴奏', '扫弦伴奏', '分解和弦', 'Riff / 重复乐句', '旋律主音', 'Solo / 独奏主音', '氛围铺底', '双音 / 和声', '指弹 / 独奏编曲', 'Funk 切分伴奏', '重型节奏 / Palm mute', '低音 / 节奏支撑', '自定义'];
let slotSequence = 0;
function newSlot() { return { id: 'pedal-' + (++slotSequence), model: '', category: '', subcategory: '', variant: '' }; }
Page({
  data: { categories: catalog, slots: [newSlot()], editingId: '', editorPosition: 0, subcategories: [], models: [], firstIndex: -1, secondIndex: -1, modelFilter: '', customModel: '', song: '', artist: '',
    sectionOptions, roleOptions, sectionIndex: 0, roleIndex: 0, customSection: '', customRole: '', toneDescription: '',
    ampModes, ampMode: 0, ampTypes: ampCatalog.map(item=>item.name), ampTones: [], ampBrands: [], ampModels: [],
    ampTypeIndex: -1, ampToneIndex: -1, ampBrandIndex: -1, ampModelIndex: -1, ampLabel: '', ampNote: '', ampVariant: '', customAmp: '' },
  addSlot() {
    const slot = newSlot();
    this.setData({slots:this.data.slots.concat(slot)});
    this.editSlot({currentTarget:{dataset:{id:slot.id}}});
  },
  editSlot(event) {
    const index = this.data.slots.findIndex(slot=>slot.id===event.currentTarget.dataset.id);
    if(index<0) return;
    this.setData({editingId:this.data.slots[index].id,editorPosition:index+1,firstIndex:-1,secondIndex:-1,subcategories:[],models:[],modelFilter:'',customModel:''},()=>wx.pageScrollTo({selector:'#device-editor',duration:250}));
  },
  closeEditor() { this.setData({editingId:''}); },
  removeSlot(event) {
    const slots=this.data.slots.filter(slot=>slot.id!==event.currentTarget.dataset.id);
    const index=slots.findIndex(slot=>slot.id===this.data.editingId);
    this.setData({slots,editingId:index<0?'':this.data.editingId,editorPosition:index+1});
  },
  moveSlot(event) {
    const slots=this.data.slots.slice();
    const index=slots.findIndex(slot=>slot.id===event.currentTarget.dataset.id);
    const next=index+Number(event.currentTarget.dataset.direction);
    if(index<0||next<0||next>=slots.length) return;
    slots.splice(next,0,slots.splice(index,1)[0]);
    this.setData({slots,editorPosition:slots.findIndex(slot=>slot.id===this.data.editingId)+1});
  },
  chooseCategory(event) {
    const index=Number(event.currentTarget.dataset.index), category=catalog[index];
    if(category) this.setData({firstIndex:index,secondIndex:-1,subcategories:category.children,models:[],modelFilter:''});
  },
  chooseSubcategory(event) {
    const index=Number(event.currentTarget.dataset.index), category=catalog[this.data.firstIndex];
    const subcategory=category&&category.children[index];
    if(subcategory) this.setData({secondIndex:index,models:subcategory.models,modelFilter:''});
  },
  onModelFilter(event) {
    const filter=String(event.detail.value||'').trim(), category=catalog[this.data.firstIndex];
    const subcategory=category&&category.children[this.data.secondIndex];
    this.setData({modelFilter:filter,models:subcategory?subcategory.models.filter(name=>name.toLowerCase().includes(filter.toLowerCase())):[]});
  },
  saveDevice(device) {
    if(!this.data.slots.some(slot=>slot.id===this.data.editingId)) return;
    const selectedId=this.data.editingId;
    this.setData({slots:this.data.slots.map(slot=>slot.id===selectedId?Object.assign({},slot,device):slot),editingId:''},()=>wx.pageScrollTo({selector:'#'+selectedId,duration:250}));
  },
  chooseModel(event) {
    const category=catalog[this.data.firstIndex], subcategory=category&&category.children[this.data.secondIndex], model=event.currentTarget.dataset.model;
    if(subcategory&&subcategory.models.includes(model)) this.saveDevice({model,category:category.name,subcategory:subcategory.name});
  },
  onCustomModel(event) { this.setData({customModel:event.detail.value}); },
  onDeviceVariant(event) {
    const id=event.currentTarget.dataset.id;
    this.setData({slots:this.data.slots.map(slot=>slot.id===id?Object.assign({},slot,{variant:event.detail.value}):slot)});
  },
  saveCustomModel() {
    const model=this.data.customModel.trim();
    if(!model) { wx.showToast({title:'请输入完整设备型号',icon:'none'}); return; }
    this.saveDevice({model,category:'自定义设备',subcategory:'用户自定义'});
  },
  chooseAmpMode(event) {
    const index=Number(event.detail.value);
    if(ampModes[index]) this.setData({ampMode:index});
  },
  chooseAmpType(event) {
    const index=Number(event.detail.value), type=ampCatalog[index];
    if(!type) return;
    this.setData({ampTypeIndex:index,ampTones:type.children.map(item=>item.name),ampToneIndex:-1,ampBrands:[],ampBrandIndex:-1,ampModels:[],ampModelIndex:-1,ampLabel:'',ampNote:'',ampVariant:''});
  },
  chooseAmpTone(event) {
    const index=Number(event.detail.value), type=ampCatalog[this.data.ampTypeIndex], tone=type&&type.children[index];
    if(!tone) return;
    this.setData({ampToneIndex:index,ampBrands:tone.children.map(item=>item.name),ampBrandIndex:-1,ampModels:[],ampModelIndex:-1,ampLabel:'',ampNote:'',ampVariant:''});
  },
  chooseAmpBrand(event) {
    const index=Number(event.detail.value), type=ampCatalog[this.data.ampTypeIndex], tone=type&&type.children[this.data.ampToneIndex], brand=tone&&tone.children[index];
    if(!brand) return;
    this.setData({ampBrandIndex:index,ampModels:brand.models,ampModelIndex:-1,ampLabel:'',ampNote:brand.note,ampVariant:''});
  },
  chooseAmpModel(event) {
    const index=Number(event.detail.value), model=this.data.ampModels[index];
    if(model) this.setData({ampModelIndex:index,ampLabel:this.data.ampBrands[this.data.ampBrandIndex]+' '+model,ampVariant:''});
  },
  onAmpVariant(event) { this.setData({ampVariant:event.detail.value}); },
  onCustomAmp(event) { this.setData({customAmp:event.detail.value}); },
  onSong(event) { this.setData({song:event.detail.value}); },
  onArtist(event) { this.setData({artist:event.detail.value}); },
  chooseTargetSection(event) {
    const index=Number(event.detail.value);
    if(Number.isInteger(index)&&index>=0&&index<sectionOptions.length)this.setData({sectionIndex:index});
  },
  choosePlayingRole(event) {
    const index=Number(event.detail.value);
    if(Number.isInteger(index)&&index>=0&&index<roleOptions.length)this.setData({roleIndex:index});
  },
  onCustomSection(event) { this.setData({customSection:event.detail.value}); },
  onCustomRole(event) { this.setData({customRole:event.detail.value}); },
  onToneDescription(event) { this.setData({toneDescription:event.detail.value}); },
  submit() {
    if(this.submitting) return;
    const {slots,ampMode,customAmp,ampLabel,ampVariant}=this.data;
    const empty=slots.findIndex(slot=>!slot.model);
    if(empty>=0) { wx.showToast({title:'请先选择位置 '+(empty+1)+' 的设备',icon:'none'}); return; }
    if(ampMode===1&&!ampLabel) { wx.showToast({title:'请依次选好音箱分类、品牌和型号',icon:'none'}); return; }
    const ampModel=ampMode===0?'':ampMode===2?customAmp.trim():ampLabel+(ampVariant.trim()?'（'+ampVariant.trim()+'）':'');
    if(ampMode===2&&!ampModel) { wx.showToast({title:'请输入音箱型号',icon:'none'}); return; }
    if(!slots.length&&!ampModel) { wx.showToast({title:'请添加效果器或选择音箱',icon:'none'}); return; }
    const song=this.data.song.trim(), artist=this.data.artist.trim();
    if(!song||!artist) { wx.showToast({title:'请填写歌曲和歌手',icon:'none'}); return; }
    const section=this.data.sectionIndex===sectionOptions.length-1?this.data.customSection.trim():this.data.sectionIndex===0?'':sectionOptions[this.data.sectionIndex];
    const role=this.data.roleIndex===roleOptions.length-1?this.data.customRole.trim():this.data.roleIndex===0?'':roleOptions[this.data.roleIndex];
    if(this.data.sectionIndex===sectionOptions.length-1&&!section) { wx.showToast({title:'请填写自定义段落',icon:'none'}); return; }
    if(this.data.roleIndex===roleOptions.length-1&&!role) { wx.showToast({title:'请填写自定义演奏用途',icon:'none'}); return; }
    const toneTarget={section,role,description:this.data.toneDescription.trim()};
    const devices=slots.map((slot,index)=>Object.assign({},slot,{position:index+1,role:'pedal'}));
    const amplifier=ampModel?{id:'amplifier',model:ampModel,category:ampMode===1?this.data.ampTypes[this.data.ampTypeIndex]:'自定义音箱',subcategory:ampMode===1?this.data.ampTones[this.data.ampToneIndex]:'用户自定义',brand:ampMode===1?this.data.ampBrands[this.data.ampBrandIndex]:'',variant:ampMode===1?ampVariant.trim():'',role:'amplifier',position:devices.length+1}:null;
    if(amplifier) devices.push(amplifier);
    getApp().globalData.request={song,artist,toneTarget,devices,amplifier,category:'自定义设备链路',subcategory:'按连接顺序',model:slots.map(slot=>slot.model).concat(ampModel?[ampModel]:['无音箱']).join(' → ')};
    this.submitting=true;
    wx.navigateTo({url:'/pages/result/result',complete:()=>{this.submitting=false;}});
  }
});
