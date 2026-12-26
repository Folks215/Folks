# Folks
My practice

## [TonePilot 吉他效果器音色助手](./TonePilot/)

想让前奏的每一次拨弦都听得清，又不想让回声盖住下一个和弦？TonePilot 根据歌曲、演奏段落和手头设备给出一套调音起点。在微信小程序里按实际顺序搭好设备，查看每个效果的用途与旋钮设置。符合条件的 GX-100 方案还可以导出音色包。

[项目与运行说明](./TonePilot/README.md)　[结题报告（公开版 Word）](./TonePilot/docs/TonePilot项目结题报告.docx)　[离线实验](./TonePilot/examples/README.md)　[36 项检查记录](./TonePilot/docs/离线验证.md)

| ① 按接线顺序排列设备 | ② 逐项查看开关和参数 | ③ 导出 GX-100 音色包 |
|:---:|:---:|:---:|
| <img src="./TonePilot/docs/screens/chain.png" height="330" alt="两块同型号踏板分别排序"> | <img src="./TonePilot/docs/screens/parameters.png" height="330" alt="推荐的效果链与参数"> | <img src="./TonePilot/docs/screens/export.png" height="330" alt="GX-100 音色包导出和刻度对齐提示"> |

图中是项目介绍视频的界面示例。前两幅展示实体踏板，第三幅展示另一套 GX-100 方案。

### 不接设备也能验证参数转换

下载仓库后，在仓库根目录使用 Node.js 运行以下命令。示例使用模拟模型回复，无需密钥或第三方依赖。

```sh
node TonePilot/examples/demo.cjs
```

默认示例把 120 BPM 换算为 375 ms 的附点八分音符延迟，将高切频率从 6000 Hz 对齐到 6.30 kHz，并从生成内容读回时间和反馈。实际听感、编辑器导入和硬件写入需要在对应设备上另行验证。
