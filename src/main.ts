import { Engine, Vector3 } from "@babylonjs/core";
import { GameWorld, type MovementInput, type WeatherType, type ZoneId } from "./world";
import { StorySystem, type MiniGameType, type StoryEvent } from "./story";
import { MiniGameHub } from "./minigames";
import "./styles.css";

const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas");
if (!canvas) throw new Error("Game canvas was not found.");

const engine = new Engine(canvas, true, {
  preserveDrawingBuffer: false,
  stencil: true,
  antialias: true,
  adaptToDeviceRatio: true,
  powerPreference: "high-performance"
});
const world = new GameWorld(engine, canvas);
const story = new StorySystem();

const byId = <T extends HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error("Missing UI element: " + id);
  return element as T;
};

const missionTitle = byId<HTMLElement>("mission-title");
const missionDescription = byId<HTMLElement>("mission-description");
const missionProgress = byId<HTMLElement>("mission-progress-fill");
const missionStep = byId<HTMLElement>("mission-step");
const zoneLabel = byId<HTMLElement>("zone-label");
const clockLabel = byId<HTMLElement>("clock-label");
const weatherLabel = byId<HTMLElement>("weather-label");
const interactionHint = byId<HTMLElement>("interaction-hint");
const interactionName = byId<HTMLElement>("interaction-name");
const dialoguePanel = byId<HTMLElement>("dialogue-panel");
const dialogueRole = byId<HTMLElement>("dialogue-role");
const dialogueTitle = byId<HTMLElement>("dialogue-title");
const dialogueText = byId<HTMLElement>("dialogue-text");
const dialogueContinue = byId<HTMLButtonElement>("dialogue-continue");
const toast = byId<HTMLElement>("toast");
const minimap = byId<HTMLCanvasElement>("minimap");
const minimapContext = minimap.getContext("2d");
if (!minimapContext) throw new Error("Could not create minimap context.");

let pendingEvent: StoryEvent | null = null;
let toastTimer = 0;
let uiTimer = 0;
const pressed = new Set<string>();
let currentWeather: WeatherType = "clear";
let currentQuality: "high" | "ultra" | "balanced" | "performance" = "high";

const input: MovementInput = {
  forward: false, back: false, left: false, right: false, jump: false, sprint: false
};

const miniPanel = byId<HTMLElement>("minigame-panel");
const minigames = new MiniGameHub(miniPanel, (kind, won) => {
  const event = story.completeMinigame(kind, won);
  showEvent(event);
  updateMission();
});

function showToast(message: string): void {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("show"), 2600);
}

function showEvent(event: StoryEvent): void {
  pendingEvent = event;
  dialogueRole.textContent = event.role ?? "روایت داستان";
  dialogueTitle.textContent = event.title;
  dialogueText.textContent = event.text;
  dialoguePanel.classList.remove("hidden");
  interactionHint.classList.add("hidden");
  dialogueContinue.textContent = event.minigame ? "شروع چالش ←" : event.ending ? "پایان فصل ←" : "ادامه ←";
  if (event.toast) showToast(event.toast);
}

function closeDialogue(): void {
  dialoguePanel.classList.add("hidden");
  pendingEvent = null;
}

dialogueContinue.addEventListener("click", () => {
  const event = pendingEvent;
  closeDialogue();
  if (event?.minigame) minigames.start(event.minigame);
  if (event?.ending) {
    showToast("فصل اول تمام شد؛ ادامهٔ داستان در به‌روزرسانی بعدی.");
    byId<HTMLElement>("journal-text").textContent = event.text;
  }
});

function updateMission(): void {
  const mission = story.getObjective();
  missionTitle.textContent = mission.title;
  missionDescription.textContent = mission.description;
  missionProgress.style.width = mission.progress + "%";
  missionStep.textContent = mission.step;
  byId<HTMLElement>("journal-list").innerHTML = story.getJournal().map(item => `<div>• ${item}</div>`).join("");
}

function interact(): void {
  if (!dialoguePanel.classList.contains("hidden") || !miniPanel.classList.contains("hidden")) return;
  const target = world.getNearestTarget();
  if (!target) {
    showToast("چیزی برای تعامل در نزدیکی‌ات نیست.");
    return;
  }
  if (target.kind === "npc") {
    const event = story.interact(target.id as Parameters<StorySystem["interact"]>[0]);
    showEvent(event);
  } else if (target.kind === "screwdriver") {
    const event = story.collectScrewdriver();
    if (event.title === "وسیله پیدا شد") world.hideScrewdriver();
    showEvent(event);
  } else {
    showEvent(story.finishJourney());
  }
  updateMission();
}

