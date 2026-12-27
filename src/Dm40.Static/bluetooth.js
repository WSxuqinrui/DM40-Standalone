'use strict';
class BrowserMeter {
  constructor(onState, onFrame, onControl) {
    this.onState = onState;
    this.onFrame = onFrame;
    this.onControl = onControl;
    this.current = null;
  }
  get unavailable() {
    if (!window.isSecureContext) return '当前地址不是安全上下文。蓝牙直连需要 HTTPS 或本机安全环境，CSV 回放不受影响。';
    if (!navigator.bluetooth?.requestDevice) return '当前浏览器不支持蓝牙直连。请使用电脑 Chrome / Edge 或安卓 Chrome，CSV 回放仍可使用。';
    return '';
  }
  get control() {
    return {pending:!!this.current?.request, message:this.current?.message || ''};
  }
  sendControl(command) {
    const c = this.current;
    if (!c?.ready || c.device.gatt.connected === false) throw Error('仪表未连接。');
    if (performance.now()-c.lastValid>=3000) throw Error('仪表读数已过期，请等待新读数。');
    if (command.startsWith('auto-') && !['VDC','VAC','ADC','AAC','RES','ADC+AC','VDC+AC','RES_ONLINE'].includes(c.kind)) throw Error('当前档位不支持手动量程。');
    if (c.request) throw Error('上一条控制命令尚未完成。');
    if (command === 'rel' && performance.now() < c.relUntil) throw Error('请勿连续切换 REL。');
    const request = DM40Protocol.controlCommand(command, c.kind);
    request.kind = c.kind;
    request.deadline = performance.now() + 3000;
    c.request = request;
    c.message = command.toUpperCase() + ' 等待仪表响应…';
    request.timer = setTimeout(() => {
      if (this.current !== c || c.request !== request) return;
      if (request.writing) return this.stop('控制写入超时，已断开，请核对仪表状态。');
      this.finishControl(c, command.toUpperCase() + (request.sent ? ' 回读超时，请核对仪表状态。' : ' 排队超时，未发送。'));
    }, 3000);
    c.read();
  }
  finishControl(c, message) {
    clearTimeout(c.request.timer);
    c.request = null;
    c.message = message;
    this.onControl();
  }
  stop(error = '') {
    const c = this.current;
    if (!c) return;
    this.current = null;
    clearInterval(c.watch);
    clearTimeout(c.timeout);
    clearTimeout(c.request?.timer);
    c.rx?.removeEventListener('characteristicvaluechanged', c.notify);
    c.device?.removeEventListener('gattserverdisconnected', c.lost);
    try { c.device?.gatt.disconnect(); } catch {}
    this.onState({state:'disconnected', error});
  }
  async start() {
    if (this.current) return;
    if (this.unavailable) return this.onState({state:'disconnected', error:this.unavailable});
    const c = this.current = {relUntil:0};
    const active = () => this.current === c;
    const fail = e => {
      if (!active()) return;
      if (c.request?.writing) return this.stop('控制写入失败，已断开，请核对仪表状态。');
      const msg = e.name === 'NotFoundError' && !c.device ? '未选择仪表，请检查仪表蓝牙是否开启。'
        : ['SecurityError','NotAllowedError'].includes(e.name) ? '蓝牙权限受限，请检查浏览器和系统权限。'
        : '蓝牙连接失败，请确认仪表未被其他客户端占用。' + e.message;
      this.stop(msg);
    };
    try {
      this.onState({state:'scanning'});
      const device = await navigator.bluetooth.requestDevice({
        filters:[{namePrefix:'DM40'}, {namePrefix:'dm40'}], optionalServices:[0xfff0]
      });
      if (!active()) return;
      c.device = device;
      c.lost = () => { if (active()) this.stop('蓝牙连接中断，已保留本次采集。'); };
      device.addEventListener('gattserverdisconnected', c.lost);
      c.timeout = setTimeout(() => { if (active()) this.stop('连接超时，请检查仪表及系统蓝牙。'); }, 15000);
      this.onState({state:'connecting',device:device.name});
      const server = await device.gatt.connect();
      if (!active()) {
        if (this.current?.device !== device) server.disconnect();
        return;
      }
      const svc = await server.getPrimaryService(0xfff0);
      if (!active()) return;
      c.rx = await svc.getCharacteristic(0xfff1);
      if (!active()) return;
      const tx = await svc.getCharacteristic(0xfff3);
      if (!active()) return;
      // A notification can arrive before the previous GATT write resolves.
      // Coalesce reads and serialize all writes, including the initial ID below.
      let busy = true, pending = false, lastRead = 0, lastValid = performance.now();
      const read = c.read = async () => {
        if (!active()) return;
        pending = true;
        if (busy) return;
        busy = true;
        try {
          while (active() && pending) {
            if (device.gatt.connected === false) return c.lost();
            const request = c.request;
            if (request && !request.sent) {
              // A read may still be in flight when the user confirms a command.
              // Check again here even if the browser has delayed our timeout.
              const now = performance.now();
              if (now >= request.deadline || now-c.lastValid >= 3000 || c.kind !== request.kind) {
                this.finishControl(c, '读数已过期或档位已变化，控制命令未发送。');
                continue;
              }
              // Leave a read queued for feedback. Never retry a control write.
              request.writing = true;
              await tx.writeValueWithoutResponse(request.frame);
              if (!active()) return;
              request.writing = false;
              request.sent = true;
              if (!request.matches) {
                c.relUntil = performance.now() + 3000;
                this.finishControl(c, 'REL 已发送，仪表不回报相对值状态，请查看表屏。');
              }
              continue;
            }
            pending = false;
            lastRead = performance.now();
            await tx.writeValueWithoutResponse(DM40Protocol.cmdRead);
          }
        } catch (e) { fail(e); }
        finally { busy = false; }
      };
      c.notify = event => {
        if (!active()) return;
        const v = event.target.value;
        const m = DM40Protocol.parse(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
        if (m.crcOk && m.isValid) {
          lastValid = performance.now();
          c.lastValid = lastValid;
          c.kind = m.kind;
          if (!c.ready) {
            c.ready = true;
            this.onState({state:'connected', device:device.name});
          }
        }
        this.onFrame(m);
        if (active() && m.crcOk && m.isValid && c.request?.sent && c.request.matches(m)) {
          this.finishControl(c, '已回读到目标状态。');
        }
        read();
      };
      c.rx.addEventListener('characteristicvaluechanged', c.notify);
      await c.rx.startNotifications();
      if (!active()) return;
      await tx.writeValueWithoutResponse(DM40Protocol.cmdId);
      if (!active()) return;
      clearTimeout(c.timeout);
      busy = false;
      lastValid = performance.now();
      c.watch = setInterval(() => {
        if (!active()) return;
        const now = performance.now();
        if (now - lastValid > 10000) this.stop('10 秒内没有有效测量帧，已断开。请检查仪表状态。');
        else if (now - lastRead >= 500) read();
      }, 500);
      read();
    } catch (e) { fail(e); }
  }
}
