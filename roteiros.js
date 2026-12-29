/* Portal CW Studios: Roteiros. Lista os cards de copy do SCC que a jira-sync copia para a tabela roteiros, mais os cadastrados na mão (MAN-n).
   Disponível: aprovado e ainda não gravado. Em atraso: aprovado há mais de ATRASO_DIAS sem gravar. Gravado: marcado aqui. Excluído: tirado da lista (dá para restaurar).
   Chamado pela Central com CTX = { db, h, encher, papel, leitura, agendar, agendaDe, verGravacao } (os três últimos: Agenda, central 1.97.0).
   leitura (central 1.100.0): agente ou pessoa que só vê; some tudo o que muda a lista. */
window.iniciarRoteiros = function (CTX) {
  "use strict";
  var h = CTX.h, encher = CTX.encher, db = CTX.db;
  var ATRASO_DIAS = 14;
  var ROOT = document.getElementById("rot-root");
  var SO_VE = !!CTX.leitura;
  var ABAS = [["disponivel", "Disponíveis"], ["atraso", "Em atraso"], ["gravado", "Gravados"], ["revisao", "Em revisão no Jira"], ["excluido", "Excluídos"], ["adicionar", "+ Adicionar"]]
    .filter(function (a) { return !SO_VE || a[0] !== "adicionar"; });
  var F = window.__rotFiltro || (window.__rotFiltro = { aba: "disponivel", produto: "", canal: "", formato: "", busca: "" });
  if (!ABAS.some(function (a) { return a[0] === F.aba; })) F.aba = "disponivel";
  var dados = window.__rotDados || null;

  function data(iso) { return iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—"; }
  function hoje() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function dias(iso) { return iso ? Math.floor((Date.now() - new Date(iso)) / 86400000) : 0; }
  function abaDe(r) {
    if (r.excluido_em) return "excluido";
    if (r.gravado_em) return "gravado";
    if (r.estado !== "aprovado") return "revisao";
    return dias(r.aprovado_em) > ATRASO_DIAS ? "atraso" : "disponivel";
  }
  function manual(r) { return r.projeto === "MANUAL"; }
  function gravacao(r) { return CTX.agendaDe ? CTX.agendaDe(r.chave) : null; }   // gravação marcada na Agenda para este roteiro
  function quandoGrav(g) {
    var d = new Date(g.inicio), dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
    return g.dia_todo ? dia : dia + " " + d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  }
  function quem(email) { return email ? String(email).split("@")[0] : ""; }
  function opcoes(campo) {
    var vistos = {};
    (dados.lista || []).forEach(function (r) { if (r[campo]) vistos[r[campo]] = 1; });
    return Object.keys(vistos).sort();
  }
  function filtrados() {
    var b = F.busca.trim().toLowerCase();
    return (dados.lista || []).filter(function (r) {
      return abaDe(r) === F.aba && (!F.produto || r.produto === F.produto) && (!F.canal || r.canal === F.canal) &&
        (!F.formato || r.formato === F.formato) &&
        (!b || (r.titulo + " " + r.chave + " " + (r.responsavel_nome || "")).toLowerCase().indexOf(b) >= 0);
    }).sort(function (a, b2) {   // atraso e disponível: o mais antigo primeiro; gravado: o mais recente primeiro
      if (F.aba === "gravado") return String(b2.gravado_em).localeCompare(String(a.gravado_em));
      if (F.aba === "excluido") return String(b2.excluido_em).localeCompare(String(a.excluido_em));
      return String(a.aprovado_em || a.atualizado_jira).localeCompare(String(b2.aprovado_em || b2.atualizado_jira));
    });
  }
  function seletor(campo, rotulo, corpo) {
    var s = h("select", { "aria-label": rotulo, style: "width:auto;flex:0 0 auto", onchange: function () { F[campo] = s.value; tabela(corpo); } },
      h("option", { value: "" }, rotulo + ": todos"), opcoes(campo).map(function (v) { return h("option", { value: v }, v); }));
    s.value = F[campo];
    return s;
  }

  // ver o roteiro sem sair da Central: o Google mostra a prévia do documento para quem tem acesso a ele
  function ver(r) {
    var d = h("dialog", { style: "width:min(980px,96vw);height:90vh;padding:0;border:0;border-radius:16px;overflow:hidden" });
    var fechar = function () { d.close(); };
    encher(d,
      h("div", { style: "display:flex;gap:8px;align-items:center;padding:12px 16px;border-bottom:1px solid #E6E6E6" },
        h("strong", { style: "flex:1" }, r.titulo),
        r.gravado_em || r.excluido_em || !CTX.agendar || gravacao(r) ? null : h("button", { class: "botao peq amarelo", type: "button", onclick: function () { fechar(); CTX.agendar(r, desenhar); } }, "Agendar gravação"),
        r.gravado_em || r.excluido_em || SO_VE ? null : h("button", { class: "botao peq", type: "button", onclick: function () { fechar(); marcar(r); } }, "Marcar gravado"),
        h("a", { class: "botao peq leve", href: r.link, target: "_blank", rel: "noopener" }, "Abrir no Docs"),
        SO_VE ? null : r.excluido_em ? h("button", { class: "botao peq leve", type: "button", onclick: function () { fechar(); restaurar(r); } }, "Restaurar")
          : h("button", { class: "botao peq perigo", type: "button", onclick: function () { excluir(r, fechar); } }, "Excluir"),
        h("button", { class: "botao peq leve", type: "button", onclick: fechar }, "Fechar")),
      h("iframe", { src: "https://docs.google.com/document/d/" + encodeURIComponent(r.doc_id) + "/preview", title: "Roteiro " + r.titulo,
        style: "width:100%;height:calc(90vh - 90px);border:0;background:#fff" }),
      h("p", { class: "nota", style: "margin:4px 16px" }, "Não apareceu? Você precisa ter acesso ao documento no Google: use \"Abrir no Docs\"."));
    d.addEventListener("close", function () { d.remove(); });
    document.body.append(d);
    d.showModal();
  }

  function marcar(r) {
    var d = h("dialog", { style: "border:0;border-radius:16px;padding:20px;width:min(420px,92vw)" });
    var campo = h("input", { type: "date", value: hoje(), max: hoje(), style: "width:100%" });
    var aviso = h("p", { class: "nota", style: "min-height:1em;margin:8px 0 0" });
    var ok = h("button", { class: "botao", type: "button", onclick: function () {
      if (!campo.value) { aviso.textContent = "Escolha a data da gravação."; return; }
      ok.disabled = true;
      salvar(r, campo.value).then(function (erro) { if (erro) { aviso.textContent = erro; ok.disabled = false; } else d.close(); });
    } }, "Marcar como gravado");
    encher(d, h("h3", { style: "margin:0 0 4px" }, "Quando foi gravado?"), h("p", { class: "nota", style: "margin:0 0 12px" }, r.titulo), campo, aviso,
      h("div", { style: "display:flex;gap:8px;justify-content:flex-end;margin-top:12px" },
        h("button", { class: "botao leve", type: "button", onclick: function () { d.close(); } }, "Cancelar"), ok));
    d.addEventListener("close", function () { d.remove(); });
    document.body.append(d);
    d.showModal();
  }
  function salvar(r, quando) {
    return db.rpc("cw_roteiro_gravado", { p_chave: r.chave, p_data: quando }).then(function (res) {
      if (res.error) return res.error.message;
      return puxar().then(function () { return null; });
    });
  }
  function desfazer(r) {
    if (!confirm("Desmarcar a gravação de \"" + r.titulo + "\"? Ele volta para disponível ou em atraso.")) return;
    salvar(r, null).then(function (erro) { if (erro) alert("Não consegui desmarcar: " + erro); });
  }

  // excluir tira da lista (Jira ou manual); fica em "Excluídos" para restaurar. O card no Jira e o documento no Google não mudam.
  function excluir(r, fechar) {
    if (!confirm("Excluir \"" + r.titulo + "\" da lista de roteiros?\n\nEle sai das abas e fica em Excluídos, de onde dá para restaurar. O card no Jira e o documento no Google não mudam.")) return;
    db.rpc("cw_roteiro_excluir", { p_chave: r.chave, p_excluir: true }).then(function (res) {
      if (res.error) { alert("Não consegui excluir: " + res.error.message); return; }
      if (fechar) fechar();
      puxar();
    });
  }
  function restaurar(r) {
    db.rpc("cw_roteiro_excluir", { p_chave: r.chave, p_excluir: false }).then(function (res) {
      if (res.error) { alert("Não consegui restaurar: " + res.error.message); return; }
      puxar();
    });
  }

  // cadastro na mão: roteiro que não está num card de copy do SCC. Entra como pronto na data escolhida.
  function formulario() {
    var lista = function (campo, id) { return h("datalist", { id: id }, opcoes(campo).map(function (v) { return h("option", { value: v }); })); };
    var campo = function (rotulo, el) { return h("label", { style: "display:flex;flex-direction:column;gap:4px;font-weight:600" }, rotulo, el); };
    var titulo = h("input", { type: "text", maxlength: "300", placeholder: "Ex.: Vídeo CW Chefs 11", required: true });
    var link = h("input", { type: "url", placeholder: "https://docs.google.com/document/d/…", required: true });
    var produto = h("input", { type: "text", list: "rot-l-produto" }), canal = h("input", { type: "text", list: "rot-l-canal" });
    var formato = h("input", { type: "text", list: "rot-l-formato" }), resp = h("input", { type: "text", placeholder: "Quem escreveu" });
    var pronto = h("input", { type: "date", value: hoje(), max: hoje() });
    var aviso = h("p", { class: "nota", style: "min-height:1em;margin:0" });
    var ok = h("button", { class: "botao", type: "submit" }, "Adicionar roteiro");
    var form = h("form", { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;max-width:760px", onsubmit: function (ev) {
      ev.preventDefault();
      if (!titulo.value.trim()) { aviso.textContent = "Escreva o título do roteiro."; return; }
      if (!/docs\.google\.com\/document\/d\/[\w-]+/.test(link.value)) { aviso.textContent = "O link precisa ser de um documento do Google Docs."; return; }
      if (!pronto.value) { aviso.textContent = "Escolha a data em que ficou pronto."; return; }
      ok.disabled = true; aviso.textContent = "Salvando…";
      db.rpc("cw_roteiro_manual", { p_titulo: titulo.value, p_link: link.value.trim(), p_produto: produto.value, p_canal: canal.value,
        p_formato: formato.value, p_responsavel: resp.value, p_aprovado: pronto.value }).then(function (res) {
        if (res.error) { aviso.textContent = res.error.message; ok.disabled = false; return; }
        F.aba = dias(pronto.value + "T12:00:00") > ATRASO_DIAS ? "atraso" : "disponivel";
        puxar();
      });
    } },
      h("div", { style: "grid-column:1/-1" }, campo("Título", titulo)),
      h("div", { style: "grid-column:1/-1" }, campo("Link do Google Docs", link)),
      campo("Produto", produto), campo("Canal", canal), campo("Formato", formato), campo("Responsável", resp),
      campo("Ficou pronto em", pronto),
      h("div", { style: "grid-column:1/-1;display:flex;gap:12px;align-items:center" }, ok, aviso),
      lista("produto", "rot-l-produto"), lista("canal", "rot-l-canal"), lista("formato", "rot-l-formato"));
    return h("div", {}, h("p", { class: "nota", style: "margin:0 0 12px" },
      "Para roteiro que não está num card de copy do SCC. Ele entra em Disponíveis (ou Em atraso, se ficou pronto há mais de " + ATRASO_DIAS + " dias)."), form);
  }

  function desenhar() {
    if (!dados) return;
    if (dados.erro) { encher(ROOT, h("div", { class: "aviso erro" }, "Não consegui ler os roteiros: " + dados.erro)); return; }
    var conta = {};
    (dados.lista || []).forEach(function (r) { var a = abaDe(r); conta[a] = (conta[a] || 0) + 1; });
    var corpo = h("div", {});
    var busca = h("input", { type: "search", placeholder: "Buscar por título, card ou responsável", value: F.busca, style: "flex:1 1 260px;width:auto" });
    busca.addEventListener("input", function () { F.busca = busca.value; tabela(corpo); });   // só a lista muda: a busca não perde o foco
    var s = dados.sync || {};
    var abas = h("div", { class: "segmentos", role: "tablist", style: "margin-bottom:12px" }, ABAS.map(function (a) {
      return h("button", { role: "tab", "aria-selected": String(F.aba === a[0]), onclick: function () { F.aba = a[0]; desenhar(); } }, a[1],
        a[0] === "adicionar" ? null : h("em", {}, conta[a[0]] || 0));
    }).filter(function (b, i) { return ABAS[i][0] !== "excluido" || conta.excluido || F.aba === "excluido"; }));   // Excluídos só aparece quando tem algum
    if (F.aba === "adicionar") { encher(ROOT, abas, formulario()); return; }
    encher(ROOT,
      abas,
      h("div", { class: "acoes", style: "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;align-items:center" },
        busca, seletor("produto", "Produto", corpo), seletor("canal", "Canal", corpo), seletor("formato", "Formato", corpo)),
      F.aba === "excluido" ? h("p", { class: "nota", style: "margin:0 0 12px" }, "Roteiros tirados da lista. Restaurar devolve o roteiro para a aba em que estava.") : null,
      F.aba === "atraso" ? h("p", { class: "nota", style: "margin:0 0 12px" }, "Aprovados há mais de " + ATRASO_DIAS + " dias e ainda não gravados." + (SO_VE ? "" : " Gravou? Marque aqui.")) : null,
      corpo,
      h("p", { class: "nota", style: "margin-top:12px" }, s.roteiros_ultima ? (s.roteiros_ok ? "Sincronizado com o Jira " + new Date(s.roteiros_ultima).toLocaleString("pt-BR") +
        " · " + (s.roteiros_total || 0) + " roteiros" : "A última sincronização com o Jira falhou: " + (s.roteiros_erro || "sem detalhe")) : "Ainda sem sincronização dos roteiros."));
    tabela(corpo);
  }
  function colunaData(r) {
    if (F.aba === "excluido") return h("td", {}, data(r.excluido_em), r.excluido_por ? h("div", { class: "nota" }, "por " + quem(r.excluido_por)) : null);
    if (F.aba === "gravado") return h("td", {}, data(r.gravado_em), r.gravado_por ? h("div", { class: "nota" }, "por " + quem(r.gravado_por)) : null);
    if (F.aba === "revisao") return h("td", {}, r.status || "—", r.revisao ? h("div", { class: "nota" }, r.revisao) : null);
    var n = dias(r.aprovado_em);
    return h("td", {}, data(r.aprovado_em), h("div", { class: "nota", style: F.aba === "atraso" ? "color:#8F1D1D;font-weight:600" : "" }, n === 0 ? "hoje" : "há " + n + (n === 1 ? " dia" : " dias")));
  }
  function tabela(corpo) {
    var lista = filtrados();
    var titulo = { gravado: "Gravado em", revisao: "Status no Jira", excluido: "Excluído em" }[F.aba] || "Aprovado em";
    encher(corpo, lista.length ? h("div", { class: "tabela" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", {}, "Roteiro"), h("th", {}, "Produto · canal"), h("th", {}, "Formato"), h("th", {}, "Responsável"), h("th", {}, titulo), h("th", {}, ""))),
      h("tbody", {}, lista.map(function (r) {
        return h("tr", {},
          h("td", {}, h("strong", {}, r.titulo), h("div", { class: "nota" }, manual(r) ? "cadastro manual" + (r.adicionado_por ? " de " + quem(r.adicionado_por) : "") : r.chave + (r.sprint ? " · " + r.sprint : ""))),
          h("td", {}, [r.produto, r.canal].filter(Boolean).join(" · ") || "—"),
          h("td", {}, r.formato || "—"),
          h("td", {}, r.responsavel_nome || "—"),
          colunaData(r),
          h("td", { style: "white-space:nowrap;text-align:right" },
            (F.aba === "disponivel" || F.aba === "atraso") && gravacao(r) ? [h("button", { class: "botao peq leve", type: "button", title: "Abrir na Agenda", onclick: function () { CTX.verGravacao(gravacao(r)); } },
              "Gravação " + quandoGrav(gravacao(r))), " "]
              : (F.aba === "disponivel" || F.aba === "atraso") && CTX.agendar ? [h("button", { class: "botao peq amarelo", type: "button", onclick: function () { CTX.agendar(r, desenhar); } }, "Agendar gravação"), " "] : null,
            h("button", { class: "botao peq leve", type: "button", onclick: function () { ver(r); } }, "Ver roteiro"), " ",
            F.aba === "revisao" ? h("a", { class: "botao peq leve", href: "https://cardapio-web.atlassian.net/browse/" + r.chave, target: "_blank", rel: "noopener" }, "Card")
              : SO_VE ? null
              : F.aba === "excluido" ? h("button", { class: "botao peq", type: "button", onclick: function () { restaurar(r); } }, "Restaurar")
              : F.aba === "gravado" ? h("button", { class: "botao peq leve", type: "button", onclick: function () { desfazer(r); } }, "Desmarcar")
              : h("button", { class: "botao peq", type: "button", onclick: function () { marcar(r); } }, "Marcar gravado"),
            F.aba === "excluido" || SO_VE ? null : [" ", h("button", { class: "botao peq perigo", type: "button", title: "Tirar da lista (dá para restaurar)", onclick: function () { excluir(r); } }, "Excluir")]));
      })))) : h("p", { class: "nota" }, (dados.lista || []).length ? "Nenhum roteiro aqui com esses filtros." :
        "Nenhum roteiro ainda. Eles aparecem aqui depois da próxima sincronização com o Jira (a cada 5 minutos)."));
  }
  function puxar() {
    return Promise.all([
      db.from("roteiros").select("chave,projeto,titulo,canal,produto,formato,estado,status,revisao,link,doc_id,responsavel_nome,sprint,aprovado_em,atualizado_jira,gravado_em,gravado_por,adicionado_por,excluido_em,excluido_por")
        .eq("no_jira", true).order("aprovado_em", { ascending: false, nullsFirst: false }).limit(2000),
      db.from("jira_sync").select("roteiros_ultima,roteiros_ok,roteiros_erro,roteiros_total").eq("id", 1).maybeSingle()
    ]).then(function (r) {
      dados = window.__rotDados = r[0].error ? { erro: r[0].error.message } : { lista: r[0].data || [], sync: r[1].data || {} };
      desenhar();
    });
  }
  if (!dados) encher(ROOT, h("p", { class: "nota" }, "Carregando os roteiros…"));
  else desenhar();
  return puxar();
};
