const config = require('./config');

App({
  onLaunch() {
    if (wx.cloud) {
      wx.cloud.init({
        env: config.envId || undefined,
        traceUser: true
      });
    }
  },
  globalData: {
    request: null
  }
});
