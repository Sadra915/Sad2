export type NpcId = "akbari" | "khoei" | "rahmani" | "zakeri" | "tavakoli" | "writing";
export type MiniGameType = "math" | "robotics" | "writing" | "volleyball" | "football" | "basketball";
export interface StoryEvent {
  title: string;
  text: string;
  role?: string;
  minigame?: MiniGameType;
  ending?: boolean;
  toast?: string;
}
export class StorySystem {
  private step = 0;
  private hasScrewdriver = false;
  private hasLetter = false;
  private metTavakoli = false;
  private journal: string[] = [
    "امروز قرار بود یک روز معمولی باشد؛ اما خبر رفتن دبیر خوئی همه‌چیز را عوض کرده است."
  ];

  getStep(): number { return this.step; }
  getJournal(): string[] { return [...this.journal]; }
  getObjective(): { title: string; description: string; progress: number; step: string } {
    const objectives = [
      { title: "اولین زنگ؛ کلاس ریاضی", description: "به کلاس روباز برو و از آزمون غیرمنتظرهٔ دبیر اکبری جان سالم به در ببر.", progress: 10, step: "فصل ۱ · زنگ اول" },
      { title: "یک پیچ‌گوشتی گمشده", description: "ابزار افتاده کنار کارگاه را پیدا کن و برای دبیر رحمانی ببر.", progress: 28, step: "فصل ۱ · کارگاه" },
      { title: "راز حرف‌های توکلی", description: "با معاون توکلی حرف بزن و بعد برای مسابقهٔ نگارش به دبیر نگارش سر بزن.", progress: 48, step: "فصل ۱ · حرف‌های ناگفته" },
      { title: "نامه‌ای برای خوئی", description: "نامه‌ای بنویس و آن را پیش دبیر خوئی ببر؛ شاید آخرین فرصت باشد.", progress: 70, step: "فصل ۱ · خداحافظی" },
      { title: "آخرین مسیر", description: "به پایانهٔ شهر برو و سرنخ آخر را پیدا کن.", progress: 88, step: "فصل ۱ · پس از زنگ آخر" },
      { title: "فصل اول تمام شد", description: "پایان فصل اول؛ بعضی سؤال‌ها هنوز جواب ندارند.", progress: 100, step: "فصل ۱ · پایان" }
    ];
    return objectives[Math.min(this.step, objectives.length - 1)];
  }

