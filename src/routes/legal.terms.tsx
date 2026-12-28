import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { LegalPage, Section } from "@/components/LegalPage";
import { brandFor, pageTitle } from "@/config/brand";
import { copyOf, defineCopy, useLocale } from "@/lib/locale";

/* the head reads its own small copy, so the page text stays out of the shared entry */
const HEAD = defineCopy("routes/legal.terms.head", {
  ar: {
    title: "شروط الاستخدام",
    description: (name: string) =>
      `شروط استخدام منصّة ${name}: الكفالة المادية لطفلٍ بعينه بمبلغٍ شهريّ معلن لكل دولة، والتأهيل والدعم العيني، والدفع دون حساب، والإلغاء والاسترداد، وخصوصية الطفل.`,
  },
  en: {
    title: "Terms of use",
    description: (name: string) =>
      `${name}'s terms of use: financial sponsorship of one specific child at a monthly amount published per country, training and in-kind support, paying without an account, cancelling and refunds, and the child's privacy.`,
  },
});

export const Route = createFileRoute("/legal/terms")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    const h = copyOf(HEAD, l);
    return {
      meta: [
        { title: pageTitle(h.title, true, l) },
        { name: "description", content: h.description(brandFor(l).name) },
      ],
    };
  },
  component: Terms,
});

/** this text's version and dates; a new version gets a new number and date (clause on changes) */
const VERSION = "2.0";
const UPDATED = "2026-12-08";
const EFFECTIVE = "2026-12-08";

const LINK = "font-semibold text-primary underline underline-offset-4";

function Terms() {
  const locale = useLocale();
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      {locale !== "ar" ? <TermsEn /> : <TermsAr />}
      <SiteFooter />
    </div>
  );
}

