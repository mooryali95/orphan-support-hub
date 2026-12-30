import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Camera, CloudOff, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { FilePicker } from "@/components/kit/FilePicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StateChip } from "@/components/ui/state-chip";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { COACH_ITEMS, coachVerdict, stripExif, type CoachItem } from "@/lib/field-kit/coach";
import { fieldStore, type QueuedPhoto, type QueuedReport } from "@/lib/field-kit/queue";
import { resolveConflict, syncQueue, type FieldUploader } from "@/lib/field-kit/sync";
import { defineCopy, useCopy, useLocale } from "@/lib/locale";
import { saveOfficeReport } from "@/lib/workspaces.functions";

const COPY = defineCopy("components/offices/field-kit", {
  ar: {
    title: "العدّة الميدانية",
    lead: "اكتب الزيارة وصوّرها ولو بلا اتصال. تُحفظ على هذا الجهاز وتُرفع للمراجعة حين يعود الاتصال، ويعتمدها غير كاتبها.",
    offline: "لا اتصال الآن، والعمل يُحفظ على الجهاز",
    queued: (n: string) => `في الطابور ${n}`,
    rTitle: "عنوان الزيارة",
    rBody: "ما رأيته وما قاله الطفل",
    photo: "التقط صورة",
    coach: "قبل حفظ الصورة",
    items: {
      consent: "لدينا موافقة موثّقة من الوصي على تصوير الوجه",
      dignity: "الطفل بلباس لائق وفي وضع كريم",
      no_distress: "لا تُظهر الصورة بكاءً أو ضيقًا أو فقرًا مُهينًا",
      no_location: "لا يظهر رقم بيت أو لافتة أو معلم يدلّ على السكن",
      no_others: "لا يظهر أطفال آخرون دون موافقة",
    } as Record<CoachItem, string>,
    face: "يظهر وجه الطفل",
    blur: "موّه الصورة",
    needsBlur: "وجه بلا موافقة: موّه الصورة أو أكّد الموافقة",
    exif: "تُزال بيانات الموقع والجهاز من كل صورة قبل حفظها",
    addPhoto: "أضف الصورة",
    photos: (n: string) => `صور جاهزة ${n}`,
    stripFailed: "تعذّرت إزالة بيانات الصورة على هذا الجهاز، فلم تُحفظ",
    queue: "احفظ في الطابور",
    sync: "زامن الآن",
    syncing: "جارٍ الرفع",
    center: "مركز المزامنة",
    empty: "الطابور فارغ، وكل شيء رُفع",
    status: {
      pending: "ينتظر الاتصال",
      syncing: "يُرفع",
      conflict: "رفضه الخادم",
      failed: "تعذّر بعد عدّة محاولات",
    } as Record<QueuedReport["status"], string>,
    retry: "أعد المحاولة",
    discard: "احذفه من الجهاز",
    done: (n: string) => `رُفع ${n} للمراجعة`,
  },
  en: {
    title: "Field kit",
    lead: "Write the visit and take photos even without a connection. It is kept on this device and sent for review when the connection returns, and someone other than its writer approves it.",
    offline: "No connection now, work is kept on the device",
    queued: (n: string) => `${n} in the queue`,
    rTitle: "Visit title",
    rBody: "What you saw and what the child said",
    photo: "Take a photo",
    coach: "Before saving the photo",
    items: {
      consent: "We hold the guardian's documented consent to show the face",
      dignity: "The child is decently dressed and shown with dignity",
      no_distress: "The photo shows no tears, distress or degrading poverty",
      no_location: "No house number, sign or landmark reveals the home",
      no_others: "No other children appear without consent",
    } as Record<CoachItem, string>,
    face: "The child's face is visible",
    blur: "Blur the photo",
    needsBlur: "A face without consent: blur the photo or confirm consent",
    exif: "Location and device data are removed from every photo before it is saved",
    addPhoto: "Add the photo",
    photos: (n: string) => `${n} photos ready`,
    stripFailed: "Photo data could not be removed on this device, so it was not saved",
    queue: "Save to the queue",
    sync: "Sync now",
    syncing: "Uploading",
    center: "Sync center",
    empty: "The queue is empty and everything is sent",
    status: {
      pending: "Waiting for a connection",
      syncing: "Uploading",
      conflict: "Rejected by the server",
      failed: "Failed after several attempts",
    } as Record<QueuedReport["status"], string>,
    retry: "Try again",
    discard: "Remove from device",
    done: (n: string) => `${n} sent for review`,
  },
});

function useOnline() {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const set = () => setOn(navigator.onLine);
    set();
    window.addEventListener("online", set);
    window.addEventListener("offline", set);
    return () => {
      window.removeEventListener("online", set);
      window.removeEventListener("offline", set);
    };
  }, []);
  return on;
}

