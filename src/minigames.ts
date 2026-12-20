import type { MiniGameType } from "./story";

type FinishHandler = (kind: MiniGameType, won: boolean) => void;

export class MiniGameHub {
  private root: HTMLElement;
  private onFinish: FinishHandler;
  private cleanups: Array<() => void> = [];

  constructor(root: HTMLElement, onFinish: FinishHandler) {
    this.root = root;
    this.onFinish = onFinish;
  }

  close(): void {
    this.cleanups.forEach((cleanup) => cleanup());
    this.cleanups = [];
    this.root.classList.add("hidden");
    this.root.innerHTML = "";
  }

  start(kind: MiniGameType): void {
    this.close();
    this.root.classList.remove("hidden");
    const closeButton = '<button class="close-button" data-mini-close aria-label="بستن">×</button>';
    if (kind === "math") this.math(closeButton);
    else if (kind === "robotics") this.robotics(closeButton);
    else if (kind === "writing") this.writing(closeButton);
    else this.timing(kind, closeButton);
  }

  private finish(kind: MiniGameType, won: boolean): void {
    this.cleanups.forEach((cleanup) => cleanup());
    this.cleanups = [];
    this.root.classList.add("hidden");
    this.root.innerHTML = "";
    this.onFinish(kind, won);
  }

  private bindClose(): void {
    const button = this.root.querySelector<HTMLButtonElement>("[data-mini-close]");
    if (button) button.onclick = () => this.close();
  }

  private math(close: string): void {
    const questions = [
      { q: "اگر ۳ دفتر، هرکدام ۴۰ هزار تومان باشند، مجموع چقدر می‌شود؟", a: ["۸۰ هزار", "۱۲۰ هزار", "۱۴۰ هزار", "۱۶۰ هزار"], ok: 1 },
      { q: "عدد بعدی در الگو چیست؟ ۲، ۴، ۸، ۱۶، ...", a: ["۲۰", "۲۴", "۳۲", "۳۶"], ok: 2 },
      { q: "محیط یک مربع با ضلع ۵ چقدر است؟", a: ["۱۰", "۱۵", "۲۰", "۲۵"], ok: 2 }
    ];
    let index = 0, score = 0;
    const render = () => {
      const q = questions[index];
      this.root.innerHTML = `<div class="panel-title"><span>امتحان فوری اکبری · سؤال ${index + 1} از ۳</span>${close}</div><h2>چالش ریاضی</h2><p>${q.q}</p><div class="mini-options">${q.a.map((a,i)=>`<button data-answer="${i}">${a}</button>`).join("")}</div><div class="mini-feedback" id="mini-feedback">با دقت انتخاب کن؛ عجله نکن.</div>`;
      this.bindClose();
      this.root.querySelectorAll<HTMLButtonElement>("[data-answer]").forEach((button) => {
        button.onclick = () => {
          if (Number(button.dataset.answer) === q.ok) score++;
          index++;
          if (index >= questions.length) {
            this.root.innerHTML = `<div class="panel-title"><span>نتیجهٔ امتحان</span>${close}</div><h2>${score >= 2 ? "قبول شدی!" : "هنوز جای تمرین داری"}</h2><p>از ۳ سؤال، ${score} پاسخ درست داشتی.</p><button class="mini-primary" id="mini-done">ادامهٔ داستان</button>`;
            this.bindClose();
            this.root.querySelector<HTMLButtonElement>("#mini-done")!.onclick = () => this.finish("math", score >= 2);
          } else render();
        };
      });
    };
    render();
  }

  private robotics(close: string): void {
    const sequence = [2,0,3,1];
    let step = 0;
    this.root.innerHTML = `<div class="panel-title"><span>کارگاه رحمانی · مدارها</span>${close}</div><h2>ترتیب چراغ‌ها را به خاطر بسپار</h2><p>الگوی روشن شدن را تکرار کن: <b>سبز، آبی، زرد، قرمز</b>. اگر ترتیب را درست بزنی، ربات دوباره راه می‌افتد.</p><div class="mini-options"><button data-pad="0">🟦 آبی</button><button data-pad="1">🟥 قرمز</button><button data-pad="2">🟩 سبز</button><button data-pad="3">🟨 زرد</button></div><div class="mini-feedback" id="robot-feedback">مرحلهٔ ۱ از ۴</div>`;
    this.bindClose();
    this.root.querySelectorAll<HTMLButtonElement>("[data-pad]").forEach((button) => {
      button.onclick = () => {
        if (Number(button.dataset.pad) !== sequence[step]) {
          const feedback = this.root.querySelector<HTMLElement>("#robot-feedback");
          if (feedback) feedback.textContent = "ترتیب اشتباه شد؛ دوباره از اول امتحان کن.";
          step = 0;
          return;
        }
        step++;
        const feedback = this.root.querySelector<HTMLElement>("#robot-feedback");
        if (step === sequence.length) {
          if (feedback) feedback.textContent = "مدار کامل شد!";
          window.setTimeout(() => this.finish("robotics", true), 550);
        } else if (feedback) feedback.textContent = `درست بود؛ مرحلهٔ ${step + 1} از ۴`;
      };
    });
  }

