/** Small pages cut down from the boards' own markup: only what the readers look at. */

const ld = (posting: Record<string, unknown>) =>
  `<script type="application/ld+json">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    ...posting,
  })}</script>`;

const DESCRIPTION =
  '<p>Делаем сервис доставки продуктов для трёх городов.</p><p><strong>Требования:</strong></p><ul><li>Опыт с React от 3 лет</li><li>TypeScript</li><li>Тесты на Vitest</li></ul><p><strong>Будет плюсом:</strong></p><ul><li>Next.js</li></ul>';

/** hh's job page: JobPosting for search engines, the rest in data-qa. */
export const HH_VACANCY = `
${ld({
  title: 'Frontend-разработчик (React)',
  hiringOrganization: { '@type': 'Organization', name: 'ООО Ромашка' },
  jobLocation: { '@type': 'Place', address: { addressLocality: 'Москва' } },
  baseSalary: {
    currency: 'RUR',
    value: { minValue: 200_000, maxValue: 300_000, unitText: 'MONTH' },
  },
  datePosted: '2026-12-01T10:00:00+03:00',
  description: DESCRIPTION,
})}
<h1 data-qa="vacancy-title">Frontend-разработчик (React)</h1>
<p><span data-qa="vacancy-experience">3–6 лет</span></p>
<p data-qa="work-formats-text">Формат работы: гибрид</p>
<ul><li data-qa="skills-element">React</li><li data-qa="skills-element">TypeScript</li></ul>`;

/** hh without JobPosting: everything from the page. */
export const HH_PAGE_ONLY = `
<h1 data-qa="vacancy-title">Тестировщик</h1>
<a data-qa="vacancy-company-name">Лента</a>
<div data-qa="vacancy-salary">от 150 000 до 200 000 ₽ за месяц, на руки</div>
<p data-qa="vacancy-view-raw-address">Санкт-Петербург, Невский проспект, 1</p>
<div data-qa="vacancy-description">
  <p>Ищем тестировщика в команду мобильного приложения.</p>
  <p>Требования:</p>
  <ul><li>Опыт ручного тестирования от года</li><li>Postman</li></ul>
</div>`;

export const HABR_VACANCY = `
<h1 class="vacancy-header__title">Senior Go-разработчик</h1>
<div class="vacancy-header__salary">от 350 000 ₽</div>
<div class="company_name"><a href="/companies/acme">Acme</a></div>
<div class="vacancy-description__text">
  <h3>Что делать</h3><p>Писать сервисы платежей, которые выдерживают пятничную распродажу.</p>
  <h3>Мы ждём</h3><ul><li>Go от 4 лет</li><li>PostgreSQL</li><li>Kafka</li></ul>
</div>`;

export const SUPERJOB_VACANCY = ld({
  title: 'Аналитик данных',
  hiringOrganization: 'Сбер',
  jobLocation: { address: 'Казань' },
  baseSalary: { currency: 'RUB', value: 120_000 },
  description: `<p>Отчёты для отдела продаж, дашборды и прогнозы спроса.</p><p>Требования:</p><ul><li>SQL</li><li>Python</li><li>Power BI</li></ul>`,
});

export const LINKEDIN_LD = ld({
  title: 'Frontend Engineer',
  hiringOrganization: { name: 'Acme Corp' },
  jobLocationType: 'TELECOMMUTE',
  baseSalary: {
    currency: 'USD',
    value: { minValue: 120_000, maxValue: 150_000, unitText: 'YEAR' },
  },
  description:
    '<p>Build the checkout of a store used in thirty countries.</p><p>Requirements:</p><ul><li>React</li><li>TypeScript</li></ul>',
});

/** Signed in: generated class names, no JobPosting. The list on the left has the same title too. */
export const LINKEDIN_PANE = `
<div class="list"><a href="/jobs/view/4000/">Front-end Engineer</a></div>
<div class="pane">
  <div class="top">
    <div class="head"><h1><a href="/jobs/view/4000/">Front-end Engineer</a></h1></div>
    <div><span>Berlin, Germany · 2 days ago · 40 applicants</span></div>
    <div><span>Remote</span> <span>Full-time</span></div>
  </div>
  <div class="about">
    <h2>About the job</h2>
    <p>We are a small team building tools for logistics companies across Europe.</p>
    <p>Requirements:</p>
    <ul><li>Three years with React and TypeScript</li><li>Good written English</li></ul>
    <p>We offer a yearly learning budget and four weeks of holidays.</p>
  </div>
</div>`;

export const INDEED_VACANCY = `
<h1 data-testid="jobsearch-JobInfoHeader-title">Senior Frontend Developer - job post</h1>
<div data-testid="inlineHeader-companyName">Globex</div>
<div data-testid="inlineHeader-companyLocation">Remote</div>
<div id="jobDescriptionText">
  <p>Globex builds software for the energy grid and needs another pair of hands.</p>
  <p>Qualifications:</p><ul><li>5+ years of JavaScript</li><li>Vue or React</li></ul>
</div>`;

/** Indeed's new page (React Native Web): no ids, the title is the first heading and the rest follows it. */
export const INDEED_PLAIN = `
<div role="heading">QA Engineer</div>
<div><span>Initech</span></div>
<div><span>Austin, TX</span></div>
<div class="simple-job-description-html">
  <p>Initech is hiring a QA engineer to keep its reports in order for good.</p>
  <p>Requirements:</p><ul><li>Selenium</li><li>Two years of testing</li></ul>
</div>`;

export const telegramPost = (post: string, text: string) => `
<div class="tgme_widget_message" data-post="${post}">
  <div class="tgme_widget_message_owner_name"><span>Работа во фронтенде</span></div>
  <div class="tgme_widget_message_text">${text}</div>
  <a class="tgme_widget_message_date"><time datetime="2026-12-10T09:00:00+00:00">09:00</time></a>
</div>`;

export const TELEGRAM_JOB =
  '<b>#вакансия Frontend-разработчик</b><br>Компания: Пятёрочка<br>Требования:<br>• React<br>• Redux<br>• Опыт от 2 лет<br>Зарплата до 250 000 ₽';

/** A company's own careers page: JobPosting only, the name in og:site_name. */
export const SITE_VACANCY = `
<meta property="og:site_name" content="Acme Careers">
${ld({
  title: 'Product Designer',
  jobLocation: [{ address: { addressLocality: 'Remote' } }],
  datePosted: 'not a date',
  description:
    '<p>Design the tools our support team works in every day, from inbox to reports.</p><ul><li>Figma</li></ul>',
})}`;
