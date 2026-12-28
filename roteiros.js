/* Portal CW Studios: Roteiros. Lista os roteiros do Jira (SCC e CONT) que a jira-sync copia para a tabela roteiros.
   Chamado pela Central com CTX = { db, h, encher, papel }. */
window.iniciarRoteiros = function (CTX) {
  "use strict";
  var h = CTX.h, encher = CTX.encher, db = CTX.db;
  var ROOT = document.getElementById("rot-root");
  var EST = { aprovado: "Aprovado", em_revisao: "Em revisão", reprovado: "Reprovado" };
  var F = window.__rotFiltro || (window.__rotFiltro = { estado: "aprovado", produto: "", canal: "", formato: "", busca: "" });
  var dados = window.__rotDados || null;

  function data(iso) { return iso ? new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : "—"; }
  function opcoes(campo) {
    var vistos = {};
    (dados.lista || []).forEach(function (r) { if (r[campo]) vistos[r[campo]] = (vistos[r[campo]] || 0) + 1; });
    return Object.keys(vistos).sort();
  }
  function filtrados() {
    var b = F.busca.trim().toLowerCase();
    return (dados.lista || []).filter(function (r) {
      return (!F.estado || r.estado === F.estado) && (!F.produto || r.produto === F.produto) && (!F.canal || r.canal === F.canal) &&
        (!F.formato || r.formato === F.formato) &&
        (!b || (r.titulo + " " + r.chave + " " + (r.responsavel_nome || "")).toLowerCase().indexOf(b) >= 0);
    });
  }
  function seletor(campo, rotulo) {
    var s = h("select", { "aria-label": rotulo, style: "width:auto;flex:0 0 auto", onchange: function () { F[campo] = s.value; desenhar(); } },
      h("option", { value: "" }, rotulo + ": todos"), opcoes(campo).map(function (v) { return h("option", { value: v }, v); }));
    s.value = F[campo];
    return s;
  }
  function desenhar() {
    if (!dados) return;
    if (dados.erro) { encher(ROOT, h("div", { class: "aviso erro" }, "Não consegui ler os roteiros: " + dados.erro)); return; }
    var conta = { aprovado: 0, em_revisao: 0, reprovado: 0 };
    (dados.lista || []).forEach(function (r) { conta[r.estado] = (conta[r.estado] || 0) + 1; });
    var busca = h("input", { type: "search", placeholder: "Buscar por título, card ou responsável", value: F.busca, style: "flex:1 1 260px;width:auto" });
    var corpo = h("div", {});
    busca.addEventListener("input", function () { F.busca = busca.value; tabela(corpo); });   // só a lista muda: a busca não perde o foco
    var s = dados.sync || {};
    encher(ROOT,
      h("div", { class: "segmentos", role: "tablist", style: "margin-bottom:12px" }, Object.keys(EST).map(function (k) {
        return h("button", { role: "tab", "aria-selected": String(F.estado === k), onclick: function () { F.estado = k; desenhar(); } }, EST[k], h("em", {}, conta[k] || 0));
      })),
      h("div", { class: "acoes", style: "display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;align-items:center" }, busca, seletor("produto", "Produto"), seletor("canal", "Canal"), seletor("formato", "Formato")),
      corpo,
      h("p", { class: "nota", style: "margin-top:12px" }, s.roteiros_ultima ? (s.roteiros_ok ? "Sincronizado com o Jira " + new Date(s.roteiros_ultima).toLocaleString("pt-BR") +
        " · " + (s.roteiros_total || 0) + " roteiros" : "A última sincronização com o Jira falhou: " + (s.roteiros_erro || "sem detalhe")) : "Ainda sem sincronização dos roteiros."));
    tabela(corpo);
  }
  function tabela(corpo) {
    var lista = filtrados();
    encher(corpo, lista.length ? h("div", { class: "tabela" }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Roteiro"), h("th", {}, "Produto · canal"), h("th", {}, "Formato"), h("th", {}, "Responsável"),
          h("th", {}, F.estado === "aprovado" ? "Aprovado em" : "Status no Jira"), h("th", {}, ""))),
        h("tbody", {}, lista.map(function (r) {
          return h("tr", {},
            h("td", {}, h("strong", {}, r.titulo), h("div", { class: "nota" }, r.chave + (r.sprint ? " · " + r.sprint : "") + (r.revisao ? " · " + r.revisao : ""))),
            h("td", {}, [r.produto, r.canal].filter(Boolean).join(" · ") || "—"),
            h("td", {}, r.formato || "—"),
            h("td", {}, r.responsavel_nome || "—"),
            h("td", {}, F.estado === "aprovado" ? data(r.aprovado_em) : (r.status || "—")),
            h("td", { style: "white-space:nowrap" },
              h("a", { class: "botao peq", href: r.link, target: "_blank", rel: "noopener" }, "Abrir roteiro"), " ",
              h("a", { class: "botao peq leve", href: "https://cardapio-web.atlassian.net/browse/" + r.chave, target: "_blank", rel: "noopener" }, "Card")));
        })))) : h("p", { class: "nota" }, (dados.lista || []).length ? "Nenhum roteiro com esses filtros." :
          "Nenhum roteiro ainda. Eles aparecem aqui depois da próxima sincronização com o Jira (a cada 5 minutos)."));
  }
  function puxar() {
    return Promise.all([
      db.from("roteiros").select("chave,projeto,titulo,canal,produto,formato,estado,status,revisao,link,responsavel_nome,sprint,aprovado_em,atualizado_jira")
        .eq("no_jira", true).order("aprovado_em", { ascending: false, nullsFirst: false }).order("atualizado_jira", { ascending: false }).limit(2000),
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
