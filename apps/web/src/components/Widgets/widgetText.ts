import { format } from "date-fns";

import type { useLocalisation } from "~/hooks/useLocalisation";

type Localisation = Pick<
  ReturnType<typeof useLocalisation>,
  "formatNumber" | "dateLocale"
>;

const IN_FRONT = ["$", "€", "£", "¥", "US$", "CA$", "A$"];
const RIGHT_BEHIND = ["%", "°", "x", "×"];

/** As people write it: $12, 12% and 12 h. */
export const withUnit = (text: string, unit?: string) => {
  if (!unit) return text;
  if (IN_FRONT.includes(unit))
    return /^[-−]/.test(text)
      ? `${text[0]}${unit}${text.slice(1)}`
      : `${unit}${text}`;
  return RIGHT_BEHIND.includes(unit) ? `${text}${unit}` : `${text} ${unit}`;
};

/** In full, or 4.2M where there is little room. */
export const showNumber = (
  value: number,
  { formatNumber }: Localisation,
  {
    unit,
    isShort,
    digits = 0,
  }: {
    unit?: string;
    isShort?: boolean;
    /** At least this many after the point, where the value has them. */
    digits?: number;
  } = {},
) => {
  const size = Math.abs(value);
  const isCompact = isShort && size >= 10_000;
  // Two that say something, however small it is.
  const ofSmall =
    size > 0 && size < 1 ? Math.min(1 - Math.floor(Math.log10(size)), 12) : 0;
  // An amount with cents has two digits for them.
  const hasCents =
    !isCompact && !!unit && IN_FRONT.includes(unit) && !Number.isInteger(value);
  const text = formatNumber(value, {
    notation: isCompact ? "compact" : "standard",
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: Math.max(
      digits,
      ofSmall,
      hasCents || (!isCompact && size < 100) ? 2 : 1,
    ),
  });
  return withUnit(text, unit);
};

/** A date or a month as its reader writes it. Anything else as it is. */
export const showLabel = (
  label: string,
  { dateLocale }: Localisation,
  isInFull = false,
) => {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(label);
  if (!match) return label;
  const [, year, month, day] = match.map(Number);
  const date = new Date(year ?? 0, (month ?? 1) - 1, match[3] ? day : 1);
  if (Number.isNaN(date.getTime())) return label;
  const pattern = match[3]
    ? isInFull
      ? "EEE d MMM yyyy"
      : "d MMM"
    : isInFull
      ? "MMMM yyyy"
      : "MMM yy";
  return format(date, pattern, { locale: dateLocale });
};

/** Round steps from at or under the lowest value to at or over the highest. */
export const niceTicks = (low: number, high: number, about = 4): number[] => {
  const range = high - low || Math.abs(high) || 1;
  const rough = range / about;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    ([1, 2, 2.5, 5, 10].find((times) => times * power >= rough) ?? 10) * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: Math.max(last - first, 1) + 1 }, (_, index) =>
    // Without what is left over from adding up, as in 0.30000000000000004.
    Number(((first + index) * step).toPrecision(12)),
  );
};

/** How many digits it takes to tell the steps of a scale apart in short. */
export const digitsFor = (ticks: number[]) => {
  const step = Math.abs((ticks[1] ?? 1) - (ticks[0] ?? 0)) || 1;
  const isExact = (digits: number) =>
    ticks.every((tick) => {
      const size = Math.abs(tick);
      const whole =
        size >= 10_000 ? 1000 ** Math.floor(Math.log10(size) / 3 + 1e-9) : 1;
      const shown = Number((tick / whole).toFixed(digits)) * whole;
      return Math.abs(shown - tick) < step / 100;
    });
  let digits = 0;
  while (digits < 12 && !isExact(digits)) digits++;
  return digits;
};

/** Where a scale goes from and to. Only a line may start above zero. */
export const scaleFor = (values: number[], mayFloat: boolean) => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const floats = mayFloat && low > 0 && (high - low) / high < 0.4;
  return niceTicks(floats ? low : Math.min(low, 0), Math.max(high, 0));
};
