const https = require('node:https');
const crypto = require('node:crypto');
const {generateRecommendation} = require('./tone-core');

function failure(code, message) {
  const error = new Error(message);
  error.code = code;
  error.publicMessage = message;
  return error;
}

function boundedInt(value, fallback, max) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > max) throw failure('SERVER_CONFIG', '云函数的每日次数配置无效，请检查环境变量。');
  return n;
}

function text(value, label, max, required) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw failure('INVALID_INPUT', label + '为空或过长，请返回修改。');
  }
  return value.trim();
}

function validateRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Buffer.byteLength(JSON.stringify(value)) > 65536) {
    throw failure('INVALID_INPUT', '设备信息无效或过长，请返回修改。');
  }
  const song = text(value.song, '歌曲名称', 80, true);
  const artist = text(value.artist, '歌手名称', 80, true);
  if (value.toneTarget !== undefined && (!value.toneTarget || typeof value.toneTarget !== 'object' || Array.isArray(value.toneTarget))) {
    throw failure('INVALID_INPUT', '音色目标格式无效，请返回修改。');
  }
  const target = value.toneTarget || {};
  const toneTarget = {section:text(target.section, '目标段落', 80), role:text(target.role, '演奏用途', 80), description:text(target.description, '音色要求', 400)};
  if (!Array.isArray(value.devices) || !value.devices.length) throw failure('INVALID_INPUT', '请至少选择一个设备。');
  const ids = new Set();
  const devices = value.devices.map((device, index) => {
    if (!device || typeof device !== 'object') throw failure('INVALID_INPUT', '设备信息无效。');
    const id = text(device.id, '设备标识', 64, true);
    if (!/^[a-zA-Z0-9_-]+$/.test(id) || ids.has(id)) throw failure('INVALID_INPUT', '设备标识重复或无效。');
    ids.add(id);
    if (!['pedal', 'amplifier'].includes(device.role)) throw failure('INVALID_INPUT', '设备类型无效。');
    if (device.role === 'amplifier' && index !== value.devices.length - 1) throw failure('INVALID_INPUT', '音箱必须放在链路末尾。');
    return {id, position: index + 1, role: device.role,
      model: text(device.model, '设备型号', 240, true),
      category: text(device.category, '设备分类', 80),
      subcategory: text(device.subcategory, '音色分类', 80),
      brand: text(device.brand, '品牌', 80), variant: text(device.variant, '音箱版本', 80)};
  });
  const amplifier = devices.find(device => device.role === 'amplifier') || null;
  return {song, artist, toneTarget, devices, amplifier, category:'自定义设备链路', subcategory:'按连接顺序',
    model: devices.map(device=>device.model).concat(amplifier?[]:['无音箱']).join(' → ')};
}

// 固定官方 HTTPS 地址；小程序不能指定 URL、密钥、模型或任意 messages。
function callDeepSeek(messages, options) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({model: options.model, messages, stream: false,
      thinking: {type:'disabled'}, response_format: {type:'json_object'}, max_tokens:options.maxTokens || 8192});
    let timer;
    const req = https.request('https://api.deepseek.com/chat/completions', {
      method:'POST', headers:{'Authorization':'Bearer '+options.apiKey, 'Content-Type':'application/json', 'Content-Length':Buffer.byteLength(body)}
    }, res => {
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > 1024 * 1024) req.destroy(failure('API_RESPONSE_TOO_LARGE', 'AI 返回内容过大，请减少设备后重试。'));
        else chunks.push(chunk);
      });
      res.on('error', () => { clearTimeout(timer); reject(failure('API_NETWORK', '连接 DeepSeek 时中断，请稍后重试。')); });
      res.on('end', () => {
        clearTimeout(timer);
        const status = res.statusCode;
        const requestId = String(res.headers['x-request-id'] || res.headers['x-ds-request-id'] || '').slice(0,160);
        if (status < 200 || status >= 300) {
          const errors = {
            400:['API_BAD_REQUEST','DeepSeek 请求格式或模型配置无效，请核对云函数中的 DEEPSEEK_MODEL。'],
            401:['API_KEY_INVALID','DeepSeek API Key 无效，请检查云函数的 DEEPSEEK_API_KEY。'],
            402:['API_BALANCE_LOW','DeepSeek 官方 API 账户余额不足，请在官方平台检查余额。'],
            403:['API_FORBIDDEN','DeepSeek 官方 API 拒绝访问，请检查官方账户和密钥权限。'],
            404:['API_MODEL_NOT_FOUND','DeepSeek 官方接口未找到模型，请核对 DEEPSEEK_MODEL，默认使用 deepseek-flash。'],
            429:['API_RATE_LIMIT','DeepSeek 请求繁忙或达到限流，请稍后再试。']
          };
          const entry = errors[status] || ['API_UNAVAILABLE','DeepSeek 服务暂时不可用，请稍后重试。'];
          const error = failure(...entry);
          error.httpStatus = status;
          error.providerRequestId = requestId;
          reject(error);
          return;
        }
        let response;
        try { response = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch (_) { reject(failure('API_INVALID_RESPONSE','DeepSeek 返回格式异常，请稍后重试。')); return; }
        const choice = response && response.choices && response.choices[0];
        if (choice && choice.finish_reason === 'length') { reject(failure('API_TRUNCATED','参数表超出单次输出长度，请减少本次设备数量后重试。')); return; }
        const content = choice && choice.message && choice.message.content;
        if (typeof content !== 'string' || !content.trim()) { reject(failure('API_EMPTY','DeepSeek 未返回正文，请稍后重试。')); return; }
        resolve(content);
      });
    });
    // 绝对截止时间，防止持续空白/保活消息拖住云函数。
    timer = setTimeout(()=>req.destroy(failure('API_TIMEOUT','DeepSeek 响应超时，请稍后重试。')), options.timeoutMs || 40000);
    req.on('error', error => { clearTimeout(timer); reject(error.publicMessage ? error : failure('API_NETWORK','云函数无法连接 DeepSeek，请检查外网访问后重试。')); });
    req.end(body);
  });
}

