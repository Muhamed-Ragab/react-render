import { useEffect, useState } from "react";

export interface SafeTimeProps {
  /** ISO-8601 date string or Date instance */
  value: string | Date;
  /** Explicit timezone for deterministic SSR/hydration output. Defaults to "UTC". */
  timeZone?: string;
  /** Locale for Intl.DateTimeFormat. Defaults to "en-US". */
  locale?: string;
  /** Intl.DateTimeFormatOptions override. */
  formatOptions?: Intl.DateTimeFormatOptions;
  /** If true, switches to the viewer's local timezone only after hydration. */
  useClientTimeZoneAfterHydration?: boolean;
  className?: string;
}

const DEFAULT_FORMAT_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};

function formatDateValue(
  date: Date,
  locale: string,
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(locale, {
    ...options,
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

/**
 * Hydration-safe semantic `<time>` component.
 * Renders deterministically in UTC (or the explicit `timeZone`) during SSR and
 * initial client render. Client-local timezone formatting is opt-in post-hydration.
 */
export function SafeTime({
  value,
  timeZone = "UTC",
  locale = "en-US",
  formatOptions = DEFAULT_FORMAT_OPTIONS,
  useClientTimeZoneAfterHydration = false,
  className,
}: SafeTimeProps) {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (useClientTimeZoneAfterHydration) {
      setHydrated(true);
    }
  }, [useClientTimeZoneAfterHydration]);

  const date = typeof value === "string" ? new Date(value) : value;
  const isoString = Number.isNaN(date.getTime()) ? String(value) : date.toISOString();

  if (Number.isNaN(date.getTime())) {
    return (
      <time dateTime={isoString} className={className}>
        {isoString}
      </time>
    );
  }

  const effectiveTimeZone =
    useClientTimeZoneAfterHydration && hydrated ? undefined : timeZone;
  const formatted = formatDateValue(date, locale, effectiveTimeZone, formatOptions);

  return (
    <time dateTime={isoString} className={className}>
      {formatted}
    </time>
  );
}

SafeTime.displayName = "SafeTime";
