import type { Source } from './types';

const SOURCE_RU: Record<Source, string> = {
  hh: 'hh.ru',
  habr: 'Хабр Карьера',
  superjob: 'SuperJob',
  linkedin: 'LinkedIn',
  indeed: 'Indeed',
  telegram: 'Telegram',
  site: 'Сайт компании',
};

const ru = {
  help: 'Помощь',
  reading: 'Читаем страницу',
  unreachable: 'Здесь расширение не работает',
  unreachableText: 'Браузер не даёт расширениям читать служебные страницы и магазин расширений.',
  noVacancy: 'Здесь нет вакансии',
  noVacancyText:
    'Откройте страницу вакансии на hh, Хабр Карьере, SuperJob, LinkedIn, Indeed, пост канала в Telegram или вакансию на сайте компании. Или выделите текст вакансии на этой странице и откройте расширение снова.',
  listHint: 'Это список. Откройте одну вакансию или выделите её текст.',
  telegramHint:
    'Откройте пост с вакансией или выделите его текст: в веб-версии Telegram расширение видит только выделенное.',
  parseSelection: 'Разобрать выделенное',
  selectionFound: 'На странице выделен текст. Если это вакансия, Callback разберёт его.',
  outOf: 'из 100',
  quick: 'по словам, без модели',
  matched: 'Совпадают: {{list}}',
  missing: 'Не нашли в резюме: {{list}}',
  noReqs: 'Требования не нашли по заголовкам. Оценку даст модель в Callback.',
  notLinked:
    'Откройте Callback в этом браузере: расширение возьмёт оттуда основное резюме и покажет оценку.',
  noResume: 'В Callback нет резюме, оценивать не по чему.',
  send: 'Отправить в Callback',
  open: 'Открыть',
  openCallback: 'Открыть Callback',
  openAnalysis: 'Открыть разбор',
  already: 'Эта вакансия уже в Callback, оценка {{score}}.',
  alreadyQuick: 'Эта вакансия уже в Callback, оценка ≈{{score}}.',
  respond: 'Отклик на вакансию из Callback',
  resumeTitle: 'Резюме на этой странице',
  resumeText:
    'Callback откроет его в «Добавить резюме»: вы проверите текст, и модель разберёт его по разделам.',
  resumeOwn: 'Загружайте только своё резюме.',
  resumeSend: 'Загрузить в Callback',
  resumeEmpty:
    'Текст резюме на этой странице не нашёлся. Дождитесь, пока страница загрузится, и откройте расширение снова.',
  responses: 'Откликов на странице: {{count}}',
  responsesChange: 'Изменится в Callback:',
  responsesMore: 'и ещё {{count}}',
  responsesSync: 'Обновить в Callback',
  responsesSame: 'В Callback всё как здесь.',
  responsesUnknown: 'Нет в Callback: {{count}}. Их можно добавить в трекер откликов.',
  responsesAdd: 'Добавить в трекер',
  responsesNone:
    'Статусов откликов на этой странице не нашлось. Если отклики есть, прокрутите список и откройте расширение снова.',
  statusSending: 'Передаём в Callback…',
  statusQueued: 'Callback не открыт. Статусы обновятся, когда вы его откроете.',
  statusDone: 'Готово. Обновлено: {{changed}}, добавлено: {{added}}.',
  boardStatus: {
    sent: 'отклик отправлен',
    viewed: 'просмотрен',
    invited: 'приглашение',
    rejected: 'отказ',
  },
  letter: 'Сопроводительное письмо',
  letterHint:
    'Откройте форму отклика и нажмите: письмо встанет в поле. Отправляете отклик вы сами.',
  letterPut: 'Вставить письмо',
  letterFilled: 'Письмо в поле. Проверьте его и отправьте отклик.',
  letterCopied:
    'Поле для письма не нашлось, письмо скопировано. Вставьте его сами или щёлкните по полю и нажмите ещё раз.',
  letterNotEmpty: 'В поле уже есть текст.',
  letterReplace: 'Заменить',
  letterFailed: 'Не получилось вставить письмо на этой странице.',
  letterNone: 'Письма к этой вакансии пока нет: Callback пишет его, когда готовит отклик.',
  letterPrepare: 'Подготовить',
  sending: 'Передаём в Callback',
  sent: 'Вакансия в Callback. Модель разберёт её, когда откроете вакансию.',
  existed: 'Эта вакансия уже была в Callback.',
  queued: 'Вакансию сохранили. Откройте Callback, чтобы она туда попала.',
  demo: 'Callback открыт в примере. Вакансия придёт, когда вернётесь к своим данным.',
  invalid: 'Callback не принял вакансию: в тексте не нашлось вакансии.',
  bySelection: 'Из выделенного текста',
  marksTitle: 'Оценки в списках вакансий',
  marksText:
    'У каждой вакансии в поиске hh, Хабр Карьеры, SuperJob и в Telegram. В LinkedIn и Indeed — у открытых.',
  marksAsk: 'Chrome спросит доступ к этим сайтам.',
  marksDenied: 'Без доступа к сайтам оценки в списках не показать.',
  markWait: 'читаем…',
  markNoReqs: 'без требований',
  markSaved: 'в Callback',
  markPaused: 'пауза',
  markPausedText:
    '{{site}} попросил проверку или ограничил запросы, поэтому расширение больше не читает вакансии на этой странице. Если на сайте есть проверка, пройдите её сами и обновите страницу.',
  markQuick:
    'Оценка по словам, без модели. Точную даст модель в Callback, когда сохраните вакансию.',
  markSavedQuick:
    'Вакансия уже в Callback. Оценка по словам, модель уточнит её, когда откроете вакансию.',
  markSavedModel: 'Вакансия уже в Callback, это оценка модели.',
  markOpen: 'Открыть в Callback',
  markSavedNow: 'Сохранено. Вакансия появится в Callback, когда он будет открыт.',
  markSaveFailed:
    'Не получилось прочитать вакансию. Откройте её и сохраните через значок расширения.',
  source: SOURCE_RU,
  format: { office: 'офис', hybrid: 'гибрид', remote: 'удалённо' },
};