  interact(id: NpcId): StoryEvent {
    if (id === "akbari") {
      if (this.step === 0) return {
        title: "دبیر اکبری · ریاضی",
        role: "کلاس ریاضی",
        text: "«بالاخره تشریف آوردی؟ دفترت کجاست؟ این‌جا کلاس ریاضیه، نه سالن استراحت! سه سؤال می‌پرسم. اگر جواب ندی، خودت می‌دونی و تخته و پاک‌کن...»",
        minigame: "math"
      };
      return { title: "دبیر اکبری", role: "ریاضی", text: "«فکر کردی چون یک بار جواب دادی، ریاضی تموم شد؟ برو سراغ کارت؛ زنگ بعدی هم ازت سؤال دارم!»" };
    }
    if (id === "rahmani") {
      if (this.step === 1 && !this.hasScrewdriver) return {
        title: "دبیر رحمانی · کار و فناوری", role: "کارگاه فناوری",
        text: "«سلام قهرمان! می‌خواستم ربات کوچولوی کلاس رو راه بندازم، ولی پیچ‌گوشتی‌ام گم شده. فکر کنم کنار میز ابزار افتاده باشه. پیداش کردی برام بیار، با هم درستش می‌کنیم.»"
      };
      if (this.step === 1 && this.hasScrewdriver) return {
        title: "دبیر رحمانی · کار و فناوری", role: "کارگاه فناوری",
        text: "«آفرین! دقیقاً همون بود. حالا سه مدار رو به ترتیب درست وصل کنیم. عجله نکن؛ توی کار فنی، حوصله از زور بازو مهم‌تره.»",
        minigame: "robotics"
      };
      return { title: "دبیر رحمانی", role: "کار و فناوری", text: "«هر وقت خواستی چیزی بسازی یا تعمیر کنی، کارگاه مال خودته. فقط آخر کار ابزارها رو سر جاشون بذار!»" };
    }
    if (id === "tavakoli") {
      this.metTavakoli = true;
      return {
        title: "معاون توکلی", role: "دفتر معاونت",
        text: this.step < 3
          ? "«ببین عزیزم، زندگی مثل دفتر حضور و غیابه؛ بعضی اسم‌ها رو با خودکار می‌نویسن، بعضی‌ها رو با مداد... راستی، شنیدی آقای خوئی به‌زودی می‌ره آلمان؟ امروز خیلی‌ها می‌خوان باهاش خداحافظی کنن. فقط نذار ذاکری بفهمه از کلاس در رفتی!»"
          : "«من امروز یک خواب عجیب دیدم؛ یک زنگ مدرسه که صداش از خیلی دور می‌اومد. بی‌خیال، برو پیش آقای خوئی. بعضی خداحافظی‌ها رو نباید گذاشت برای فردا.»"
      };
    }
    if (id === "writing") {
      if (this.step === 2) return {
        title: "دبیر نگارش", role: "کلاس نگارش",
        text: "«موضوع امروز ساده است: برای کسی که قرار است از ما دور شود، نامه‌ای بنویس که بعد از خواندنش بداند فراموش نشده. جمله‌هایت باید از دل بیایند، نه از حفظیات کتاب.»",
        minigame: "writing"
      };
      return { title: "دبیر نگارش", role: "کلاس نگارش", text: "«گاهی یک جملهٔ درست، از ده‌ها صفحه حرف زدن اثر بیشتری دارد. به این فکر کن که چه چیزی را می‌خواهی در ذهن آدم‌ها باقی بگذاری.»" };
    }
    if (id === "khoei") {
      if (this.step < 3) return {
        title: "دبیر خوئی", role: "کارگاه فناوری",
        text: "«می‌دونم خبر رفتنم ناراحتتون کرده. من هم به این مدرسه و شما عادت کرده‌ام. هنوز چند روز فرصت هست؛ قول بده از این فرصت برای یاد گرفتن و ساختن خاطره استفاده کنی.»"
      };
      if (this.step === 3 && this.hasLetter) {
        this.step = 4;
        this.journal.push("نامه‌ام را به دبیر خوئی دادم. لبخند زد، اما وقتی دربارهٔ مسیر آلمان حرف زد، برای لحظه‌ای سکوت کرد.");
        return {
          title: "آخرین گفت‌وگو با دبیر خوئی", role: "حیاط مدرسه",
          text: "خوئی نامه را با دقت تا کرد و در جیبش گذاشت. «این رو با خودم می‌برم. شاید وقتی رسیدم براتون جواب نوشتم. مراقب همدیگه باشید و قدر روزهایی رو که کنار هم هستید بدونید.» زنگ خورد. بچه‌ها دورش جمع شدند. او دست تکان داد؛ هیچ‌کس نمی‌دانست این آخرین دیدارشان خواهد بود.",
          toast: "مأموریت جدید: پایانهٔ شهر"
        };
      }
      return { title: "دبیر خوئی", role: "حیاط مدرسه", text: "«ممنون که این‌قدر به من لطف دارید. امیدوارم هرجا هستم، خبر موفقیت‌هاتون به گوشم برسه.»" };
    }
    if (id === "zakeri") return {
      title: "مدیر ذاکری", role: "دفتر مدیریت",
      text: "«اینجا چه خبره؟ چرا توی حیاط می‌چرخی؟ زنگ که خورد باید سر کلاس باشی! من این چوب رو برای تزئین دستم نگرفتم... زود باش برو سر جات!»"
    };
    return { title: "گفت‌وگو", text: "فعلاً حرفی برای گفتن نیست." };
  }

  collectScrewdriver(): StoryEvent {
    if (this.step !== 1 || this.hasScrewdriver) return {
      title: "ابزار کارگاه", text: "یک پیچ‌گوشتی قدیمی کنار جعبه‌ابزار افتاده بود."
    };
    this.hasScrewdriver = true;
    this.journal.push("پیچ‌گوشتی گمشده را کنار کارگاه پیدا کردم؛ باید آن را به دبیر رحمانی برسانم.");
    return { title: "وسیله پیدا شد", role: "کارگاه", text: "پیچ‌گوشتی را برداشتی. حالا آن را به دبیر رحمانی بده.", toast: "پیچ‌گوشتی به کوله‌پشتی اضافه شد." };
  }

