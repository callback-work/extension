import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { spyAsync } from '@/lib/__fixtures__/dom';
import type { SavedJob } from '@/lib/bridge';
import type { Put } from '@/lib/letter';
import { mailPaused, mailWatch } from '@/lib/mail';
import type { MailWatch } from '@/lib/mail';
import {
  known,
  markDelivered,
  markRefused,
  markStatusDone,
  outbox,
  pendingResume,
  statusbox,
} from '@/lib/store';
import type { Known } from '@/lib/store';
import type { Captured, Extracted, Response } from '@/lib/types';
import { App } from './App';

// The popup as most users see it: in Russian.
vi.hoisted(() => {
  Object.defineProperty(navigator, 'language', { configurable: true, value: 'ru-RU' });
});

const RESUME = { title: 'Frontend', text: 'Опыт: 4 года React, TypeScript, Redux' };
const VACANCY: Captured = {
  source: 'hh',
  url: 'https://hh.ru/vacancy/123',
  title: 'Frontend-разработчик',
  company: 'Яндекс',
  city: 'Москва',
  format: 'hybrid',
  text: 'Требования:\n• Опыт с React от 3 лет\n• TypeScript\nБудет плюсом:\n• Next.js',
};
const LETTER = 'Здравствуйте! Меня заинтересовала ваша вакансия.';

const app = (over: Partial<Known> = {}): Known => ({
  space: 'own',
  resume: RESUME,
  saved: [],
  origin: 'https://callback.app',
  at: '',
  ...over,
});
const saved = (over: Partial<SavedJob> = {}): SavedJob => ({
  url: 'https://hh.ru/vacancy/123',
  id: 'v1',
  score: 74,
  ...over,
});
const none = (
  url: string,
  over: Partial<Extract<Extracted, { kind: 'none' }>> = {},
): Extracted => ({
  kind: 'none',
  url,
  ...over,
});
const time = (iso: string) =>
  new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

/** What the extension finds in the open tab, and what the letter script does there. */
function openTab(
  url: string,
  read: Extracted | 'hang' | 'fail',
  { put = [], callbackOpen = false }: { put?: Put[]; callbackOpen?: boolean } = {},
) {
  const tab = { id: 7, url, windowId: 0 };
  const callbackTab = { id: 9, url: 'https://callback.app/#/today', windowId: 0 };
  spyAsync(fakeBrowser.tabs, 'query').mockImplementation(async (q) => {
    if ((q as { url?: unknown }).url) {
      return callbackOpen ? [callbackTab] : [];
    }
    return [tab];
  });
  return spyAsync(fakeBrowser.scripting, 'executeScript').mockImplementation(async (inj) => {
    if (!(inj as { files?: string[] }).files) {
      return [{ result: put.shift() }];
    }
    if (read === 'hang') {
      return new Promise(() => {});
    }
    if (read === 'fail') {
      throw new Error('Cannot access a chrome:// URL');
    }
    return [{ result: read }];
  });
}

const vacancyTab = (v: Captured = VACANCY, opts?: Parameters<typeof openTab>[2]) =>
  openTab(v.url, { kind: 'vacancy', vacancy: v }, opts);
