const { generateRecommendation, getAiDiagnostics } = require('../../utils/ai');
const { createGx100Tsl, getGx100ExportOptions } = require('../../utils/gx100-tsl');

Page({
  data: { request: null, loading: true, loadingText: '正在编排效果与参数', error: '', diagnostics: null, result: null, raw: '', showReferences: false, gx100Exports: [], exportingGx100: false },

  onLoad() {
    const request = getApp().globalData.request;
    if (!request) {
      this.setData({ loading: false, error: '请先选择设备并填写歌曲信息。' });
      return;
    }
    this.setData({ request });
    this.generate();
  },

  async generate() {
    if (!this.data.request || this.generating) return;
    this.generating = true;
    this.setData({ loading: true, loadingText: '正在核对设备资料并编排参数', error: '', diagnostics: null, result: null, raw: '', showReferences: false, gx100Exports: [] });
    try {
      const answer = await generateRecommendation(this.data.request, loadingText => this.setData({ loadingText }));
      this.applyRecommendation(answer);
    } catch (error) {
      console.error('DeepSeek API error:', error);
      const diagnostics = getAiDiagnostics(error);
      console.error('AI 调用诊断:', diagnostics.text);
      this.setData({ loading: false, error: (error && error.message) || '生成失败，请稍后重试。', diagnostics });
    } finally {
      this.generating = false;
    }
  },

  applyRecommendation(answer) {
    this.setData({ loading: false, result: answer.result, raw: answer.result ? '' : answer.raw,
      gx100Exports: getGx100ExportOptions(this.data.request, answer.result) });
  },

  async exportGx100(event) {
    if (this.data.exportingGx100) return;
    const deviceId = event.currentTarget.dataset.deviceId;
    this.setData({ exportingGx100: true });
    try {
      const file = createGx100Tsl(this.data.request, this.data.result, deviceId);
      const filePath = wx.env.USER_DATA_PATH + '/TonePilot_GX100_' + String(deviceId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0,40) + '.tsl';
      await new Promise((resolve, reject) => wx.getFileSystemManager().writeFile({ filePath, data: file.content, encoding: 'utf8', success: resolve, fail: reject }));
      if (typeof wx.shareFileMessage === 'function') {
        await new Promise((resolve, reject) => wx.shareFileMessage({ filePath, fileName: file.fileName, success: resolve, fail: reject }));
      } else if (typeof wx.saveFileToDisk === 'function') {
        await new Promise((resolve, reject) => wx.saveFileToDisk({ filePath, success: resolve, fail: reject }));
      } else throw Error('当前微信不支持发送音色文件，请更新微信后重试。');
    } catch (error) {
      const message = error.message || error.errMsg || '文件导出失败，请重试。';
      if (!/cancel|取消/i.test(message)) wx.showModal({ title: '音色包未导出', content: message, showCancel: false });
    } finally { this.setData({ exportingGx100: false }); }
  },

  retry() { this.generate(); },
  copyDiagnostics() {
    if (this.data.diagnostics) wx.setClipboardData({data:this.data.diagnostics.text});
  },
  goBack() { wx.navigateBack(); },
  toggleReferences() { this.setData({showReferences:!this.data.showReferences}); },
  copyReference(event) {
    const ref=this.data.result&&this.data.result.references&&this.data.result.references.find(item=>item.id===event.currentTarget.dataset.id);
    if(ref&&/^https:\/\//.test(ref.url))wx.setClipboardData({data:ref.url});
  },

  viewEffect(event) {
    const effectId = event.currentTarget.dataset.id;
    if (!effectId || !this.data.result || !this.data.result.effects.some(effect => effect.id === effectId)) return;
    wx.pageScrollTo({ selector: '#' + effectId, duration: 250 });
  },

  copyResult() {
    const { request, result, raw } = this.data;
    if (!request) return;
    const lines = [request.song + ' · ' + request.artist, '设备：' + request.model];
    if (request.toneTarget) {
      if (request.toneTarget.section) lines.push('目标段落：' + request.toneTarget.section);
      if (request.toneTarget.role) lines.push('演奏用途：' + request.toneTarget.role);
      if (request.toneTarget.description) lines.push('音色要求：' + request.toneTarget.description);
    }
    if (result) {
      if (result.section) lines.push('适用段落：' + result.section);
      if (result.tone) lines.push('目标音色：' + result.tone);
      if (result.outputAssumption) lines.push('接法假设：' + result.outputAssumption);
      if (result.chain) lines.push('信号链：' + result.chain);
      result.effects.forEach(effect => {
        if (effect.deviceName) lines.push('所属设备：' + effect.deviceName);
        lines.push('', effect.order + '. ' + effect.name + '｜' + effect.status + (effect.algorithm ? '｜' + effect.algorithm : ''));
        if (effect.purpose) lines.push('作用：' + effect.purpose);
        if (effect.parameters.length) {
          lines.push('参数\t建议值\t设备刻度 / 范围');
          effect.parameters.forEach(param => {
            lines.push(param.name + '\t' + param.value + (param.unit ? ' ' + param.unit : '') + '\t' + param.range);
            if (param.note) lines.push('  说明：' + param.note);
          });
        }
      });
      result.extras.forEach(item => lines.push('外部补充：' + item));
      result.tips.forEach(item => lines.push('试听微调：' + item));
      if (result.caution) lines.push('注意：' + result.caution);
      if(result.libraryCoverage){
        lines.push('','设备资料核对：');
        result.libraryCoverage.forEach(item=>lines.push(item.deviceName+'｜'+item.label+'｜'+item.scope+(item.version?'｜'+item.version:'')));
      }
      if(result.references){
        lines.push('','参考资料（控制项与范围，非歌曲原始设置）：');
        result.references.forEach(item=>lines.push(item.title+' '+item.url));
      }
      lines.push('参数为试听起点，未分析原曲音频，并非原曲录音参数。');
    } else {
      lines.push(raw);
    }
    wx.setClipboardData({ data: lines.join('\n') });
  }
});
