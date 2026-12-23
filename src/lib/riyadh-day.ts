/** يوم الرياض كما تحسبه القاعدة (`transfer_today`)، لا يوم الجهاز ولا يوم غرينتش. */
export function riyadhToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