const en: typeof ru = {
  help: 'Help',
  reading: 'Reading the page',
  unreachable: 'The extension doesn’t work here',
  unreachableText: 'The browser doesn’t let extensions read its own pages and the extension store.',
  noVacancy: 'No job here',
  noVacancyText:
    'Open a job page on hh, Habr Career, SuperJob, LinkedIn, Indeed, a Telegram channel post or a job on a company site. Or select the job text on this page and open the extension again.',
  listHint: 'This is a list. Open one job or select its text.',
  telegramHint:
    'Open the post with the job or select its text: in Telegram Web the extension sees only the selection.',
  parseSelection: 'Analyse selection',
  selectionFound: 'Text is selected on this page. If it’s a job, Callback will analyse it.',
  outOf: 'of 100',
  quick: 'by words, no model',
  matched: 'Matches: {{list}}',
  missing: 'Not found in your resume: {{list}}',
  noReqs: 'No requirements found under headings. Callback’s model will score it.',
  notLinked:
    'Open Callback in this browser: the extension takes the main resume from there and shows a score.',
  noResume: 'There’s no resume in Callback to score against.',
  send: 'Send to Callback',
  open: 'Open',
  openCallback: 'Open Callback',
  openAnalysis: 'Open analysis',
  already: 'This job is already in Callback, score {{score}}.',
  alreadyQuick: 'This job is already in Callback, score ≈{{score}}.',
  respond: 'Applying to a job from Callback',
  resumeTitle: 'Resume on this page',
  resumeText:
    'Callback opens it in «Add resume»: you check the text, and the model sorts it into sections.',
  resumeOwn: 'Load only your own resume.',
  resumeSend: 'Load into Callback',
  resumeEmpty:
    'No resume text found on this page. Wait for it to load and open the extension again.',
  responses: 'Applications on this page: {{count}}',
  responsesChange: 'Will change in Callback:',
  responsesMore: 'and {{count}} more',
  responsesSync: 'Update in Callback',
  responsesSame: 'Callback has them all as they are here.',
  responsesUnknown: 'Not in Callback: {{count}}. They can be added to the tracker.',
  responsesAdd: 'Add to tracker',
  responsesNone:
    'No application statuses found on this page. If there are applications, scroll the list and open the extension again.',
  statusSending: 'Passing them to Callback…',
  statusQueued: 'Callback isn’t open. The statuses update when you open it.',
  statusDone: 'Done. Updated: {{changed}}, added: {{added}}.',
  boardStatus: { sent: 'applied', viewed: 'viewed', invited: 'invitation', rejected: 'rejection' },
  letter: 'Cover letter',
  letterHint:
    'Open the application form and click: the letter goes into its field. You send the application yourself.',
  letterPut: 'Insert letter',
  letterFilled: 'The letter is in the field. Check it and send the application.',
  letterCopied:
    'No field for a letter found, so it’s copied. Paste it yourself, or click into the field and try again.',
  letterNotEmpty: 'The field has text in it already.',
  letterReplace: 'Replace',
  letterFailed: 'Couldn’t insert the letter on this page.',
  letterNone: 'No letter for this job yet: Callback writes one when it prepares the application.',
  letterPrepare: 'Prepare',
  sending: 'Sending to Callback',
  sent: 'The job is in Callback. The model reads it when you open it.',
  existed: 'This job was already in Callback.',
  queued: 'The job is saved. Open Callback to get it there.',
  demo: 'Callback is open in the example. The job arrives when you’re back to your own data.',
  invalid: 'Callback didn’t take the job: no job was found in the text.',
  bySelection: 'From the selected text',
  marksTitle: 'Scores in job lists',
  marksText:
    'On every job in hh, Habr Career, SuperJob search and in Telegram. On LinkedIn and Indeed, on the ones you open.',
  marksAsk: 'Chrome will ask for access to these sites.',
  marksDenied: 'Without access to the sites there are no scores in lists.',
  markWait: 'reading…',
  markNoReqs: 'no requirements',
  markSaved: 'in Callback',
  markPaused: 'paused',
  markPausedText:
    '{{site}} asked for a check or limited requests, so the extension stopped reading jobs on this page. If the site shows a check, pass it yourself and reload the page.',
  markQuick:
    'Score by words, no model. Callback’s model gives the exact one once you save the job.',
  markSavedQuick:
    'The job is in Callback already. Score by words, the model refines it when you open the job.',
  markSavedModel: 'The job is in Callback already, this is the model’s score.',
  markOpen: 'Open in Callback',
  markSavedNow: 'Saved. The job reaches Callback when it’s open.',
  markSaveFailed: 'Couldn’t read the job. Open it and save it with the extension icon.',
  source: {
    hh: 'hh.ru',
    habr: 'Habr Career',
    superjob: 'SuperJob',
    linkedin: 'LinkedIn',
    indeed: 'Indeed',
    telegram: 'Telegram',
    site: 'Company site',
  },
  format: { office: 'office', hybrid: 'hybrid', remote: 'remote' },
};

export const lang = navigator.language.toLowerCase().startsWith('ru') ? 'ru' : 'en';
export const m = lang === 'ru' ? ru : en;
export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replaceAll(/\{\{(\w+)\}\}/g, (_, k: string) => String(vars[k] ?? ''));
export const list = (items: string[]) =>
  new Intl.ListFormat(lang, { type: 'conjunction' }).format(items);