function setZone(zone: ZoneId): void {
  world.moveToZone(zone);
  const labels:Record<ZoneId,string>={
    school:"محوطهٔ مدرسه",
    town:"بازار قدیمی",
    park:"پارک رودخانه",
    city:"مرکز شهر ملاکلا",
    residential:"محلهٔ مسکونی",
    industrial:"ناحیهٔ صنعتی",
    waterfront:"ساحل رودخانه"
  };
  showToast("به "+labels[zone]+" رسیدی.");
  updateMission();
}

function drawMinimap(): void {
  const ctx=minimapContext!;
  const w=minimap.width,h=minimap.height;
  ctx.clearRect(0,0,w,h);
  const gradient=ctx.createLinearGradient(0,0,w,h);
  gradient.addColorStop(0,"#102632");
  gradient.addColorStop(1,"#081720");
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,w,h);
  ctx.strokeStyle="rgba(140,204,211,.13)";
  ctx.lineWidth=1;
  for(let x=10;x<w;x+=18){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  for(let y=8;y<h;y+=18){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}

  const project=(x:number,z:number)=>({
    x:8+(x+1000)/2000*(w-16),
    y:7+(z+760)/1520*(h-14)
  });
  const areas=[
    {name:"مدرسه",x:0,z:24,w:75,d:95,color:"#c4a06b"},
    {name:"بازار",x:118,z:7,w:105,d:90,color:"#ca895e"},
    {name:"پارک",x:-120,z:3,w:100,d:84,color:"#4e9a72"},
    {name:"ملاکلا",x:510,z:-14,w:820,d:710,color:"#9db2be"},
    {name:"مسکونی",x:180,z:190,w:100,d:110,color:"#6caa91"},
    {name:"صنعتی",x:850,z:0,w:150,d:310,color:"#b28b6c"},
    {name:"رودخانه",x:510,z:-420,w:850,d:90,color:"#4c9fbc"}
  ];
  areas.forEach(area=>{
    const p=project(area.x,area.z);
    const sx=Math.max(2,area.w/2000*(w-16));
    const sy=Math.max(2,area.d/1520*(h-14));
    ctx.fillStyle=area.color+"22";
    ctx.fillRect(p.x-sx/2,p.y-sy/2,sx,sy);
    ctx.strokeStyle=area.color+"99";
    ctx.strokeRect(p.x-sx/2,p.y-sy/2,sx,sy);
    if(area.name!=="ملاکلا"){
      ctx.fillStyle="#cfe5e7";
      ctx.font="8px Tahoma";
      ctx.textAlign="center";
      ctx.fillText(area.name,p.x,p.y+3);
    }
  });
  // Street grid of Malakla: nine vertical avenues and eight cross streets.
  const cityOrigin=project(510,-14);
  ctx.strokeStyle="rgba(177,208,215,.36)";
  ctx.lineWidth=0.8;
  for(let i=0;i<9;i++){
    const px=project(154.5+i*79,-14).x;
    ctx.beginPath();ctx.moveTo(px,26);ctx.lineTo(px,h-15);ctx.stroke();
  }
  for(let i=0;i<8;i++){
    const py=project(510,-330+i*79).y;
    ctx.beginPath();ctx.moveTo(23,py);ctx.lineTo(w-9,py);ctx.stroke();
  }
  const pos=world.player.position;
  const marker=project(pos.x,pos.z);
  ctx.beginPath();
  ctx.fillStyle="#f5d98b";
  ctx.shadowColor="#f5d98b";
  ctx.shadowBlur=12;
  ctx.arc(marker.x,marker.y,4.2,0,Math.PI*2);
  ctx.fill();
  ctx.shadowBlur=0;
}
function updateHUD(): void {
  const labels: Record<WeatherType,string> = {
    clear:"هوای صاف",cloudy:"ابری",rain:"بارانی",storm:"طوفانی",fog:"مه‌آلود",snow:"برفی"
  };
  weatherLabel.textContent=labels[currentWeather];
  clockLabel.textContent=world.getTimeText();
  zoneLabel.textContent=world.getZoneName();
  const target=world.getNearestTarget();
  if(target&&!target.kind.includes("screwdriver")||target?.kind==="screwdriver"||target?.kind==="station"){
    interactionName.textContent=target?.name??"";
    interactionHint.classList.remove("hidden");
  } else interactionHint.classList.add("hidden");
  if(!dialoguePanel.classList.contains("hidden")||!miniPanel.classList.contains("hidden")) interactionHint.classList.add("hidden");
  drawMinimap();
}

