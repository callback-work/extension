# Callback extension

Chrome extension for Callback (WXT + React).

## Установка из релиза

Расширения нет в Chrome Web Store, поэтому оно ставится как распакованное:

1. Скачайте архив последней версии:
   [callback-extension-chrome.zip](https://github.com/callback-work/extension/releases/latest/download/callback-extension-chrome.zip).
2. Распакуйте его в постоянную папку (например, `~/Callback/extension`). Не удаляйте и не переносите её
   после установки: Chrome загружает расширение прямо оттуда.
3. Откройте `chrome://extensions`.
4. Включите «Режим разработчика» (Developer mode) в правом верхнем углу.
5. Нажмите «Загрузить распакованное» (Load unpacked) и выберите распакованную папку — ту, где лежит
   `manifest.json`.

ID расширения всегда `mlfijjgaephgfdildbeldeglllmeblda` (ключ зашит в манифест), поэтому почтовый
помощник [callback-mail](https://github.com/callback-work/mail) его узнаёт.

**Обновление:** скачайте новый архив, распакуйте его поверх той же папки (заменив файлы) и нажмите
кнопку обновления ↻ на карточке Callback в `chrome://extensions`. Настройки и данные расширения
сохраняются: ID не меняется.

Файлы `.crx` вне Web Store Chrome на macOS и Windows не устанавливает, поэтому релиз — это zip.
Сборку любого коммита можно скачать и из артефакта `callback-extension-chrome` в запуске CI
(вкладка Actions, нужен вход в GitHub).

## Выпуск релиза

1. Убедитесь, что `main` зелёный в CI.
2. Поставьте тег с версией и отправьте его:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

3. Workflow `Release` возьмёт версию из тега (`v0.1.0` → `0.1.0` в `package.json` и манифесте),
   прогонит проверки, соберёт zip и опубликует GitHub Release с двумя файлами:
   `callback-extension-chrome.zip` (постоянное имя для ссылки `releases/latest/download/…`) и
   `callback-extension-chrome-0.1.0.zip`.

Версию в `package.json` руками менять не нужно. Релиз можно запустить и вручную: Actions → Release →
Run workflow, указав тег.

## Разработка

```sh
npm install
npm run dev      # Chrome с расширением в режиме разработки
npm run build    # .output/chrome-mv3
npm run zip      # .output/callback-extension-chrome.zip
npm run lint && npm run format:check && npm run compile && npm test
```
