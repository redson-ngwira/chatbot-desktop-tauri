export type Cadence = 'once' | 'daily' | 'weekly' | 'event';

export type Schedule = {
  id: string;
  conversationId: string;
  title: string;
  content: string;
  model: string;
  mode: string;
  cadence: Cadence;
  zone: string;
  firstAt: number;
  nextAt: number;
  lastAt: number;
  paused: boolean;
  revision: number;
  websiteOrigin?: string;
  weekdaysOnly?: boolean;
  endAt?: number;
  webSearch?: boolean;
  triggerToken?: string;
  triggerCondition?: string;
};

export const cadenceLabels: Record<Cadence, string> = {
  once: 'Once',
  daily: 'Daily',
  weekly: 'Weekly',
  event: 'On event',
};

export const scheduleCadence = (schedule: Schedule) =>
  schedule.weekdaysOnly && schedule.cadence === 'daily'
    ? 'Weekdays'
    : cadenceLabels[schedule.cadence];

export const schedulePath = (id: string) => `work/schedules/${encodeURIComponent(id)}`;

export const triggerPath = (token: string) => `/api/work/triggers/${encodeURIComponent(token)}`;

export function dateInZone(time: number, zone: string) {
  return Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: zone,
  }).format(new Date(time * 1000));
}

function zonedParts(seconds: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(seconds * 1000));
  return Object.fromEntries(
    parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]),
  );
}

/** Format a timestamp as the datetime-local value for the schedule's own zone. */
export function inputDate(seconds: number, zone: string) {
  const parts = zonedParts(seconds, zone);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Parse a datetime-local value in the given zone into epoch seconds. */
export function epochFromInput(value: string, zone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return undefined;
  const wall = Date.UTC(+match[1], +match[2] - 1, +match[3], +match[4], +match[5]) / 1000;
  // Compare both offsets around a clock transition. In a repeated hour,
  // choose the earlier occurrence. A skipped hour has no matching instant.
  const matches = [wall - 86400, wall, wall + 86400]
    .map((sample) => {
      const parts = zonedParts(sample, zone);
      const local =
        Date.UTC(
          +parts.year,
          +parts.month - 1,
          +parts.day,
          +parts.hour,
          +parts.minute,
          +parts.second,
        ) / 1000;
      return wall - (local - sample);
    })
    .filter((instant) => inputDate(instant, zone) === value);
  return matches.length ? Math.min(...matches) : undefined;
}