  completeMinigame(kind: MiniGameType, won: boolean): StoryEvent {
    if (!won) return { title: "دوباره تلاش کن", text: "این بار نشد؛ نگران نباش. دوباره امتحان کن یا بعداً برگرد." };
    if (kind === "math" && this.step === 0) {
      this.step = 1;
      this.journal.push("از آزمون ریاضی اکبری جان سالم به در بردم. رحمانی برای تعمیر ربات کارگاه کمک می‌خواهد.");
      return { title: "زنگ ریاضی تمام شد", text: "اکبری با اکراه سری تکان داد: «بد نبود. حالا برو ببین رحمانی توی کارگاه چه می‌خواد.»", toast: "مأموریت تازه باز شد." };
    }
    if (kind === "robotics" && this.step === 1 && this.hasScrewdriver) {
      this.step = 2;
      this.journal.push("ربات کارگاه را با کمک رحمانی راه انداختیم. توکلی گفت خوئی به‌زودی می‌رود.");
      return { title: "ربات دوباره روشن شد", text: "رحمانی لبخند زد: «دیدی با همکاری همه‌چیز درست می‌شه؟» توکلی از دور صدایت می‌زند؛ انگار چیزی دربارهٔ رفتن خوئی می‌داند.", toast: "به سراغ معاون توکلی برو." };
    }
    if (kind === "writing" && this.step === 2) {
      this.step = 3;
      this.hasLetter = true;
      this.journal.push("نامه‌ای برای خوئی نوشتم. حالا باید پیش از رفتنش آن را به او بدهم.");
      return { title: "نامه آماده شد", text: "دبیر نگارش نوشته‌ات را خواند و گفت: «این نامه را به خودش بده. بعضی حرف‌ها باید مستقیم گفته شوند.»", toast: "نامه به کوله‌پشتی اضافه شد." };
    }
    const names: Record<string,string> = {
      volleyball: "والیبال", football: "پنالتی فوتبال", basketball: "پرتاب بسکتبال"
    };
    return { title: "بازی تمام شد", text: `در فعالیت ${names[kind] ?? "تمرینی"} ${won ? "موفق شدی" : "این بار موفق نشدی"}؛ رکوردت در همین جلسه ثبت شد.` };
  }

  finishJourney(): StoryEvent {
    if (this.step !== 4) return {
      title: "پایانهٔ شهر", text: "هنوز وقت رفتن نیست. اول باید با دبیر خوئی خداحافظی کنی."
    };
    this.step = 5;
    this.journal.push("در پایانه، پاکتی بدون فرستنده پیدا کردم. هیچ‌کس نمی‌دانست در مسیر آلمان چه اتفاقی افتاده است.");
    return {
      title: "پایان فصل اول · نامه‌ای از مسیر",
      role: "پایانهٔ شهر",
      ending: true,
      text: "چند روز گذشت. مدرسه بدون صدای آرام خوئی عجیب ساکت شده بود. کنار نیمکت پایانه، پاکتی خیس پیدا کردی؛ روی آن فقط نام مدرسه نوشته شده بود. داخل پاکت، بلیت پاره‌شده‌ای به مقصد آلمان و یک جمله بود: «اگر این نامه به دستتان رسید، بدانید که یاد شما با من بود.»

هیچ نامی از فرستنده نبود. تماس‌ها بی‌پاسخ ماندند و هیچ‌کس خبر قطعی نداشت. نه می‌شد گفت او رسیده، نه می‌شد از آن سکوت نتیجه‌ای گرفت.

تصویر آرام‌آرام تاریک می‌شود. زنگ مدرسه از دور به گوش می‌رسد...

ادامه دارد.",
      toast: "فصل اول به پایان رسید."
    };
  }

  snapshot(): object {
    return {
      step: this.step,
      hasScrewdriver: this.hasScrewdriver,
      hasLetter: this.hasLetter,
      metTavakoli: this.metTavakoli,
      journal: [...this.journal]
    };
  }

  restore(value: unknown): void {
    if (!value || typeof value !== "object") return;
    const saved = value as {
      step?: number; hasScrewdriver?: boolean; hasLetter?: boolean;
      metTavakoli?: boolean; journal?: string[];
    };
    if (typeof saved.step === "number") this.step = Math.max(0, Math.min(5, Math.floor(saved.step)));
    this.hasScrewdriver = Boolean(saved.hasScrewdriver);
    this.hasLetter = Boolean(saved.hasLetter);
    this.metTavakoli = Boolean(saved.metTavakoli);
    if (Array.isArray(saved.journal)) this.journal = saved.journal.filter((item): item is string => typeof item === "string").slice(0, 60);
  }
}