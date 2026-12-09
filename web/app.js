import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

const $ = id => document.getElementById(id);
const API = "https://api.forge.bindexgaming.ir";
const dateKey = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; }
};
let projects = read("bf-projects-v2", read("bf-projects", []));
let quota = read("bf-quota-v2", { date: "", count: 0 });
if (quota.date !== dateKey()) quota = { date: dateKey(), count: 0 };
let activeId = null;
let viewers = [];
let modalViewer = null;
let busy = false;

function save() {
  localStorage.setItem("bf-projects-v2", JSON.stringify(projects));
  localStorage.setItem("bf-quota-v2", JSON.stringify(quota));
}
function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2600);
}
function updateStats() {
  $("quotaText").textContent = Math.max(0, 5 - quota.count) + " remaining";
  $("quotaBar").style.width = (quota.count / 5 * 100) + "%";
  $("todayCount").textContent = quota.count + "/5";
  $("projectTotal").textContent = projects.length;
}
function titleFrom(value) {
  const words = value.trim().split(/\s+/);
  return words.slice(0, 6).join(" ") + (words.length > 6 ? "…" : "");
}
function languageOf(value) {
  if (/[پچجگککیآأإءۀژضصثقفغعهخحشسیبلاتنمکگدذرزوةؤئ]/.test(value)) return "fa";
  if (/[ء-ي]/.test(value)) return "ar";
  return "en";
}
function renderProjects() {
  const list = $("projectList");
  list.innerHTML = "";
  if (!projects.length) {
    list.innerHTML = '<div class="empty-projects">Your conversations will appear here.</div>';
    return;
  }
  projects.forEach(project => {
    const button = document.createElement("button");
    button.className = "project-entry" + (project.id === activeId ? " active" : "");
    button.innerHTML = '<span class="entry-icon">◈</span><span class="entry-title"></span>';
    button.querySelector(".entry-title").textContent = project.title || "Untitled project";
    button.onclick = () => openProject(project.id);
    list.append(button);
  });
}
function appendMessage(role, text) {
  const row = document.createElement("article");
  row.className = "message " + role;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "G" : "B";
  const content = document.createElement("div");
  content.className = "message-content";
  const label = document.createElement("div");
  label.className = "message-label";
  label.textContent = role === "user" ? "You" : "BINDEX Forge";
  const body = document.createElement("div");
  body.className = "message-text";
  body.textContent = text || "";
  content.append(label, body);
  row.append(avatar, content);
  $("messages").append(row);
  return { content, body };
}
function disposeViewer(viewer) {
  if (!viewer) return;
  viewer.dispose();
  viewers = viewers.filter(item => item !== viewer);
}
function disposeAll() {
  viewers.slice().forEach(viewer => viewer.dispose());
  viewers = [];
  modalViewer = null;
}
function makeRenderer(host, code) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#292d31");
  const camera = new THREE.PerspectiveCamera(42, 1, 0.001, 10000);
  camera.position.set(6, 5, 7);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.append(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x35404a, 2));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(5, 8, 7);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fcfff, 0.7);
  fill.position.set(-5, 3, -4);
  scene.add(fill);
  scene.add(new THREE.GridHelper(12, 24, 0x59636b, 0x3c444b));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  const status = document.createElement("div");
  status.textContent = "Generating real Forma model…";
  status.style.cssText = "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:9px 13px;border:1px solid #555;border-radius:8px;background:#202326dd;color:#ddd;font:11px Arial;pointer-events:none;max-width:85%;text-align:center";
  host.append(status);
  let disposed = false;
  let frame = 0;
  const resize = () => {
    if (disposed) return;
    const w = Math.max(host.clientWidth, 1);
    const h = Math.max(host.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const animate = () => {
    if (disposed) return;
    frame = requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  };
  animate();
  const instance = {
    camera, controls, resize,
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      status.remove();
    }
  };
  viewers.push(instance);
  if (!code) {
    status.textContent = "No saved Forma script is available for this model.";
  } else {
    fetch(API + "/api/model", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code })
    }).then(async response => {
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Forma export failed (" + response.status + ").");
      }
      return response.arrayBuffer();
    }).then(buffer => {
      if (disposed) return;
      new GLTFLoader().parse(buffer, "", gltf => {
        if (disposed) return;
        scene.add(gltf.scene);
        const bounds = new THREE.Box3().setFromObject(gltf.scene);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        gltf.scene.position.sub(center);
        const extent = Math.max(size.x, size.y, size.z, 1);
        camera.position.set(extent * 1.65, extent * 1.2, extent * 1.8);
        camera.near = Math.max(extent / 1000, 0.001);
        camera.far = extent * 100;
        camera.updateProjectionMatrix();
        controls.target.set(0, 0, 0);
        controls.update();
        status.remove();
      }, error => { if (!disposed) status.textContent = error.message || "Invalid GLB model."; });
    }).catch(error => { if (!disposed) status.textContent = error.message || "Could not connect to Forma."; });
  }
  return instance;
}
function addModelWidget(content, code) {
  const card = document.createElement("section");
  card.className = "model-card";
  const head = document.createElement("div");
  head.className = "model-card-head";
  const title = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = "Forma 3D model";
  const meta = document.createElement("span");
  meta.className = "model-meta";
  meta.textContent = "Interactive · GLB";
  title.append(strong, meta);
  const actions = document.createElement("div");
  actions.className = "model-head-actions";
  const toggle = document.createElement("button");
  toggle.className = "model-action";
  toggle.textContent = "Hide preview";
  const full = document.createElement("button");
  full.className = "model-action";
  full.textContent = "⛶ Full screen";
  actions.append(toggle, full);
  head.append(title, actions);
  const wrap = document.createElement("div");
  wrap.className = "model-canvas-wrap";
  const tip = document.createElement("div");
  tip.className = "canvas-tip";
  tip.textContent = "Drag to rotate · Scroll to zoom · Right-drag to pan";
  wrap.append(tip);
  const foot = document.createElement("div");
  foot.className = "model-card-foot";
  foot.innerHTML = "<span>◉ FORMA ENGINE</span><span>Drag · Zoom · Pan</span>";
  card.append(head, wrap, foot);
  content.append(card);
  let viewer = makeRenderer(wrap, code);
  let visible = true;
  toggle.onclick = () => {
    visible = !visible;
    card.classList.toggle("collapsed", !visible);
    toggle.textContent = visible ? "Hide preview" : "Show preview";
    if (visible) requestAnimationFrame(() => { viewer = makeRenderer(wrap, code); });
    else { disposeViewer(viewer); viewer = null; }
  };
  full.onclick = () => openFullscreen(code);
}
function openFullscreen(code) {
  closeFullscreen();
  $("modelModal").classList.add("open");
  $("modelModal").setAttribute("aria-hidden", "false");
  $("modalTitle").textContent = "Forma 3D model";
  $("modalView").innerHTML = "";
  requestAnimationFrame(() => { modalViewer = makeRenderer($("modalView"), code); });
}
function closeFullscreen() {
  if (modalViewer) disposeViewer(modalViewer);
  modalViewer = null;
  $("modalView").innerHTML = "";
  $("modelModal").classList.remove("open");
  $("modelModal").setAttribute("aria-hidden", "true");
}
function showConversation(project) {
  closeFullscreen();
  disposeAll();
  $("messages").innerHTML = "";
  $("welcome").style.display = project.messages.length ? "none" : "block";
  $("topProjectName").textContent = project.title || "Untitled project";
  project.messages.forEach(message => {
    const result = appendMessage(message.role, message.text);
    if (message.role === "assistant" && message.hasModel && message.code) {
      addModelWidget(result.content, message.code);
      const note = document.createElement("div");
      note.className = "model-description";
      note.innerHTML = "<strong>What I made</strong><br>";
      const span = document.createElement("span");
      span.textContent = message.description || message.text || "";
      note.append(span);
      result.content.append(note);
    }
  });
  renderProjects();
  $("conversation").scrollTop = $("conversation").scrollHeight;
}
function closeSidebar() {
  $("sidebar").classList.remove("open");
  $("scrim").classList.remove("show");
}
function createProject() {
  if (quota.count >= 5) {
    toast("You've used all 5 new projects for today. You can still edit existing projects.");
    return null;
  }
  const project = {
    id: crypto.randomUUID(),
    title: "Untitled project",
    prompt: "",
    language: "en",
    messages: [],
    created: new Date().toISOString()
  };
  projects.unshift(project);
  quota.count++;
  activeId = project.id;
  save();
  updateStats();
  showConversation(project);
  closeSidebar();
  $("prompt").focus();
  return project;
}
function openProject(id) {
  const project = projects.find(item => item.id === id);
  if (!project) return;
  activeId = id;
  showConversation(project);
  closeSidebar();
}
function setBusy(value) {
  busy = value;
  $("prompt").disabled = value;
  $("sendButton").disabled = value;
  $("sendButton").textContent = value ? "…" : "↑";
}
async function handlePrompt(raw) {
  const prompt = raw.trim();
  if (!prompt || busy) return;
  let project = projects.find(item => item.id === activeId);
  if (!project) project = createProject();
  if (!project) return;
  if (!project.messages.length) {
    project.prompt = prompt;
    project.title = titleFrom(prompt);
    project.language = languageOf(prompt);
    $("topProjectName").textContent = project.title;
    $("welcome").style.display = "none";
  }
  project.messages.push({ role: "user", text: prompt });
  appendMessage("user", prompt);
  save();
  renderProjects();
  const previous = project.messages.slice(0, -1).filter(item => item.role === "assistant" && item.code).slice(-1)[0];
  const history = project.messages.slice(-11, -1).map(item => ({ role: item.role, content: item.text || "" }));
  const pending = appendMessage("assistant", project.language === "fa" ? "در حال طراحی با موتور Forma…" : "Designing with the Forma engine…");
  setBusy(true);
  try {
    const response = await fetch(API + "/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, language: project.language, history, previousCode: previous ? previous.code : "" })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Forma API error (" + response.status + ").");
    if (data.refusal) {
      pending.body.textContent = data.description || "This chat is dedicated to its current project. Start a new project for a different idea.";
      project.messages.push({ role: "assistant", text: pending.body.textContent, hasModel: false });
    } else {
      if (!data.code) throw new Error("The AI did not return a Forma script.");
      const description = data.description || (project.language === "fa" ? "مدل با موتور Forma ساخته شد." : "The model was generated with Forma.");
      pending.body.textContent = description;
      project.messages.push({ role: "assistant", text: description, description, code: data.code, hasModel: true });
      addModelWidget(pending.content, data.code);
      const note = document.createElement("div");
      note.className = "model-description";
      note.innerHTML = "<strong>What I made</strong><br>";
      const span = document.createElement("span");
      span.textContent = description;
      note.append(span);
      pending.content.append(note);
    }
    project.lastPrompt = prompt;
    save();
    renderProjects();
  } catch (error) {
    const message = project.language === "fa" ? "ساخت مدل ناموفق بود: " + error.message : "Model generation failed: " + error.message;
    pending.body.textContent = message;
    project.messages.push({ role: "assistant", text: message, hasModel: false });
    save();
  } finally {
    setBusy(false);
    $("conversation").scrollTop = $("conversation").scrollHeight;
    $("prompt").focus();
  }
}
$("composer").addEventListener("submit", event => {
  event.preventDefault();
  const value = $("prompt").value;
  $("prompt").value = "";
  $("prompt").style.height = "auto";
  handlePrompt(value);
});
$("prompt").addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});
$("prompt").addEventListener("input", event => {
  event.target.style.height = "auto";
  event.target.style.height = Math.min(event.target.scrollHeight, 150) + "px";
});
$("newChat").onclick = createProject;
$("mobileMenu").onclick = () => {
  $("sidebar").classList.add("open");
  $("scrim").classList.add("show");
};
$("sidebarClose").onclick = closeSidebar;
$("scrim").onclick = closeSidebar;
$("allProjects").onclick = () => toast(projects.length + " conversations are saved in this browser.");
document.querySelectorAll(".starter").forEach(button => {
  button.onclick = () => {
    $("prompt").value = button.dataset.prompt;
    handlePrompt(button.dataset.prompt);
  };
});
$("closeModal").onclick = closeFullscreen;
$("modalReset").onclick = () => {
  if (!modalViewer) return;
  modalViewer.camera.position.set(6, 5, 7);
  modalViewer.controls.target.set(0, 0, 0);
  modalViewer.controls.update();
};
document.addEventListener("keydown", event => { if (event.key === "Escape") closeFullscreen(); });
renderProjects();
updateStats();
