/** Everyday words for numbers that have none. */

const YEAR = 3.156e7;

export function durationText(s: number): string {
  if (s < 0.001) return '一眨眼都不到';
  if (s < 1) return '不到 1 秒';
  if (s < 120) return `${Math.round(s)} 秒`;
  if (s < 7200) return `${Math.round(s / 60)} 分钟`;
  if (s < 86_400 * 2) return `${(s / 3600).toFixed(1)} 小时`;
  if (s < YEAR) return `${Math.round(s / 86_400)} 天`;
  return `${bigText(s / YEAR)} 年`;
}

/** 1.93, 585, 37 亿, 10 的 22 次方. */
export function bigText(x: number): string {
  if (x < 10) return x.toFixed(1);
  if (x < 1e4) return String(Math.round(x));
  if (x < 1e8) return `${x < 1e5 ? (x / 1e4).toFixed(1) : Math.round(x / 1e4)} 万`;
  if (x < 1e12) return `${Math.round(x / 1e8)} 亿`;
  return `10 的 ${Math.floor(Math.log10(x))} 次方`;
}

/** The same for a duration known only by the logarithm of its seconds. */
export function durationOfLog(logSeconds: number): string {
  if (logSeconds < 12) return durationText(10 ** logSeconds);
  return `10 的 ${Math.floor(logSeconds - Math.log10(YEAR))} 次方年`;
}

/** 6.08×10^16 as it is printed: 6.08×10¹⁶. */
export function raised(text: string): string {
  return text.replace(/\^(\d+)/g, (_, digits: string) => [...digits].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join(''));
}

/** Fits a duration into a sentence: 「要 44 秒」, but 「不到 1 秒」. */
export function takes(duration: string): string {
  return /^\d/.test(duration) ? `要 ${duration}` : duration;
}
