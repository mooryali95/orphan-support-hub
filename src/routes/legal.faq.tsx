import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { LegalPage, Section } from "@/components/LegalPage";
import { brandFor, pageTitle } from "@/config/brand";
import { useLocale } from "@/lib/locale";

export const Route = createFileRoute("/legal/faq")({
  head: ({ match }) => {
    const l = match.context.locale ?? "ar";
    return {
      meta: [
        { title: pageTitle(l !== "ar" ? "FAQ" : "الأسئلة الشائعة", true, l) },
        { name: "description", content: brandFor(l).description },
      ],
    };
  },
  component: Faq,
});

function Faq() {
  const locale = useLocale();
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      {locale !== "ar" ? <FaqEn /> : <FaqAr />}
      <SiteFooter />
    </div>
  );
}

function FaqAr() {
  return (
    <LegalPage title="الأسئلة الشائعة" updated="2026-12-07" variant="faq">
      <Section title="ما الذي أدفع مقابله؟">
        <p>
          اشتراك شهري في برامج محدّدة تُقدَّم لليتيم: دعم دراسي أو تأهيل مهني أو دعم نفسي أو متابعة
          صحّية أو احتياج معيشي. ولكل برنامج وصف ومخرجات وسعر معلن، وما سُلِّم فعلاً يظهر في «أثري»
          بمستنده.
        </p>
      </Section>

      <Section title="هل هذا تبرّع؟">
        <p>
          نعم. الكفالة <strong>تبرّعٌ تطوّعي</strong> تقدّمه للندوة العالمية للشباب الإسلامي، مالكة
          المنصّة، لتصرفه على رعاية اليتيم الذي اخترته أو البرنامج الذي سمّيته (معيشةً وتعليماً
          وصحّة) عبر مكاتبها وشركائها الميدانيين. وكل مبلغٍ مربوطٌ بطفلٍ أو برنامج، وله فاتورة
          وإيصالٌ شهري، وما يُعتمد من تقارير المكتب يظهر في «أثري»، ويمكنك إيقاف الكفالة متى شئت.
        </p>
        <p>
          ولا تحسم المنصّة كون مبلغك زكاةً أو صدقة، ولا تصنّفه زكاةً تلقائياً؛ فإن نويتَه زكاةً
          فاسأل من تثق بعلمه عن استحقاق اليتيم لها. ولا تدّعي المنصّة اعتماداً أو تدقيقاً من جهةٍ
          خارجية.
        </p>
      </Section>

      <Section title="ماذا أرى من رحلة الطفل؟">
        <p>
          من صفحة كفالتك: برنامج التأهيل ومرحلته من ستّ (المفهوم، السمة، النظام، الأفعال، القياس،
          الأهلية)، والجلسات التي اجتازها وشهر كلٍّ منها، بجانب شهر الدفع نفسه، ونموّ أبعاد سماته
          بين أوّل قياسٍ وآخره. أمّا مخرجات الجلسات وملاحظات المشرف وتفاصيل السمات فتبقى للدائرة
          القريبة من الطفل، وتُطلب بإذن من الإدارة.
        </p>
      </Section>

      <Section title="كيف أعرف أن الملفّ حقيقي؟">
        <p>
          كل ملفّ ترفعه جهة ميدانية مسجّلة (مكتبٌ للندوة أو شريكٌ ميداني لها)، ومعه شهادة وفاة
          وإثبات وصاية على الأقل. والإدارة تفتح كل وثيقة وتوثّقها قبل النشر. والملف الذي لا يجتاز
          ذلك لا يُنشر.
        </p>
      </Section>

      <Section title="لماذا لا أرى صورة الطفل غالباً؟">
        <p>
          لأن الأصل عندنا هو <strong>عدم النشر</strong>. ولا تظهر صورة إلا بموافقة موثّقة من ولي
          الأمر، أو بصورة لا تُعرّف صاحبها. وحماية الطفل تسبق ما قد يكون أدعى للتعاطف.
        </p>
      </Section>

      <Section title="هل يمكنني التواصل مع الطفل؟">
        <p>
          لا. وهذا مقصود: التواصل المباشر يُنشئ علاقة غير محمية لطرفين أحدهما طفل. والتقارير
          المعتمدة هي القناة، وتمرّ بالجهة الميدانية والإدارة.
        </p>
      </Section>

      <Section title="متى تصلني التقارير؟">
        <p>
          لا موعد ثابت لها. تكتبها الجهة الميدانية، وتظهر في «أثري» بعد أن تعتمدها الإدارة، ومعها
          إشعارٌ داخل المنصّة.
        </p>
        <p data-reports-status="pending">
          <strong>قيد الاعتماد القانوني:</strong> ما تقوله هذه الصفحة عن التقارير مسودةٌ حتى تعتمدها
          الندوة.
        </p>
      </Section>

      <Section title="كيف أبلّغ عن قلقٍ على سلامة طفل؟">
        <p>
          من{" "}
          <Link to="/safeguarding" className="py-3">
            صفحة الإبلاغ عن قلقٍ يخصّ حماية طفل
          </Link>
          ، بحسابٍ أو بدونه. ولا يقرأ البلاغ إلا مسؤولو حماية الطفل. وإن كان الطفل في خطرٍ الآن
          فاتّصل بالطوارئ في بلدك أوّلاً.
        </p>
      </Section>

      <Section title="هل أستطيع الإلغاء؟">
        <p>
          نعم، في أي وقت من لوحتك، بلا رسوم ولا مساءلة، والكفالة الشهرية بلا حساب تُلغى من رابط
          إيصالها. ولا تنتهي فوراً: تبقى جاريةً حتى آخر الشهر الذي دفعته فيصل الطفلَ كاملاً، ثم
          تنتهي ولا يُحصَّل منك شيءٌ بعدها. وإن كان الظرف مؤقّتاً فكفالة التحويل البنكي تُوقَف شهراً
          إلى ثلاثة، أو يُخفَّض مبلغها.
        </p>
      </Section>

      <Section title="هل أحتاج حساباً لأكفل؟">
        <p>
          لا. تتصفّح الأطفال وتدفع دون حساب: الكفالة الشهرية لطفلٍ بعينه، أو دعمٌ لمرّة واحدة
          لمكانه. يصلك إيصالٌ برقمٍ يبدأ بـG على بريدك، وتحفظ كفالتك في حسابٍ متى شئت بالبريد نفسه
          الذي دفعت به. وقبل الحفظ ترى المبلغ والدولة والإيصال، ولا ترى اسم الطفل ولا صورته؛ فإن لم
          تحفظها خلال المدّة المذكورة في بريدك لم يُحصَّل منك شهرٌ ثانٍ.
        </p>
      </Section>

      <Section title="بأي عملة أدفع؟">
        <p>
          تتبع العملة بلدك أنت لا بلد الطفل، ويظهر بلدك في «أدفع من» ويمكنك تغييره. وطرق الدفع
          المتاحة هي المنشورة لبلدك. وحين لا تتوفّر طريقةٌ بعملة بلدك يُعرض المبلغ بعملتك تقريباً
          بجانب عملة التحصيل وتاريخ السعر، والمُلزِم هو مبلغ عملة التحصيل. ولا يُحوَّل مبلغك ولا
          يتغيّر دون علمك، والكفالة الشهرية تبقى بالمبلغ والعملة اللذين بدأت بهما.
        </p>
      </Section>

      <Section title="كيف يصل المال إلى الطفل؟">
        <p>
          تدفع لدى مزوّد الدفع، ثم يصل المبلغ إلى الندوة التي تحوّله إلى جهتها الميدانية في بلد
          الطفل. وفي «أثري» ترى لكل شهر حاله: دُفع، ثم حُوِّل، ثم وصل بمستند. وإن لم تتوفّر بعدُ
          طريقة دفعٍ إلكترونية لبلدك قالت لك صفحة الدعم ذلك صراحةً.
        </p>
      </Section>

      <Section title="إلى أين يذهب المال؟">
        <p>
          إلى البرامج المشترى بها، تُنفّذها الجهة الميدانية أو المنصّة. ولوحة الإدارة تعرض المحصَّل
          والمصروف والمتبقّي لكل ملفّ، وكل قرار مالي له أثر تدقيقي.
        </p>
      </Section>

      <Section title="أنا جهة ميدانية: كيف أنضمّ؟">
        <p>
          الباب لمكاتب الندوة وللجهات التي تعمل معها ميدانياً. سجّل حساباً، ثم من «بواباتي» اختر
          «سجّل جهة ميدانية». أدخل الاسم القانوني ورقم التسجيل أو الترخيص والدولة والعنوان والممثّل
          القانوني ووسيلة تواصل، وارفع شهادة التسجيل أو الترخيص. ولا تُعتمد الجهة، ولا تُرفع ملفّات
          أطفال، قبل أن تراجع الإدارة بياناتها ووثائقها.
        </p>
      </Section>
    </LegalPage>
  );
}

