/* Evento ao Vivo — app genérico de programação sincronizada para equipes. */
(function () {
  "use strict";
  var P = window.ProgramParser;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function lsGet(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function toast(msg, ms) { var t = $("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toast._t); toast._t = setTimeout(function () { t.style.display = "none"; }, ms || 2600); }
  function fmt(ms) { var s = Math.max(0, Math.floor(ms / 1000)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : String(m).padStart(2, "0")) + ":" + String(ss).padStart(2, "0"); }
  function fmtDur(min) { min = Math.round(min); var h = Math.floor(min / 60), m = min % 60; return h ? h + "h" + (m ? String(m).padStart(2, "0") : "") : m + " min"; }
  function minToInput(min) { min = ((min % 1440) + 1440) % 1440; return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0"); }
  function inputToMin(v) { var m = /^(\d{1,2}):(\d{2})/.exec(v || ""); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function todayISO() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function fmtDateBR(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }
  function brToISO(br) { var m = /^(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{2,4}))?$/.exec(br || ""); if (!m) return ""; var y = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : String(new Date().getFullYear()); return y + "-" + String(m[2]).padStart(2, "0") + "-" + String(m[1]).padStart(2, "0"); }
  function randomCode() { var c = "abcdefghjkmnpqrstuvwxyz23456789", s = ""; var a = new Uint8Array(6); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 255; }); for (var i = 0; i < 6; i++) s += c[a[i] % c.length]; return s; }

  var SUGGEST = ["Dirigente", "Som e Projeção", "Recepção", "Fotos", "Louvor", "Diaconato", "Cerimonial", "Apoio Geral", "Transmissão", "Bandeiras", "Infantil", "Segurança"];
  var DEFAULT_TASK = "Sem tarefa específica neste item — acompanhe o programa e apoie a equipe.";

  /* ---------------- Empacotar o programa no link ---------------- */
  function b64u(bytes) { var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function unb64u(str) { str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "="; var s = atob(str), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  async function streamBytes(bytes, Stream, mode) { var cs = new Stream(mode); var w = cs.writable.getWriter(); w.write(bytes); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }
  async function pack(cfg) {
    var bytes = new TextEncoder().encode(JSON.stringify(cfg));
    if (window.CompressionStream) { try { return "z" + b64u(await streamBytes(bytes, CompressionStream, "deflate-raw")); } catch (e) { } }
    return "j" + b64u(bytes);
  }
  async function unpack(s) {
    try {
      var bytes = unb64u(s.slice(1));
      if (s[0] === "z") { if (!window.DecompressionStream) return null; bytes = await streamBytes(bytes, DecompressionStream, "deflate-raw"); }
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }
  function validCfg(c) { return c && typeof c === "object" && Array.isArray(c.items) && Array.isArray(c.roles) && typeof c.v === "number"; }

  /* ---------------- Estado global ---------------- */
  var params = {};
  var room = "", cfg = null, state = { idx: 0, startedAt: 0, by: "" }, role = "";
  var draft = null, step = 1;

  function readHash() {
    params = {};
    location.hash.replace(/^#/, "").split("&").forEach(function (kv) { if (!kv) return; var i = kv.indexOf("="); if (i < 0) params[kv] = true; else params[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
  }
  function show(view) { ["viewHome", "viewEditor", "viewLive"].forEach(function (v) { $(v).classList.toggle("hidden", v !== view); }); window.scrollTo(0, 0); }

  async function route() {
    readHash();
    if (params.sala) {
      var r = String(params.sala).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
      if (params.p) {
        var c = await unpack(params.p);
        if (validCfg(c)) { var cur = lsGet("eav-cfg-" + r, null); if (!cur || c.v > cur.v) lsSet("eav-cfg-" + r, c); }
        history.replaceState(null, "", location.pathname + location.search + "#sala=" + r);
      }
      openRoom(r);
      return;
    }
    if (params.editor) { openEditor(); return; }
    show("viewHome");
    var d = lsGet("eav-draft", null), last = lsGet("eav-last-room", "");
    $("homeResume").classList.toggle("hidden", !(last || (d && d.items && d.items.length)));
  }

  /* =================== EDITOR =================== */
  function newDraft() { return { v: 0, room: "", name: "", date: "", place: "", start: 19 * 60, roles: ["Dirigente", "Som e Projeção", "Recepção", "Fotos"], ctrl: "Dirigente", items: [] }; }
  function saveDraft() { lsSet("eav-draft", draft); }

  function openEditor(fromCfg) {
    if (fromCfg) draft = clone(fromCfg);
    if (!draft) draft = lsGet("eav-draft", null) || newDraft();
    if (!draft.roles || !draft.roles.length) draft.roles = ["Dirigente"];
    if (draft.roles.indexOf(draft.ctrl) < 0) draft.ctrl = draft.roles[0];
    $("evName").value = draft.name || ""; $("evDate").value = draft.date || ""; $("evPlace").value = draft.place || ""; $("evStart").value = minToInput(draft.start);
    $("edSub").textContent = draft.room ? "Editando a sala " + draft.room + " — publique para atualizar a equipe" : "Passo a passo";
    $("pubResult").classList.add("hidden");
    renderRoleChips(); renderItems();
    show("viewEditor");
    goStep(fromCfg ? 3 : (draft.items.length ? 3 : 1));
  }
  function goStep(n) {
    step = n;
    document.querySelectorAll("[data-pane]").forEach(function (p) { p.classList.toggle("hidden", +p.dataset.pane !== n); });
    document.querySelectorAll("#steps button").forEach(function (b) { b.classList.toggle("sel", +b.dataset.step === n); });
    if (n === 4) renderPubSummary();
    window.scrollTo(0, 0);
  }

  function renderRoleChips() {
    $("roleChips").innerHTML = draft.roles.map(function (r, i) {
      return '<span class="chip ' + (r === draft.ctrl ? "on" : "") + '"><button data-ctrl="' + i + '" title="Controla o programa">' + (r === draft.ctrl ? "★" : "☆") + "</button>" + esc(r) + '<button data-rm="' + i + '" title="Remover">✕</button></span>';
    }).join("") || '<span class="small">Nenhuma função ainda.</span>';
    $("roleSuggest").innerHTML = SUGGEST.filter(function (s) { return draft.roles.indexOf(s) < 0; }).map(function (s) { return '<button class="chip" data-sug="' + esc(s) + '">＋ ' + esc(s) + "</button>"; }).join("");
  }
  function addRole(name) {
    name = String(name || "").replace(/\s+/g, " ").trim().slice(0, 30);
    if (!name) return;
    if (draft.roles.some(function (r) { return P.norm(r) === P.norm(name); })) { toast("Essa função já existe"); return; }
    draft.roles.push(name); if (!draft.ctrl) draft.ctrl = name;
    saveDraft(); renderRoleChips(); renderItems();
  }

  function renderItems() {
    var box = $("itemsBox");
    if (!draft.items.length) { box.innerHTML = ""; $("totalRow").innerHTML = ""; return; }
    var sch = P.schedule(draft.start, draft.items);
    box.innerHTML = draft.items.map(function (it, i) {
      var tasks = draft.roles.map(function (r) {
        return '<div class="task-row"><span>' + esc(r) + '</span><input data-i="' + i + '" data-task="' + esc(r) + '" value="' + esc((it.tasks || {})[r] || "") + '" placeholder="Tarefa de ' + esc(r) + '"></div>';
      }).join("");
      var n = draft.roles.filter(function (r) { return (it.tasks || {})[r]; }).length;
      return '<div class="item"><div class="item-head"><span class="time" data-time="' + i + '">' + P.fmtTime(sch[i]) + '</span>' +
        '<input class="title" data-i="' + i + '" data-f="title" value="' + esc(it.title) + '" placeholder="Nome do item">' +
        '<input class="dur" type="number" min="1" max="600" inputmode="numeric" data-i="' + i + '" data-f="d" value="' + esc(it.d) + '" title="Minutos"></div>' +
        '<textarea data-i="' + i + '" data-f="note" rows="2" placeholder="Observações (opcional)" style="margin-top:8px;min-height:44px">' + esc(it.note || "") + "</textarea>" +
        "<details><summary>Tarefas por função (" + n + " de " + draft.roles.length + ")</summary>" + tasks + "</details>" +
        '<div class="item-tools"><button data-mv="' + i + '" data-dir="-1">↑</button><button data-mv="' + i + '" data-dir="1">↓</button><button class="grow" data-ins="' + i + '">＋ Item abaixo</button><button data-del="' + i + '">🗑</button></div></div>';
    }).join("");
    updateTimes();
  }
  function updateTimes() {
    var sch = P.schedule(draft.start, draft.items);
    document.querySelectorAll("[data-time]").forEach(function (el) { el.textContent = P.fmtTime(sch[+el.dataset.time]); });
    var total = sch[sch.length - 1] - draft.start;
    $("totalRow").innerHTML = draft.items.length ? '<div class="small" style="width:100%"><b>' + draft.items.length + " itens</b> • " + P.fmtTime(draft.start) + " até " + P.fmtTime(sch[sch.length - 1]) + " • duração total " + fmtDur(total) + "</div>" : "";
  }
  function renderPubSummary() {
    readEventFields();
    var sch = P.schedule(draft.start, draft.items);
    var problems = [];
    if (!draft.items.length) problems.push("O programa está vazio (passo 3).");
    if (!draft.roles.length) problems.push("Adicione pelo menos uma função (passo 2).");
    $("pubSummary").innerHTML = "<b>" + esc(draft.name || "Evento sem nome") + "</b><br>" + (draft.date ? fmtDateBR(draft.date) + " • " : "") + (draft.items.length ? P.fmtTime(draft.start) + " às " + P.fmtTime(sch[sch.length - 1]) + " • " + draft.items.length + " itens" : "") +
      "<br>Funções: " + esc(draft.roles.join(", ")) + " (★ " + esc(draft.ctrl) + ")" + (problems.length ? '<div class="warn">' + problems.map(esc).join("<br>") + "</div>" : "");
    $("publishBtn").disabled = problems.length > 0;
    $("publishBtn").textContent = draft.room ? "📡 Publicar atualização para a sala " + draft.room : "📡 Publicar e gerar link";
  }
  function readEventFields() {
    draft.name = $("evName").value.trim(); draft.date = $("evDate").value; draft.place = $("evPlace").value.trim();
    var s = inputToMin($("evStart").value); if (s !== null) draft.start = s;
    saveDraft();
  }

  /* ---- Importação de arquivos ---- */
  function loadScript(src) { return new Promise(function (ok, fail) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { fail(new Error("Falha ao carregar " + src)); }; document.head.appendChild(s); }); }
  async function pdfToText(buf) {
    if (!window.pdfjsLib) await loadScript("vendor/pdf.min.js");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    var pdf = await pdfjsLib.getDocument({ data: buf }).promise, out = [];
    for (var p = 1; p <= pdf.numPages; p++) {
      var page = await pdf.getPage(p), tc = await page.getTextContent();
      var rows = [];
      tc.items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var y = it.transform[5], x = it.transform[4];
        var row = rows.find(function (r) { return Math.abs(r.y - y) < 3; });
        if (!row) { row = { y: y, parts: [] }; rows.push(row); }
        row.parts.push({ x: x, w: it.width || 0, s: it.str });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      rows.forEach(function (r) {
        r.parts.sort(function (a, b) { return a.x - b.x; });
        var line = "", lastEnd = null;
        r.parts.forEach(function (pt) {
          if (lastEnd !== null) { var gap = pt.x - lastEnd; line += gap > 18 ? " | " : (gap > 1.5 && !/\s$/.test(line) && !/^\s/.test(pt.s) ? " " : ""); }
          line += pt.s; lastEnd = pt.x + pt.w;
        });
        out.push(line);
      });
    }
    return out.join("\n");
  }
  async function docxToText(buf) {
    if (!window.mammoth) await loadScript("vendor/mammoth.browser.min.js");
    var res = await mammoth.convertToHtml({ arrayBuffer: buf });
    var doc = new DOMParser().parseFromString("<div>" + res.value + "</div>", "text/html");
    var lines = [];
    (function walk(node) {
      Array.prototype.forEach.call(node.children, function (el) {
        var tag = el.tagName;
        if (tag === "TABLE") { el.querySelectorAll("tr").forEach(function (tr) { lines.push(Array.prototype.map.call(tr.children, function (td) { return td.textContent.replace(/\s+/g, " ").trim(); }).join(" | ")); }); }
        else if (/^(P|H\d|LI)$/.test(tag)) lines.push(el.textContent.replace(/\s+/g, " ").trim());
        else walk(el);
      });
    })(doc.body.firstChild);
    return lines.join("\n");
  }
  function rtfToText(s) { return s.replace(/\\par[d]?/g, "\n").replace(/\{\\\*[^}]*\}/g, "").replace(/\\'([0-9a-f]{2})/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); }).replace(/\\[a-z]+-?\d* ?/gi, "").replace(/[{}]/g, ""); }
  async function readTextFile(file) {
    var buf = await file.arrayBuffer();
    var txt = new TextDecoder("utf-8").decode(buf);
    if (txt.indexOf("\uFFFD") >= 0) txt = new TextDecoder("windows-1252").decode(buf);
    return txt;
  }
  async function importFile(file) {
    if (!file) return;
    var name = file.name.toLowerCase();
    $("parseMsg").innerHTML = '<div class="warn">Lendo “' + esc(file.name) + "”…</div>";
    try {
      var text;
      if (/\.pdf$/.test(name) || file.type === "application/pdf") text = await pdfToText(await file.arrayBuffer());
      else if (/\.docx$/.test(name)) text = await docxToText(await file.arrayBuffer());
      else if (/\.doc$/.test(name)) throw new Error("Arquivos .doc antigos não podem ser lidos. No Word, use “Salvar como” .docx ou PDF.");
      else if (/\.rtf$/.test(name)) text = rtfToText(await readTextFile(file));
      else text = await readTextFile(file);
      if (!text || !text.trim()) throw new Error("Não encontrei texto no arquivo. Se for um PDF escaneado (foto), digite ou cole a programação.");
      $("rawText").value = text.trim();
      parseNow("Arquivo “" + file.name + "” lido.");
    } catch (e) {
      $("parseMsg").innerHTML = '<div class="warn">⚠️ ' + esc(e.message || e) + "</div>";
    }
  }
  function parseNow(prefix) {
    readEventFields();
    var text = $("rawText").value;
    if (!text.trim()) { $("parseMsg").innerHTML = '<div class="warn">Digite ou envie a programação primeiro.</div>'; return; }
    var r = P.parseProgram(text, draft.roles, { start: draft.start });
    if (!r.items.length) { $("parseMsg").innerHTML = '<div class="warn">' + r.warnings.map(esc).join("<br>") + "</div>"; return; }
    if (draft.items.length && !confirm("Substituir os " + draft.items.length + " itens atuais pelo programa gerado?")) return;
    draft.items = r.items;
    if (r.start != null) { draft.start = r.start; $("evStart").value = minToInput(r.start); }
    if (r.name) { draft.name = r.name; $("evName").value = r.name; }
    if (r.date) { var iso = brToISO(r.date); if (iso) { draft.date = iso; $("evDate").value = iso; } }
    saveDraft(); renderItems();
    var withTasks = r.items.filter(function (x) { return Object.keys(x.tasks).length; }).length;
    $("parseMsg").innerHTML = '<div class="warn" style="border-color:#37e08b;background:rgba(55,224,139,.12)">✅ ' + esc(prefix ? prefix + " " : "") + r.items.length + " itens gerados" + (withTasks ? ", " + withTasks + " com tarefas por função" : "") + ". Confira horários e durações abaixo." + (r.warnings.length ? "<br>⚠️ " + r.warnings.map(esc).join("<br>⚠️ ") : "") + "</div>";
  }

  async function publishDraft() {
    readEventFields();
    if (!draft.room) draft.room = randomCode();
    draft.v = Math.max(Date.now(), (draft.v || 0) + 1);
    var c = clone(draft); var r = c.room; delete c.room;
    c.items = c.items.map(function (it) { var t = {}; c.roles.forEach(function (ro) { if (it.tasks && it.tasks[ro]) t[ro] = it.tasks[ro]; }); return { title: it.title || "Item", note: it.note || "", d: Math.max(1, Math.min(600, +it.d || 5)), tasks: t }; });
    lsSet("eav-cfg-" + r, c); lsSet("eav-owner-" + r, c.v); saveDraft();
    Sync.start(r); Sync.publishConfig(c);
    var link = location.origin + location.pathname + "#sala=" + r + "&p=" + (await pack(c));
    $("pubCode").textContent = r; $("pubLink").textContent = link; $("pubResult").classList.remove("hidden");
    $("pubResult").dataset.link = link;
    $("edSub").textContent = "Publicado na sala " + r;
    renderPubSummary();
    toast("Programa publicado para a sala " + r);
  }
  function shareLink(link, title) {
    var text = (title ? title + " — " : "") + "painel da equipe ao vivo: " + link;
    if (navigator.share) { navigator.share({ title: title || "Evento ao Vivo", text: "Painel da equipe ao vivo", url: link }).catch(function () { }); return; }
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
  }
  function copyText(t) {
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast("Link copiado"); }, function () { prompt("Copie o link:", t); });
  }

  /* =================== SINCRONIZAÇÃO =================== */
  var Sync = (function () {
    var BROKERS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"];
    var clientId = "cel-" + Math.random().toString(36).slice(2, 10);
    var clients = [], r = "", base = "", ntfyTopic = "", started = false, es = null;
    var api = { mqttOk: false, ntfyOk: false, lastSync: 0, presence: {}, clientId: clientId, onConfig: null, onState: null, onAlert: null, onPresence: null, onStatus: null };
    var seenNtfy = {}, lastNtfyId = "";

    function publish(sub, obj, retain) { clients.forEach(function (c) { if (c.connected) c.publish(base + sub, JSON.stringify(obj), { qos: 1, retain: !!retain }); }); }
    function publishNtfy(kind, obj) {
      var body = JSON.stringify({ kind: kind, obj: obj, id: clientId });
      if (body.length > 3800) return;
      try { fetch("https://ntfy.sh/" + ntfyTopic, { method: "POST", body: body }).catch(function () { }); } catch (e) { }
    }
    function handle(kind, m, fromId) {
      api.lastSync = Date.now(); status();
      if (kind === "config" && validCfg(m) && api.onConfig) api.onConfig(m);
      else if (kind === "state" && m && typeof m.idx === "number" && api.onState) api.onState(m);
      else if (kind === "alert" && m && api.onAlert) api.onAlert(m);
      else if (kind === "presence" && m) { api.presence[fromId] = m; if (api.onPresence) api.onPresence(); }
    }
    function status() { if (api.onStatus) api.onStatus(); }
    function connectMqtt() {
      if (typeof mqtt === "undefined") return;
      BROKERS.forEach(function (url, bi) {
        var c = mqtt.connect(url, { clientId: clientId + "-" + bi, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 9000, will: { topic: base + "/presence/" + clientId, payload: JSON.stringify({ role: "", ts: 0 }), qos: 1, retain: true } });
        clients.push(c);
        c.on("connect", function () {
          api.mqttOk = true; status();
          c.subscribe([base + "/config", base + "/state", base + "/alert", base + "/presence/#"], { qos: 1 });
          // O celular que publicou o programa o reenvia ao reconectar (garante que fique guardado no servidor).
          var own = lsGet("eav-owner-" + r, 0), mine = lsGet("eav-cfg-" + r, null);
          if (mine && own && mine.v === own) c.publish(base + "/config", JSON.stringify(mine), { qos: 1, retain: true });
          if (api.onConnect) api.onConnect();
        });
        c.on("message", function (topic, payload) {
          try {
            var m = JSON.parse(payload.toString());
            if (topic === base + "/config") handle("config", m);
            else if (topic === base + "/state") handle("state", m);
            else if (topic === base + "/alert") handle("alert", m);
            else if (topic.indexOf(base + "/presence/") === 0) handle("presence", m, topic.split("/").pop());
          } catch (e) { }
        });
        c.on("close", function () { api.mqttOk = clients.some(function (x) { return x.connected; }); status(); });
      });
    }
    function onNtfy(d) {
      if (d.event !== "message" || seenNtfy[d.id]) return; seenNtfy[d.id] = 1; lastNtfyId = d.id;
      var m = JSON.parse(d.message); if (m.id !== clientId) handle(m.kind, m.obj, m.id);
    }
    function poll() {
      return fetch("https://ntfy.sh/" + ntfyTopic + "/json?poll=1&since=" + (lastNtfyId || "12h")).then(function (res) { if (!res.ok) throw 0; return res.text(); }).then(function (txt) {
        api.ntfyOk = true; status();
        txt.trim().split("\n").forEach(function (line) { try { if (line) onNtfy(JSON.parse(line)); } catch (e) { } });
      }).catch(function () { });
    }
    function connectNtfy() {
      try {
        es = new EventSource("https://ntfy.sh/" + ntfyTopic + "/sse");
        es.onopen = function () { api.ntfyOk = true; status(); };
        es.onerror = function () { api.ntfyOk = false; status(); };
        es.onmessage = function (ev) { try { onNtfy(JSON.parse(ev.data)); } catch (e) { } };
      } catch (e) { }
      poll(); setInterval(poll, 60000);
    }
    api.start = function (roomCode) {
      if (started && roomCode === r) return;
      if (started && roomCode !== r) { location.reload(); return; }
      started = true; r = roomCode; base = "evento-ao-vivo-v1/" + r; ntfyTopic = "evento-ao-vivo-" + r;
      connectMqtt(); connectNtfy();
    };
    api.publishConfig = function (c) { publish("/config", c, true); publishNtfy("config", c); };
    api.publishState = function (s) { publish("/state", s, true); publishNtfy("state", s); };
    api.publishStateQuiet = function (s) { publish("/state", s, true); };
    api.publishAlert = function (a) { publish("/alert", a, false); publishNtfy("alert", a); };
    api.publishPresence = function (p) { api.presence[clientId] = p; publish("/presence/" + clientId, p, true); };
    api.wake = function () { clients.forEach(function (c) { if (!c.connected) { try { c.reconnect(); } catch (e) { } } }); poll(); };
    api.ok = function () { return api.mqttOk || api.ntfyOk; };
    return api;
  })();

  /* =================== PAINEL AO VIVO =================== */
  var seenAlerts = {}, alertTimer = null, wakeLock = null;
  function sched() { return cfg ? P.schedule(cfg.start, cfg.items) : [0]; }
  function canControl() { return !!cfg && (role === cfg.ctrl || $("unlock").checked); }

  function openRoom(r) {
    room = r; lsSet("eav-last-room", r);
    cfg = lsGet("eav-cfg-" + r, null);
    state = lsGet("eav-state-" + r, null) || { idx: 0, startedAt: 0, by: "" };
    role = lsGet("eav-role-" + r, "");
    show("viewLive");
    Sync.onConfig = function (c) {
      if (cfg && c.v <= cfg.v) return;
      var first = !cfg; cfg = c; lsSet("eav-cfg-" + room, c);
      renderLive(true); if (!first) toast("📋 Programa atualizado pelo organizador");
    };
    Sync.onState = function (m) {
      if (!(m.startedAt > state.startedAt)) return;
      var changed = m.idx !== state.idx; state = m; lsSet("eav-state-" + room, state); renderLive();
      if (changed) { if (navigator.vibrate) navigator.vibrate(120); beep(); }
    };
    Sync.onAlert = function (m) { if (Date.now() - m.ts < 60000 && !seenAlerts[m.id]) { seenAlerts[m.id] = 1; showAlert(m.text, m.role); } };
    Sync.onPresence = renderPresence;
    Sync.onStatus = updateDiag;
    Sync.onConnect = sendPresence;
    Sync.start(r);
    renderLive(true); sendPresence();
    if (/tela=tempo/.test(location.search)) openTimer(true);
  }

  function setState(idx) {
    if (!cfg) return;
    state = { idx: Math.max(0, Math.min(idx, cfg.items.length)), startedAt: Math.max(Date.now(), state.startedAt + 1), by: role };
    lsSet("eav-state-" + room, state); renderLive(); Sync.publishState(state);
  }
  function sendPresence() { if (!room) return; Sync.publishPresence({ role: role, ts: Date.now() }); renderPresence(); }

  function renderLive(full) {
    if (!cfg) {
      $("lvName").textContent = "Sala " + room;
      $("lvSub").textContent = "Aguardando o programa do organizador…";
      $("nowTitle").textContent = "Aguardando programa"; $("nowNote").textContent = "Assim que o organizador publicar, o programa aparece aqui sozinho.";
      $("roles").innerHTML = ""; $("program").innerHTML = ""; $("taskBox").innerHTML = "<b>Conectando à sala " + esc(room) + "…</b>";
      ["nextBtn", "backBtn", "resetBtn", "editBtn", "timerBtn"].forEach(function (id) { $(id).disabled = true; });
      updateDiag(); return;
    }
    if (role && cfg.roles.indexOf(role) < 0) role = "";
    $("lvName").innerHTML = esc(cfg.name || "Evento");
    $("lvSub").innerHTML = [cfg.date ? fmtDateBR(cfg.date) : "", P.fmtTime(cfg.start), cfg.place ? esc(cfg.place) : ""].filter(Boolean).join(" • ") + "<br><span style='opacity:.7'>Sala " + esc(room) + "</span>";
    if (full) renderRoleButtons();
    var s = sched(), n = cfg.items.length, done = state.idx >= n, i = Math.min(state.idx, n - 1), it = cfg.items[i];
    $("nowLabel").textContent = done ? "PROGRAMA ENCERRADO" : (state.startedAt ? "AGORA" : "PRIMEIRO ITEM") + " • ITEM " + (i + 1) + " DE " + n;
    $("nowTitle").textContent = done ? "Programa concluído" : it.title;
    $("nowNote").textContent = done ? "Obrigado a toda a equipe." : (it.note || "");
    $("sched").textContent = P.fmtTime(s[i]); $("planned").textContent = it.d + " min";
    $("nextBox").innerHTML = done ? "" : (cfg.items[i + 1] ? "A seguir: <b>" + P.fmtTime(s[i + 1]) + " — " + esc(cfg.items[i + 1].title) + "</b>" : "Último item do programa.");
    $("taskBox").innerHTML = role ? "<b>Sua função (" + esc(role) + "):</b><br>" + esc((it.tasks || {})[role] || DEFAULT_TASK) : "<b>Escolha sua função acima</b> para ver sua tarefa em cada item.";
    var cc = canControl();
    $("nextBtn").disabled = !cc || done; $("backBtn").disabled = !cc || state.idx === 0; $("resetBtn").disabled = !cc; $("editBtn").disabled = !cc; $("timerBtn").disabled = false;
    $("ctrlHint").innerHTML = "Normalmente só o celular de <b>" + esc(cfg.ctrl) + "</b> avança o programa. Se ele ficar sem bateria, outro marca “Liberar avanço”.";
    $("program").innerHTML = cfg.items.map(function (x, j) { return '<li data-i="' + j + '" class="' + (j < state.idx ? "done" : "") + " " + (j === state.idx ? "current" : "") + '"><time>' + P.fmtTime(s[j]) + "</time>" + esc(x.title) + " <small>(" + x.d + " min)</small></li>"; }).join("");
    updateDiag(); tickTimer();
  }
  function renderRoleButtons() {
    if (!cfg) return;
    $("roles").innerHTML = cfg.roles.map(function (r) { return '<button data-role="' + esc(r) + '" class="' + (r === role ? "sel" : "") + '">' + (r === cfg.ctrl ? "★ " : "") + esc(r) + "</button>"; }).join("");
    renderPresence();
  }
  function renderPresence() {
    if (!cfg) return;
    var now = Date.now(), count = {};
    Object.keys(Sync.presence).forEach(function (k) { var p = Sync.presence[k]; if (p && p.ts && now - p.ts < 40000) { var r = p.role || "Sem função"; count[r] = (count[r] || 0) + 1; } });
    var list = cfg.roles.concat(count["Sem função"] ? ["Sem função"] : []);
    $("presence").innerHTML = list.map(function (r) { var n = count[r] || 0; return '<span class="chip ' + (n ? "on" : "") + '">' + (n ? "●" : "○") + " " + esc(r) + (n > 1 ? " ×" + n : "") + "</span>"; }).join("");
  }
  function updateDiag() {
    if (!room) return;
    var ok = Sync.ok();
    $("dot").classList.toggle("on", ok);
    $("conn").textContent = ok ? "Celulares sincronizados" : "Conectando os celulares…";
    var phones = Object.keys(Sync.presence).filter(function (k) { var p = Sync.presence[k]; return p && p.ts && Date.now() - p.ts < 40000; }).length;
    $("diag").textContent = "Celulares na sala: " + phones + " • caminho principal " + (Sync.mqttOk ? "conectado ✓" : "sem conexão") + " • reserva " + (Sync.ntfyOk ? "conectado ✓" : "sem conexão") + " • última sincronização: " + (Sync.lastSync ? new Date(Sync.lastSync).toLocaleTimeString("pt-BR") : "ainda nenhuma");
  }
  function tick() {
    if (!room || !cfg) return;
    $("clock").textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    var it = cfg.items[Math.min(state.idx, cfg.items.length - 1)], el = state.startedAt ? Date.now() - state.startedAt : 0;
    $("elapsed").textContent = fmt(el);
    $("bar").style.width = Math.min(100, el / (it.d * 60000) * 100) + "%";
    renderPresence(); updateDiag();
  }
  function beep() { try { var a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.value = .12; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + .35); } catch (e) { } }
  function showAlert(text, from) {
    var b = $("alertBox"); b.style.display = "block"; b.textContent = text + (from ? " — " + from : "");
    if (navigator.vibrate) navigator.vibrate([180, 80, 180]); beep();
    clearTimeout(alertTimer); alertTimer = setTimeout(function () { b.style.display = "none"; }, 12000);
  }

  /* ---- Tela de contagem de tempo ---- */
  function fmtSigned(ms) { return (ms < 0 ? "+" : "") + fmt(Math.abs(ms)); }
  function tickTimer() {
    var ts = $("timerScreen"); if (!ts.classList.contains("show")) return;
    $("tsClock").textContent = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    var ok = Sync.ok(); $("tsConn").textContent = ok ? "● sincronizado" : "○ sem conexão"; $("tsConn").style.color = ok ? "#37e08b" : "#ff5252";
    if (!cfg) { $("tsTitle").textContent = "Aguardando programa"; $("tsCount").textContent = "--:--"; return; }
    $("tsAdv").style.display = $("tsBack").style.display = canControl() ? "" : "none";
    var n = cfg.items.length, done = state.idx >= n, i = Math.min(state.idx, n - 1), it = cfg.items[i], s = sched();
    if (done) { ts.classList.remove("warn", "over"); $("tsLabel").textContent = "PROGRAMA ENCERRADO"; $("tsTitle").textContent = cfg.name || "Obrigado!"; $("tsCount").textContent = "00:00"; $("tsSub").textContent = ""; $("tsNext").innerHTML = ""; $("tsDelay").textContent = ""; $("tsBar").firstElementChild.style.width = "100%"; return; }
    var total = it.d * 60000, started = !!state.startedAt, el = started ? Date.now() - state.startedAt : 0, left = total - el;
    $("tsLabel").textContent = started ? "AGORA • ITEM " + (i + 1) + " DE " + n : "AGUARDANDO INÍCIO";
    $("tsTitle").textContent = it.title;
    $("tsCount").textContent = started ? fmtSigned(left) : fmt(total);
    $("tsSub").textContent = !started ? "duração prevista" : left < 0 ? "tempo excedido" : "tempo restante de " + it.d + " min";
    ts.classList.toggle("over", started && left < 0); ts.classList.toggle("warn", started && left >= 0 && left <= 60000);
    $("tsBar").firstElementChild.style.width = Math.min(100, el / total * 100) + "%";
    $("tsNext").innerHTML = cfg.items[i + 1] ? "A seguir: <b>" + esc(cfg.items[i + 1].title) + "</b>" : "Último item do programa";
    var dl = "", color = "";
    if (started && (!cfg.date || cfg.date === todayISO())) {
      var st = new Date(state.startedAt), diff = Math.round(st.getHours() * 60 + st.getMinutes() - (s[i] % 1440));
      if (Math.abs(diff) <= 180) { dl = diff > 1 ? "Programa " + diff + " min atrasado" : diff < -1 ? "Programa " + (-diff) + " min adiantado" : "Programa no horário"; color = diff > 5 ? "#ff8a80" : diff > 1 ? "#ffc400" : "#9be7c0"; }
    } else if (!started) dl = "Início previsto " + P.fmtTime(s[i]);
    $("tsDelay").textContent = dl; $("tsDelay").style.color = color;
  }
  function openTimer(noFs) { $("timerScreen").classList.add("show"); if (!noFs) { try { document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(function () { }); } catch (e) { } } tickTimer(); }
  function closeTimer() { $("timerScreen").classList.remove("show"); try { document.fullscreenElement && document.exitFullscreen(); } catch (e) { } }

  /* =================== EVENTOS DA INTERFACE =================== */
  // Início
  $("homeNew").onclick = function () { var d = lsGet("eav-draft", null); if (d && d.items && d.items.length && !confirm("Começar um evento novo? O rascunho atual será substituído.")) { draft = d; } else draft = newDraft(); saveDraft(); location.hash = "editor"; };
  $("homeResumeBtn").onclick = function () { var last = lsGet("eav-last-room", ""); if (last && lsGet("eav-cfg-" + last, null)) location.hash = "sala=" + last; else location.hash = "editor"; };
  $("homeJoin").onclick = function () { var c = $("homeCode").value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, ""); if (c) location.hash = "sala=" + c; else toast("Digite o código da sala"); };
  $("homeCode").onkeydown = function (e) { if (e.key === "Enter") $("homeJoin").click(); };

  // Editor
  $("steps").onclick = function (e) { var b = e.target.closest("[data-step]"); if (b) { readEventFields(); goStep(+b.dataset.step); } };
  document.addEventListener("click", function (e) { var g = e.target.closest("[data-goto]"); if (g) { readEventFields(); goStep(+g.dataset.goto); } });
  ["evName", "evDate", "evPlace"].forEach(function (id) { $(id).addEventListener("input", readEventFields); });
  $("evStart").addEventListener("input", function () { readEventFields(); updateTimes(); });
  $("roleAdd").onclick = function () { addRole($("roleInput").value); $("roleInput").value = ""; };
  $("roleInput").onkeydown = function (e) { if (e.key === "Enter") $("roleAdd").click(); };
  $("roleChips").onclick = function (e) {
    var c = e.target.closest("[data-ctrl]"), r = e.target.closest("[data-rm]");
    if (c) { draft.ctrl = draft.roles[+c.dataset.ctrl]; saveDraft(); renderRoleChips(); }
    if (r) { var name = draft.roles[+r.dataset.rm]; if (draft.roles.length === 1) { toast("Mantenha pelo menos uma função"); return; } draft.roles.splice(+r.dataset.rm, 1); if (draft.ctrl === name) draft.ctrl = draft.roles[0]; saveDraft(); renderRoleChips(); renderItems(); }
  };
  $("roleSuggest").onclick = function (e) { var s = e.target.closest("[data-sug]"); if (s) addRole(s.dataset.sug); };
  $("drop").onclick = function () { $("fileInput").click(); };
  $("fileInput").onchange = function () { importFile(this.files[0]); this.value = ""; };
  $("drop").ondragover = function (e) { e.preventDefault(); this.classList.add("over"); };
  $("drop").ondragleave = function () { this.classList.remove("over"); };
  $("drop").ondrop = function (e) { e.preventDefault(); this.classList.remove("over"); importFile(e.dataTransfer.files[0]); };
  $("parseBtn").onclick = function () { parseNow(""); };
  $("itemsBox").addEventListener("input", function (e) {
    var el = e.target, i = +el.dataset.i; if (isNaN(i) || !draft.items[i]) return;
    if (el.dataset.task) { draft.items[i].tasks = draft.items[i].tasks || {}; if (el.value.trim()) draft.items[i].tasks[el.dataset.task] = el.value; else delete draft.items[i].tasks[el.dataset.task]; }
    else if (el.dataset.f === "d") { var d = parseInt(el.value, 10); if (d > 0) { draft.items[i].d = Math.min(600, d); updateTimes(); } }
    else if (el.dataset.f) draft.items[i][el.dataset.f] = el.value;
    saveDraft();
  });
  $("itemsBox").addEventListener("click", function (e) {
    var mv = e.target.closest("[data-mv]"), ins = e.target.closest("[data-ins]"), del = e.target.closest("[data-del]");
    if (mv) { var i = +mv.dataset.mv, j = i + (+mv.dataset.dir); if (j < 0 || j >= draft.items.length) return; var t = draft.items[i]; draft.items[i] = draft.items[j]; draft.items[j] = t; }
    else if (ins) draft.items.splice(+ins.dataset.ins + 1, 0, { title: "", note: "", d: 5, tasks: {} });
    else if (del) { if (!confirm("Apagar o item “" + (draft.items[+del.dataset.del].title || "sem nome") + "”?")) return; draft.items.splice(+del.dataset.del, 1); }
    else return;
    saveDraft(); renderItems();
  });
  $("addItem").onclick = function () { draft.items.push({ title: "", note: "", d: 5, tasks: {} }); saveDraft(); renderItems(); var t = document.querySelectorAll("#itemsBox input.title"); if (t.length) t[t.length - 1].focus(); };
  $("publishBtn").onclick = function () { publishDraft(); };
  $("copyLink").onclick = function () { copyText($("pubResult").dataset.link); };
  $("waLink").onclick = function () { window.open("https://wa.me/?text=" + encodeURIComponent((draft.name ? draft.name + " — " : "") + "painel da equipe ao vivo: " + $("pubResult").dataset.link), "_blank"); };
  $("goLive").onclick = function () { location.hash = "sala=" + draft.room; };
  $("edCancel").onclick = function () { readEventFields(); location.hash = draft.room && lsGet("eav-cfg-" + draft.room, null) ? "sala=" + draft.room : ""; };
  $("edExport").onclick = function () { readEventFields(); var blob = new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }); var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = (draft.name || "evento").replace(/[^\w\-]+/g, "-").toLowerCase() + ".json"; a.click(); };
  $("edImport").onclick = function () { $("jsonInput").click(); };
  $("jsonInput").onchange = async function () {
    var f = this.files[0]; this.value = ""; if (!f) return;
    try { var d = JSON.parse(await f.text()); if (!Array.isArray(d.items) || !Array.isArray(d.roles)) throw 0; d.room = ""; draft = d; saveDraft(); openEditor(); toast("Cópia aberta. Publique para gerar uma sala nova."); }
    catch (e) { toast("Arquivo inválido"); }
  };

  // Painel ao vivo
  $("roles").onclick = function (e) { var b = e.target.closest("[data-role]"); if (!b) return; role = b.dataset.role; lsSet("eav-role-" + room, role); renderRoleButtons(); renderLive(); sendPresence(); };
  $("nextBtn").onclick = function () { setState(state.idx + 1); };
  $("backBtn").onclick = function () { setState(state.idx - 1); };
  $("resetBtn").onclick = function () { if (confirm("Reiniciar o programa para todos os celulares?")) setState(0); };
  $("unlock").onchange = function () { renderLive(); };
  $("program").onclick = function (e) { var li = e.target.closest("li[data-i]"); if (li && canControl()) setState(+li.dataset.i); };
  $("editBtn").onclick = function () { if (!cfg) return; var d = clone(cfg); d.room = room; draft = d; saveDraft(); location.hash = "editor"; };
  $("shareBtn").onclick = async function () { if (!cfg) return; shareLink(location.origin + location.pathname + "#sala=" + room + "&p=" + (await pack(cfg)), cfg.name); };
  $("leaveBtn").onclick = function () { if (confirm("Sair desta sala neste celular?")) { lsSet("eav-last-room", ""); location.hash = ""; location.reload(); } };
  document.querySelectorAll("[data-alert]").forEach(function (b) {
    b.onclick = function () { var a = { text: b.dataset.alert, role: role, ts: Date.now(), id: Sync.clientId + Date.now() }; seenAlerts[a.id] = 1; showAlert(a.text, role); Sync.publishAlert(a); };
  });
  $("wakeBtn").onclick = async function () { try { wakeLock = await navigator.wakeLock.request("screen"); $("wakeBtn").textContent = "Tela acesa ✓"; } catch (e) { alert("Este celular não liberou manter a tela acesa. Aumente o tempo de bloqueio nas configurações."); } };
  document.addEventListener("visibilitychange", async function () {
    if (document.visibilityState !== "visible" || !room) return;
    if (wakeLock) { try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) { } }
    Sync.wake(); sendPresence();
  });
  $("timerBtn").onclick = function () { openTimer(); };
  $("tsClose").onclick = closeTimer;
  $("tsAdv").onclick = function () { setState(state.idx + 1); };
  $("tsBack").onclick = function () { setState(state.idx - 1); };

  window.addEventListener("hashchange", function () {
    readHash();
    if (room && params.sala && String(params.sala).toLowerCase() !== room) { location.reload(); return; }
    if (room && !params.sala) { location.reload(); return; }
    route();
  });
  setInterval(tick, 1000); setInterval(tickTimer, 250); setInterval(sendPresence, 15000);
  setInterval(function () { if (room && cfg && state.startedAt && canControl()) Sync.publishStateQuiet(state); }, 30000);

  window.__eav = { get state() { return state; }, set state(v) { state = v; }, get cfg() { return cfg; }, setState: setState, Sync: Sync };
  route();
})();
