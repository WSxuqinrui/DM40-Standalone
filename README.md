# DM40 Standalone · 蓝牙万用表纯网页版

用浏览器直接连接 DM40，查看实时读数、波形和原始报文。整个程序是一个 HTML 文件，不需要安装 .NET、启动服务或联网加载图表库。

[下载单文件 HTML](https://github.com/WSxuqinrui/DM40-Standalone/releases/latest/download/DM40-Direct.html) · [查看版本](https://github.com/WSxuqinrui/DM40-Standalone/releases) · [手机界面](docs/mobile.png) · [Windows 局域网版](https://github.com/WSxuqinrui/DM40-Web)

![DM40 纯网页版示例回放](docs/desktop.png)

## 快速使用

1. 下载 [DM40-Direct.html](DM40-Direct.html) 到本机，用 Chrome 或 Edge 打开。GitHub 的源码预览页不能直接运行程序。
2. 首次打开显示 **示例回放**，并非仪表读数。点击播放可查看波形，也可打开自己的 DM40 CSV。
3. 打开仪表蓝牙，断开其他占用仪表的客户端。点击右上角“连接仪表”，在浏览器中选择 DM40。收到有效帧后显示 **实时采集**。
4. 点击“录制”开始记录，停止录制时浏览器下载 CSV。“导出 CSV”导出本次完整会话中的有效数值。单次采集达到 10 万点后自动停止。**刷新或关闭前请导出数据**，页面不提供后台存储。

## 运行环境

| 环境 | 使用方式 |
| --- | --- |
| Windows + Chrome / Edge | 首选桌面直连。需要系统蓝牙、浏览器授权和安全上下文。 |
| Android + Chrome | 推荐通过 HTTPS 打开该 HTML，再授权蓝牙访问。 |
| iPhone Safari 或无法使用 Web Bluetooth 的浏览器 | 可尝试 CSV 回放。需要实时查看时，使用 [DM40-Web](https://github.com/WSxuqinrui/DM40-Web) 由 Windows 电脑连接仪表。 |

局域网普通 HTTP 地址通常不能调用 Web Bluetooth。遇到无法选择设备时，检查浏览器支持、权限、仪表名称和占用情况。详情见 [Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth)。连续 10 秒没有有效测量帧时会断开，已采集数据仍可导出。回放文件最大 16 MiB、10 万行。

## 原厂协议与示波分析

1. **仪表控制**：连接并收到有效测量帧后，可选择直流/交流电压、直流/交流电流、电阻、电容、二极管、通断、频率、温度共十档。选中后点击“切档”，确认设备与目标档位再发送。回放状态不可操作。
2. **切档前安全检查**：必须先将表笔与被测回路断开，确认接线、插孔与目标档位匹配，尤其是电流档。不要在无人值守、带电或不确定现场接线时远程切档。控制结果以仪表屏幕为准。
3. **HOLD、AUTO、REL**：前两项显示仪表报告的状态。没有手动量程的档位不能切换 AUTO。REL 是单次切换命令，当前协议未识别出可靠的 REL 状态位，写入成功不等于已确认开启。遇到超时先查看表屏，不要反复点击。
4. **示波分析**：在仪表上停止采样，保存示波 CSV 并传到运行浏览器的设备。进入“示波分析 → 示波 CSV”。这是离线分析，文件仅在当前浏览器处理，不会覆盖万用表记录。图中初始信号为合成波形。
5. **格式与单位**：单文件最大 32 MiB，最多 50 万点。支持常见的时间与电压两列，如 `Time(us),CH1(mV)`。识别错误时在“列与单位”指定列号、时间和电压单位。如果只有点序号，时间列选“按间隔”，填写实际采样间隔（μs）。时间必须严格递增。不同固件的表头格式仍需实机样本核对。
6. **测量和频谱**：移动 A/B 游标查看时间差、电压差及时间差倒数。频率用上升过均值点估计；有效值包含直流。FFT 要求等间隔，取开头不超过 65536 的最大 2 的整数次幂点数，去直流并加 Hann 窗，显示单边峰值谱。频谱用于辅助分析，不是校准结果。

![示波 CSV 分析，图中为合成信号](docs/scope.png)

> 适配原厂固件的社区项目，非正点原子官方软件。未实现示波器实时波形回传或信号发生器远程设置，无需刷第三方固件。

## 测量与数据

- 根据仪表上报的协议帧识别直流/交流电压、电流、电阻、在线电阻、电容、通断、二极管、频率和温度。当前档位以仪表实际回读为准。
- 波形和最大值、最小值、平均值、峰峰值按当前档位和单位统计。换档或换单位后重新统计，并清空旧阈值。过载显示 `OL`，不计入有效数值。
- 在“阈值报警”填写上限或下限后开启开关，可选声音提醒。后台标签页、休眠和断线可能影响报警，不能代替硬件保护。
- “原始报文”可查看和搜索最近 250 帧 HEX 数据。波形最多保留 6000 点，表格显示最近 100 条。
- CSV 为 UTF-8，按时间升序。表头为 `Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm`。时间格式 `yyyy-MM-dd HH:mm:ss.fff`。Value 为归一化数值，例如 1.2 kΩ 存为 `1200,kΩ`，不要再将数值除以 1000。见[示例文件](replay-test.csv)。

## 源码与验证

构建使用 Node.js 20+，不用安装前端依赖。在仓库根目录执行：

```sh
node src/Dm40.Static/build.cjs
node --test tests/wire.test.cjs tests/dm40-scope.test.cjs
```

输出为根目录的 `DM40-Direct.html`。可选的浏览器测试需要 Playwright 和 Chromium：

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/dm40-static-browser.cjs
```

| 路径 | 用途 |
| --- | --- |
| [src/Dm40.Static](src/Dm40.Static) | 单页模板、打包脚本、界面、会话和 CSV 处理 |
| [bluetooth.js](src/Dm40.Static/bluetooth.js) | BLE 服务 FFF0，通知 FFF1，写入 FFF3 |
| [protocol.js](src/Dm40.Static/protocol.js) | 帧校验、模式、量程、单位换算 |
| [src/Dm40.Web/wwwroot](src/Dm40.Web/wwwroot) | 本地样式、Lucide 图标及 ECharts，不依赖另一个仓库 |
| [tests](tests) | 协议测试及离线浏览器模拟测试 |

离线验证覆盖回放、模拟蓝牙、切档、异常帧、录制和 CSV 往返。尚未完成真实 DM40 蓝牙连接与实体手机验证。

## 实现与组件

本仓库独立构建，不需要下载其他 DM40 工程。开发兼容性工作时曾参考 [DM40Meter-Studio](https://github.com/cqrg/DM40Meter-Studio) 所展示的设备交互和协议行为。本公开版按帧字段及控制码另写解析器，使用合成样例，不包含该项目的桌面程序、协议源码或原始测量记录。

图表使用 [ECharts 5.6.0](https://github.com/apache/echarts)，图标使用 [Lucide 0.468.0](https://github.com/lucide-icons/lucide)。见 [第三方许可与声明](third-party/)。
