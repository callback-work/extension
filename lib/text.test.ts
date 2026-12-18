import { describe, expect, it } from 'vitest';
import { clean, htmlText, rubles, textOf } from './text';

const body = (html: string) => new DOMParser().parseFromString(html, 'text/html').body;

describe('textOf()', () => {
  it('breaks lines at blocks and <br>', () => {
    expect(textOf(body('<p>One<br>two</p><div>three <b>bold</b></div>'))).toBe(
      'One\ntwo\nthree bold',
    );
  });

  it('starts list items with a bullet and drops empty ones', () => {
    expect(textOf(body('<p>Требования:</p><ul><li>React</li><li> </li><li>Node</li></ul>'))).toBe(
      'Требования:\n• React\n• Node',
    );
  });

  it('leaves out scripts, styles and buttons', () => {
    expect(
      textOf(body('<p>Job</p><script>x()</script><style>p{}</style><button>Apply</button>')),
    ).toBe('Job');
  });

  it('squeezes whitespace inside a line', () => {
    expect(textOf(body('<p>  a \n\t b  </p>'))).toBe('a b');
  });
});

describe('htmlText()', () => {
  it('reads an HTML string as lines', () => {
    expect(htmlText('<h3>Мы ждём</h3><ul><li>Go</li></ul>')).toBe('Мы ждём\n• Go');
  });
});

describe('clean()', () => {
  it.each([
    ['  a  b ', 'a b'],
    [undefined, ''],
    [42, ''],
  ])('turns %j into %j', (input, out) => {
    expect(clean(input)).toBe(out);
  });
});

describe('rubles()', () => {
  it.each([
    ['от 140 000 до 150 000 ₽', { from: 140_000, to: 150_000 }],
    ['100 000 – 150 000 ₽', { from: 100_000, to: 150_000 }],
    ['от 100 000 ₽ на руки', { from: 100_000 }],
    ['до 90 000 руб.', { to: 90_000 }],
    ['до 90 000 ₽ за месяц', { to: 90_000 }],
    ['$5,000 a month', {}],
    ['от 500 ₽', {}],
    ['з/п не указана', {}],
  ])('reads %j', (text, pay) => {
    expect(rubles(text)).toStrictEqual(pay);
  });
});