  private writing(close: string): void {
    this.root.innerHTML = `<div class="panel-title"><span>کارگاه نگارش</span>${close}</div><h2>کدام جمله برای نامه مناسب‌تر است؟</h2><p>می‌خواهی به معلمی که دوستش دارید بگویی رفتنش را فراموش نمی‌کنید. کدام جمله صمیمی‌تر و دقیق‌تر است؟</p><div class="mini-options"><button data-write="0">«امیدواریم هرجا هستید، بدانید اثر خوبی که روی ما گذاشتید باقی می‌ماند.»</button><button data-write="1">«لطفاً سریع‌تر بروید تا کلاس تعطیل شود.»</button><button data-write="2">«این نامه را فقط برای نمره نوشته‌ام.»</button><button data-write="3">«خداحافظی هیچ اهمیتی ندارد.»</button></div><div class="mini-feedback" id="writing-feedback">به لحن و معنای جمله فکر کن.</div>`;
    this.bindClose();
    this.root.querySelectorAll<HTMLButtonElement>("[data-write]").forEach((button) => {
      button.onclick = () => {
        const won = Number(button.dataset.write) === 0;
        const feedback = this.root.querySelector<HTMLElement>("#writing-feedback");
        if (feedback) feedback.textContent = won ? "انتخاب خوبی است؛ صادقانه و محترمانه." : "این جمله احساس واقعی را منتقل نمی‌کند. دوباره انتخاب کن.";
        if (won) window.setTimeout(() => this.finish("writing", true), 650);
      };
    });
  }

  private timing(kind: MiniGameType, close: string): void {
    const title: Record<string,string> = {
      volleyball: "والیبال · سرویس آخر",
      football: "فوتبال · ضربهٔ پنالتی",
      basketball: "بسکتبال · پرتاب آزاد"
    };
    let score = 0, attempts = 0, position = 0, direction = 1, frame = 0;
    this.root.innerHTML = `<div class="panel-title"><span>زمین ورزش</span>${close}</div><h2>${title[kind] ?? "چالش ورزشی"}</h2><p>وقتی نشانگر به محدودهٔ طلایی رسید، دکمه را بزن. برای برد باید حداقل دو ضربه از سه ضربه موفق باشد.</p><div style="height:16px;background:#172d39;border-radius:20px;position:relative;overflow:hidden;margin:22px 4px"><div style="position:absolute;right:42%;width:16%;height:100%;background:rgba(114,221,173,.55)"></div><div id="timing-marker" style="position:absolute;left:0;top:0;width:7px;height:100%;background:#fff;border-radius:8px;box-shadow:0 0 12px #fff"></div></div><button class="mini-primary" id="timing-hit">ضربه بزن!</button><div class="mini-feedback" id="timing-feedback">ضربهٔ ۱ از ۳ · امتیاز ۰</div>`;
    this.bindClose();
    const marker = this.root.querySelector<HTMLElement>("#timing-marker")!;
    const feedback = this.root.querySelector<HTMLElement>("#timing-feedback")!;
    const hit = this.root.querySelector<HTMLButtonElement>("#timing-hit")!;
    const loop = () => {
      position += direction * 1.6;
      if (position >= 98 || position <= 0) direction *= -1;
      marker.style.left = `${position}%`;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    this.cleanups.push(() => cancelAnimationFrame(frame));
    hit.onclick = () => {
      attempts++;
      if (position >= 42 && position <= 58) score++;
      if (attempts >= 3) {
        cancelAnimationFrame(frame);
        feedback.textContent = `نتیجه: ${score} از ۳`;
        hit.textContent = "ثبت نتیجه";
        hit.onclick = () => this.finish(kind, score >= 2);
      } else feedback.textContent = `ضربهٔ ${attempts + 1} از ۳ · امتیاز ${score}`;
    };
  }
}