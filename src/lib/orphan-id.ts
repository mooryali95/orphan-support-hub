import { notFound } from "@tanstack/react-router";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** هل المعرّف بصيغة uuid؟ يُفحص في المحمِّل قبل أيّ دالة خادم فيحمل غيره 404 لا 500. */
export function isUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/** يرمي notFound() لمعرّفٍ ليس uuid (مثل DEMO-TD-01)؛ ويبقى مدقّق الخادم كما هو. */
export function assertOrphanId(id: string): void {
  if (!isUuid(id)) throw notFound();
}