const click = (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const opened = () => vi.mocked(fakeBrowser.tabs.create).mock.calls.map((c) => c[0].url);

describe('popup', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'close').mockImplementation(() => {});
    vi.spyOn(fakeBrowser.tabs, 'create');
    spyAsync(fakeBrowser.permissions, 'contains').mockResolvedValue(false);
  });

  afterEach(() => {
    cleanup();
  });

  describe('the open page', () => {
    it('is read first', async () => {
      openTab('https://hh.ru/vacancy/1', 'hang');
      render(<App />);

      await expect(screen.findByText('Читаем страницу')).resolves.toBeDefined();
    });

    it.each([
      ['a browser page', 'chrome://extensions/', 'hang'],
      ['a page the browser keeps closed', 'https://chromewebstore.google.com/', 'fail'],
    ] as const)('says the extension does not work on %s', async (_, url, read) => {
      openTab(url, read);
      render(<App />);

      await expect(screen.findByText('Здесь расширение не работает')).resolves.toBeDefined();
    });

    it('opens Callback’s help', async () => {
      openTab('https://hh.ru/', 'hang');
      render(<App />);
      click('Помощь');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['http://localhost:5173/#/help']);
      });
    });
  });

  describe('a job', () => {
    it('shows where it is from', async () => {
      vacancyTab();
      render(<App />);

      await expect(screen.findByText('Яндекс · Москва · гибрид · hh.ru')).resolves.toBeDefined();
    });

    it('asks to open Callback when the extension doesn’t know the resume', async () => {
      vacancyTab();
      render(<App />);

      await expect(
        screen.findByText(/расширение возьмёт оттуда основное резюме/),
      ).resolves.toBeDefined();

      click('Открыть Callback');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['http://localhost:5173/#/today']);
      });
    });

    it('says there is nothing to score by without a resume', async () => {
      await known.setValue(app({ resume: null }));
      vacancyTab();
      render(<App />);

      await expect(
        screen.findByText('В Callback нет резюме, оценивать не по чему.'),
      ).resolves.toBeDefined();
    });

    it('gets the quick score and is sent to the queue while Callback is closed', async () => {
      await known.setValue(app());
      vacancyTab();
      render(<App />);

      await expect(screen.findByText('≈80')).resolves.toBeDefined();
      expect(screen.getByText('Совпадают Опыт с React от 3 лет и TypeScript')).toBeDefined();
      expect(screen.getByText('Не нашли в резюме Next.js')).toBeDefined();

      click('Отправить в Callback');

      await expect(
        screen.findByText('Вакансию сохранили. Откройте Callback, чтобы она туда попала.'),
      ).resolves.toBeDefined();

      const [q] = await outbox.getValue();

      expect(q?.vacancy).toStrictEqual(VACANCY);

      await markDelivered(q!.qid, {
        id: 'v9',
        score: 82,
        existed: false,
        origin: 'https://callback.app',
        at: new Date().toISOString(),
      });

      await expect(
        screen.findByText('Вакансия в Callback. Модель разберёт её, когда откроете вакансию.'),
      ).resolves.toBeDefined();

      click('Открыть разбор');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['https://callback.app/#/vacancies/v9']);
      });
    });

    it('is handed to an open Callback tab, which may refuse it', async () => {
      await known.setValue(app());
      vacancyTab(VACANCY, { callbackOpen: true });
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Отправить в Callback' }));

      await expect(screen.findByText('Передаём в Callback')).resolves.toBeDefined();

      const [q] = await outbox.getValue();
      await markRefused(q!.qid, 'demo');

      await expect(screen.findByText(/Callback открыт в примере/)).resolves.toBeDefined();
    });

    it('already in Callback gets its score and the letter into the form', async () => {
      await known.setValue(app({ saved: [saved({ quick: true, letter: LETTER })] }));
      const exec = vacancyTab(VACANCY, { put: ['filled'] });
      render(<App />);

      await expect(
        screen.findByText('Эта вакансия уже в Callback, оценка ≈74.'),
      ).resolves.toBeDefined();
      expect(screen.queryByText('≈80')).toBeNull();
      expect(screen.getByText(LETTER)).toBeDefined();

      click('Вставить письмо');

      await expect(
        screen.findByText('Письмо в поле. Проверьте его и отправьте отклик.'),
      ).resolves.toBeDefined();
      expect(exec).toHaveBeenLastCalledWith(
        expect.objectContaining({ target: { tabId: 7 }, args: [LETTER, false] }),
      );
    });

    it('is taken from the selected text', async () => {
      openTab(
        'https://blog.example.com/post',
        none('https://blog.example.com/post', {
          siteName: 'Example Blog',
          selection: 'Дизайнер интерфейсов\nТребования:\n• Figma',
          selectionTitle: 'Дизайнер интерфейсов',
        }),
      );
      render(<App />);

      await expect(
        screen.findByText('На странице выделен текст. Если это вакансия, Callback разберёт его.'),
      ).resolves.toBeDefined();

      click('Разобрать выделенное');

      await expect(
        screen.findByText('Example Blog · Из выделенного текста'),
      ).resolves.toBeDefined();

      click('Отправить в Callback');

      await waitFor(async () => {
        await expect(outbox.getValue()).resolves.toMatchObject([
          {
            vacancy: {
              source: 'site',
              url: 'https://blog.example.com/post',
              title: 'Дизайнер интерфейсов',
              bySelection: true,
            },
          },
        ]);
      });
    });

    it('is a Telegram post when the selection was in one', async () => {
      openTab(
        'https://t.me/s/jobs',
        none('https://t.me/s/jobs', {
          board: 'telegram',
          selection: 'Пост в канале\nТребования:\n• React',
          selectionTitle: 'Frontend',
          selectionUrl: 'https://t.me/jobs/41',
        }),
      );
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Разобрать выделенное' }));

      await expect(screen.findByText('Telegram')).resolves.toBeDefined();
    });
  });

  describe('a resume', () => {
    it('is passed to Callback’s «add a resume»', async () => {
      openTab(
        'https://hh.ru/resume/0123456789abcdef0123',
        none('https://hh.ru/resume/0123456789abcdef0123', {
          board: 'hh',
          resume: { title: 'Frontend-разработчик', text: 'Опыт работы 5 лет' },
        }),
      );
      render(<App />);

      await expect(screen.findByText('Резюме «Frontend-разработчик»')).resolves.toBeDefined();
      expect(
        screen.getByText(
          'Передадим его в Callback, там проверите разбор. На hh ничего не изменится.',
        ),
      ).toBeDefined();

      click('Отправить в Callback');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['http://localhost:5173/#/resumes']);
      });
      await expect(pendingResume.getValue()).resolves.toMatchObject({
        resume: {
          source: 'hh',
          url: 'https://hh.ru/resume/0123456789abcdef0123',
          title: 'Frontend-разработчик',
        },
      });
    });

    it('hidden on hh can be downloaded as a file', async () => {
      openTab(
        'https://hh.ru/resume/0123456789abcdef0123',
        none('https://hh.ru/resume/0123456789abcdef0123', { board: 'hh', resume: null }),
      );
      render(<App />);

      await expect(screen.findByText('Резюме не прочитать')).resolves.toBeDefined();

      click('Скачать файлом');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['https://hh.ru/applicant/resumes']);
      });
    });

    it('hidden elsewhere only says so', async () => {
      openTab(
        'https://www.linkedin.com/in/jane/',
        none('https://www.linkedin.com/in/jane/', { board: 'linkedin', resume: null }),
      );
      render(<App />);

      await expect(screen.findByText(/Скачайте его файлом с LinkedIn/)).resolves.toBeDefined();
      expect(screen.queryByRole('button', { name: 'Скачать файлом' })).toBeNull();
    });
  });

  describe('a responses page', () => {
    const response = (n: number, status: Response['status']): Response => ({
      source: 'hh',
      url: `https://hh.ru/vacancy/${n}`,
      title: `Вакансия ${n}`,
      company: `Компания ${n}`,
      status,
    });
    const RESPONSES = [response(1, 'invited'), response(2, 'rejected'), response(3, 'viewed')];
    const responsesTab = (items: Response[]) =>
      openTab(
        'https://hh.ru/applicant/negotiations',
        none('https://hh.ru/applicant/negotiations', { board: 'hh', responses: items }),
      );

    beforeEach(async () => {
      await known.setValue(
        app({
          saved: [
            saved({ url: 'https://hh.ru/vacancy/1', status: 'sent' }),
            saved({ url: 'https://hh.ru/vacancy/2', status: 'offer' }),
          ],
        }),
      );
    });

    it('shows what would change in Callback and updates it', async () => {
      responsesTab(RESPONSES);
      render(<App />);

      await expect(screen.findByText('Откликов на странице: 3')).resolves.toBeDefined();
      expect(screen.getByText('Вакансия 1 · Компания 1 — приглашение')).toBeDefined();
      expect(screen.queryByText(/Вакансия 2/)).toBeNull();
      expect(
        screen.getByText('Нет в Callback: 1. Их можно добавить в трекер откликов.'),
      ).toBeDefined();

      click('Обновить в Callback');

      await expect(
        screen.findByText('Callback не открыт. Статусы обновятся, когда вы его откроете.'),
      ).resolves.toBeDefined();

      const [batch] = await statusbox.getValue();

      expect([batch?.items, batch?.add]).toStrictEqual([[RESPONSES[0]], false]);

      await markStatusDone(batch!.qid, { changed: 1, added: 0, at: new Date().toISOString() });

      await expect(screen.findByText('Готово. Обновлено: 1, добавлено: 0.')).resolves.toBeDefined();
    });

    it('adds the ones Callback doesn’t have to the tracker', async () => {
      responsesTab(RESPONSES);
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Добавить в трекер' }));

      await waitFor(async () => {
        await expect(statusbox.getValue()).resolves.toMatchObject([
          { items: RESPONSES, add: true },
        ]);
      });
    });

    it('says when Callback has them all as they are', async () => {
      responsesTab([response(2, 'rejected')]);
      render(<App />);

      await expect(screen.findByText('В Callback всё как здесь.')).resolves.toBeDefined();
    });

    it('says when it found no statuses', async () => {
      responsesTab([]);
      render(<App />);

      await expect(screen.findByText('Откликов на странице: 0')).resolves.toBeDefined();
    });
  });

  describe('hh’s response form', () => {
    const FORM = 'https://hh.ru/applicant/vacancy_response?vacancyId=123';

    it('gets the letter, replacing the user’s text only when asked', async () => {
      await known.setValue(app({ saved: [saved({ letter: LETTER })] }));
      const exec = openTab(FORM, none(FORM, { board: 'hh' }), { put: ['notEmpty', 'filled'] });
      render(<App />);

      await expect(screen.findByText('Отклик на вакансию из Callback')).resolves.toBeDefined();

      click('Вставить письмо');

      await expect(screen.findByText('В поле уже есть текст.')).resolves.toBeDefined();

      click('Заменить');

      await expect(
        screen.findByText('Письмо в поле. Проверьте его и отправьте отклик.'),
      ).resolves.toBeDefined();
      expect(exec).toHaveBeenLastCalledWith(expect.objectContaining({ args: [LETTER, true] }));
    });

    it('copies the letter when there is no field for it', async () => {
      const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await known.setValue(app({ saved: [saved({ letter: LETTER })] }));
      openTab(FORM, none(FORM, { board: 'hh' }), { put: ['none'] });
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Вставить письмо' }));

      await expect(screen.findByText(/письмо скопировано/)).resolves.toBeDefined();
      expect(writeText).toHaveBeenCalledExactlyOnceWith(LETTER);
    });

    it('says it failed when the letter can be neither put nor copied', async () => {
      const writeText = vi.fn<(text: string) => Promise<void>>(async () => {
        throw new Error('Document is not focused');
      });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
      await known.setValue(app({ saved: [saved({ letter: LETTER })] }));
      openTab(FORM, none(FORM, { board: 'hh' }), { put: ['none'] });
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Вставить письмо' }));

      await expect(
        screen.findByText('Не получилось вставить письмо на этой странице.'),
      ).resolves.toBeDefined();
    });

    it('offers to prepare a letter Callback hasn’t written yet', async () => {
      await known.setValue(app({ saved: [saved()] }));
      openTab(FORM, none(FORM, { board: 'hh' }));
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Подготовить' }));

      await waitFor(() => {
        expect(opened()).toStrictEqual(['https://callback.app/#/adapt/v1']);
      });
    });
  });

  describe('a page with no job', () => {
    const LIST = 'https://hh.ru/search/vacancy?text=react';
    const WATCH: MailWatch = {
      address: 'me@mail.ru',
      cursor: { validity: 1, uid: 10 },
      checkedAt: '2026-12-18T09:05:00.000Z',
    };

    it('shows the hint and no mail without a mailbox', async () => {
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);

      await expect(
        screen.findByText('Это список. Откройте одну вакансию или выделите её текст.'),
      ).resolves.toBeDefined();
      expect(screen.queryByText('Проверять почту в фоне')).toBeNull();
    });

    it('turns the background mail checks off and on', async () => {
      await mailWatch.setValue(WATCH);
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);
      const toggle = await screen.findByRole('switch', { name: 'Проверять почту в фоне' });

      expect(screen.getByText(`Последняя проверка в ${time(WATCH.checkedAt!)}.`)).toBeDefined();
      expect((toggle as HTMLInputElement).checked).toBe(true);

      fireEvent.click(toggle);

      await waitFor(async () => {
        await expect(mailPaused.getValue()).resolves.toBe(true);
      });
      expect((toggle as HTMLInputElement).checked).toBe(false);

      fireEvent.click(toggle);

      await waitFor(async () => {
        await expect(mailPaused.getValue()).resolves.toBe(false);
      });
    });

    it.each([
      [{ letters: 2 }, 'Новых писем: 2'],
      [{ letters: 0 }, 'Новых писем нет'],
      [{ error: 'noHelper' }, 'Почту не проверить: помощник не ответил'],
    ])('checks the mail by hand: %j', async (result, text) => {
      await mailWatch.setValue(WATCH);
      let answer = (_: unknown) => {};
      const send = spyAsync(fakeBrowser.runtime, 'sendMessage').mockImplementation(
        async () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      );
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: 'Проверить сейчас' }));

      await expect(screen.findByText('Проверяем почту')).resolves.toBeDefined();
      expect(send).toHaveBeenCalledExactlyOnceWith({ mailCheck: true });

      answer(result);

      await expect(screen.findByText(new RegExp(text))).resolves.toBeDefined();
    });

    it('says when the last background check failed', async () => {
      await mailWatch.setValue({ ...WATCH, error: 'helper' });
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);

      await expect(
        screen.findByText(/Почту не проверить: помощник не ответил/),
      ).resolves.toBeDefined();
    });

    it('asks to confirm the sign-in when the mailbox wants it', async () => {
      await mailWatch.setValue({ ...WATCH, error: 'auth' });
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);

      await expect(
        screen.findByText('Почта me@mail.ru просит подтвердить вход'),
      ).resolves.toBeDefined();
      expect(screen.queryByRole('switch', { name: 'Проверять почту в фоне' })).toBeNull();

      click('Подтвердить');

      await waitFor(() => {
        expect(opened()).toStrictEqual(['http://localhost:5173/#/mail/connect']);
      });
    });

    it('shows no mail on a job page', async () => {
      await mailWatch.setValue(WATCH);
      vacancyTab();
      render(<App />);
      await screen.findByText('Frontend-разработчик');

      expect(screen.queryByText('Проверять почту в фоне')).toBeNull();
    });
  });

  describe('marks switch', () => {
    const LIST = 'https://hh.ru/search/vacancy?text=react';

    it('is offered on a board, and turned on with the user’s leave', async () => {
      spyAsync(fakeBrowser.permissions, 'request').mockResolvedValue(true);
      spyAsync(fakeBrowser.scripting, 'getRegisteredContentScripts').mockResolvedValue([]);
      spyAsync(fakeBrowser.scripting, 'registerContentScripts').mockResolvedValue(undefined);
      const exec = openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);
      const toggle = await screen.findByRole('switch', { name: 'Оценки в списках вакансий' });

      expect(screen.getByText(/Chrome спросит доступ к этим сайтам/)).toBeDefined();

      fireEvent.click(toggle);

      await waitFor(() => {
        expect((toggle as HTMLInputElement).checked).toBe(true);
      });
      expect(screen.queryByText(/Chrome спросит доступ/)).toBeNull();
      expect(exec).toHaveBeenLastCalledWith({ target: { tabId: 7 }, files: ['/marks.js'] });
    });

    it('says what is lost when the user says no', async () => {
      spyAsync(fakeBrowser.permissions, 'request').mockResolvedValue(false);
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);
      fireEvent.click(await screen.findByRole('switch', { name: 'Оценки в списках вакансий' }));

      await expect(
        screen.findByText('Без доступа к сайтам оценки в списках не показать.'),
      ).resolves.toBeDefined();
    });

    it('turns off', async () => {
      spyAsync(fakeBrowser.permissions, 'contains').mockResolvedValueOnce(true);
      const remove = spyAsync(fakeBrowser.permissions, 'remove').mockResolvedValue(true);
      spyAsync(fakeBrowser.scripting, 'getRegisteredContentScripts').mockResolvedValue([]);
      openTab(LIST, none(LIST, { board: 'hh' }));
      render(<App />);
      fireEvent.click(await screen.findByRole('switch', { name: 'Оценки в списках вакансий' }));

      await waitFor(() => {
        expect(remove).toHaveBeenCalledOnce();
      });
    });

    it('is not offered off the boards', async () => {
      openTab('https://acme.com/about', none('https://acme.com/about'));
      render(<App />);

      await expect(screen.findByText(/Откройте страницу вакансии на hh/)).resolves.toBeDefined();
      expect(screen.queryByRole('switch', { name: 'Оценки в списках вакансий' })).toBeNull();
    });
  });

  describe('on Callback’s own tab', () => {
    const TODAY = 'https://callback.app/#/today';

    it('is a menu with the things waiting and the last mail check', async () => {
      await known.setValue(app({ tasks: 3 }));
      await mailWatch.setValue({
        address: 'me@mail.ru',
        cursor: { validity: 1, uid: 1 },
        checkedAt: '2026-12-18T09:05:00.000Z',
      });
      openTab(TODAY, none(TODAY));
      render(<App />);

      await expect(screen.findByText('дела: 3')).resolves.toBeDefined();
      await expect(
        screen.findByText(`Последняя проверка почты в ${time('2026-12-18T09:05:00.000Z')}`),
      ).resolves.toBeDefined();

      click(/Отметить звонок/);

      await waitFor(() => {
        expect(opened()).toStrictEqual(['https://callback.app/#/tracker']);
      });
    });

    it('shows no count when nothing waits', async () => {
      await known.setValue(app({ tasks: 0 }));
      openTab(TODAY, none(TODAY));
      render(<App />);
      fireEvent.click(await screen.findByRole('button', { name: /Открыть Callback/ }));

      expect(screen.queryByText(/дела:/)).toBeNull();
      await waitFor(() => {
        expect(opened()).toStrictEqual(['https://callback.app/#/today']);
      });
    });
  });
});
