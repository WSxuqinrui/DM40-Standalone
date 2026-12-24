(() => {
  'use strict';

  const VID = 0x1209, PID = 0xd040, SPP = 0x1101;
  const CHUNK = 8192, LIMIT = 1024 * 1024;
  const encoder = new TextEncoder(), decoder = new TextDecoder();

  function usbTransport(device) {
    let input, output, claimed, opened, tag = 0;
    async function start(check) {
      if (device.vendorId !== VID || device.productId !== PID) throw Error('不是 OpenDM40 USB 设备。');
      await device.open();
      opened = true;
      check();
      if (!device.configuration) await device.selectConfiguration(1);
      check();
      // Only claim an already active USBTMC alternate, never switch a storage interface.
      for (const iface of device.configuration.interfaces) {
        const alt = iface.alternate;
        if (alt.interfaceClass !== 0xfe || alt.interfaceSubclass !== 3) continue;
        const bulk = direction => alt.endpoints.find(e => e.type === 'bulk' && e.direction === direction);
        input = bulk('in');
        output = bulk('out');
        if (!input || !output) continue;
        await device.claimInterface(iface.interfaceNumber);
        claimed = iface.interfaceNumber;
        return;
      }
      throw Error('找不到 USBTMC 双向批量端点。');
    }

    async function send(bytes) {
      tag = tag % 255 + 1;
      const packet = new Uint8Array(12 + (bytes ? (bytes.length + 3) & ~3 : 0));
      packet.set([bytes ? 1 : 2, tag, tag ^ 255]);
      new DataView(packet.buffer).setUint32(4, bytes ? bytes.length : CHUNK, true);
      if (bytes) {
        packet[8] = 1;
        packet.set(bytes, 12);
      }
      const result = await device.transferOut(output.endpointNumber, packet);
      if (result.status !== 'ok' || result.bytesWritten !== packet.length) throw Error('USBTMC 写入不完整。');
    }

    async function read() {
      await send(null);
      // firmware/src/usbtmc.rs: consume the closing ZLP for full packets.
      const size = input.packetSize || 64;
      const frame = new Uint8Array(12 + CHUNK);
      let used = 0, end = 12, length, skippedZlp = false;
      while (used < end) {
        const request = Math.ceil((frame.length - used + 1) / size) * size;
        const {status, data} = await device.transferIn(input.endpointNumber, request);
        if (status !== 'ok' || !data || used + data.byteLength > frame.length) throw Error('USBTMC 读取失败。');
        if (!data.byteLength) {
          if (!used && !skippedZlp) {
            skippedZlp = true;
            continue;
          }
          throw Error('USBTMC 数据截断。');
        }
        frame.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), used);
        used += data.byteLength;
        if (used >= 12 && length === undefined) {
          length = new DataView(frame.buffer).getUint32(4, true);
          if (frame[0] !== 2 || frame[1] !== tag || frame[2] !== (tag ^ 255) ||
              !length || length > CHUNK) throw Error('USBTMC 响应头错误。');
          end = 12 + ((length + 3) & ~3);
        }
      }
      if (used !== end) throw Error('USBTMC 帧长度错误。');
      return {bytes:frame.subarray(12, 12 + length), eom:!!(frame[8] & 1)};
    }

    async function stop() {
      if (!opened) return;
      try {
        if (claimed !== undefined) await device.releaseInterface(claimed);
      } finally {
        await device.close();
      }
    }
    return {start, send, read, stop, name:device.productName || 'OpenDM40 USBTMC'};
  }

  function serialTransport(port) {
    let reader, writer, opened;
    async function start(check) {
      const id = port.getInfo().bluetoothServiceClassId;
      if (id !== SPP && id !== '00001101-0000-1000-8000-00805f9b34fb') throw Error('请选择经典蓝牙 SPP 串口。');
      await port.open({baudRate:115200});
      opened = true;
      check();
      reader = port.readable.getReader();
      writer = port.writable.getWriter();
    }
    async function read() {
      const {done, value} = await reader.read();
      if (done) throw Error('蓝牙串口已断开。');
      return {bytes:value};
    }
    async function stop() {
      if (!opened) return;
      await Promise.allSettled([reader?.cancel(), writer?.abort()]);
      reader?.releaseLock();
      writer?.releaseLock();
      await port.close();
    }
    return {start, send:bytes => writer.write(bytes), read, stop, name:'OpenDM40 蓝牙 SPP'};
  }

  async function response(io, binary, check) {
    let buffer = new Uint8Array(256), used = 0, offset = 0, end;
    for (;;) {
      check();
      const {bytes, eom} = await io.read();
      const next = used + bytes.length;
      if (next > LIMIT) throw Error('SCPI 响应过长。');
      if (next > buffer.length) {
        const bigger = new Uint8Array(Math.max(next, buffer.length * 2));
        bigger.set(buffer);
        buffer = bigger;
      }
      buffer.set(bytes, used);
      used = next;
      if (binary && used >= 2 && !offset) {
        const digits = buffer[1] - 48;
        if (buffer[0] !== 35 || digits < 1 || digits > 9) throw Error('SCPI 定长块头错误。');
        if (used >= digits + 2) {
          offset = digits + 2;
          let length = 0;
          for (let i = 2; i < offset; i++) {
            const digit = buffer[i] - 48;
            if (digit < 0 || digit > 9) throw Error('SCPI 块长度错误。');
            length = length * 10 + digit;
          }
          end = offset + length + 1;
          if (end > LIMIT) throw Error('SCPI 块过长。');
        }
      }
      if (!binary && end === undefined) {
        const lf = bytes.indexOf(10);
        if (lf >= 0) end = used - bytes.length + lf + 1;
      }
      if (used > end || (used === end && buffer[end - 1] !== 10)) throw Error('SCPI 结束符错误。');
      if (eom === true && used !== end) throw Error('USBTMC 提前结束。');
      if (used === end && eom !== false) {
        if (binary) return buffer.slice(offset, end - 1);
        return decoder.decode(buffer.subarray(0, end - 1)).replace(/\r$/, '');
      }
    }
  }

  async function open(kind, onLost) {
    if (kind !== 'usb' && kind !== 'serial') throw Error('未知 SCPI 连接方式。');
    const usb = kind === 'usb', api = globalThis.navigator?.[kind];
    if (!api) throw Error(usb ? '当前浏览器不支持 WebUSB。' : '当前浏览器不支持 Web Serial。');
    // Keep the chooser inside the original user gesture.
    const device = usb
      ? await api.requestDevice({filters:[{vendorId:VID, productId:PID, classCode:0xfe, subclassCode:3}]})
      : await api.requestPort({filters:[{bluetoothServiceClassId:SPP}]});
    const io = usb ? usbTransport(device) : serialTransport(device);
    let closing, interrupt, busy = false;
    const check = () => { if (closing) throw Error('连接已关闭。'); };
    function disconnected(event) {
      if ((event.device || event.port || event.target) === device) close(Error('仪表连接中断。'));
    }
    function close(error) {
      if (closing) return closing;
      api.removeEventListener('disconnect', disconnected);
      closing = Promise.resolve().then(io.stop).catch(() => {});
      interrupt?.(error || Error('连接已关闭。'));
      if (error) onLost?.(error);
      return closing;
    }

    async function run(line, mode) {
      check();
      if (busy) throw Error('上一条 SCPI 命令尚未完成。');
      if (typeof line !== 'string') throw TypeError('需要 SCPI 命令。');
      const command = line.replace(/\r?\n$/, '');
      const parts = command.split(';');
      if (command.length > 255 || /[^\x20-\x7e]/.test(command) ||
          parts.some(part => !part.trim() || part.length > 64) ||
          (mode === 'write' ? command.includes('?') : parts.length !== 1))
        throw Error('SCPI 格式错误：每条最多 64 字节，整行最多 255 字节，仅写入允许分号。');
      busy = true;
      let timer;
      const cancelled = new Promise((_, reject) => {
        interrupt = reject;
        timer = setTimeout(() => reject(Error('SCPI 通信超时。')), mode === 'block' ? 20000 : 6000);
      });
      async function exchange() {
        await io.send(encoder.encode(command + '\n'));
        if (mode !== 'write') return response(io, mode === 'block', check);
      }
      try {
        return await Promise.race([exchange(), cancelled]);
      } catch (error) {
        close(error);
        throw error;
      } finally {
        clearTimeout(timer);
        interrupt = null;
        busy = false;
      }
    }

    // The chooser has no deadline. A late OS open still belongs to this attempt.
    let timer;
    const starting = io.start(check);
    try {
      await Promise.race([starting, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('打开仪表超时。')), 12000);
      })]);
    } catch (error) {
      closing = starting.catch(() => {}).then(io.stop).catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
    api.addEventListener('disconnect', disconnected);
    return {
      name:io.name, write:line => run(line, 'write'), query:line => run(line, 'query'),
      block:line => run(line, 'block'), close:() => close()
    };
  }

  globalThis.Dm40Link = {open};
})();
