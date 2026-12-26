# TonePilot 吉他效果器音色助手

TonePilot 是一个微信小程序项目。输入歌曲、歌手、演奏段落与设备连接顺序，查看分设备的音色建议和参数表。符合当前条件的 BOSS GX-100 方案可以生成 .tsl 文件，在电脑端使用 BOSS TONE STUDIO 导入。

[阅读结题报告（公开版）](./docs/TonePilot项目结题报告.docx)　[查看离线测试明细](./docs/离线验证.md)　[查看测试脚本](./tests/tonepilot-check.cjs)

[离线示例与参数回读](./examples/README.md)　[界面预览](../README.md)

## 先看一个例子

假设要弹清音前奏，希望保留拨弦的第一下，同时让回声避开下一个低音。把设备选为 BOSS GX-100，段落选“前奏”，用途选“分解和弦”，把这句要求填进音色描述。程序会按设备资料规划效果、填写参数并检查当前模式所需的控制项。结果页可以查看效果顺序和开关、分模块参数、资料来源以及试听建议。

本项目不上传或分析原曲音频。模型给出的数值用于试听。手册范围、项目映射和真实听感应分别核对。

## 不使用云服务的本地验证

复测环境为 Node.js 24.24.0。进入包含本说明文件的 TonePilot 目录，执行以下两行。脚本只依赖 Node 内置模块和项目代码。

```sh
cd miniprogram
node ../tests/tonepilot-check.cjs
```

脚本用本地数据模拟模型回答、数据库和微信界面接口。输出 JSON 中的 tests 为 36。pass 表示结果符合该项脚本断言。其中 C08 和 D11 是当前限制的复现用例，即使断言成立，仍需修复这两个产品问题。修复后应同步更新断言。

## 在微信开发者工具中运行

1. 将 TonePilot 文件夹作为项目导入。确认根目录 project.config.json 的 miniprogramRoot 指向 miniprogram/，cloudfunctionRoot 指向 miniprogram/cloudfunctions/。
2. 使用自己的小程序 AppID 替换 project.config.json 的 touristappid。如使用内层项目配置，也要保持一致。在 miniprogram/config.js 填写自己的 envId，保留函数名 toneRecommend。
3. 在同一个云开发环境创建 tone_api_usage 集合，确保云函数可执行该集合的读写事务。用量记录由云函数管理。
4. 在 toneRecommend 的运行环境配置 WECHAT_APP_ID 和 DEEPSEEK_API_KEY。前者必须与实际小程序一致，后者仅保存在服务端。通过 DEEPSEEK_MODEL 选择账户实际可用的对话模型，服务代码中的默认值为 deepseek-flash。需支持所用请求格式。首次运行前先检查模型权限、余额和额度。
5. 部署 miniprogram/cloudfunctions/toneRecommend，使用云端安装依赖。依赖清单和锁文件随源码提供。入口使用 wx-server-sdk 读取小程序身份，仅从小程序端调用该函数。
6. 确认云函数可访问上游服务。按本版本前端提示，函数超时可配置为 120 秒。客户端等待 115 秒。模型调用另有合计 50 秒的预算。部署配置与程序内部计时需要分别核对。
7. 编译后先使用一台设备完成小规模测试。实际模型调用可能产生费用。DAILY_USER_LIMIT 和 DAILY_TOTAL_LIMIT 分别控制个人和总请求额度，默认每日 20 次和 100 次。请求受理后即计数，失败也可能占用次数。

## 关键文件

| 位置 | 用途 |
|---|---|
| miniprogram/pages/index | 设备选择、排序、真实音箱与演奏目标 |
| miniprogram/pages/result | 展示推荐、复制诊断、导出与文件交接 |
| miniprogram/utils/ai.js | 云函数调用与返回格式检查 |
| miniprogram/cloudfunctions/toneRecommend/service.js | 请求校验、模型接口与超时控制 |
| miniprogram/cloudfunctions/toneRecommend/quota.js | 按日计数与忙碌标记 |
| miniprogram/cloudfunctions/toneRecommend/tone-core.js | 构造提示、解析结果、有限校正 |
| miniprogram/cloudfunctions/toneRecommend/device-library.js | 设备档案匹配、模块和模式检查 |
| miniprogram/utils/gx100-tsl.js | 文件布局、刻度换算与导出预检 |
| miniprogram/data/gx100-tsl-schema.js | GX-100 文件字段映射 |

## 使用音色包

结果页会预先检查是否可导出。选择目标设备，查看档位调整后再生成并发送文件。电脑端进入 LIBRARIAN，选择 Import 和 FILE，核对导入结果后，再决定是否写入设备。备份原有音色并选择允许覆盖的存储位。外接单块的状态不随 GX-100 内部预设保存。

- [标准延迟参数说明](https://static.roland.com/manuals/gx-100_parameter_v200/en-US/9124532396000139.html)
- [导入电脑资料库](https://static.roland.com/manuals/gx-100_bts_pc_v200/en-US/116483595185741835.html)
- [将音色传入设备](https://static.roland.com/manuals/gx-100_bts_pc_v200/en-US/116475147185740811.html)

## 已知边界

- 目录中 72 个效果器条目有 35 个命中资料档案，33 个具有严格校验标记。型号选项与经过实测的硬件范围不同。
- 规划和最终结果之间的模块相对顺序需人工核对。直接调用导出函数前应先检查参数完整性。
- 文件导出面向 GX-100 2.x 的部分串联方案。当前离线验证未覆盖真实云端、实际微信传输、电脑编辑器导入和硬件写入。
- 公开副本移除了个人标识、原 AppID、云环境 ID、本机私有配置和依赖安装目录，更新了部署说明。使用自己的环境参数运行，切勿把密钥提交到仓库。
