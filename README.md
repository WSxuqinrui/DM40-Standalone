# DM40 Standalone v1.2.2 · 原厂 BLE 与 OpenDM40 双协议纯网页版

默认使用原厂 BLE，可在 OpenDM40 页通过 WebUSB 或经典蓝牙 SPP 连接已运行第三方固件的仪表。整个程序是一个 HTML 文件，不需要安装 .NET、启动服务或联网加载图表库。

[下载单文件 HTML](https://github.com/WSxuqinrui/DM40-Standalone/releases/latest/download/DM40-Direct.html) · [查看版本](https://github.com/WSxuqinrui/DM40-Standalone/releases) · [手机界面](docs/mobile.png) · [Windows 局域网版](https://github.com/WSxuqinrui/DM40-Web)

![DM40 纯网页版示例回放](docs/desktop.png)

## 快速使用（原厂 BLE）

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

## 语言与主题

点击右上角的语言与调色板图标，在设置面板中切换界面语言和主题。默认使用简体中文和深色。设置立即生效，无需刷新或断开仪表。

- **语言**　简体中文、English、Русский、日本語、Deutsch。
- **主题**　深色、浅色、深海蓝、高对比度。选择“跟随系统”后，页面根据系统外观自动切换深浅色。
- **本地偏好**　设置保存在当前浏览器中。禁用本地存储时，选择仅在当前页面有效。单文件内置全部语言和主题，不需要联网下载。
- **数据格式**　切换语言保留原始报文、SCPI 命令与应答，以及 CSV 表头、数值和单位格式。设备、浏览器或操作系统返回的原始错误可能保留原语言。

![语言与主题设置](docs/appearance.png)

## 原厂协议与示波分析

1. **仪表控制**：连接并收到有效测量帧后，可选择直流/交流电压、直流/交流电流、电阻、电容、二极管、通断、频率、温度共十档。选中后点击“切档”，确认设备与目标档位再发送。回放状态不可操作。
2. **切档前安全检查**：必须先将表笔与被测回路断开，确认接线、插孔与目标档位匹配，尤其是电流档。不要在无人值守、带电或不确定现场接线时远程切档。控制结果以仪表屏幕为准。
3. **HOLD、AUTO、REL**：前两项显示仪表报告的状态。没有手动量程的档位不能切换 AUTO。REL 是单次切换命令，当前协议未识别出可靠的 REL 状态位，写入成功不等于已确认开启。遇到超时先查看表屏，不要反复点击。
4. **示波分析**：在仪表上停止采样，保存示波 CSV 并传到运行浏览器的设备。进入“示波分析 → 示波 CSV”。这是离线分析，文件仅在当前浏览器处理，不会覆盖万用表记录。图中初始信号为合成波形。
5. **格式与单位**：单文件最大 32 MiB，最多 50 万点。支持常见的时间与电压两列，如 `Time(us),CH1(mV)`。识别错误时在“列与单位”指定列号、时间和电压单位。如果只有点序号，时间列选“按间隔”，填写实际采样间隔（μs）。时间必须严格递增。不同固件的表头格式仍需实机样本核对。
6. **测量和频谱**：移动 A/B 游标查看时间差、电压差及时间差倒数。频率用上升过均值点估计；有效值包含直流。FFT 要求等间隔，取开头不超过 65536 的最大 2 的整数次幂点数，去直流并加 Hann 窗，显示单边峰值谱。频谱用于辅助分析，不是校准结果。

![示波 CSV 分析，图中为合成信号](docs/scope.png)

> 原厂 BLE 无需更换固件。本软件在原厂模式下只提供示波 CSV 离线分析，不能通过 BLE 读取示波屏幕或控制信号发生器。

## OpenDM40 扩展协议

[OpenDM40 项目](https://github.com/opendm40/opendm40) · [SCPI 指令参考](https://github.com/opendm40/opendm40/blob/v0.4.1/docs/manual/scpi-reference.md) · [连接说明](https://github.com/opendm40/opendm40/blob/main/docs/manual/README.md)

**独立社区项目声明：** DM40 Standalone 不是正点原子或 OpenDM40 官方产品，也未获双方认证或背书。OpenDM40 是第三方替代固件。本项目按照公开指令独立实现部分 SCPI 功能，不分发、安装或刷写固件，不包含仪表校准数据。名称和标识归各自权利人所有。

### 如何连接

适用于已经运行 OpenDM40 的 DM40A/B/C。建议使用桌面 Chrome 最新稳定版。先断开原厂 BLE 并退出其他占用设备的应用，打开 **OpenDM40 → 选择连接方式 → 选择设备**，在浏览器弹窗核对设备并授权。两种协议不能在同一页面同时连接。

| 连接方式 | 前提和限制 |
| --- | --- |
| USB · USBTMC | [WebUSB](https://developer.chrome.com/docs/capabilities/usb) 可用，USB 标识为 `1209:D040`。浏览器需要能独占 USBTMC 接口。Windows 可能需要 WinUSB，已有 VISA 驱动时浏览器未必能访问。软件不修改驱动，不占用存储接口。 |
| 蓝牙 · SPP 串口 | 先在操作系统中配对经典蓝牙，再使用支持 [Web Serial RFCOMM](https://developer.chrome.com/blog/serial-over-bluetooth) 的桌面浏览器（如 Chrome 117+）。只接受能报告 SPP 服务标识的端口，不使用原厂 BLE。 |

若选项缺失，请检查浏览器接口和安全上下文。单文件可离线打开；受浏览器限制时可用可信 HTTPS 或 localhost。手机能显示页面不代表能直连 USB 或 SPP。已有 VISA 环境、需要手机查看电脑端数据或浏览器无法访问接口时，建议使用 [DM40 Web](https://github.com/WSxuqinrui/DM40-Web)。

连接只发送 `*IDN?`，不会自动探测所有设备。身份不符时拒绝后续操作；启用 34401A 仿真时请先恢复标准身份。切页不会自动断开连接。

### 数据和输出

- **读表与功率**：使用仪表当前档位，可定时读表。功率数据请先在仪表上选择功率档。
- **示波波形**：先在仪表上进入示波模式，单次读取或自动刷新 CH1 的 400 个屏幕点，支持 BYTE/WORD 和 CSV 导出。会设置 `WAV:POIN SCR`。这是屏幕快照，不是全深度连续采集。波形 CSV 可导入“示波分析”。
- **轮询**：定时读表与自动取波形二选一；切换页面、隐藏标签或读取失败会停止。时间戳是浏览器接收时间。
- **信号发生器**：先读取参数、确认输出已关闭，再设置和应用。正弦、三角、斜坡最高 50 kHz，方波最高 10 MHz；超过 50 kHz 的方波按固定逻辑电平处理。开启输出前检查负载和接线，按回读值确认。**断线、离开网页或关闭浏览器不会保证关断输出**，请在仪表上核实实际状态。
- **SCPI**：仅接受白名单内的单条只读查询，如 `*IDN?`、`CONF?`、`FETC?`、`OUTP?`。不接受任意写命令、调试或固件操作。

![浏览器直连，模拟 SPP 仪表](docs/opendm-1440.png)

[窄屏布局预览，模拟数据](docs/opendm-390.png)

## 测量与数据

- 根据仪表上报的协议帧识别直流/交流电压、电流、电阻、在线电阻、电容、通断、二极管、频率和温度。当前档位以仪表实际回读为准。
- 波形和最大值、最小值、平均值、峰峰值按当前档位和单位统计。换档或换单位后重新统计，并清空旧阈值。过载显示 `OL`，不计入有效数值。
- 在“阈值报警”填写上限或下限后开启开关，可选声音提醒。后台标签页、休眠和断线可能影响报警，不能代替硬件保护。
- “原始报文”可查看和搜索最近 250 帧 HEX 数据。波形最多保留 6000 点，表格显示最近 100 条。
- CSV 为 UTF-8，按时间升序。表头为 `Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm`。时间格式 `yyyy-MM-dd HH:mm:ss.fff`。Value 为归一化数值，例如 1.2 kΩ 存为 `1200,kΩ`，回放时显示 1.2 kΩ。微安、微法的前缀支持 `u`、`µ` 和 `μ`。见[示例文件](replay-test.csv)。
- 拖动回放进度后，统计只计算当前位置所在档位和单位的连续样本，导出仍包含整个文件以及原有的辅助数值和报警字段。

## 源码与验证

构建使用 Node.js 20+，不用安装前端依赖。在仓库根目录执行：

```sh
node src/Dm40.Static/build.cjs
node --test tests/wire.test.cjs tests/session.test.cjs tests/dm40-scope.test.cjs tests/i18n.test.cjs tests/scpi.test.cjs tests/scpi-link.test.cjs
```

输出为根目录的 `DM40-Direct.html`。可选的浏览器测试需要 Playwright 和 Chromium：

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/dm40-static-browser.cjs
node tests/opendm-browser.cjs
```

| 路径 | 用途 |
| --- | --- |
| [src/Dm40.Static](src/Dm40.Static) | 单页模板、打包脚本、界面、会话和 CSV 处理 |
| [bluetooth.js](src/Dm40.Static/bluetooth.js) | BLE 服务 FFF0，通知 FFF1，写入 FFF3 |
| [scpi-link.js](src/Dm40.Static/scpi-link.js) | WebUSB USBTMC 与 Web Serial SPP 传输、分包、超时和资源释放 |
| [scpi.js](src/Dm40.Static/scpi.js) | 设备身份、测量、波形、发生器及查询白名单 |
| [opendm.js](src/Dm40.Static/opendm.js) | 浏览器端连接会话、波形绘制、导出和输出确认 |
| [protocol.js](src/Dm40.Static/protocol.js) | 帧校验、模式、量程、单位换算 |
| [src/Dm40.Web/wwwroot](src/Dm40.Web/wwwroot) | 本地样式、Lucide 图标及 ECharts，不依赖另一个仓库 |
| [tests](tests) | 协议测试及离线浏览器模拟测试 |

离线验证覆盖回放、模拟蓝牙、切档、异常帧、录制和 CSV 往返。扩展协议按模拟设备和合成响应测试。未用真实 DM40 核验 BLE、USB、SPP、测量精度、信号输出及实体手机兼容性。

## 实现与组件

本仓库独立构建，不需要下载其他 DM40 工程。开发兼容性工作时曾参考 [DM40Meter-Studio](https://github.com/cqrg/DM40Meter-Studio) 所展示的设备交互和协议行为。本公开版按帧字段及控制码另写解析器，使用合成样例，不包含该项目的桌面程序、协议源码或原始测量记录。

图表使用 [ECharts 5.6.0](https://github.com/apache/echarts)，图标使用 [Lucide 0.468.0](https://github.com/lucide-icons/lucide)。见 [第三方许可与声明](third-party/)。
