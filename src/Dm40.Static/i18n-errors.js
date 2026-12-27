'use strict';
DM40I18n.add({
  // Web Bluetooth and meter controls
  '当前地址不是安全上下文。蓝牙直连需要 HTTPS 或本机安全环境，CSV 回放不受影响。': [
    'This page is not in a secure context. Direct Bluetooth connections require HTTPS or a secure local context. CSV playback is still available.',
    'Эта страница открыта в небезопасном контексте. Для прямого подключения по Bluetooth требуется HTTPS или защищённая локальная среда. Воспроизведение CSV доступно.',
    'このページはセキュアコンテキストではありません。Bluetooth で直接接続するには HTTPS または安全なローカル環境が必要です。CSV は再生できます。',
    'Diese Seite wird in einem unsicheren Kontext ausgeführt. Eine direkte Bluetooth-Verbindung erfordert HTTPS oder eine sichere lokale Umgebung. Die CSV-Wiedergabe ist weiterhin möglich.'
  ],
  '当前浏览器不支持蓝牙直连。请使用电脑 Chrome / Edge 或安卓 Chrome，CSV 回放仍可使用。': [
    'This browser does not support direct Bluetooth connections. Use Chrome or Edge on a computer, or Chrome on Android. CSV playback is still available.',
    'Браузер не поддерживает прямое подключение по Bluetooth. Используйте Chrome или Edge на компьютере либо Chrome на Android. Воспроизведение CSV доступно.',
    'このブラウザーは Bluetooth の直接接続に対応していません。パソコンの Chrome または Edge、あるいは Android 版 Chrome をお使いください。CSV は再生できます。',
    'Dieser Browser unterstützt keine direkte Bluetooth-Verbindung. Verwenden Sie Chrome oder Edge auf dem Computer oder Chrome unter Android. Die CSV-Wiedergabe ist weiterhin möglich.'
  ],
  '仪表未连接。': ['The meter is not connected.', 'Прибор не подключён.', 'メーターが接続されていません。', 'Das Messgerät ist nicht verbunden.'],
  '仪表读数已过期，请等待新读数。': [
    'The meter reading is out of date. Wait for a new reading.',
    'Показание устарело. Дождитесь нового измерения.',
    '測定値が古くなっています。次の測定値をお待ちください。',
    'Der Messwert ist veraltet. Warten Sie auf einen neuen Messwert.'
  ],
  '当前档位不支持手动量程。': [
    'Manual ranging is unavailable in this mode.',
    'В этом режиме нельзя выбрать диапазон вручную.',
    '現在の測定モードでは手動でレンジを設定できません。',
    'In diesem Modus ist keine manuelle Messbereichswahl möglich.'
  ],
  '上一条控制命令尚未完成。': [
    'The previous control command is still pending.',
    'Предыдущая команда управления ещё не выполнена.',
    '前の制御コマンドの処理が完了していません。',
    'Der vorherige Steuerbefehl ist noch nicht abgeschlossen.'
  ],
  '请勿连续切换 REL。': [
    'Wait before toggling REL again.',
    'Подождите, прежде чем снова переключать REL.',
    'REL を続けて切り替えないでください。',
    'Warten Sie, bevor Sie REL erneut umschalten.'
  ],
  'Unsupported DM40 command: {0}': [
    'Unsupported DM40 command: {0}',
    'Неподдерживаемая команда DM40: {0}',
    '未対応の DM40 コマンドです（{0}）。',
    'Nicht unterstützter DM40-Befehl: {0}'
  ],
  '{0} 等待仪表响应…': [
    '{0} · Waiting for the meter to respond…',
    '{0} · Ожидание ответа прибора…',
    '{0} · メーターの応答を待っています…',
    '{0} · Warten auf Antwort des Messgeräts…'
  ],
  '控制写入超时，已断开，请核对仪表状态。': [
    'The control write timed out. The meter was disconnected. Check the meter display.',
    'Время записи команды истекло. Соединение разорвано. Проверьте состояние прибора на его дисплее.',
    '制御コマンドの書き込みがタイムアウトしたため、接続を切断しました。メーター本体で状態を確認してください。',
    'Zeitüberschreitung beim Schreiben des Steuerbefehls. Verbindung getrennt. Prüfen Sie den Status am Messgerät.'
  ],
  '{0} 回读超时，请核对仪表状态。': [
    '{0} · Readback timed out. Check the meter display.',
    '{0} · Время ожидания подтверждения истекло. Проверьте дисплей прибора.',
    '{0} · 状態の読み取りがタイムアウトしました。メーター本体で状態を確認してください。',
    '{0} · Zeitüberschreitung beim Rücklesen. Prüfen Sie die Anzeige am Messgerät.'
  ],
  '{0} 排队超时，未发送。': [
    '{0} · Timed out in the queue. Command not sent.',
    '{0} · Время ожидания в очереди истекло. Команда не отправлена.',
    '{0} · 送信待ちのままタイムアウトしました。コマンドは送信されていません。',
    '{0} · Zeitüberschreitung in der Warteschlange. Befehl nicht gesendet.'
  ],
  '控制写入失败，已断开，请核对仪表状态。': [
    'The control write failed. The meter was disconnected. Check the meter display.',
    'Не удалось записать команду. Соединение разорвано. Проверьте состояние прибора на его дисплее.',
    '制御コマンドの書き込みに失敗したため、接続を切断しました。メーター本体で状態を確認してください。',
    'Schreiben des Steuerbefehls fehlgeschlagen. Verbindung getrennt. Prüfen Sie den Status am Messgerät.'
  ],
  '未选择仪表，请检查仪表蓝牙是否开启。': [
    'No meter selected. Check that Bluetooth is enabled on the meter.',
    'Прибор не выбран. Убедитесь, что на нём включён Bluetooth.',
    'メーターが選択されていません。メーターの Bluetooth がオンになっているか確認してください。',
    'Kein Messgerät ausgewählt. Prüfen Sie, ob Bluetooth am Messgerät eingeschaltet ist.'
  ],
  '蓝牙权限受限，请检查浏览器和系统权限。': [
    'Bluetooth access is restricted. Check browser and system permissions.',
    'Доступ к Bluetooth ограничен. Проверьте разрешения браузера и системы.',
    'Bluetooth の使用が制限されています。ブラウザーとシステムの権限を確認してください。',
    'Bluetooth-Zugriff eingeschränkt. Prüfen Sie die Berechtigungen im Browser und im Betriebssystem.'
  ],
  '蓝牙连接失败，请确认仪表未被其他客户端占用。': [
    'Bluetooth connection failed. Check that no other client is using the meter.',
    'Не удалось подключиться по Bluetooth. Убедитесь, что прибор не занят другим клиентом.',
    'Bluetooth 接続に失敗しました。他のクライアントがメーターを使用していないか確認してください。',
    'Bluetooth-Verbindung fehlgeschlagen. Prüfen Sie, ob ein anderer Client das Messgerät verwendet.'
  ],
  '蓝牙连接失败，请确认仪表未被其他客户端占用。{0}': [
    'Bluetooth connection failed. Check that no other client is using the meter. {0}',
    'Не удалось подключиться по Bluetooth. Убедитесь, что прибор не занят другим клиентом. {0}',
    'Bluetooth 接続に失敗しました。他のクライアントがメーターを使用していないか確認してください。{0}',
    'Bluetooth-Verbindung fehlgeschlagen. Prüfen Sie, ob ein anderer Client das Messgerät verwendet. {0}'
  ],
  '蓝牙连接中断，已保留本次采集。': [
    'Bluetooth connection lost. The data collected so far is still available.',
    'Соединение Bluetooth прервано. Собранные данные по-прежнему доступны.',
    'Bluetooth 接続が切れました。今回の測定データは保持されています。',
    'Bluetooth-Verbindung unterbrochen. Die bisher erfassten Daten sind weiterhin verfügbar.'
  ],
  '连接超时，请检查仪表及系统蓝牙。': [
    'Connection timed out. Check Bluetooth on the meter and your device.',
    'Время подключения истекло. Проверьте Bluetooth на приборе и на своём устройстве.',
    '接続がタイムアウトしました。メーターと端末の Bluetooth 設定を確認してください。',
    'Zeitüberschreitung beim Verbinden. Prüfen Sie Bluetooth am Messgerät und auf Ihrem Gerät.'
  ],
  '读数已过期或档位已变化，控制命令未发送。': [
    'The reading is out of date or the mode has changed. Control command not sent.',
    'Показание устарело или режим измерения изменился. Команда управления не отправлена.',
    '測定値が古いか、測定モードが変わったため、制御コマンドを送信しませんでした。',
    'Messwert veraltet oder Messmodus geändert. Steuerbefehl nicht gesendet.'
  ],
  'REL 已发送，仪表不回报相对值状态，请查看表屏。': [
    'REL sent. The meter does not report REL status. Check the meter display.',
    'Команда REL отправлена. Прибор не сообщает состояние REL. Проверьте дисплей прибора.',
    'REL を送信しました。メーターは REL の状態を返さないため、本体の表示を確認してください。',
    'REL gesendet. Das Messgerät meldet den REL-Status nicht zurück. Prüfen Sie die Geräteanzeige.'
  ],
  '已回读到目标状态。': [
    'The meter confirmed the requested state.',
    'Прибор подтвердил запрошенное состояние.',
    'メーターからの応答で指定した状態を確認しました。',
    'Das Messgerät hat den angeforderten Zustand bestätigt.'
  ],
  '10 秒内没有有效测量帧，已断开。请检查仪表状态。': [
    'Disconnected after 10 seconds without a valid measurement frame. Check the meter.',
    'За 10 секунд не получено ни одного корректного кадра измерений. Соединение разорвано. Проверьте прибор.',
    '有効な測定フレームを 10 秒間受信できなかったため、接続を切断しました。メーターの状態を確認してください。',
    'Verbindung getrennt, da 10 Sekunden lang kein gültiger Messdatenrahmen einging. Prüfen Sie das Messgerät.'
  ],

  // CSV playback, capture and recording
  '表头不匹配，请选择 DM40 导出的 CSV。': [
    'The CSV header does not match. Select a CSV file exported by DM40.',
    'Заголовок CSV не соответствует формату. Выберите CSV-файл, экспортированный из DM40.',
    'ヘッダーが一致しません。DM40 からエクスポートした CSV を選択してください。',
    'Die CSV-Kopfzeile stimmt nicht überein. Wählen Sie eine aus DM40 exportierte CSV-Datei.'
  ],
  'CSV 第 {0} 行格式错误或时间倒序。': [
    'CSV line {0} has an invalid format or a timestamp earlier than the previous one.',
    'В строке {0} CSV-файла неверный формат или время указано раньше, чем в предыдущей строке.',
    'CSV の {0} 行目の形式が正しくないか、時刻が前の行よりも早くなっています。',
    'CSV-Zeile {0} hat ein ungültiges Format oder einen früheren Zeitstempel als die vorherige Zeile.'
  ],
  '最多可载入 100000 个样本。': [
    'You can load up to 100,000 samples.',
    'Можно загрузить не более 100 000 отсчётов.',
    '読み込めるサンプル数は最大 100,000 件です。',
    'Sie können bis zu 100.000 Messwerte laden.'
  ],
  '没有可回放的样本。': [
    'No samples available for playback.',
    'Нет отсчётов для воспроизведения.',
    '再生できるサンプルがありません。',
    'Keine Messwerte zur Wiedergabe vorhanden.'
  ],
  '没有有效数值可导出。': [
    'No valid readings to export.',
    'Нет действительных показаний для экспорта.',
    'エクスポートできる有効な測定値がありません。',
    'Keine gültigen Messwerte zum Exportieren vorhanden.'
  ],
  'CSV 仅包含有效数值，已跳过过载读数。': [
    'The CSV contains only valid readings. Overload readings were skipped.',
    'В CSV включены только действительные показания. Значения за пределами диапазона пропущены.',
    'CSV には有効な測定値のみを出力しました。オーバーレンジの測定値は除外しました。',
    'Die CSV-Datei enthält nur gültige Messwerte. Werte mit Bereichsüberschreitung wurden übersprungen.'
  ],
  '请先断开仪表。': [
    'Disconnect the meter first.',
    'Сначала отключите прибор.',
    '先にメーターの接続を切断してください。',
    'Trennen Sie zuerst die Verbindung zum Messgerät.'
  ],
  '当前采集尚未导出，确认替换本次采集数据？': [
    'You have not exported the current measurements. Replace them?',
    'Текущие данные измерений ещё не экспортированы. Заменить их?',
    '今回の測定データはまだエクスポートされていません。置き換えますか？',
    'Die aktuellen Messdaten wurden noch nicht exportiert. Möchten Sie sie ersetzen?'
  ],
  '已达到 100000 点上限，采集已停止，请导出 CSV。': [
    'Acquisition stopped at the 100,000-sample limit. Export the CSV file.',
    'Сбор данных остановлен по достижении предела в 100 000 отсчётов. Экспортируйте CSV-файл.',
    '上限の 100,000 点に達したため、データの取得を停止しました。CSV をエクスポートしてください。',
    'Die Erfassung wurde nach 100.000 Messwerten angehalten. Exportieren Sie die CSV-Datei.'
  ],
  '请先连接实时仪表。': [
    'Connect to a live meter first.',
    'Сначала подключите прибор для измерений в реальном времени.',
    '先に実機を接続してください。',
    'Verbinden Sie zuerst ein Messgerät für die Live-Messung.'
  ],
  '上次录制尚未下载，确认覆盖？': [
    'You have not downloaded the previous recording. Overwrite it?',
    'Предыдущая запись ещё не скачана. Перезаписать её?',
    '前回の記録はまだダウンロードされていません。上書きしますか？',
    'Die vorherige Aufzeichnung wurde noch nicht heruntergeladen. Überschreiben?'
  ]
});