function TermsAr() {
  return (
    <LegalPage
      title="شروط الاستخدام"
      updated={UPDATED}
      effective={EFFECTIVE}
      version={VERSION}
      intro="باستخدامك المنصّة فأنت توافق على ما يلي. اقرأه، فهو يحدّد ما تدعمه وما نلتزم به."
    >
      <Section title="ما تدعمه بالضبط">
        <p>
          <strong>الكفالة المادية</strong> هي دائماً لطفلٍ واحدٍ بعينه، تختاره من الأطفال المنتظرين
          كافلاً، بمبلغٍ شهريّ تُعلنه المنصّة لكل دولة. ويكون المبلغ المعلن إمّا{" "}
          <strong>حدّاً أدنى</strong> لك أن تزيد عليه، أو <strong>مبلغاً ثابتاً</strong> لا يُزاد
          ولا يُنقص، ويُبيَّن لك أيّهما قبل الدفع.
        </p>
        <p>
          وتبقى كفالتك <strong>بالمبلغ والعملة اللذين بدأت بهما</strong>: لا يغيّرهما تغييرُ المبلغ
          المعلن بعد ذلك، ولا يُعاد تحويلهما إلى عملةٍ أخرى دون موافقتك.
        </p>
        <p>وتستطيع كذلك أن تدعم:</p>
        <ul>
          <li>
            <strong>التأهيل:</strong> برامج تأهيل لطفلٍ أو مجموعة أطفال أو منطقة.
          </li>
          <li>
            <strong>الدعم العيني:</strong> ما يجهّزه المكتب المحلي ويسلّمه بمستند في طفلٍ أو مجموعة
            أو منطقة أو دولة.
          </li>
          <li>
            <strong>دعماً لمرّة واحدة دون حساب:</strong> من نافذة الدعم نفسها.
          </li>
        </ul>
        <p>
          <strong>لا تحويل للمبالغ:</strong> يُحصَّل المبلغ بالعملة التي اخترتها أو المعروضة للدفع.
          وما يظهر بعملة بلدك مسبوقاً بالعلامة «≈» تقديرٌ للاطّلاع فقط بسعرٍ وتاريخٍ معلنين،
          والملزِم هو المبلغ بعملة التحصيل.
        </p>
        <p>
          وما يُعتمد من <strong>تقارير الأثر</strong> عمّا سُلِّم فعلاً يظهر في «أثري» بعد مراجعته.
        </p>
        <p data-reports-status="pending">
          <strong>قيد الاعتماد القانوني:</strong> سطر التقارير أعلاه مسودةٌ حتى تعتمده الندوة.
        </p>
      </Section>

      <Section title="الأدوار">
        <ul>
          <li>
            <strong>الكافل أو الداعم:</strong> يختار الطفل أو وجهة الدعم، ويسدّد، ويتابع الأثر.
          </li>
          <li>
            <strong>مكاتب الندوة وفرق الدول:</strong> ترفع ملفّات الأطفال بوثائقها، وتقارير التسليم
            والأثر، وهي مسؤولة عن صحّة ما ترفعه. وكلّ تغييرٍ حرج يعتمده شخصٌ غير من رفعه.
          </li>
          <li>
            <strong>وليّ الأمر:</strong> يُبدي موافقته على ما يخصّ الطفل، وتسجّلها الإدارة.
          </li>
          <li>
            <strong>الإدارة:</strong> تراجع وتعتمد وتوثّق، ولا يُنشر ملفّ ولا تقرير قبل اعتماده.
          </li>
        </ul>
      </Section>

      <Section title="الدفع دون حساب">
        <ul>
          <li>لا يتوقّف الدفع على التسجيل: تدفع على صفحة مزوّد الدفع، وتعود منها إلى إيصالك.</li>
          <li>
            قبل ربط الدعم بحساب ترى المبلغ والوجهة والإيصال، ولا ترى بيانات طفل. وتربطه بحسابك
            لاحقاً ببريدك الذي دفعت به.
          </li>
          <li>
            الكفالة الشهرية لطفلٍ دون حساب: يُحجز الطفل لك من أوّل دفعة مؤكَّدة، ولا تُحصَّل دفعةٌ
            ثانية حتى تربطها بحساب. فإن لم تربطها خلال <strong>25 يوماً</strong> أوقفنا الاشتراك ولم
            نحصّل شيئاً بعده.
          </li>
        </ul>
      </Section>

      <Section title="الاشتراك والإلغاء">
        <ul>
          <li>الكفالة الشهرية تتجدّد كل شهر حتى تُلغيها.</li>
          <li>
            <strong>الإلغاء متاحٌ في أي وقت</strong> من لوحتك، ويسري من الدورة التالية.
          </li>
          <li>
            ومن دفع دون حساب يُلغي اشتراكه الشهري <strong>دون حساب</strong> من رابط إيصاله.
          </li>
          <li>الشهر المدفوع يُستكمل تسليمه، ولا يُسترد بعد التسليم.</li>
        </ul>
      </Section>

      <Section title="الاسترداد">
        <ul>
          <li>
            <strong>الردّ الجزئي</strong> يُعيد إليك جزءاً من دفعة، ويبقى ما لا يُردّ منها دعماً
            قائماً.
          </li>
          <li>
            <strong>الردّ الكامل</strong> يُعيد إليك الدفعة كلّها، وينتهي به الدعم المرتبط بها.
          </li>
          <li>
            وإن تعذّر تسليم دعمٍ لسببٍ من عندنا،{" "}
            <strong>يُردّ إليك أو يُعرض عليك بديلٌ بموافقتك</strong>، ولا يُنقل إلى وجهةٍ أخرى دون
            موافقتك.
          </li>
          <li>ويصلك إشعارٌ بكلّ ردٍّ بمبلغه وعملته.</li>
        </ul>
        <p data-refund-status="pending">
          <strong>قيد الاعتماد القانوني:</strong> سياسة الاسترداد أعلاه مسودةٌ حتى تعتمدها الندوة،
          ولا تُعدّ نصاً نهائياً قبل ذلك.
        </p>
      </Section>

      <Section title="ما لا نضمنه وحدود المسؤولية">
        <p>
          نلتزم <strong>بتسليم الدعم</strong> ومتابعته والإبلاغ عنه. ولا نضمن نتيجةً تعليمية أو
          صحّية بعينها، فتلك تتوقّف على الطفل وظروفه، ولا يملك أحدٌ أن يعِد بها.
        </p>
        <p>
          وفي حدود ما يسمح به النظام، لا نُسأل عن ضررٍ غير مباشر، ولا عن انقطاعٍ لا يد لنا فيه من
          مزوّد دفعٍ أو اتصال، ولا تتجاوز مسؤوليتنا ما دفعته عن الدعم محلّ المطالبة.
        </p>
      </Section>

      <Section title="خصوصية الطفل: التزامٌ عليك">
        <p>ما تراه من بيانات الأطفال مقدَّمٌ لغرض الكفالة وحده. ويُمنع منعاً باتّاً:</p>
        <ul>
          <li>نشر صور الأطفال أو بياناتهم خارج المنصّة.</li>
          <li>محاولة التواصل المباشر مع الطفل أو أسرته خارج القنوات الرسمية.</li>
          <li>استعمال البيانات لأي غرضٍ تجاري أو دعائي.</li>
        </ul>
        <p>ومخالفة هذا البند تُنهي حسابك فوراً، وقد تترتّب عليها مسؤولية نظامية.</p>
      </Section>

      <Section title="الاستخدام المقبول">
        <ul>
          <li>لا محاولات لتجاوز الصلاحيات أو الوصول إلى بياناتٍ ليست لك.</li>
          <li>لا رفع بياناتٍ كاذبة أو وثائق مزوّرة.</li>
          <li>لا إساءة استعمالٍ آليّ للمنصّة.</li>
        </ul>
      </Section>

      <Section title="الحساب وإنهاؤه">
        <p>
          يُشترط لفتح حساب أن تكون قد أتممت <strong>18 عاماً</strong>. ولك أن تُغلق حسابك متى شئت.
          ولنا أن نعلّقه إن خولفت هذه الشروط، مع إشعارك بالسبب، إلا حين يكون الإشعار نفسه ضارّاً
          بطفل.
        </p>
      </Section>

      <Section title="الخصوصية">
        <p>
          كيف نجمع بياناتك وبيانات الأطفال ونحفظها ومن يراها مبيَّنٌ في{" "}
          <Link to="/legal/privacy" className={LINK}>
            سياسة الخصوصية
          </Link>
          ، وهي جزءٌ من هذه الشروط.
        </p>
      </Section>

      <Section title="ملكية المنصّة">
        <p data-brand-rights>{brandFor("ar").ownerRights}</p>
      </Section>

      <Section title="تعديل هذه الشروط">
        <p>
          قد نعدّل هذه الشروط. ويُنشر كلّ تعديلٍ هنا برقم إصدارٍ وتاريخ نفاذٍ جديدين، ونُبلغك
          بالتعديل الجوهري قبل نفاذه. ولا يغيّر أيّ تعديلٍ مبلغَ كفالةٍ قائمة ولا عملتها دون
          موافقتك.
        </p>
      </Section>

      <Section title="القانون الحاكم">
        <p data-governing-law-status="pending">
          <strong>قيد الاعتماد القانوني:</strong> القانون الحاكم وجهة الفصل في النزاعات يُحدَّدان
          حين تعتمدهما الندوة، ويُنشران هنا في إصدارٍ جديد.
        </p>
      </Section>

      <Section title="التواصل">
        <p>
          لأي سؤالٍ أو شكوى استعمل{" "}
          <Link to="/contact" className={LINK}>
            نموذج التواصل
          </Link>
          . ولأسئلة البيانات والخصوصية راجع{" "}
          <Link to="/legal/privacy" className={LINK}>
            سياسة الخصوصية
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}

function TermsEn() {
  return (
    <LegalPage
      title="Terms of use"
      binding
      updated={UPDATED}
      effective={EFFECTIVE}
      version={VERSION}
      intro="By using the platform you agree to the following. Please read it: it defines what you support and what we commit to."
    >
      <Section title="What exactly you support">
        <p>
          <strong>Financial sponsorship</strong> is always for one specific child, whom you choose
          from the children waiting for a sponsor, at a monthly amount the platform publishes for
          each country. The published amount is either a <strong>minimum</strong> you may give more
          than, or a <strong>fixed amount</strong>, and you are told which before you pay.
        </p>
        <p>
          Your sponsorship <strong>keeps the amount and currency it started with</strong>: a later
          change to the published amount does not change them, and they are never converted to
          another currency without your consent.
        </p>
        <p>You can also support:</p>
        <ul>
          <li>
            <strong>Training:</strong> qualification programmes for a child, a group of children or
            a region.
          </li>
          <li>
            <strong>In-kind support:</strong> what the local office prepares and delivers, with a
            document, to a child, a group, a region or a country.
          </li>
          <li>
            <strong>One-off support without an account:</strong> from the support sheet itself.
          </li>
        </ul>
        <p>
          <strong>No conversion:</strong> the amount is charged in the currency you chose or the one
          shown for payment. A figure in your local currency marked «≈» is indicative only, at a
          stated rate and date; the binding amount is the one in the charge currency.
        </p>
        <p>
          Approved <strong>impact reports</strong> on what was actually delivered show in “My
          impact” after they are reviewed.
        </p>
        <p data-reports-status="pending">
          <strong>Pending legal approval:</strong> the line on reports above is a draft until WAMY
          approves it.
        </p>
      </Section>

      <Section title="Roles">
        <ul>
          <li>
            <strong>Sponsor or supporter:</strong> chooses the child or the destination of the
            support, pays, and follows the impact.
          </li>
          <li>
            <strong>WAMY offices and country teams:</strong> upload children's files with their
            documents, and delivery and impact reports, and are responsible for the accuracy of what
            they upload. Every critical change is approved by someone other than its uploader.
          </li>
          <li>
            <strong>Guardian:</strong> expresses consent on what concerns the child, and the
            administration records it.
          </li>
          <li>
            <strong>Administration:</strong> reviews, approves and documents. No file or report is
            published before its approval.
          </li>
        </ul>
      </Section>

      <Section title="Paying without an account">
        <ul>
          <li>
            Payment never waits for sign-up: you pay on the payment provider's page and receive a
            receipt with a private link.
          </li>
          <li>
            Before the support is linked to an account you see the amount, the destination and the
            receipt, never a child's details. You link it to your account later with the email you
            paid with.
          </li>
          <li>
            Monthly sponsorship of a child without an account: the child is reserved for you from
            the first confirmed payment, and no second payment is charged until you link it to an
            account. If you do not link it within <strong>25 days</strong>, we stop the subscription
            and charge nothing after that.
          </li>
        </ul>
      </Section>

      <Section title="Subscription and cancellation">
        <ul>
          <li>A monthly sponsorship renews each month until you cancel it.</li>
          <li>
            <strong>You can cancel at any time</strong> from your dashboard; it takes effect from
            the next cycle.
          </li>
          <li>
            If you paid without an account, you cancel the monthly subscription{" "}
            <strong>without an account</strong> from your receipt link.
          </li>
          <li>A paid month is delivered in full and is not refunded once delivered.</li>
        </ul>
      </Section>

      <Section title="Refunds">
        <ul>
          <li>
            A <strong>partial refund</strong> returns part of a payment to you, and the rest remains
            support.
          </li>
          <li>
            A <strong>full refund</strong> returns the whole payment, and the support tied to it
            ends.
          </li>
          <li>
            If support cannot be delivered for a reason on our side,{" "}
            <strong>it is refunded to you, or an alternative is offered with your consent</strong>;
            it is never moved to another destination without your consent.
          </li>
          <li>You are notified of every refund, with its amount and currency.</li>
        </ul>
        <p data-refund-status="pending">
          <strong>Pending legal approval:</strong> the refund terms above are a draft until WAMY
          approves them, and are not final before then.
        </p>
      </Section>

      <Section title="What we don't guarantee, and limits of liability">
        <p>
          We commit to <strong>delivering the support</strong>, following it up and reporting on it.
          We don't guarantee a particular educational or health outcome; that depends on the child
          and their circumstances, and no one can promise it.
        </p>
        <p>
          To the extent the law allows, we are not liable for indirect loss, or for an outage beyond
          our control at a payment provider or a network, and our liability does not exceed what you
          paid for the support in question.
        </p>
      </Section>

      <Section title="The child's privacy: your obligation">
        <p>
          Children's data you see is provided for the purpose of sponsorship only. It is strictly
          forbidden to:
        </p>
        <ul>
          <li>Publish children's photos or data outside the platform.</li>
          <li>Try to contact the child or their family directly outside official channels.</li>
          <li>Use the data for any commercial or promotional purpose.</li>
        </ul>
        <p>Breaching this clause ends your account immediately and may carry legal liability.</p>
      </Section>

      <Section title="Acceptable use">
        <ul>
          <li>No attempts to bypass permissions or access data that isn't yours.</li>
          <li>No uploading false data or forged documents.</li>
          <li>No automated abuse of the platform.</li>
        </ul>
      </Section>

      <Section title="Your account and closing it">
        <p>
          You must be at least <strong>18 years old</strong> to open an account. You may close your
          account whenever you wish. We may suspend it if these terms are breached, and tell you
          why, unless telling you would itself harm a child.
        </p>
      </Section>

      <Section title="Privacy">
        <p>
          How we collect, keep and show your data and children's data is set out in the{" "}
          <Link to="/legal/privacy" className={LINK}>
            privacy policy
          </Link>
          , which forms part of these terms.
        </p>
      </Section>

      <Section title="Ownership of the platform">
        <p data-brand-rights>{brandFor("en").ownerRights}</p>
      </Section>

      <Section title="Changes to these terms">
        <p>
          We may change these terms. Every change is published here with a new version number and
          effective date, and we tell you about a material change before it takes effect. No change
          alters the amount or currency of an existing sponsorship without your consent.
        </p>
      </Section>

      <Section title="Governing law">
        <p data-governing-law-status="pending">
          <strong>Pending legal approval:</strong> the governing law and the forum for disputes are
          set once WAMY approves them, and are published here in a new version.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          For any question or complaint, use the{" "}
          <Link to="/contact" className={LINK}>
            contact form
          </Link>
          . For data and privacy questions, see the{" "}
          <Link to="/legal/privacy" className={LINK}>
            privacy policy
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
