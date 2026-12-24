import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Snowflake } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  FREEZE_CODES,
  type FreezeCode,
  getSecuritySwitches,
  setOrphanFrozen,
  setSsoDisabled,
} from "@/lib/kill-switch.functions";
import { defineCopy, useCopy } from "@/lib/locale";
import { SELECT } from "../shared";
import { useErr } from "./shared";

export const KILL_COPY = defineCopy("admin/kill-switches", {
  ar: {
    ssoTitle: "الدخول من منصّة الندوة",
    ssoOn: "مفتوح: يدخل المستخدمون برابط الإطلاق من منصّة الندوة.",
    ssoOff: "موقوف: روابط الإطلاق تُرفض، والدخول المعتاد باقٍ.",
    ssoLabel: "إيقاف الدخول من منصّة الندوة",
    saved: "حُفظ.",
    freezeTitle: "تجميد الملف",
    freezeHint:
      "يوقف كتابة المصادر، والكفالات الجديدة، والخصم الشهري من الكفالات القائمة، ويُخرج الطفل من التحويلات حتى يُرفع. ولا تنتهي كفالةٌ بالتجميد وحده.",
    code: "السبب",
    codes: { review: "قيد المراجعة", documents: "وثائق ناقصة", safeguarding: "حماية الطفل" },
    whoLifts: "الوثائق الناقصة ترفعها الإدارة، وما سواها يرفعه مسؤول الحماية.",
    officerLifts: "يرفع هذا الإيقاف مسؤول الحماية.",
    note: "ملاحظة",
    errors: {
      officer_only: "يرفع هذا الإيقاف مسؤول الحماية.",
      already_frozen: "هذا الملفّ قيد المراجعة من قبل. لم يتغيّر شيء.",
      not_frozen: "رُفع الإيقاف من قبل.",
      note_required: "اكتب ملاحظة، حتى 500 حرف.",
      bad_code: "اختر سبباً من القائمة.",
    } as Record<string, string>,
    freeze: "جمّد الملف",
    unfreeze: "ارفع التجميد",
  },
  en: {
    ssoTitle: "Sign-in from WAMY's platform",
    ssoOn: "Open: users sign in with launch links from WAMY's platform.",
    ssoOff: "Paused: launch links are refused; regular sign-in still works.",
    ssoLabel: "Pause sign-in from WAMY's platform",
    saved: "Saved.",
    freezeTitle: "Freeze this file",
    freezeHint:
      "Stops source writes, new sponsorships and the monthly charge of existing ones, and keeps the child out of transfers until it is lifted. A freeze alone ends no sponsorship.",
    code: "Reason",
    codes: {
      review: "Under review",
      documents: "Missing documents",
      safeguarding: "Child protection",
    },
    whoLifts: "The admin team lifts a missing documents hold; a safeguarding officer lifts others.",
    officerLifts: "A safeguarding officer lifts this hold.",
    note: "Note",
    errors: {
      officer_only: "A safeguarding officer lifts this hold.",
      already_frozen: "This file is already under review. Nothing changed.",
      not_frozen: "The hold was already lifted.",
      note_required: "Write a note, up to 500 characters.",
      bad_code: "Choose a reason from the list.",
    } as Record<string, string>,
    freeze: "Freeze file",
    unfreeze: "Lift freeze",
  },
});

/** مفتاح إيقاف دخول الندوة: للإدارة وحدها، فيختفي لغيرها. */
export function SsoSwitchCard() {
  const c = useCopy(KILL_COPY);
  const err = useErr();
  const qc = useQueryClient();
  const read = useServerFn(getSecuritySwitches);
  const write = useServerFn(setSsoDisabled);
  const q = useQuery({
    queryKey: ["security-switches", null],
    queryFn: () => read({ data: { orphan: null } }),
  });
  const m = useMutation({
    mutationFn: (disabled: boolean) => write({ data: { disabled } }),
    onSuccess: (res) => {
      if (!res.ok) return void toast.error(err(res.error));
      toast.success(c.saved);
      void qc.invalidateQueries({ queryKey: ["security-switches"] });
    },
  });
  if (!q.data?.ok) return null;
  const off = q.data.data.sso_disabled;
  return (
    <section className="rounded-2xl border border-border p-4" aria-labelledby="sso-switch-h">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h4 id="sso-switch-h" className="font-bold">
            {c.ssoTitle}
          </h4>
          <p className="mt-1 text-sm text-muted-foreground">{off ? c.ssoOff : c.ssoOn}</p>
        </div>
        <Switch
          aria-label={c.ssoLabel}
          checked={off}
          disabled={m.isPending}
          onCheckedChange={(v) => m.mutate(v)}
        />
      </div>
    </section>
  );
}

/** تجميد ملفّ طفلٍ من بطاقة الملف: للإدارة وحدها. */
export function FreezeControl({ id }: { id: string }) {
  const c = useCopy(KILL_COPY);
  const err = useErr();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [code, setCode] = useState<FreezeCode>("review");
  const read = useServerFn(getSecuritySwitches);
  const write = useServerFn(setOrphanFrozen);
  const q = useQuery({
    queryKey: ["security-switches", id],
    queryFn: () => read({ data: { orphan: id } }),
  });
  const m = useMutation({
    mutationFn: (frozen: boolean) => write({ data: { orphan: id, frozen, reason, code } }),
    onSuccess: (res) => {
      if (!res.ok) return void toast.error(c.errors[res.error] ?? err(res.error));
      toast.success(c.saved);
      setReason("");
      void qc.invalidateQueries({ queryKey: ["security-switches", id] });
    },
  });
  if (!q.data?.ok) return null;
  const frozen = q.data.data.frozen;
  return (
    <section className="mt-4 rounded-2xl border border-border p-4" aria-labelledby="freeze-h">
      <h4 id="freeze-h" className="flex items-center gap-2 font-bold">
        <Snowflake className="size-4" aria-hidden="true" />
        {c.freezeTitle}
      </h4>
      <p className="mt-1 text-sm text-muted-foreground">{c.freezeHint}</p>
      {frozen ? (
        <>
          <p className="mt-3 text-sm font-semibold">{c.codes[frozen.code]}</p>
          {frozen.reason && (
            <p className="mt-1 text-sm">
              <bdi dir="auto">{frozen.reason}</bdi>
            </p>
          )}
          {frozen.can_lift ? (
            <Button
              className="mt-3 min-h-11"
              variant="outline"
              disabled={m.isPending}
              onClick={() => m.mutate(false)}
            >
              {c.unfreeze}
            </Button>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">{c.officerLifts}</p>
          )}
        </>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{c.code}</span>
            <select
              className={SELECT}
              value={code}
              onChange={(e) => setCode(e.target.value as FreezeCode)}
            >
              {FREEZE_CODES.map((k) => (
                <option key={k} value={k}>
                  {c.codes[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-semibold">{c.note}</span>
            <Input
              className="h-11"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <p className="text-sm text-muted-foreground">{c.whoLifts}</p>
          <Button
            className="min-h-11"
            variant="destructive"
            disabled={m.isPending || reason.trim().length === 0}
            onClick={() => m.mutate(true)}
          >
            {c.freeze}
          </Button>
        </div>
      )}
    </section>
  );
}
