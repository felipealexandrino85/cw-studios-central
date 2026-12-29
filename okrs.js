/* Portal CW Studios: OKRs do time (central 1.101.0, Fase 6).
   Objetivo com período e resultados-chave (KRs). Cada KR tem valor inicial (base), alvo e peso; o valor anda por check-in manual.
   Previsão: o ritmo por semana dos últimos 28 dias de check-in (ou desde o início, se o período começou há menos tempo),
   projetado até o fim do período. Mostra onde o KR chega, quando bate o alvo e quanto precisa por semana.
   Chamado pela Central com CTX = { db, h, encher, email, podeEditar, podeCheckin }. */
(function () {
  "use strict";
  var JANELA = 28;   // dias usados para medir o ritmo
  var dados = null, h, encher, db, ROOT, F, CTX;

  // ----- datas (dia no fuso de São Paulo, como o resto da Central)
  function hoje() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()); }
  function soma(d, n) { return new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10); }
  function dif(a, b) { return Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 864e5); }
  function segunda(d) { var w = new Date(d + "T12:00:00Z").getUTCDay(); return soma(d, w === 0 ? -6 : 1 - w); }
  function dm(d) { return d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "—"; }
  function dmA(d) { return d ? dm(d) + "/" + d.slice(2, 4) : "—"; }
  function trimestre(d) {   // trimestre de d; nas duas últimas semanas, já sugere o próximo
    var a = +d.slice(0, 4), t = Math.floor((+d.slice(5, 7) - 1) / 3);
    var fim = function (a2, t2) { return soma((t2 === 3 ? a2 + 1 : a2) + "-" + String(t2 === 3 ? 1 : t2 * 3 + 4).padStart(2, "0") + "-01", -1); };
    if (dif(fim(a, t), d) < 14) { t++; if (t > 3) { t = 0; a++; } }
    return { inicio: a + "-" + String(t * 3 + 1).padStart(2, "0") + "-01", fim: fim(a, t) };
  }

  // ----- números
  var nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
  function num(v, kr) {
    if (v == null || isNaN(v)) return "—";
    var u = kr && kr.unidade ? String(kr.unidade).trim() : "";
    var t = Math.abs(v) >= 100 ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(v) : nf.format(v);
    if (!u) return t;
    if (u === "%") return t + "%";
    if (/^r\$$/i.test(u)) return "R$ " + t;
    return t + " " + u;
  }
  function sinal(v, kr) { return v == null || isNaN(v) ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), kr); }
  function pct(v) { return v == null || isNaN(v) ? "—" : Math.round(v * 100) + "%"; }
  function lerNum(s) {   // aceita 11.010, 11010, 12,5, 12.5
    s = String(s == null ? "" : s).trim().replace(/\s/g, "").replace(/^r\$/i, "").replace(/%$/, "");
    if (!s) return null;
    if (s.indexOf(",") >= 0) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    var n = Number(s);
    return isFinite(n) ? n : null;
  }
  var lim = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // ----- previsão de um KR
  function contaKr(kr, obj) {
    var hj = hoje(), ini = obj.inicio, fim = obj.fim, faixa = kr.alvo - kr.base;
    var cks = (dados.checkins || []).filter(function (c) { return c.kr_id === kr.id; }).sort(function (a, b) { return a.dia.localeCompare(b.dia); });
    var pts = [{ d: ini, v: +kr.base, base: true }].concat(cks.filter(function (c) { return c.dia >= ini; }).map(function (c) { return { d: c.dia, v: +c.valor, c: c }; }));
    var ult = pts[pts.length - 1], r = { kr: kr, obj: obj, cks: cks, pts: pts, ult: ult, semCheckin: !cks.length };
    var ref = Date.parse(hj) >= Date.parse(fim) ? fim : hj;
    r.atual = ult.v;
    r.pAtual = (ult.v - kr.base) / faixa;
    r.pEsperado = lim(dif(ref, ini) / Math.max(dif(fim, ini), 1), 0, 1);
    r.esperado = kr.base + faixa * r.pEsperado;
    r.batido = !r.semCheckin && r.pAtual >= 1;
    r.encerrado = hj > fim;
    // ritmo: do último ponto com 28 dias ou mais de distância até o último check-in
    if (!r.semCheckin && dif(ult.d, pts[0].d) >= 1) {
      var base = pts[0];
      for (var i = pts.length - 2; i >= 0; i--) { if (dif(ult.d, pts[i].d) >= JANELA) { base = pts[i]; break; } }
      r.de = base;
      r.ritmo = (ult.v - base.v) / Math.max(dif(ult.d, base.d), 1) * 7;
      r.proj = ult.v + r.ritmo * Math.max(dif(fim, ult.d), 0) / 7;
      r.pProj = (r.proj - kr.base) / faixa;
      if (r.batido) r.bate = (cks.filter(function (c) { return (c.valor - kr.base) / faixa >= 1; })[0] || {}).dia || ult.d;
      else if (r.ritmo * faixa > 0) r.bate = soma(ult.d, Math.ceil((kr.alvo - ult.v) / r.ritmo * 7));
    }
    var semanas = Math.max(dif(fim, hj) / 7, 1);   // na última semana, conta como uma semana inteira
    r.precisa = r.batido || r.encerrado ? null : (kr.alvo - ult.v) / semanas;
    r.precisaOrig = faixa / Math.max(dif(fim, ini) / 7, 1 / 7);
    r.atrasado = !r.encerrado && !r.batido && hj >= soma(ini, 7) && (r.semCheckin || dif(hj, ult.d) > 7);
    r.status = r.batido ? "batido" : r.pProj == null ? "sem" : r.pProj >= 1 ? "ok" : r.pProj >= 0.85 ? "aviso" : "fora";
    r.semanas = semanal(r);
    return r;
  }
  function semanal(r) {   // semana a semana: valor do último check-in da semana e quanto andou desde o check-in anterior, por semana
    var ini = r.obj.inicio, fim = r.obj.fim, ate = hoje() < fim ? hoje() : fim, out = [], ant = r.pts[0];
    for (var s = segunda(ini); s <= ate; s = soma(s, 7)) {
      var fs = soma(s, 6), ult = null;
      r.pts.forEach(function (p) { if (p.c && p.d >= s && p.d <= fs) ult = p; });
      var l = { s: s < ini ? ini : s, f: fs > fim ? fim : fs, v: null, ganho: null, porSemana: null, semanas: 0, corrente: hoje() >= s && hoje() <= fs };
      if (ult) {
        var dias = Math.max(dif(ult.d, ant.d), 1);
        l.v = ult.v; l.ganho = ult.v - ant.v; l.porSemana = l.ganho / dias * 7; l.semanas = Math.round(dias / 7);
        ant = ult;
      }
      out.push(l);
    }
    return out;
  }
  function contaObj(o) {
    var krs = (dados.krs || []).filter(function (k) { return k.objetivo_id === o.id; }).sort(function (a, b) { return a.ordem - b.ordem || a.id - b.id; });
    var rs = krs.map(function (k) { return contaKr(k, o); }), peso = rs.reduce(function (s, r) { return s + (+r.kr.peso || 1); }, 0) || 1;
    var media = function (f) { return rs.reduce(function (s, r) { return s + lim(f(r) || 0, 0, 1) * (+r.kr.peso || 1); }, 0) / peso; };
    var q = { o: o, rs: rs };
    q.pAtual = rs.length ? media(function (r) { return r.pAtual; }) : null;
    q.pProj = rs.length && rs.some(function (r) { return r.pProj != null; }) ? media(function (r) { return r.batido ? 1 : r.pProj != null ? r.pProj : r.pAtual; }) : null;
    q.pEsperado = rs.length ? rs[0].pEsperado : lim(dif(hoje(), o.inicio) / Math.max(dif(o.fim, o.inicio), 1), 0, 1);
    q.status = !rs.length || q.pProj == null ? "sem" : q.pAtual >= 1 ? "batido" : q.pProj >= 1 ? "ok" : q.pProj >= 0.85 ? "aviso" : "fora";
    return q;
  }
  // (central 1.103.0) resumo para o painel da gestão no Início: objetivos em andamento, com o mesmo cálculo da aba
  window.okrResumo = function (d) {
    var antes = dados; dados = d;
    try {
      var hj = hoje();
      return (d.objetivos || []).filter(function (o) { return !o.arquivado && o.fim >= hj; })   // igual à aba: inclui os que ainda vão começar
        .sort(function (a, b) { return a.ordem - b.ordem || a.id - b.id; }).map(function (o) {
          var q = contaObj(o);
          return { id: o.id, titulo: o.titulo, dono: o.dono, inicio: o.inicio, fim: o.fim, krs: q.rs.length, pAtual: q.pAtual, pEsperado: q.pEsperado, pProj: q.pProj, status: q.status,
            krsStatus: q.rs.map(function (r) { return r.status; }), atrasados: q.rs.filter(function (r) { return r.atrasado; }).length,
            meus: q.rs.filter(function (r) { return r.kr.dono_email; }).map(function (r) { return { kr: r.kr.titulo, email: r.kr.dono_email, atrasado: r.atrasado, ult: r.semCheckin ? null : r.ult.d, obj: o.titulo }; }) };
        });
    } finally { dados = antes; }
  };
  window.iniciarOkrs = function (ctx) {
  CTX = ctx; h = CTX.h; encher = CTX.encher; db = CTX.db;
  ROOT = document.getElementById("okr-root");
  F = window.__okrFiltro || (window.__okrFiltro = { aba: "ativos", aberto: {} });
  dados = window.__okrDados || null;
  var ST = { batido: ["Batido ✓", "tom-ok"], ok: ["No ritmo", "tom-ok"], aviso: ["Atenção", "tom-aviso"], fora: ["Fora do ritmo", "tom-critico"], sem: ["Sem check-in", "tom-neutro"] };
  function chip(st) { return h("span", { class: "chip " + ST[st][1] }, ST[st][0]); }

  // ----- gráfico do KR: ideal (cinza), check-ins (roxo), projeção (verde ou vermelho), hoje
  function grafico(r) {
    var o = r.obj, kr = r.kr, W = 640, H = 190, L = 54, R = 14, T = 14, B = 26, NS = "http://www.w3.org/2000/svg";
    var vals = r.pts.map(function (p) { return p.v; }).concat([+kr.base, +kr.alvo]);
    if (r.proj != null) vals.push(r.proj);
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), pad = (mx - mn) * 0.08 || 1;
    mn -= pad; mx += pad;
    var tot = Math.max(dif(o.fim, o.inicio), 1);
    var X = function (d) { return L + (W - L - R) * lim(dif(d, o.inicio) / tot, 0, 1); }, Y = function (v) { return T + (H - T - B) * (1 - (v - mn) / (mx - mn)); };
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Check-ins, caminho até o alvo e projeção de " + kr.titulo);
    svg.setAttribute("style", "width:100%;height:auto;max-height:220px;display:block");
    var add = function (tag, at, txt) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; };
    [mn + pad, (mn + mx) / 2, mx - pad].forEach(function (v) {
      add("line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "#EDEDED" });
      add("text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end", "font-size": 11, fill: "#8A8A8A" }, num(v, null));
    });
    add("line", { x1: X(o.inicio), y1: Y(kr.base), x2: X(o.fim), y2: Y(kr.alvo), stroke: "#B3B3B3", "stroke-width": 2, "stroke-dasharray": "4 5" });
    add("text", { x: X(o.fim) - 4, y: Y(kr.alvo) + (kr.alvo >= kr.base ? -6 : 14), "text-anchor": "end", "font-size": 11, fill: "#8A8A8A" }, "alvo " + num(kr.alvo, kr));
    var hj = hoje();
    if (hj > o.inicio && hj < o.fim) {
      add("line", { x1: X(hj), x2: X(hj), y1: T, y2: H - B, stroke: "#D6D6D6", "stroke-dasharray": "2 4" });
      add("text", { x: X(hj) - 4, y: H - B - 4, "text-anchor": "end", "font-size": 10, fill: "#8A8A8A" }, "hoje");
    }
    if (r.proj != null && !r.encerrado) add("line", { x1: X(r.ult.d), y1: Y(r.ult.v), x2: X(o.fim), y2: Y(r.proj), stroke: r.pProj >= 1 ? "#17a26b" : "#FF5959", "stroke-width": 3, "stroke-dasharray": "8 6" });
    add("polyline", { points: r.pts.map(function (p) { return X(p.d) + "," + Y(p.v); }).join(" "), fill: "none", stroke: "#A543FA", "stroke-width": 3, "stroke-linejoin": "round" });
    r.pts.forEach(function (p) { if (!p.base) add("circle", { cx: X(p.d), cy: Y(p.v), r: 3.5, fill: "#A543FA" }); });
    [o.inicio, soma(o.inicio, Math.round(tot / 2)), o.fim].forEach(function (d) { add("text", { x: X(d), y: H - 8, "text-anchor": "middle", "font-size": 11, fill: "#8A8A8A" }, dm(d)); });
    return svg;
  }

  // ----- formulários (diálogos)
  function dialogo(titulo, sub, campos, rotuloOk, salvar) {
    var d = h("dialog", { style: "border:0;border-radius:16px;padding:20px;width:min(520px,94vw)" });
    var aviso = h("p", { class: "nota", style: "min-height:1em;margin:8px 0 0" });
    var ok = h("button", { class: "botao", type: "submit" }, rotuloOk);
    var form = h("form", { onsubmit: function (ev) {
      ev.preventDefault();
      ok.disabled = true; aviso.textContent = "Salvando…";
      Promise.resolve(salvar()).then(function (erro) {
        if (erro) { aviso.textContent = erro; ok.disabled = false; return; }
        d.close(); puxar();
      });
    } },
      h("h3", { style: "margin:0 0 4px" }, titulo), sub ? h("p", { class: "nota", style: "margin:0 0 12px" }, sub) : null,
      h("div", { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px" }, campos), aviso,
      h("div", { style: "display:flex;gap:8px;justify-content:flex-end;margin-top:12px" },
        h("button", { class: "botao leve", type: "button", onclick: function () { d.close(); } }, "Cancelar"), ok));
    encher(d, form);
    d.addEventListener("close", function () { d.remove(); });
    document.body.append(d);
    d.showModal();
  }
  function campo(rotulo, el, largo, dica) {
    return h("label", { style: "display:flex;flex-direction:column;gap:4px;font-weight:600" + (largo ? ";grid-column:1/-1" : "") }, rotulo, el,
      dica ? h("span", { class: "nota", style: "font-weight:400" }, dica) : null);
  }
  function erroDe(res) { return res.error ? (/row-level security|permission/i.test(res.error.message) ? "Você não tem permissão para isso." : res.error.message) : null; }

  function formObjetivo(o) {
    var t = trimestre(hoje());
    var titulo = h("input", { type: "text", maxlength: "200", required: true, value: o ? o.titulo : "", placeholder: "Ex.: Fazer o CW Cast crescer no Instagram" });
    var desc = h("textarea", { rows: 2, maxlength: "1000", placeholder: "Por que esse objetivo importa (opcional)" }, o ? o.descricao || "" : "");
    var ini = h("input", { type: "date", required: true, value: o ? o.inicio : t.inicio }), fim = h("input", { type: "date", required: true, value: o ? o.fim : t.fim });
    var dono = h("input", { type: "text", maxlength: "80", value: o ? o.dono || "" : "", placeholder: "Quem responde pelo objetivo" });
    dialogo(o ? "Editar objetivo" : "Novo objetivo", o ? null : "Depois de criar, adicione os resultados-chave (KRs) com o valor de hoje e o alvo.",
      [campo("Objetivo", titulo, true), campo("Descrição", desc, true), campo("Início", ini), campo("Fim", fim), campo("Dono", dono, true)],
      o ? "Salvar" : "Criar objetivo", function () {
        if (!titulo.value.trim()) return "Escreva o objetivo.";
        if (!ini.value || !fim.value || fim.value <= ini.value) return "O fim precisa ser depois do início.";
        var linha = { titulo: titulo.value.trim(), descricao: desc.value.trim() || null, inicio: ini.value, fim: fim.value, dono: dono.value.trim() || null, atualizado: new Date().toISOString() };
        var q = o ? db.from("okr_objetivos").update(linha).eq("id", o.id) : db.from("okr_objetivos").insert(Object.assign({ ordem: (dados.objetivos || []).length }, linha));
        return q.then(erroDe);
      });
  }
  function formKr(o, kr) {
    var titulo = h("input", { type: "text", maxlength: "200", required: true, value: kr ? kr.titulo : "", placeholder: "Ex.: Chegar a 13.000 seguidores no @cw.cast" });
    var unidade = h("input", { type: "text", maxlength: "30", value: kr ? kr.unidade || "" : "", placeholder: "seguidores, posts, %, R$" });
    var base = h("input", { type: "text", inputmode: "decimal", required: true, value: kr ? String(kr.base).replace(".", ",") : "" });
    var alvo = h("input", { type: "text", inputmode: "decimal", required: true, value: kr ? String(kr.alvo).replace(".", ",") : "" });
    var peso = h("input", { type: "text", inputmode: "decimal", value: kr ? String(kr.peso).replace(".", ",") : "1" });
    var pessoas = (CTX.pessoas || []).slice(), atual = kr && kr.dono_email ? kr.dono_email : "";   // (1.104.0) dono = pessoa do time: o check-in aparece em "Minhas atividades" dela
    if (atual && !pessoas.some(function (p) { return p.email === atual; })) pessoas.push({ email: atual, nome: kr.dono || atual });
    var dono = h("select", {}, h("option", { value: "" }, kr && kr.dono && !atual ? "— " + kr.dono + " (sem pessoa ligada) —" : "— sem dono —"),
      pessoas.map(function (p) { return h("option", { value: p.email, selected: p.email === atual }, p.nome + " · " + p.email.split("@")[0]); }));
    dialogo(kr ? "Editar resultado-chave" : "Novo resultado-chave", o.titulo,
      [campo("Resultado-chave", titulo, true), campo("Valor no início", base, false, "em " + dmA(o.inicio)), campo("Alvo", alvo, false, "até " + dmA(o.fim)),
       campo("Unidade", unidade), campo("Peso", peso, false, "conta mais no objetivo; 1 = normal"), campo("Dono", dono, true, "quem faz o check-in; vê o lembrete em Minhas atividades")],
      kr ? "Salvar" : "Adicionar KR", function () {
        var b = lerNum(base.value), a = lerNum(alvo.value), p = lerNum(peso.value || "1");
        if (!titulo.value.trim()) return "Escreva o resultado-chave.";
        if (b == null || a == null) return "Preencha o valor no início e o alvo com números.";
        if (a === b) return "O alvo precisa ser diferente do valor no início.";
        if (p == null || p <= 0) return "O peso precisa ser maior que zero.";
        var pd = pessoas.filter(function (x) { return x.email === dono.value; })[0];
        var linha = { titulo: titulo.value.trim(), unidade: unidade.value.trim() || null, base: b, alvo: a, peso: p, dono: pd ? pd.nome : (dono.value === "" && kr && kr.dono && !atual ? kr.dono : null), dono_email: pd ? pd.email : null, atualizado: new Date().toISOString() };
        var q = kr ? db.from("okr_krs").update(linha).eq("id", kr.id)
          : db.from("okr_krs").insert(Object.assign({ objetivo_id: o.id, ordem: (dados.krs || []).filter(function (k) { return k.objetivo_id === o.id; }).length }, linha));
        return q.then(erroDe);
      });
  }
  function formCheckin(r) {
    var hj = hoje(), max = hj < r.obj.fim ? hj : r.obj.fim;
    var dia = h("input", { type: "date", required: true, value: max, min: r.obj.inicio, max: max });
    var valor = h("input", { type: "text", inputmode: "decimal", required: true, placeholder: "valor total nesse dia" });
    var nota = h("input", { type: "text", maxlength: "300", placeholder: "O que aconteceu na semana (opcional)" });
    dialogo("Check-in", r.kr.titulo + " · último: " + num(r.atual, r.kr) + (r.semCheckin ? " (valor no início)" : " em " + dm(r.ult.d)) + " · alvo " + num(r.kr.alvo, r.kr),
      [campo("Dia", dia), campo("Valor" + (r.kr.unidade ? " (" + r.kr.unidade + ")" : ""), valor, false, "o total acumulado, não só o da semana"), campo("Nota", nota, true)],
      "Registrar", function () {
        var v = lerNum(valor.value);
        if (v == null) return "Escreva o valor com números.";
        if (!dia.value || dia.value < r.obj.inicio || dia.value > max) return "O dia precisa estar entre " + dmA(r.obj.inicio) + " e " + dmA(max) + ".";
        return db.from("okr_checkins").upsert({ kr_id: r.kr.id, dia: dia.value, valor: v, nota: nota.value.trim() || null, por: CTX.email, criado: new Date().toISOString() }, { onConflict: "kr_id,dia" }).then(erroDe);
      });
  }
  function apagar(tabela, id, pergunta) {
    if (!confirm(pergunta)) return;
    db.from(tabela).delete().eq("id", id).then(function (res) { var e = erroDe(res); if (e) alert("Não consegui apagar: " + e); else puxar(); });
  }
  function arquivar(o, sim) {
    db.from("okr_objetivos").update({ arquivado: sim, atualizado: new Date().toISOString() }).eq("id", o.id).then(function (res) { var e = erroDe(res); if (e) alert(e); else puxar(); });
  }

  // ----- telas
  function frase(r) {
    var kr = r.kr;
    if (r.semCheckin) return "Ainda sem check-in. A previsão aparece depois do primeiro valor registrado.";
    if (r.batido) return "Alvo batido em " + dm(r.bate) + ".";
    if (r.ritmo == null) return "Precisa de check-ins em dias diferentes para medir o ritmo.";
    var ritmo = "No ritmo de " + sinal(r.ritmo, kr) + " por semana (de " + dm(r.de.d) + " a " + dm(r.ult.d) + ")";
    if (r.encerrado) return "Período encerrado em " + pct(r.pAtual) + " do alvo.";
    if (r.pProj >= 1) return ritmo + ", bate o alvo em " + dm(r.bate) + " e chega a " + num(r.proj, kr) + " em " + dm(r.obj.fim) + ".";
    return ritmo + ", chega a " + num(r.proj, kr) + " em " + dm(r.obj.fim) + " (" + pct(r.pProj) + " do alvo). Para bater, precisa de " + sinal(r.precisa, kr) + " por semana.";
  }
  function cartaoKr(r) {
    var kr = r.kr, aberto = !!F.aberto[kr.id], larg = lim(r.pAtual, 0, 1) * 100;
    var corpo = h("div", { style: "display:grid;gap:10px;margin-top:10px" });
    var box = h("div", { style: "border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:var(--surface)" },
      h("div", { style: "display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap" },
        h("div", { style: "flex:1 1 260px" }, h("strong", {}, kr.titulo),
          h("div", { class: "nota" }, [kr.dono ? "Dono: " + kr.dono : null, (+kr.peso !== 1 ? "peso " + nf.format(kr.peso) : null), "de " + num(kr.base, kr) + " para " + num(kr.alvo, kr)].filter(Boolean).join(" · "))),
        chip(r.status), r.atrasado ? h("span", { class: "chip tom-aviso", title: "Sem check-in há mais de 7 dias" }, "check-in atrasado") : null),
      h("div", { style: "display:flex;gap:10px;align-items:center;margin-top:8px" },
        h("div", { role: "img", "aria-label": "Andou " + pct(r.pAtual) + " do caminho; o esperado até hoje é " + pct(r.pEsperado), style: "position:relative;flex:1;height:10px;border-radius:6px;background:var(--surface-3,#EFEFEF)" },
          h("i", { style: "position:absolute;left:0;top:0;bottom:0;width:" + larg + "%;border-radius:6px;background:#A543FA" }),
          h("u", { title: "Esperado até hoje", style: "position:absolute;top:-3px;bottom:-3px;width:2px;background:#555;left:" + (r.pEsperado * 100) + "%" })),
        h("b", { style: "min-width:44px;text-align:right" }, pct(r.pAtual))),
      h("div", { class: "numeros", style: "margin-top:10px;grid-template-columns:repeat(auto-fit,minmax(130px,1fr))" },
        mini("Agora", num(r.atual, kr), r.semCheckin ? "valor no início" : "check-in de " + dm(r.ult.d)),
        mini("Esperado hoje", num(r.esperado, kr), "no caminho reto até o alvo"),
        mini("Ritmo por semana", r.ritmo == null ? "—" : sinal(r.ritmo, kr), "precisava " + sinal(r.precisaOrig, kr)),
        mini("Previsão em " + dm(r.obj.fim), r.proj == null ? "—" : num(r.proj, kr), r.pProj == null ? "sem ritmo ainda" : pct(r.pProj) + " do alvo"),
        mini(r.batido ? "Bateu em" : "Bate o alvo em", r.bate && (r.batido || r.bate <= r.obj.fim) ? dmA(r.bate) : "—", r.batido ? "" : r.bate && r.bate <= r.obj.fim ? "no ritmo atual" : r.precisa != null ? "precisa " + sinal(r.precisa, kr) + "/semana" : "")),
      h("p", { class: "nota", style: "margin:8px 0 0" }, frase(r)),
      h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:8px" },
        CTX.podeCheckin && !r.encerrado ? h("button", { class: "botao peq", type: "button", onclick: function () { formCheckin(r); } }, "Check-in") : null,
        h("button", { class: "botao peq leve", type: "button", "aria-expanded": String(aberto), onclick: function () { F.aberto[kr.id] = !aberto; desenhar(); } }, aberto ? "Esconder detalhes" : "Semana a semana"),
        CTX.podeEditar ? h("button", { class: "botao peq leve", type: "button", onclick: function () { formKr(r.obj, kr); } }, "Editar KR") : null,
        CTX.podeEditar ? h("button", { class: "botao peq perigo", type: "button", onclick: function () { apagar("okr_krs", kr.id, "Apagar o KR \"" + kr.titulo + "\" e todos os check-ins dele?"); } }, "Apagar") : null),
      aberto ? corpo : null);
    if (aberto) encher(corpo, grafico(r), legenda(), tabelaSemanas(r), historico(r));
    return box;
  }
  function mini(rot, val, sub) { return h("div", { class: "numero", style: "padding:10px 12px" }, h("small", { style: "margin:0 0 2px" }, rot), h("b", { style: "font-size:20px" }, val), sub ? h("small", {}, sub) : null); }
  function legenda() {
    var item = function (cor, tr, txt) { return h("span", { style: "display:inline-flex;align-items:center;gap:6px;margin-right:14px" }, h("i", { style: "display:inline-block;width:18px;height:0;border-top:3px " + tr + " " + cor }), txt); };
    return h("p", { class: "nota", style: "margin:0" }, item("#A543FA", "solid", "check-ins"), item("#B3B3B3", "dashed", "caminho reto até o alvo"), item("#17a26b", "dashed", "previsão (verde bate, vermelho não)"));
  }
  function tabelaSemanas(r) {
    var kr = r.kr, linhas = r.semanas.slice().reverse();
    if (!linhas.length) return h("p", { class: "nota" }, "O período ainda não começou.");
    return h("div", { class: "tabela" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Semana"), h("th", { class: "n" }, "Valor"), h("th", { class: "n" }, "Andou desde o check-in anterior"), h("th", { class: "n" }, "Por semana"), h("th", { class: "n" }, "Precisava por semana"))),
      h("tbody", {}, linhas.map(function (s) {
        var tom = s.porSemana == null ? "" : s.porSemana * Math.sign(r.precisaOrig) >= Math.abs(r.precisaOrig) ? "color:var(--ok-tx)" : "color:var(--critico-tx)";
        return h("tr", {}, h("td", {}, dm(s.s) + " a " + dm(s.f) + (s.corrente ? " (esta semana)" : "")),
          h("td", { class: "n" }, s.v == null ? "—" : num(s.v, kr)),
          h("td", { class: "n" }, s.ganho == null ? "sem check-in" : sinal(s.ganho, kr) + (s.semanas > 1 ? " em " + s.semanas + " semanas" : "")),
          h("td", { class: "n", style: tom }, s.porSemana == null ? "—" : sinal(s.porSemana, kr)),
          h("td", { class: "n" }, sinal(r.precisaOrig, kr)));
      }))));
  }
  function historico(r) {
    if (!r.cks.length) return null;
    var kr = r.kr;
    return h("details", {}, h("summary", { style: "cursor:pointer;font-weight:600" }, "Check-ins (" + r.cks.length + ")"),
      h("ul", { style: "margin:8px 0 0;padding-left:18px;display:grid;gap:4px" }, r.cks.slice().reverse().map(function (c) {
        var meu = c.por && c.por === CTX.email;
        return h("li", {}, h("b", {}, dmA(c.dia)), " · " + num(+c.valor, kr), c.nota ? " · " + c.nota : null,
          h("span", { class: "nota" }, c.por ? " · " + String(c.por).split("@")[0] : ""),
          CTX.podeEditar || (CTX.podeCheckin && meu) ? [" ", h("button", { class: "botao peq leve", type: "button", onclick: function () { apagar("okr_checkins", c.id, "Apagar o check-in de " + dmA(c.dia) + " (" + num(+c.valor, kr) + ")?"); } }, "Apagar")] : null);
      })));
  }
  function cartaoObj(q) {
    var o = q.o, enc = hoje() > o.fim;
    return h("section", { style: "border:1px solid var(--line);border-radius:18px;padding:16px;background:var(--surface-2,#FAFAFA);display:grid;gap:10px" },
      h("div", { style: "display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap" },
        h("div", { style: "flex:1 1 300px" },
          h("p", { class: "kicker", style: "margin:0" }, "Objetivo · " + dmA(o.inicio) + " a " + dmA(o.fim) + (o.dono ? " · " + o.dono : "") + (o.arquivado ? " · arquivado" : "")),
          h("h2", { style: "margin:2px 0 0;font-size:20px" }, o.titulo),
          o.descricao ? h("p", { class: "nota", style: "margin:4px 0 0" }, o.descricao) : null),
        chip(q.status)),
      q.rs.length ? h("div", { class: "numeros" },
        h("div", { class: "numero" }, h("b", {}, pct(q.pAtual)), h("small", {}, "andou do caminho (média dos KRs pelo peso)"), h("small", {}, "esperado até hoje: " + pct(q.pEsperado))),
        h("div", { class: "numero" }, h("b", {}, pct(q.pProj)), h("small", {}, enc ? "fechou o período" : "previsão em " + dm(o.fim) + ", no ritmo de cada KR")),
        h("div", { class: "numero" }, h("b", {}, String(q.rs.filter(function (r) { return r.status === "ok" || r.status === "batido"; }).length) + " de " + q.rs.length), h("small", {}, "KRs no ritmo ou batidos")),
        q.rs.some(function (r) { return r.atrasado; }) ? h("div", { class: "numero" }, h("b", {}, String(q.rs.filter(function (r) { return r.atrasado; }).length)), h("small", {}, "KRs com check-in atrasado (mais de 7 dias)")) : null)
        : h("p", { class: "nota", style: "margin:0" }, CTX.podeEditar ? "Sem resultados-chave ainda. Adicione o primeiro KR." : "Sem resultados-chave ainda."),
      q.rs.map(cartaoKr),
      CTX.podeEditar ? h("div", { style: "display:flex;gap:8px;flex-wrap:wrap" },
        h("button", { class: "botao peq", type: "button", onclick: function () { formKr(o); } }, "+ Resultado-chave"),
        h("button", { class: "botao peq leve", type: "button", onclick: function () { formObjetivo(o); } }, "Editar objetivo"),
        h("button", { class: "botao peq leve", type: "button", onclick: function () { arquivar(o, !o.arquivado); } }, o.arquivado ? "Desarquivar" : "Arquivar"),
        h("button", { class: "botao peq perigo", type: "button", onclick: function () { apagar("okr_objetivos", o.id, "Apagar o objetivo \"" + o.titulo + "\" com todos os KRs e check-ins? Não dá para desfazer. Para só tirar da tela, use Arquivar."); } }, "Apagar")) : null);
  }
  function desenhar() {
    if (!dados) return;
    if (dados.erro) { encher(ROOT, h("div", { class: "aviso erro" }, /okr_|does not exist|schema cache/i.test(dados.erro) ? "As tabelas de OKRs ainda não existem no banco. Falta aplicar o SQL da versão 1.101.0." : "Não consegui ler os OKRs: " + dados.erro)); return; }
    var hj = hoje(), todos = (dados.objetivos || []).slice().sort(function (a, b) { return a.ordem - b.ordem || a.id - b.id; });
    var ativos = todos.filter(function (o) { return !o.arquivado && o.fim >= hj; }), outros = todos.filter(function (o) { return o.arquivado || o.fim < hj; });
    var lista = (F.aba === "ativos" ? ativos : outros).map(contaObj);
    var krsAt = ativos.map(contaObj).reduce(function (s, q) { return s.concat(q.rs); }, []);
    var conta = function (f) { return krsAt.filter(f).length; };
    encher(ROOT,
      h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px" },
        h("div", { class: "segmentos", role: "tablist" },
          h("button", { role: "tab", "aria-selected": String(F.aba === "ativos"), onclick: function () { F.aba = "ativos"; desenhar(); } }, "Em andamento", h("em", {}, ativos.length)),
          h("button", { role: "tab", "aria-selected": String(F.aba === "encerrados"), onclick: function () { F.aba = "encerrados"; desenhar(); } }, "Encerrados e arquivados", h("em", {}, outros.length))),
        h("span", { style: "flex:1" }),
        CTX.podeEditar ? h("button", { class: "botao", type: "button", onclick: function () { formObjetivo(null); } }, "+ Novo objetivo") : null),
      F.aba === "ativos" && krsAt.length ? h("div", { class: "numeros", style: "margin-bottom:16px" },
        h("div", { class: "numero" }, h("b", {}, String(conta(function (r) { return r.status === "ok" || r.status === "batido"; }))), h("small", {}, "KRs no ritmo ou batidos")),
        h("div", { class: "numero" }, h("b", {}, String(conta(function (r) { return r.status === "aviso"; }))), h("small", {}, "KRs em atenção (previsão entre 85% e 99%)")),
        h("div", { class: "numero" }, h("b", {}, String(conta(function (r) { return r.status === "fora"; }))), h("small", {}, "KRs fora do ritmo (previsão abaixo de 85%)")),
        h("div", { class: "numero" }, h("b", {}, String(conta(function (r) { return r.atrasado; }))), h("small", {}, "KRs sem check-in há mais de 7 dias"))) : null,
      lista.length ? h("div", { style: "display:grid;gap:16px" }, lista.map(cartaoObj))
        : h("p", { class: "nota" }, F.aba === "ativos" ? (CTX.podeEditar ? "Nenhum objetivo em andamento. Crie o primeiro em \"+ Novo objetivo\"." : "Nenhum objetivo em andamento ainda. A gestão cadastra os OKRs aqui.") : "Nada encerrado ou arquivado ainda."),
      h("p", { class: "nota", style: "margin-top:16px" }, "Como a previsão é feita: o ritmo é quanto o KR andou por semana nos últimos " + JANELA + " dias de check-in (ou desde o início do período, se faz menos tempo). " +
        "Esse ritmo é projetado até o fim do período. No ritmo: a previsão bate o alvo. Atenção: chega entre 85% e 99%. Fora do ritmo: abaixo de 85%. " +
        "O objetivo é a média dos KRs pelo peso, contando no máximo 100% por KR."));
  }
  function puxar() {
    return Promise.all([
      db.from("okr_objetivos").select("*").limit(500),
      db.from("okr_krs").select("*").limit(3000),
      db.from("okr_checkins").select("id,kr_id,dia,valor,nota,por").order("dia").limit(20000)
    ]).then(function (r) {
      var e = r[0].error || r[1].error || r[2].error;
      dados = window.__okrDados = e ? { erro: e.message } : { objetivos: r[0].data || [], krs: r[1].data || [], checkins: r[2].data || [] };
      window.__okrMudou = Date.now();   // (1.104.0) o Início lê os OKRs de novo
      desenhar();
    });
  }
  if (!dados) encher(ROOT, h("p", { class: "nota" }, "Carregando os OKRs…"));
  else desenhar();
  return puxar();
  };
})();
