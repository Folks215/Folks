const crypto = require('node:crypto');
const {failure} = require('./service');
const COLLECTION = 'tone_api_usage';
async function getData(doc) {
  try {
    const result = await doc.get();
    return (Array.isArray(result.data) ? result.data[0] : result.data) || {};
  } catch (error) {
    // 缺少集合/权限/网络故障不能当成“零用量”，否则计费限制失效。
    if (/document.*(not exist|not found)|文档不存在/i.test(error.errMsg || error.message || '')) return {};
    throw error;
  }
}
function createQuota(db) {
  return async function acquire(openid, requestId, limits) {
    const day = new Date(Date.now()+8*60*60*1000).toISOString().slice(0,10);
    const hash = crypto.createHash('sha256').update(openid).digest('hex').slice(0,32);
    const userId = 'user_'+day+'_'+hash;
    const totalId = 'total_'+day;
    try {
      await db.runTransaction(async transaction => {
        const users = transaction.collection(COLLECTION).doc(userId);
        const totals = transaction.collection(COLLECTION).doc(totalId);
        const user = await getData(users), total = await getData(totals);
        if ((user.busyUntil || 0) > Date.now()) throw failure('REQUEST_BUSY','上一个方案仍在生成，请稍后再试。');
        if ((user.count || 0) >= limits.perUser) throw failure('USER_DAILY_LIMIT','今天的生成次数已用完，请明天再试。');
        if ((total.count || 0) >= limits.total) throw failure('TOTAL_DAILY_LIMIT','小程序今天的生成额度已用完，请明天再试。');
        await users.set({data:{day, count:(user.count||0)+1, requestId, busyUntil:Date.now()+110000}});
        await totals.set({data:{day, count:(total.count||0)+1}});
      });
    } catch (error) {
      if (error.publicMessage) throw error;
      throw failure('USAGE_STORE_UNAVAILABLE', '请在同一云环境创建 tone_api_usage 数据库集合，并确认云函数可读写。');
    }
    return async () => {
      await db.runTransaction(async transaction => {
        const doc = transaction.collection(COLLECTION).doc(userId);
        const value = await getData(doc);
        if (value.requestId === requestId) await doc.update({data:{busyUntil:0}});
      });
    };
  };
}
module.exports = {createQuota};
