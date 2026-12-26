const config = require('../config');

function validFunctionName(name) {
  return typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(name) && !/^sk-/i.test(name);
}

function makeError(code, message, details) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details || {});
  return error;
}

function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(()=>reject(makeError('FUNCTION_TIMEOUT','云函数等待超时，请稍候再试；若反复出现，请确认函数超时时间已设为 120 秒。')),timeoutMs);
    promise.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});
  });
}

async function generateRecommendation(request, onProgress) {
  const functionName = config.aiFunction || 'toneRecommend';
  if (!validFunctionName(functionName)) throw makeError('CONFIG_INVALID_FUNCTION','config.js 的 aiFunction 请填写 toneRecommend；API Key 请填到云函数环境变量 DEEPSEEK_API_KEY。');
  if (!config.envId) throw makeError('CONFIG_MISSING','请在 config.js 填写用于部署中转云函数的环境 ID。');
  if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') throw makeError('CLOUD_UNAVAILABLE','当前微信版本不支持云函数，请更新微信后重试。');
  if (typeof onProgress === 'function') onProgress('DeepSeek 正在编排效果与参数');
  let response;
  try {
    response = await withTimeout(wx.cloud.callFunction({name:functionName,
      config:{env:config.envId}, data:{request}}), 115000);
  } catch (error) {
    if (error.code) throw error;
    const source = String(error.errMsg || error.message || '');
    let message = '无法调用中转云函数，请确认 toneRecommend 已部署到配置中的环境。';
    if (/timeout|timed out|超时/i.test(source)) message = '云函数执行超时，请将 toneRecommend 超时时间设置为 120 秒后重试。';
    if (/not.?found|does not exist|不存在|-501000/i.test(source)) message = '尚未找到 toneRecommend，请先上传并部署该云函数。';
    throw makeError(String(error.errCode || 'FUNCTION_CALL_FAILED'), message, {serviceMessage:source, requestId:error.requestID || error.requestId || ''});
  }
  const data = response && response.result;
  if (!data || typeof data.ok !== 'boolean') throw makeError('FUNCTION_VERSION','云函数返回格式不匹配，请重新部署本次更新的 toneRecommend。');
  if (!data.ok) {
    const error = data.error || {};
    throw makeError(error.code || 'API_FAILED',error.message || 'DeepSeek 调用失败。',{
      model:data.model, requestId:data.requestId || response.requestID || '',
      providerRequestId:error.providerRequestId || '', httpStatus:error.httpStatus || '', serviceMessage:error.message || ''});
  }
  if (!data.result || !Array.isArray(data.result.effects)) throw makeError('INVALID_RESULT','AI 返回的参数表无效，请重新生成。');
  return {result:data.result,raw:''};
}

function getAiDiagnostics(error) {
  let account = {};
  try { if (wx.getAccountInfoSync) account = wx.getAccountInfoSync().miniProgram || {}; } catch (_) {}
  const model = error && error.model || 'DeepSeek 官方 API（模型由云函数配置）';
  const code = String(error && (error.code || error.errCode) || '未提供');
  const requestId = error && error.requestId || '';
  return {model, envId:config.envId, code, requestId,
    text:['诊断版本：deepseek-api-1','时间：'+new Date().toISOString(),'调用方式：云函数中转 → DeepSeek 官方 API',
      '模型：'+model,'云函数：'+(validFunctionName(config.aiFunction || 'toneRecommend') ? (config.aiFunction || 'toneRecommend') : '配置无效（已隐藏）'),'中转环境：'+config.envId,
      '小程序：'+(account.appId || '未提供'),'运行版本：'+(account.envVersion || '未提供')+' / '+(account.version || '未提供'),
      '错误码：'+code,'请求编号：'+(requestId || '未提供'),
      'API 请求编号：'+(error && error.providerRequestId || '未提供'),
      'HTTP 状态：'+(error && error.httpStatus || '未提供'),
      '错误信息：'+(error && (error.serviceMessage || error.message) || '')].join('\n')};
}

module.exports = {generateRecommendation, getAiDiagnostics};
