/* Leitor de programação de eventos: transforma texto livre em itens com horário, duração e tarefas por função.
   Funciona sem internet e sem IA. Usado no navegador (window.ProgramParser) e nos testes (module.exports). */
(function (root) {
  "use strict";

  var DEFAULT_DUR = 5;

  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  }

  function toMin(h, m) { return (+h) * 60 + (+(m || 0)); }

  function fmtTime(min) {
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), m = min % 60;
    return (h < 10 ? "0" : "") + h + "h" + (m < 10 ? "0" : "") + m;
  }

  function parseTimeStr(s) {
    var m = /^\s*([01]?\d|2[0-3])\s*(?:[:h.]\s*([0-5]\d)|h)\s*$/i.exec(String(s || ""));
    return m ? toMin(m[1], m[2]) : null;
  }

  // Horário no começo da linha: 16h00, 16:00, 16h, 16.00, 9h30 — com bullets opcionais antes.
  var LEAD = /^[\s•*·\-–—>▪◦●]*(?:\[\s*)?/;
  var TIME = /([01]?\d|2[0-3])\s*(?:(?:h|:)\s*([0-5]\d)?|\.([0-5]\d))(?:\s*(?:hs|h|min))?(?![\d])/i;
  var RANGE_SEP = /^\s*(?:-|–|—|a|as|às|ate|até|\/)\s*/i;

  function matchLeadingTime(line) {
    var lead = LEAD.exec(line)[0];
    var rest = line.slice(lead.length);
    var m = TIME.exec(rest);
    if (!m || m.index !== 0) return null;
    // "1." ou "2)" de lista numerada não é horário
    if (m[3] === undefined && m[2] === undefined && !/h/i.test(m[0])) return null;
    var start = toMin(m[1], m[2] || m[3]);
    var after = rest.slice(m[0].length);
    var end = null;
    var r = RANGE_SEP.exec(after);
    if (r) {
      var m2 = TIME.exec(after.slice(r[0].length));
      if (m2 && m2.index === 0 && (m2[2] !== undefined || m2[3] !== undefined || /h/i.test(m2[0]))) {
        end = toMin(m2[1], m2[2] || m2[3]);
        after = after.slice(r[0].length + m2[0].length);
      }
    }
    after = after.replace(/^\s*\]?\s*[-–—:|.)\]]*\s*/, "");
    return { start: start, end: end, rest: after };
  }

  var DUR_RE = /\(?\s*(?:(\d{1,2})\s*h(?:oras?)?\s*(\d{1,2})?\s*(?:min(?:utos?)?)?|(\d{1,3})\s*(?:min(?:utos?|s)?\.?|m\b|'))\s*\)?/i;

  function extractDuration(text) {
    var m = DUR_RE.exec(text);
    if (!m) return { d: null, text: text };
    var d = m[3] !== undefined ? +m[3] : toMin(m[1], m[2]);
    if (!d || d > 600) return { d: null, text: text };
    var cleaned = (text.slice(0, m.index) + " " + text.slice(m.index + m[0].length))
      .replace(/\(\s*\)/g, "").replace(/\s{2,}/g, " ").replace(/\s*[-–—|,;]\s*$/, "").replace(/^\s*[-–—|,;]\s*/, "").trim();
    return { d: d, text: cleaned };
  }

  function isOnlyDuration(text) {
    var e = extractDuration(text);
    return e.d !== null && e.text.replace(/[\s()\-–—|.,;:]/g, "") === "";
  }

  function roleMatcher(roles) {
    var list = (roles || []).map(function (r) {
      var n = norm(r);
      var words = n.split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3 && ["dos", "das", "para", "com"].indexOf(w) < 0 && w !== "e"; });
      return { role: r, n: n, words: words };
    });
    return function (label) {
      var l = norm(label).replace(/[:\-–—]+$/, "").trim();
      if (!l || l.length > 40) return null;
      for (var i = 0; i < list.length; i++) if (list[i].n === l) return list[i].role;
      for (i = 0; i < list.length; i++) if (l.indexOf(list[i].n) === 0 || list[i].n.indexOf(l) === 0) return list[i].role;
      for (i = 0; i < list.length; i++) {
        var lw = l.split(/[^a-z0-9]+/);
        for (var j = 0; j < list[i].words.length; j++) if (lw.indexOf(list[i].words[j]) >= 0) return list[i].role;
      }
      return null;
    };
  }

  function splitCells(line) {
    return line.split(/\s*\|\s*/).map(function (c) { return c.trim(); });
  }

  function normalizeLines(text) {
    return String(text || "")
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map(function (l) {
        l = l.replace(/\u00a0/g, " ");
        // planilha/CSV colado: tabs ou ; viram colunas
        if ((l.match(/\t/g) || []).length >= 1) l = l.split("\t").join(" | ");
        else if ((l.match(/;/g) || []).length >= 2) l = l.split(";").join(" | ");
        l = l.replace(/^\s*\|\s*|\s*\|\s*$/g, "").replace(/(\s*\|\s*){2,}/g, " | ");
        return l.replace(/\s+/g, " ").trim();
      })
      .filter(function (l) { return l && !/^[-=_*\s|]+$/.test(l) && !/^(p[aá]gina|page)\s*\d+(\s*(de|of)\s*\d+)?$/i.test(l); });
  }

  var DATE_RE = /\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})(?:\s*[\/.\-]\s*(\d{2,4}))?\b/;

  function parseProgram(text, roles, opts) {
    opts = opts || {};
    var matchRole = roleMatcher(roles);
    var lines = normalizeLines(text);
    var items = [], header = [], warnings = [];
    var colRoles = null; // cabeçalho de tabela com colunas por função
    var hasTimes = lines.some(function (l) { return !!matchLeadingTime(l); });

    function addTask(item, role, task) {
      task = task.replace(/^[-–—:\s]+/, "").trim();
      if (!task) return;
      item.tasks[role] = item.tasks[role] ? item.tasks[role] + " " + task : task;
    }
    function addNote(item, txt) {
      txt = txt.replace(/^[•*·\-–—>▪◦●\s]+/, "").trim();
      if (!txt) return;
      item.note = item.note ? item.note + " " + txt : txt;
    }
    function absorb(item, segment, colIndex) {
      if (!segment) return;
      if (colRoles && colIndex !== undefined && colRoles[colIndex]) { addTask(item, colRoles[colIndex], segment); return; }
      var rm = /^([^:]{2,40}):\s*(.+)$/.exec(segment);
      if (rm) { var role = matchRole(rm[1]); if (role) { addTask(item, role, rm[2]); return; } }
      if (item.d === null && isOnlyDuration(segment)) { item.d = extractDuration(segment).d; return; }
      if (!item.title) { var e = extractDuration(segment); if (e.d !== null && item.d === null) item.d = e.d; item.title = e.text; return; }
      addNote(item, segment);
    }
    function newItem(t, end) { return { t: t, end: end, title: "", note: "", d: null, tasks: {} }; }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var cells = splitCells(line);
      // Detecta linha de cabeçalho de tabela (ex.: "Horário | Atividade | Som | Recepção")
      if (cells.length >= 2 && !matchLeadingTime(line)) {
        var mapped = cells.map(function (c) { return matchRole(c); });
        var headerish = cells.some(function (c) { return /^(horario|hora|inicio|atividade|programa(cao)?|item|descricao|duracao|tempo|obs|observacao|observacoes)$/.test(norm(c)); });
        if (headerish || mapped.filter(Boolean).length >= 2) { colRoles = mapped; continue; }
      }
      var tm = matchLeadingTime(line);
      if (tm) {
        var it = newItem(tm.start, tm.end);
        var restCells = splitCells(tm.rest);
        restCells.forEach(function (c, k) { absorb(it, c, colRoles ? k + 1 : undefined); });
        items.push(it);
        continue;
      }
      if (!hasTimes) {
        // Sem horários: cada linha é um item, exceto "Função: tarefa" (vai para o item anterior)
        var rm = /^([^:]{2,40}):\s*(.+)$/.exec(line);
        if (rm && matchRole(rm[1]) && items.length) { absorb(items[items.length - 1], line); continue; }
        if (isOnlyDuration(line) && items.length && items[items.length - 1].d === null) { items[items.length - 1].d = extractDuration(line).d; continue; }
        var bulletless = line.replace(/^\s*(?:\d{1,2}\s*[.)\-–]\s+|[•*·\-–—>▪◦●]\s*)/, "");
        var titleLike = i === 0 && bulletless === line && lines.length > 2 &&
          (DATE_RE.test(line) || (line === line.toUpperCase() && /[A-ZÀ-Ú]{3}/.test(line)) ||
           /\b(programa|culto|evento|cerimonia|encontro|congresso|investidura|festa|reuniao|conferencia|retiro|semana|seminario|batismo|casamento|formatura|aniversario)\b/.test(norm(line)));
        if (titleLike || (DATE_RE.test(line) && !items.length)) { header.push(line); continue; }
        var it2 = newItem(null, null);
        splitCells(bulletless).forEach(function (c, k) { absorb(it2, c, colRoles ? k : undefined); });
        items.push(it2);
        continue;
      }
      if (!items.length) { header.push(line); continue; }
      // Linha de continuação do item anterior
      var last = items[items.length - 1];
      cells.forEach(function (c) { absorb(last, c); });
    }

    items = items.filter(function (x) { return x.title || x.note; });
    items.forEach(function (x) { if (!x.title) { x.title = x.note; x.note = ""; } });

    // Durações a partir dos horários
    for (var k = 0; k < items.length; k++) {
      var cur = items[k], nxt = items[k + 1];
      if (cur.t !== null && cur.end !== null) {
        var dd = cur.end - cur.t; if (dd < 0) dd += 1440; if (dd > 0) cur.d = dd;
      }
      if (cur.d === null && cur.t !== null && nxt && nxt.t !== null) {
        var gap = nxt.t - cur.t; if (gap < 0) gap += 1440;
        if (gap > 0 && gap <= 600) cur.d = gap;
      }
      if (cur.d === null) { cur.d = opts.defaultDur || DEFAULT_DUR; cur.guessed = true; }
    }
    if (items.some(function (x) { return x.guessed; })) warnings.push("Alguns itens ficaram com duração estimada de " + (opts.defaultDur || DEFAULT_DUR) + " min — confira.");

    var start = items.length && items[0].t !== null ? items[0].t : (opts.start != null ? opts.start : 19 * 60);
    var name = "", date = "";
    header.forEach(function (h) {
      var dm = DATE_RE.exec(h);
      if (dm && !date) date = dm[0].replace(/\s/g, "");
      if (!name && h.indexOf("|") < 0 && h.length <= 90 && !/^(horario|programa(cao)?)$/.test(norm(h))) name = h;
    });
    if (!items.length) warnings.push("Não encontrei itens. Escreva um item por linha, por exemplo: 19h00 Abertura (5 min).");

    return {
      name: name, date: date, start: start,
      items: items.map(function (x) { return { title: x.title, note: x.note, d: x.d, tasks: x.tasks }; }),
      warnings: warnings
    };
  }

  // Horários encadeados: cada item começa quando o anterior termina.
  function schedule(start, items) {
    var t = start, out = [];
    for (var i = 0; i < items.length; i++) { out.push(t); t += Math.max(1, +items[i].d || DEFAULT_DUR); }
    out.push(t);
    return out;
  }

  var api = { parseProgram: parseProgram, schedule: schedule, fmtTime: fmtTime, parseTimeStr: parseTimeStr, norm: norm };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ProgramParser = api;
})(this);
