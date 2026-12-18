export const DEFAULT_PENDING_DELIVERY_CODES = ["4121", "4125", "5219"] as const;
export type PendingDeliveryCode = typeof DEFAULT_PENDING_DELIVERY_CODES[number];

export function isPendingDeliveryCode(value: string): value is PendingDeliveryCode {
  return (DEFAULT_PENDING_DELIVERY_CODES as readonly string[]).includes(value);
}

function madridParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(value);
  const part = (name: string) => parts.find((item) => item.type === name)?.value ?? "";
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

// The first scheduled run at or after 06:00 Madrid on D+1 closes delivery day D.
export function deliveryDayClosed(deliveryDate: string, now = new Date()): boolean {
  const local = madridParts(now);
  return local.date > deliveryDate && (local.date > nextDate(deliveryDate) || local.time >= "06:00");
}

// A legacy PROCESADO written while its delivery day was open must be refreshed once.
export function isFinalDeliverySnapshot(deliveryDate: string, downloadedAt: Date): boolean {
  return deliveryDayClosed(deliveryDate, downloadedAt);
}

function nextDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
