const cloud = require('wx-server-sdk');
const {createHandler} = require('./service');
const {createQuota} = require('./quota');
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
// 仅用于小程序 SDK 调用；不开放 HTTP 访问/定时器/跨应用调用。
exports.main = createHandler({getIdentity:()=>cloud.getWXContext(), acquire:createQuota(cloud.database())});