function saveProgress(): void {
  const data = {
    story: story.snapshot(),
    position: { x: world.player.position.x, y: world.player.position.y, z: world.player.position.z },
    weather: currentWeather,
    quality: currentQuality,
    weatherIntensity: Number(byId<HTMLInputElement>("weather-intensity").value)/100,
    windSpeed: Number(byId<HTMLInputElement>("wind-speed").value)/100*15,
    temperature: Number(byId<HTMLInputElement>("temperature").value)
  };
  localStorage.setItem("campus-beyond-bell-save", JSON.stringify(data));
  showToast("پیشرفت بازی روی همین دستگاه ذخیره شد.");
}

function loadProgress(): void {
  try {
    const raw=localStorage.getItem("campus-beyond-bell-save");
    if(!raw) return;
    const data=JSON.parse(raw) as {
      story?: unknown;
      position?: {x:number;y:number;z:number};
      weather?: WeatherType;
      quality?: "high"|"ultra"|"balanced"|"performance";
      weatherIntensity?: number;
      windSpeed?: number;
      temperature?: number;
    };
    if(data.story) story.restore(data.story);
    if(data.position&&Number.isFinite(data.position.x)&&Number.isFinite(data.position.z)){
      world.player.position.copyFrom(new Vector3(data.position.x,Math.max(0,data.position.y||0),data.position.z));
    }
    if(data.weather){currentWeather=data.weather;world.setWeather(currentWeather);byId<HTMLSelectElement>("weather-select").value=currentWeather;}
    if(data.quality){currentQuality=data.quality;world.setQuality(currentQuality);byId<HTMLSelectElement>("quality-select").value=currentQuality;}
    if(typeof data.weatherIntensity==="number"){
      const value=Math.round(data.weatherIntensity*100);
      byId<HTMLInputElement>("weather-intensity").value=String(value);
      byId<HTMLElement>("weather-intensity-value").textContent=value+"%";
      world.setWeatherIntensity(data.weatherIntensity);
    }
    if(typeof data.windSpeed==="number"){
      const value=Math.round(data.windSpeed/15*100);
      byId<HTMLInputElement>("wind-speed").value=String(value);
      byId<HTMLElement>("wind-speed-value").textContent=value+"%";
      world.setWindSpeed(data.windSpeed);
    }
    if(typeof data.temperature==="number"){
      byId<HTMLInputElement>("temperature").value=String(data.temperature);
      byId<HTMLElement>("temperature-value").textContent=data.temperature+"°";
      world.setTemperature(data.temperature);
    }
    showToast("ذخیرهٔ قبلی بارگذاری شد.");
  } catch(error) {
    console.warn("Save file could not be loaded.",error);
  }
}

function keyName(key: string): string {
  return key.toLowerCase();
}
window.addEventListener("keydown",(event)=>{
  const key=keyName(event.key);
  if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(key)) event.preventDefault();
  pressed.add(key);
  if(key==="e"&&!event.repeat) interact();
  if(key==="escape"){
    if(!miniPanel.classList.contains("hidden")) minigames.close();
    else if(!dialoguePanel.classList.contains("hidden")) closeDialogue();
    else byId<HTMLElement>("menu-overlay").classList.toggle("hidden");
  }
});
window.addEventListener("keyup",(event)=>pressed.delete(keyName(event.key)));
window.addEventListener("blur",()=>pressed.clear());

document.querySelectorAll<HTMLButtonElement>("[data-move]").forEach(button=>{
  const name=button.dataset.move??"";
  const keyMap: Record<string,string>={forward:"w",back:"s",left:"a",right:"d"};
  const key=keyMap[name];
  if(!key) return;
  const down=(event:PointerEvent)=>{event.preventDefault();pressed.add(key);};
  const up=(event:PointerEvent)=>{event.preventDefault();pressed.delete(key);};
  button.addEventListener("pointerdown",down);
  button.addEventListener("pointerup",up);
  button.addEventListener("pointercancel",up);
  button.addEventListener("pointerleave",up);
});
document.querySelectorAll<HTMLButtonElement>("[data-action]").forEach(button=>{
  const action=button.dataset.action;
  if(action==="interact"){button.addEventListener("click",interact);return;}
  const key=action==="jump"?" ":"shift";
  button.addEventListener("pointerdown",(event)=>{event.preventDefault();pressed.add(key);});
  const release=(event:PointerEvent)=>{event.preventDefault();pressed.delete(key);};
  button.addEventListener("pointerup",release);
  button.addEventListener("pointercancel",release);
  button.addEventListener("pointerleave",release);
});

