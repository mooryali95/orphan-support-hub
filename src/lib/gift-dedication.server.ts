import { giftRelation, type GiftRelation } from "@/lib/gift-dedication";
import { callRpc, type RpcResult } from "@/lib/rpc-call";
import { logServerError } from "@/lib/server-log";

/**
 * حفظ الصلة بعد إنشاء العطاء. لا يوقف دفعاً ولا تعهّداً أبداً: إن تعذّر (هجرةٌ لم تصل، أو
 * قاعدةٌ لا تجيب) مضى الدفع كما كان، وكُتب في السجلّ أنه تعذّر، بلا الصلة نفسها.
 */
async function save(where: string, run: () => Promise<RpcResult<unknown>>): Promise<boolean> {
  try {
    const res = await run();
    if (res.ok) return true;
    logServerError(where, res.error, {});
  } catch (cause) {
    logServerError(where, cause, {});
  }
  return false;
}

/** دعم الضيف قبل دفعه، بمفتاح الخدمة. `null` («عنّي») لا يكتب شيئاً. */
export async function saveGuestDedication(
  db: unknown,
  guestId: string,
  relation: GiftRelation | null | undefined,
): Promise<GiftRelation | null> {
  const value = giftRelation(relation);
  if (!value) return null;
  const saved = await save("gift_dedication.guest", () =>
    callRpc(db, "guest_gift_dedication_set", { _guest: guestId, _relation: value }),
  );
  return saved ? value : null;
}

/** كفالةٌ أو تعهّدٌ لصاحب الجلسة، بجلسته هو. */
export async function saveMyDedication(
  client: unknown,
  source: "sponsorship" | "pledge",
  id: string,
  relation: GiftRelation | null | undefined,
): Promise<GiftRelation | null> {
  const value = giftRelation(relation);
  if (!value) return null;
  const saved = await save("gift_dedication.mine", () =>
    callRpc(client, "set_my_gift_dedication", { _source: source, _id: id, _relation: value }),
  );
  return saved ? value : null;
}