function FaqEn() {
  return (
    <LegalPage title="Frequently asked questions" updated="2026-12-07" variant="faq">
      <Section title="What am I paying for?">
        <p>
          A monthly subscription to specific programs delivered to the orphan: academic support,
          vocational qualification, psychosocial support, health follow-up or a living need. Each
          program has a published description, outcomes and price, and what was actually delivered
          shows in “My impact” with its document.
        </p>
      </Section>

      <Section title="Is this a donation?">
        <p>
          Yes. Sponsorship is a <strong>voluntary donation</strong> to the World Assembly of Muslim
          Youth (WAMY), which owns the platform. WAMY spends it on the care of the child you chose
          or the program you named (living costs, education and health) through its offices and
          field partners. Every amount is tied to a child or a program and comes with an invoice and
          a monthly receipt. The office's reports show in “My impact” once approved, and you can
          stop your sponsorship at any time.
        </p>
        <p>
          The platform does not decide whether your gift counts as zakat or sadaqah, and it does not
          classify it as zakat automatically. If you intend it as zakat, ask a scholar you trust
          whether the child is eligible. The platform claims no outside accreditation or audit.
        </p>
      </Section>

      <Section title="What do I see of the child's journey?">
        <p>
          On your sponsorship page: the qualification program and its stage out of six (concept,
          trait, system, actions, measurement, qualification), the sessions the child has passed and
          the month of each, right next to that month's payment, and how their trait dimensions have
          grown between the first and latest measurement. Session work, supervisor notes and trait
          details stay with the child's close circle and are available only with permission from the
          administration.
        </p>
      </Section>

      <Section title="How do I know a file is real?">
        <p>
          Every file is uploaded by a registered field organization (a WAMY office or field partner)
          with at least a death certificate and proof of guardianship. The administration opens and
          verifies every document before publishing. A file that doesn't pass isn't published.
        </p>
      </Section>

      <Section title="Why do I usually not see the child's photo?">
        <p>
          Because our default is <strong>not to publish</strong>. A photo appears only with
          documented consent from the guardian, or if it doesn't identify the child. Protecting the
          child comes before whatever might draw more sympathy.
        </p>
      </Section>

      <Section title="Can I contact the child?">
        <p>
          No, by design. Direct contact creates an unprotected relationship between two parties, one
          of whom is a child. Approved reports are the channel, and they pass through the care
          organization and the administration.
        </p>
      </Section>

      <Section title="When will I receive reports?">
        <p>
          There is no fixed date. The field organization writes them, and they show in “My impact”
          after the administration approves them, with a notification on the platform.
        </p>
        <p data-reports-status="pending">
          <strong>Pending legal approval:</strong> what this page says about reports is a draft
          until WAMY approves it.
        </p>
      </Section>

      <Section title="How do I report a concern about a child's safety?">
        <p>
          Use the{" "}
          <Link to="/safeguarding" className="py-3">
            child protection concern page
          </Link>
          , with or without an account. Only child protection officers read reports. If a child is
          in danger right now, call the emergency services in your country first.
        </p>
      </Section>

      <Section title="Can I cancel?">
        <p>
          Yes, at any time from your dashboard, with no fees and no questions; a monthly sponsorship
          paid without an account is cancelled from its receipt link. It does not stop instantly: it
          runs to the end of the month you already paid, so the child receives it in full, and
          nothing is charged after that. If the pause is temporary, a bank-transfer sponsorship can
          be paused for one to three months or have its amount lowered.
        </p>
      </Section>

      <Section title="Do I need an account to sponsor?">
        <p>
          No. You browse the children and pay without an account: a monthly sponsorship of one
          specific child, or a one-off gift to their place. A receipt numbered with G arrives by
          email, and you can keep your sponsorship in an account whenever you like, with the same
          email you paid with. Until then you see the amount, the country and the receipt, never the
          child's name or photo; if you do not keep it within the time stated in your email, no
          second month is charged.
        </p>
      </Section>

      <Section title="Which currency do I pay in?">
        <p>
          The currency follows your country, not the child's. Your country appears under “Paying
          from” and you can change it. The payment methods offered are those published for your
          country. When none charges in your currency, an approximate figure in your currency is
          shown next to the charge currency and the rate date, and the charge currency is the
          binding amount. Your amount is never converted or changed without your knowledge, and a
          monthly sponsorship keeps the amount and currency it started with.
        </p>
      </Section>

      <Section title="How does the money reach the child?">
        <p>
          You pay with the payment provider; the amount reaches WAMY, which transfers it to its
          field organization in the child's country. In “My impact” each month shows its state:
          paid, transferred, then delivered with a document. If no online payment method is
          available for your country yet, the support page says so plainly.
        </p>
      </Section>

      <Section title="Where does the money go?">
        <p>
          To the programs it pays for, delivered by the field organization or the platform. The
          administration dashboard shows what was collected, spent and remaining for each file, and
          every financial decision leaves an audit trail.
        </p>
      </Section>

      <Section title="I'm a field organization: how do we join?">
        <p>
          Registration is for WAMY's offices and the organizations that work with it in the field.
          Create an account, then choose “Register a field organization” under “My portals”. Enter
          the legal name, registration or licence number, country, address, legal representative and
          a contact, and upload the registration certificate or licence. The organization is not
          approved, and cannot upload children's files, until the administration has reviewed its
          details and documents.
        </p>
      </Section>
    </LegalPage>
  );
}