document.querySelectorAll<HTMLButtonElement>("[data-zone]").forEach(button=>{
  button.addEventListener("click",()=>setZone(button.dataset.zone as ZoneId));
});
document.querySelectorAll<HTMLButtonElement>("[data-mini]").forEach(button=>{
  button.addEventListener("click",()=>minigames.start(button.dataset.mini as MiniGameType));
});
document.querySelectorAll<HTMLButtonElement>("[data-close]").forEach(button=>{
  button.addEventListener("click",()=>byId<HTMLElement>(button.dataset.close??"").classList.add("hidden"));
});
byId<HTMLSelectElement>("weather-select").addEventListener("change",(event)=>{
  currentWeather=(event.target as HTMLSelectElement).value as WeatherType;
  world.setWeather(currentWeather);
  showToast("آب‌وهوا تغییر کرد: "+weatherLabel.textContent);
});
byId<HTMLInputElement>("weather-intensity").addEventListener("input",(event)=>{
  const value=Number((event.target as HTMLInputElement).value);
  byId<HTMLElement>("weather-intensity-value").textContent=value+"%";
  world.setWeatherIntensity(value/100);
});
byId<HTMLInputElement>("wind-speed").addEventListener("input",(event)=>{
  const value=Number((event.target as HTMLInputElement).value);
  byId<HTMLElement>("wind-speed-value").textContent=value+"%";
  world.setWindSpeed(value/100*15);
});
byId<HTMLInputElement>("temperature").addEventListener("input",(event)=>{
  const value=Number((event.target as HTMLInputElement).value);
  byId<HTMLElement>("temperature-value").textContent=value+"°";
  world.setTemperature(value);
});
byId<HTMLSelectElement>("quality-select").addEventListener("change",(event)=>{
  currentQuality=(event.target as HTMLSelectElement).value as typeof currentQuality;
  world.setQuality(currentQuality);
  showToast("تنظیمات گرافیک اعمال شد.");
});
byId<HTMLButtonElement>("activities-toggle").addEventListener("click",()=>{
  byId<HTMLElement>("activities-panel").classList.toggle("hidden");
});
byId<HTMLButtonElement>("journal-button").addEventListener("click",()=>{
  byId<HTMLElement>("journal-panel").classList.toggle("hidden");
});
byId<HTMLButtonElement>("menu-button").addEventListener("click",()=>byId<HTMLElement>("menu-overlay").classList.remove("hidden"));
byId<HTMLButtonElement>("resume-button").addEventListener("click",()=>byId<HTMLElement>("menu-overlay").classList.add("hidden"));
byId<HTMLButtonElement>("save-button").addEventListener("click",saveProgress);

async function startGame(): Promise<void> {
  const loading=byId<HTMLElement>("loading-screen");
  try {
    await world.initialize();
    world.setWeather(currentWeather);
    loadProgress();
    world.onCaught=()=>showToast("مدیر ذاکری با چوبش راهت را بست! این بار آرام‌تر حرکت کن.");
    updateMission();
    updateHUD();
    loading.classList.add("done");
    window.setTimeout(()=>loading.remove(),650);
    showToast(world.hasHavok()?"فیزیک Havok فعال شد.":"حالت فیزیک سازگار فعال شد.");
    if(world.hasImportedModels()) showToast("مدل‌های واقعی میز و صندلی مدرسه بارگذاری شدند.");
  } catch(error) {
    console.error("Could not initialize the game.",error);
    loading.querySelector<HTMLElement>(".loading-subtitle")!.textContent="بارگذاری کامل نشد؛ صفحه را دوباره بارگذاری کن.";
  }
}

let previous=performance.now();
engine.runRenderLoop(()=>{
  const now=performance.now();
  const dt=(now-previous)/1000;
  previous=now;
  input.forward=pressed.has("w")||pressed.has("arrowup");
  input.back=pressed.has("s")||pressed.has("arrowdown");
  input.left=pressed.has("a")||pressed.has("arrowleft");
  input.right=pressed.has("d")||pressed.has("arrowright");
  input.jump=pressed.has(" ")||pressed.has("space");
  input.sprint=pressed.has("shift");
  world.update(dt,input);
  uiTimer+=dt;
  if(uiTimer>0.12){updateHUD();uiTimer=0;}
  world.scene.render();
});
window.addEventListener("resize",()=>engine.resize());
void startGame();