function createHandler(dependencies) {
  return async function handler(event) {
    const requestId = crypto.randomBytes(12).toString('hex');
    const env = dependencies.env || process.env;
    const model = env.DEEPSEEK_MODEL || 'deepseek-flash';
    let release;
    try {
      const identity = dependencies.getIdentity();
      if (!identity || !identity.OPENID || identity.APPID !== (env.WECHAT_APP_ID || 'configure-app-id')) {
        throw failure('UNAUTHORIZED', '请从当前微信小程序内调用，核对云函数与小程序的 AppID。');
      }
      const apiKey = String(env.DEEPSEEK_API_KEY || '').trim();
      if (!apiKey || /[\r\n]/.test(apiKey)) throw failure('API_KEY_MISSING', '请先在 toneRecommend 云函数环境变量中填写 DEEPSEEK_API_KEY。');
      if (!/^[a-zA-Z0-9_.-]{1,100}$/.test(model)) throw failure('SERVER_CONFIG', 'DEEPSEEK_MODEL 格式无效。');
      const request = validateRequest(event && event.request);
      release = await dependencies.acquire(identity.OPENID, requestId, {
        perUser: boundedInt(env.DAILY_USER_LIMIT, 20, 10000), total: boundedInt(env.DAILY_TOTAL_LIMIT, 100, 100000)
      });
      // 为当前60秒函数超时留出返回与数据库释放锁的时间。
      const deadline = Date.now() + 50000;
      const answer = await generateRecommendation(request, (messages, settings = {}) => {
        const remaining = deadline - Date.now();
        if (remaining < 1000) throw failure('API_TIMEOUT','本次生成耗时过长，请稍后重试。');
        return (dependencies.callModel || callDeepSeek)(messages, {apiKey, model, maxTokens:settings.maxTokens || 8192,
          timeoutMs:Math.min(settings.phase === 'plan' ? 15000 : 40000, remaining)});
      });
      return {ok:true, result:answer.result, model, requestId};
    } catch (error) {
      const incomplete = /^参数尚未补齐/.test(error.message || '');
      const code = error.publicMessage ? error.code : incomplete ? 'INCOMPLETE_PARAMETERS' : 'SERVER_ERROR';
      // 不记录请求内容、密钥、官方响应正文或用户 openid。
      (dependencies.log || console.error)('toneRecommend', {requestId, code, httpStatus:error.httpStatus || null});
      return {ok:false, model, requestId, error:{code,
        message:error.publicMessage || (incomplete?String(error.message).replace(/sk-[A-Za-z0-9_-]+/g,'[已隐藏]').slice(0,360):'生成失败，请在云函数日志中按请求编号排查。'),
        httpStatus:error.httpStatus || null, providerRequestId:error.providerRequestId || ''}};
    } finally {
      if (release) { try { await release(); } catch (_) { /* 锁有过期时间，避免清理失败覆盖成功结果。 */ } }
    }
  };
}
module.exports = {createHandler, validateRequest, callDeepSeek, failure};
