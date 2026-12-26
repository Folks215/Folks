# 离线实验：把一组听感要求变成 GX-100 文件字段

[返回项目](../README.md)　[打开示例源码](./demo.cjs)　[查看完整检查记录](../docs/离线验证.md)

这段示例对应结题报告第三、四章。输入为一套固定的清音分解和弦方案，可改变速度、高切频率和反馈量。代码实际调用工程里的请求校验、模块规划解析、参数校验和导出逻辑。模型回复由程序预置，不向微信或 DeepSeek 发出请求。

## 运行

进入 `TonePilot` 目录。以下命令在 Node.js 24.24.0 运行过，可直接复制。

```sh
node examples/demo.cjs
node examples/demo.cjs 100 6300 35
```

| 输入 | 第一组 | 第二组 | 可观察的差异 |
|---|---:|---:|---|
| 速度（BPM） | 120 | 100 | 速度较慢时，附点八分音符的间隔更长 |
| 延迟时间（毫秒） | 375 | 450 | 从第二个效果槽位回读 |
| 高切（Hz） | 6000 | 6300 | 第一组提示对齐 6.30 kHz，第二组无需调整 |
| 反馈（设备刻度） | 20 | 35 | 文件内应分别读回 20 和 35 |

示例只根据 BPM 计算固定的毫秒数，不修改设备的全局速度。每分钟有 60000 毫秒，附点八分音符为四分之三拍，因此延迟时间取 45000 ÷ BPM 的最近整数。为了听出单一变量的影响，实际练习时可先固定高切和反馈，仅调整速度。

## 看懂结果

第一轮模拟回答保留压缩和延迟两个模块，第二轮给出共 12 个控制项。项目完成校验后，示例核对两个模块的顺序，生成 .tsl 内容，再从延迟槽位读回 TIME 和 FEEDBACK。默认运行不写文件。

```text
信号链  吉他 → COMPRESSOR → DELAY
示例速度 120 BPM，延迟按 45000 ÷ BPM 四舍五入为 375 ms。
文件回读  TIME = 375 ms，FEEDBACK = 20
音色包  2 个模块，12 个参数。
档位调整  2. DELAY HIGH CUT：6000Hz → 6.30kHz
```

### 试一次错误输入

```sh
node examples/demo.cjs 120 6000 101
```

反馈的上限是 100。脚本会解释原因并以非零状态退出，不生成文件。示例的输入范围为整数速度 40–250 BPM、高切 20–12500 Hz、整数反馈 0–100。

### 需要保留文件时

```sh
node examples/demo.cjs 120 6000 20 --save
```

该命令将样例保存到 `examples/output/`，同名文件存在时不会覆盖。这个目录已由 Git 忽略。查看或测试文件前请核对编辑器及固件版本，写入前备份原预设。尚未确认实际设备兼容性。

## 代码阅读顺序

1. [service.js](../miniprogram/cloudfunctions/toneRecommend/service.js) 检查输入和设备归属。
2. [tone-core.js](../miniprogram/cloudfunctions/toneRecommend/tone-core.js) 依次请求规划与参数，调用 [device-library.js](../miniprogram/cloudfunctions/toneRecommend/device-library.js) 核对资料。
3. [gx100-tsl.js](../miniprogram/utils/gx100-tsl.js) 按字段映射生成音色文件。
4. [demo.cjs](./demo.cjs) 执行示例专用的顺序和数值回读检查。该检查只覆盖本例，完整的已知限制见 [C08 与 D11](../docs/离线验证.md)。
