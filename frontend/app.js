import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";

const $=id=>document.getElementById(id);
const today=()=>new Date().toISOString().slice(0,10);
let projects=JSON.parse(localStorage.getItem("bf-projects-v2")||"[]");
let quota=JSON.parse(localStorage.getItem("bf-quota-v2")||'{"date":"","count":0}');
if(quota.date!==today())quota={date:today(),count:0};
let activeId=null;
let viewerInstances=[];
const fa={};

function persist(){localStorage.setItem("bf-projects-v2",JSON.stringify(projects));localStorage.setItem("bf-quota-v2",JSON.stringify(quota));}
function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");setTimeout(()=>el.classList.remove("show"),2300);}
function remaining(){return Math.max(0,5-quota.count);}
function updateQuota(){
  $("quotaText").textContent=`${remaining()} remaining`;
  $("quotaBar").style.width=`${quota.count/5*100}%`;
  $("todayCount").textContent=`${quota.count}/5`;
  $("projectTotal").textContent=projects.length;
}
function titleFrom(prompt){const words=prompt.trim().split(/\s+/);return words.slice(0,6).join(" ")+(words.length>6?"…":"");}
function renderProjectList(){
  const root=$("projectList");root.innerHTML="";
  if(!projects.length){root.innerHTML='<div class="empty-projects">Your conversations will appear here.</div>';return;}
  projects.forEach(p=>{
    const b=document.createElement("button");b.className="project-entry"+(p.id===activeId?" active":"");
    b.innerHTML='<span class="entry-icon">◈</span><span class="entry-title"></span>';
    b.querySelector(".entry-title").textContent=p.title;
    b.onclick=()=>openProject(p.id);root.append(b);
  });
}
function languageOf(text){
  if(/[پچجگککیآأإءۀژضصثقفغعهخحشسیبلاتنمکگدذرزوةؤئ]/.test(text))return "fa";
  if(/[ء-ي]/.test(text))return "ar";
  return "en";
}
function localizedDescription(prompt,lang,kind){
  const templates={
    en:{
      plate:"I created a compact rectangular mounting plate concept. The preview shows the main plate and four marked corner positions for mounting holes. You can orbit the model, zoom in, and inspect it from different angles.",
      gear:"I created a simple gear concept with a central opening and evenly spaced outer teeth. The preview is a visual starting point that can be refined with exact dimensions later.",
      laptop:"I created a laptop concept with a base, raised display, keyboard layout, and touchpad. It is an early visual model, ready for further changes to proportions and details.",
      lamp:"I created a minimal desk-lamp concept with a base, stem, and angled shade. You can rotate the preview to inspect its overall form.",
      box:"I created a simple 3D block as a starting shape. We can refine its dimensions and add details while keeping this conversation focused on the same project."
    },
    fa:{
      plate:"یک طرح اولیه از صفحه‌ی مستطیلی برای نصب ساختم. در پیش‌نمایش، بدنه‌ی اصلی و چهار محل مشخص‌شده برای سوراخ‌های گوشه دیده می‌شود. می‌توانی مدل را بچرخانی، بزرگ‌نمایی کنی و از زاویه‌های مختلف بررسی‌اش کنی.",
      gear:"یک طرح ساده از چرخ‌دنده با سوراخ مرکزی و دندانه‌های منظم ساختم. این پیش‌نمایش نقطه‌ی شروعی بصری است و بعداً می‌توانیم ابعاد دقیق‌تری به آن بدهیم.",
      laptop:"یک طرح اولیه از لپ‌تاپ ساختم که شامل بدنه، نمایشگر، چیدمان صفحه‌کلید و تاچ‌پد است. حالا می‌توانیم تناسبات و جزئیات آن را در همین پروژه تغییر دهیم.",
      lamp:"یک طرح ساده از چراغ مطالعه ساختم که پایه، میله و کلاهک زاویه‌دار دارد. می‌توانی پیش‌نمایش را بچرخانی و فرم کلی آن را بررسی کنی.",
      box:"یک حجم سه‌بعدی ساده به‌عنوان شکل اولیه ساختم. می‌توانیم ابعادش را تغییر دهیم و جزئیات اضافه کنیم؛ در همین گفتگو روی همین پروژه می‌مانیم."
    },
    ar:{
      plate:"أنشأت نموذجًا أوليًا لصفيحة مستطيلة مع أربع نقاط لمواضع ثقوب التثبيت. يمكنك تدوير النموذج وتكبيره وفحصه من زوايا مختلفة.",
      gear:"أنشأت تصورًا بسيطًا لترس بفتحة مركزية وأسنان موزعة بانتظام. يمكننا تحسين الأبعاد والتفاصيل لاحقًا.",
      laptop:"أنشأت تصورًا لحاسوب محمول يتضمن القاعدة والشاشة ولوحة المفاتيح ولوحة اللمس. يمكننا تعديل النسب والتفاصيل ضمن هذا المشروع.",
      lamp:"أنشأت تصورًا لمصباح مكتب بسيط بقاعدة وساق ورأس مائل. يمكنك تدوير المعاينة لفحص الشكل.",
      box:"أنشأت كتلة ثلاثية الأبعاد بسيطة كنقطة بداية. يمكننا تعديل الأبعاد وإضافة التفاصيل مع الحفاظ على موضوع هذا المشروع."
    }
  };
  return (templates[lang]||templates.en)[kind];
}
function classify(prompt){
  const p=prompt.toLowerCase();
  if(/plate|hole|mount|سوراخ|صفحه|پایه/.test(p))return "plate";
  if(/gear|چرخ.?دنده|ترس/.test(p))return "gear";
  if(/laptop|computer|notebook|لپ.?تاپ|کامپیوتر/.test(p))return "laptop";
  if(/lamp|چراغ|لامپ/.test(p))return "lamp";
  return "box";
}
function buildModel(group,kind){
  const mat=(color,metalness=.35)=>new THREE.MeshStandardMaterial({color,metalness,roughness:.38});
  const add=(geo,m,x=0,y=0,z=0)=>{const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);group.add(o);return o;};
  const blue=mat("#7e9eb6",.55),dark=mat("#313d48",.35),screen=mat("#35566d",.3),silver=mat("#a8b6c1",.65);
  if(kind==="plate"){
    add(new THREE.BoxGeometry(5,.35,3.5),blue);
    for(const x of [-1.9,1.9])for(const z of [-1.15,1.15]){
      add(new THREE.CylinderGeometry(.22,.22,.37,32),dark,x,.01,z);
      const rim=add(new THREE.TorusGeometry(.23,.035,8,32),silver,x,.2,z);rim.rotation.x=Math.PI/2;
    }
  }else if(kind==="gear"){
    const disk=add(new THREE.CylinderGeometry(1.55,1.55,.38,48),blue);disk.rotation.y=.03;
    add(new THREE.CylinderGeometry(.42,.42,.48,32),dark);
    for(let i=0;i<12;i++){const a=i*Math.PI/6;const tooth=add(new THREE.BoxGeometry(.52,.38,.48),blue,Math.cos(a)*1.48,0,Math.sin(a)*1.48);tooth.rotation.y=-a;}
  }else if(kind==="laptop"){
    add(new THREE.BoxGeometry(4.5,.18,3),silver,0,0,0);
    const display=add(new THREE.BoxGeometry(4.42,2.65,.14),dark,0,1.35,-1.42);display.rotation.x=-.1;
    const panel=add(new THREE.BoxGeometry(4.15,2.35,.025),screen,0,1.36,-1.32);panel.rotation.x=-.1;
    for(let r=0;r<4;r++)for(let c=0;c<12;c++)add(new THREE.BoxGeometry(.25,.055,.18),dark,-1.82+c*.33,.13,.48+r*.32);
    add(new THREE.BoxGeometry(1.15,.025,.62),dark,0,.11,-.72);
  }else if(kind==="lamp"){
    add(new THREE.CylinderGeometry(.75,.85,.16,48),blue,0,-.8,0);
    const stem=add(new THREE.CylinderGeometry(.09,.12,2.2,24),silver,0,.25,0);stem.rotation.z=-.22;
    const arm=add(new THREE.CylinderGeometry(.075,.075,1.2,20),silver,.55,1.25,0);arm.rotation.z=Math.PI/2-.22;
    const shade=add(new THREE.CylinderGeometry(.35,.68,.62,32,1,true),blue,1.1,1.15,0);shade.rotation.z=Math.PI/2;
  }else{
    add(new THREE.BoxGeometry(3,2,2),blue);
  }
  const bounds=new THREE.Box3().setFromObject(group);const center=bounds.getCenter(new THREE.Vector3());group.position.sub(center);
}
function makeRenderer(host,kind){
  const scene=new THREE.Scene();scene.background=new THREE.Color("#292d31");
  const camera=new THREE.PerspectiveCamera(42,1,.1,1000);camera.position.set(6,5,7);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));renderer.outputColorSpace=THREE.SRGBColorSpace;host.append(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xdcecff,0x35404a,2));
  const key=new THREE.DirectionalLight(0xffffff,2.1);key.position.set(5,8,7);scene.add(key);
  const fill=new THREE.DirectionalLight(0x9fcfff,.7);fill.position.set(-5,3,-4);scene.add(fill);
  const grid=new THREE.GridHelper(12,24,0x59636b,0x3c444b);scene.add(grid);
  const group=new THREE.Group();scene.add(group);buildModel(group,kind);
  const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.07;controls.target.set(0,0,0);
  let frame=0,disposed=false;
  const resize=()=>{if(disposed)return;const w=Math.max(host.clientWidth,1),h=Math.max(host.clientHeight,1);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  const animate=()=>{if(disposed)return;frame=requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);};
  animate();
  const instance={host,renderer,scene,camera,controls,group,grid,resize,dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();renderer.dispose();renderer.domElement.remove();}};
  viewerInstances.push(instance);return instance;
}
function disposeViewers(){viewerInstances.forEach(v=>v.dispose());viewerInstances=[];}
function appendMessage(role,text){
  const row=document.createElement("article");row.className=`message ${role}`;
  const avatar=document.createElement("div");avatar.className="message-avatar";avatar.textContent=role==="user"?"G":"B";
  const content=document.createElement("div");content.className="message-content";
  const label=document.createElement("div");label.className="message-label";label.textContent=role==="user"?"You":"BINDEX Forge";
  const body=document.createElement("div");body.className="message-text";body.textContent=text;
  content.append(label,body);row.append(avatar,content);$("messages").append(row);return {row,content,body};
}
function addModelWidget(content,project){
  const card=document.createElement("section");card.className="model-card";
  const head=document.createElement("div");head.className="model-card-head";
  const title=document.createElement("div");const strong=document.createElement("strong");strong.textContent="3D model preview";const meta=document.createElement("span");meta.className="model-meta";meta.textContent="Interactive";
  title.append(strong,meta);
  const actions=document.createElement("div");actions.className="model-head-actions";
  const toggle=document.createElement("button");toggle.className="model-action";toggle.textContent="Hide preview";
  const full=document.createElement("button");full.className="model-action";full.textContent="⛶ Full screen";
  actions.append(toggle,full);head.append(title,actions);
  const wrap=document.createElement("div");wrap.className="model-canvas-wrap";const tip=document.createElement("div");tip.className="canvas-tip";tip.textContent="Drag to rotate · Scroll to zoom";wrap.append(tip);
  const foot=document.createElement("div");foot.className="model-card-foot";foot.innerHTML="<span>◉ 3D VIEWER</span><span>Drag · Zoom · Pan</span>";
  card.append(head,wrap,foot);content.append(card);
  let view=null,visible=true;
  const activate=()=>{if(!view)view=makeRenderer(wrap,project.kind);else view.resize();};
  activate();
  toggle.onclick=()=>{visible=!visible;card.classList.toggle("collapsed",!visible);toggle.textContent=visible?"Hide preview":"Show preview";if(visible)requestAnimationFrame(activate);else if(view){view.dispose();viewerInstances=viewerInstances.filter(v=>v!==view);view=null;}};
  full.onclick=()=>openFullscreen(project);
  return card;
}
function openFullscreen(project){
  const modal=$("modelModal");modal.classList.add("open");modal.setAttribute("aria-hidden","false");$("modalTitle").textContent=project.title;
  const host=$("modalView");host.innerHTML="";requestAnimationFrame(()=>{fa.modal=makeRenderer(host,project.kind);});
}
function closeFullscreen(){
  if(fa.modal){fa.modal.dispose();viewerInstances=viewerInstances.filter(v=>v!==fa.modal);fa.modal=null;}
  $("modalView").innerHTML="";$("modelModal").classList.remove("open");$("modelModal").setAttribute("aria-hidden","true");
}
function resetFullscreen(){if(!fa.modal)return;fa.modal.camera.position.set(6,5,7);fa.modal.controls.target.set(0,0,0);fa.modal.controls.update();}
function showConversation(project){
  disposeViewers();$("messages").innerHTML="";$("welcome").style.display="none";
  $("topProjectName").textContent=project.title;
  project.messages.forEach(msg=>{
    const result=appendMessage(msg.role,msg.text);
    if(msg.role==="assistant"&&msg.hasModel){
      addModelWidget(result.content,project);
      const desc=document.createElement("div");desc.className="model-description";desc.innerHTML="<strong>What I made</strong><br>";
      const span=document.createElement("span");span.textContent=localizedDescription(project.prompt,project.language,project.kind);desc.append(span);result.content.append(desc);
    }
  });
  renderProjectList();$("conversation").scrollTop=$("conversation").scrollHeight;
}
function openProject(id){const p=projects.find(x=>x.id===id);if(!p)return;activeId=id;showConversation(p);closeSidebar();}
function closeSidebar(){$("sidebar").classList.remove("open");$("scrim").classList.remove("show");}
function newProject(){
  if(remaining()<=0){toast("You've used all 5 new projects for today. You can keep editing existing projects.");return;}
  activeId=null;disposeViewers();$("messages").innerHTML="";$("welcome").style.display="block";$("topProjectName").textContent="New project";renderProjectList();$("prompt").focus();closeSidebar();
}
function handlePrompt(raw){
  const prompt=raw.trim();if(!prompt)return;
  if(!activeId){
    if(remaining()<=0){toast("Daily limit reached. Open an existing project to continue editing.");return;}
    const project={id:crypto.randomUUID(),title:titleFrom(prompt),prompt,language:languageOf(prompt),kind:classify(prompt),messages:[],created:new Date().toISOString()};
    projects.unshift(project);activeId=project.id;quota.count++;
    persist();renderProjectList();updateQuota();$("welcome").style.display="none";$("topProjectName").textContent=project.title;
  }
  const project=projects.find(p=>p.id===activeId);
  const kind=classify(prompt);
  // One conversation stays attached to its original project topic.
  if(kind!==project.kind && kind!=="box"){
    const text=project.language==="fa"?"این گفتگو مخصوص پروژه‌ی «"+project.title+"» است. می‌توانم همین پروژه را تغییر بدهم یا جزئیات بیشتری به آن اضافه کنم، اما نمی‌توانم در همین گفتگو پروژه‌ی جداگانه‌ای بسازم. برای ایده‌ی جدید، یک پروژه‌ی تازه باز کن.":"This conversation is dedicated to “"+project.title+"”. I can refine this project or add details to it, but I can’t start a different project in this chat. Please create a new project for a new idea.";
    appendMessage("user",prompt);appendMessage("assistant",text);project.messages.push({role:"user",text:prompt},{role:"assistant",text,hasModel:false});persist();$("conversation").scrollTop=$("conversation").scrollHeight;return;
  }
  project.messages.push({role:"user",text:prompt});
  const user=appendMessage("user",prompt);
  // The prototype keeps the project category fixed; follow-up requests refine the same model.
  const assistant=appendMessage("assistant",project.language==="fa"?"نسخه‌ی به‌روزشده‌ی همین پروژه آماده است.":"I've updated the current project concept. Here's the latest preview.");
  project.messages.push({role:"assistant",text:assistant.body.textContent,hasModel:true});
  addModelWidget(assistant.content,project);
  const desc=document.createElement("div");desc.className="model-description";desc.innerHTML="<strong>What I made</strong><br>";
  const span=document.createElement("span");span.textContent=localizedDescription(prompt,project.language,project.kind);desc.append(span);assistant.content.append(desc);
  project.lastPrompt=prompt;persist();renderProjectList();$("conversation").scrollTop=$("conversation").scrollHeight;
}
$("composer").addEventListener("submit",e=>{e.preventDefault();const value=$("prompt").value;$("prompt").value="";$("prompt").style.height="auto";handlePrompt(value);});
$("prompt").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("composer").requestSubmit();}});
$("prompt").addEventListener("input",e=>{e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px";});
$("newChat").onclick=newProject;
$("mobileMenu").onclick=()=>{$("sidebar").classList.add("open");$("scrim").classList.add("show");};
$("sidebarClose").onclick=closeSidebar;$("scrim").onclick=closeSidebar;
$("allProjects").onclick=()=>toast(`${projects.length} project conversations saved on this device.`);
document.querySelectorAll(".starter").forEach(b=>b.onclick=()=>{$("prompt").value=b.dataset.prompt;handlePrompt(b.dataset.prompt);});
$("closeModal").onclick=closeFullscreen;$("modalReset").onclick=resetFullscreen;
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeFullscreen();});
renderProjectList();updateQuota();