/** عدّة ميدانية للهاتف: طابور غير متصل، ومدرّب تصوير كريم، ومركز مزامنة بلا حسم آلي للتعارض. */
export function FieldKit({ officeId }: { officeId: string }) {
  const t = useCopy(COPY);
  const locale = useLocale();
  const n = (v: number) => v.toLocaleString(locale, { numberingSystem: "latn" });
  const save = useServerFn(saveOfficeReport);
  const qc = useQueryClient();
  const store = useMemo(() => fieldStore(), []);
  const online = useOnline();
  const [items, setItems] = useState<QueuedReport[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState<QueuedPhoto[]>([]);
  const [shot, setShot] = useState<File | null>(null);
  const [checks, setChecks] = useState<Partial<Record<CoachItem, boolean>>>({});
  const [faceVisible, setFace] = useState(false);
  const [blur, setBlur] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const all = await store.all();
    setItems(all.filter((i) => i.officeId === officeId));
  }, [store, officeId]);

  const uploader: FieldUploader = useMemo(
    () => ({
      async photo(_o, path, data, type) {
        try {
          const { error } = await supabase.storage
            .from("office-media")
            .upload(path, data, { contentType: type, upsert: false });
          // مسار ثابت: «موجود مسبقًا» يعني أن محاولة سابقة رفعته
          if (!error || /exists|duplicate/i.test(error.message)) return { ok: true, path };
          return { ok: false, kind: "rejected" };
        } catch {
          return { ok: false, kind: "network" };
        }
      },
      async report(item, attachments) {
        try {
          const res = await save({
            data: {
              officeId: item.officeId,
              title: item.title,
              body: item.body,
              metrics: item.metrics,
              attachments,
              status: "submitted",
              consent: item.consent,
            },
          });
          return res.ok ? { ok: true } : { ok: false, kind: "rejected", code: "server" };
        } catch {
          return { ok: false, kind: "network" };
        }
      },
    }),
    [save],
  );

  const sync = useCallback(async () => {
    setBusy(true);
    try {
      const sum = await syncQueue(store, uploader);
      if (sum.sent > 0) {
        setMsg(t.done(n(sum.sent)));
        await qc.invalidateQueries({ queryKey: ["office", officeId] });
      }
    } finally {
      setBusy(false);
      await refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, uploader, refresh, officeId, qc]);

  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (online) void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const verdict = coachVerdict({ checks, faceVisible, blur });

  async function addPhoto() {
    if (!shot || !verdict.ok) return;
    try {
      const data = await stripExif(shot, { blur });
      setPhotos((p) => [...p, { name: `p${p.length}`, type: "image/jpeg", data }]);
      setShot(null);
      setChecks({});
      setFace(false);
      setBlur(false);
    } catch {
      setMsg(t.stripFailed);
    }
  }

  async function enqueue() {
    if (title.trim().length < 2) return;
    await store.put({
      id: crypto.randomUUID(),
      officeId,
      title: title.trim(),
      body: body.trim(),
      metrics: {},
      photos,
      uploaded: [],
      consent: photos.length > 0,
      status: "pending",
      attempts: 0,
      createdAt: new Date().toISOString(),
    });
    setTitle("");
    setBody("");
    setPhotos([]);
    await refresh();
    if (online) await sync();
  }

  return (
    <section
      aria-labelledby="field-kit"
      className="rounded-2xl border border-border bg-card p-5 shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="field-kit" className="text-lg font-bold">
          {t.title}
        </h2>
        <span className="flex items-center gap-2" aria-live="polite">
          {!online && (
            <StateChip tone="warning">
              <CloudOff className="me-1 size-3.5" aria-hidden />
              {t.offline}
            </StateChip>
          )}
          <StateChip tone={items.length ? "info" : "success"}>
            {t.queued(n(items.length))}
          </StateChip>
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{t.lead}</p>

      <div className="mt-4 grid gap-3">
        <div>
          <Label htmlFor="fk-title">{t.rTitle}</Label>
          <Input id="fk-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="fk-body">{t.rBody}</Label>
          <Textarea id="fk-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>

        <div className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center gap-3">
            <Camera className="size-5 text-muted-foreground" aria-hidden />
            {/* المفتاح يعيد الحقل فارغاً بعد إضافة كلّ صورة */}
            <FilePicker
              key={photos.length}
              large
              label={t.photo}
              accept="image/*"
              capture="environment"
              showName={shot !== null}
              onPick={setShot}
            />
          </div>
          {shot && (
            <fieldset className="mt-3 space-y-2 text-sm">
              <legend className="font-semibold">{t.coach}</legend>
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={faceVisible}
                  onChange={(e) => setFace(e.target.checked)}
                />
                {t.face}
              </label>
              {COACH_ITEMS.filter((k) => k !== "consent" || faceVisible).map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!!checks[k]}
                    onChange={(e) => setChecks((c) => ({ ...c, [k]: e.target.checked }))}
                  />
                  {t.items[k]}
                </label>
              ))}
              {faceVisible && (
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={blur}
                    onChange={(e) => setBlur(e.target.checked)}
                  />
                  {t.blur}
                </label>
              )}
              {!verdict.ok && verdict.needsBlur && (
                <p className="text-destructive">{t.needsBlur}</p>
              )}
              <p className="text-xs text-muted-foreground">{t.exif}</p>
              <Button type="button" size="sm" disabled={!verdict.ok} onClick={addPhoto}>
                {t.addPhoto}
              </Button>
            </fieldset>
          )}
          {photos.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">{t.photos(n(photos.length))}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            onClick={enqueue}
            disabled={title.trim().length < 2}
          >
            {t.queue}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            variant="outline"
            onClick={sync}
            disabled={busy || !online}
          >
            <RefreshCw className="size-4" aria-hidden />
            {busy ? t.syncing : t.sync}
          </Button>
        </div>
        {msg && (
          <p role="status" className="text-sm">
            {msg}
          </p>
        )}
      </div>

      <h3 className="mt-6 font-semibold">{t.center}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{t.empty}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((i) => (
            <li
              key={i.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3 text-sm"
            >
              <span className="font-semibold">{i.title}</span>
              <span className="flex flex-wrap items-center gap-2">
                <StateChip
                  tone={i.status === "conflict" || i.status === "failed" ? "danger" : "neutral"}
                >
                  {t.status[i.status]}
                </StateChip>
                {(i.status === "conflict" || i.status === "failed") && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        await resolveConflict(store, i, "retry");
                        await sync();
                      }}
                    >
                      {t.retry}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        await resolveConflict(store, i, "discard");
                        await refresh();
                      }}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      {t.discard}
                    </Button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
