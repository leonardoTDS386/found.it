/* Found.it - Históricos (usuário e administrador)
 * - Mostra os registros de 10 em 10, com o botão "Mostrar mais".
 * - Filtra os registros por status (só existe no histórico do administrador).
 * - Abre o balão com os detalhes e as ações (editar, excluir, marcar como entregue).
 * Os dados vêm do JSON embutido na página (#historico-dados).
 * Elementos são preenchidos com textContent (nunca innerHTML).
 */
(function () {
  "use strict";

  const STATUS = { perdido: "Perdido", achado: "Achado", entregue: "Entregue" };

  function formataData(iso) {
    if (!iso) return "—";
    const [ano, mes, dia] = iso.split("-");
    return dia + "/" + mes + "/" + ano;
  }

  // ---------- Filtros e paginação (10 em 10) ----------
  const TAMANHO_PAGINA = 10;

  const botoes = document.querySelectorAll("[data-filtro]");
  const registros = document.querySelectorAll(".historico-card");
  const contador = document.getElementById("historico-contador");
  const vazio = document.getElementById("historico-filtro-vazio");
  const maisCaixa = document.getElementById("mostrar-mais");
  const maisInfo = document.getElementById("mostrar-mais-info");
  const maisBotao = document.getElementById("mostrar-mais-botao");
  const maisRotulo = document.getElementById("mostrar-mais-rotulo");

  let filtroAtual = "todos";
  let limite = TAMANHO_PAGINA; // quantos registros do filtro atual aparecem

  function passaNoFiltro(registro, filtro) {
    if (filtro === "todos") return true;
    if (filtro === "solicitado") return registro.dataset.solicitado === "sim";
    return registro.dataset.status === filtro;
  }

  // Mostra só os primeiros "limite" registros que combinam com o filtro.
  function atualizar() {
    let combinam = 0;
    let visiveis = 0;
    registros.forEach(function (registro) {
      if (!passaNoFiltro(registro, filtroAtual)) {
        registro.hidden = true;
        return;
      }
      combinam += 1;
      registro.hidden = combinam > limite;
      if (!registro.hidden) visiveis += 1;
    });

    botoes.forEach(function (botao) {
      const ativo = botao.dataset.filtro === filtroAtual;
      botao.classList.toggle("ativo", ativo);
      botao.setAttribute("aria-pressed", String(ativo));
    });

    if (contador) {
      contador.textContent = combinam + (combinam === 1 ? " registro" : " registros");
    }
    if (vazio) vazio.hidden = combinam !== 0;

    if (maisCaixa) {
      const restantes = combinam - visiveis;
      maisCaixa.hidden = restantes <= 0;
      if (restantes > 0) {
        maisInfo.textContent = "Mostrando " + visiveis + " de " + combinam;
        maisRotulo.textContent = "Mostrar mais " + Math.min(TAMANHO_PAGINA, restantes);
      }
    }
  }

  // Trocar de filtro volta para a primeira página.
  function aplicar(filtro) {
    filtroAtual = filtro;
    limite = TAMANHO_PAGINA;
    atualizar();
  }

  if (maisBotao) {
    maisBotao.addEventListener("click", function () {
      const primeiroNovo = Array.prototype.filter
        .call(registros, function (registro) {
          return passaNoFiltro(registro, filtroAtual);
        })[limite];
      limite += TAMANHO_PAGINA;
      atualizar();
      if (primeiroNovo) primeiroNovo.focus(); // leva o foco ao primeiro item novo
    });
  }

  if (botoes.length && contador) {
    botoes.forEach(function (botao) {
      botao.addEventListener("click", function () {
        aplicar(botao.dataset.filtro);
      });
    });

    // Vindo dos containers da página inicial: /admin/historico?status=achado
    const pedido = new URLSearchParams(window.location.search).get("status");
    if (pedido && ["perdido", "achado", "entregue", "solicitado"].includes(pedido)) {
      aplicar(pedido);
    }
  }
  atualizar();

  // ---------- Balão de detalhes ----------
  const modalEl = document.getElementById("item-modal");
  const dadosEl = document.getElementById("historico-dados");
  if (!modalEl || !dadosEl) return;

  const itens = JSON.parse(dadosEl.textContent);
  const modal = new bootstrap.Modal(modalEl);
  const admin = modalEl.dataset.admin === "sim";
  const $ = (id) => document.getElementById(id);

  const painelEntregar = $("painel-entregar");
  const painelExcluir = $("painel-excluir");
  const acoes = $("modal-acoes");
  const paineis = [painelEntregar, painelExcluir].filter(Boolean);

  const urlDe = (modelo, id) => modelo.replace("/0/", "/" + id + "/");

    // ---------- Solicitações de devolução (só no balão do administrador) ----------
  const URL_ITENS_ADMIN = "/api/admin/itens/";
  const caixaSolicitacoes = $("modal-solicitacoes");
  const rotuloSolicitacoes = $("modal-solicitacoes-rotulo");
  let itemAberto = null;

  // Lista quem pediu o item, cada um com um botão "Recusar".
  function mostrarSolicitantes(item) {
    if (!caixaSolicitacoes) return;
    const lista = item.status === "achado" ? item.solicitacoes || [] : [];
    rotuloSolicitacoes.hidden = lista.length === 0;
    caixaSolicitacoes.hidden = lista.length === 0;
    caixaSolicitacoes.replaceChildren();

    const ul = document.createElement("ul");
    ul.className = "solicitantes-lista";
    lista.forEach(function (s) {
      const li = document.createElement("li");

      const info = document.createElement("div");
      const nome = document.createElement("strong");
      nome.textContent = s.usuario.nome;
      const detalhe = document.createElement("small");
      detalhe.textContent = s.usuario.email + " · " + formataData(s.criada_em);
      info.append(nome, detalhe);

      const botao = document.createElement("button");
      botao.type = "button";
      botao.className = "btn btn-outline-danger btn-sm";
      botao.dataset.usuario = s.usuario_id;
      botao.textContent = "Recusar";

      li.append(info, botao);
      ul.appendChild(li);
    });

    const erro = document.createElement("p");
    erro.className = "solicitacao-erro text-danger small mb-0 mt-2";
    erro.hidden = true;

    caixaSolicitacoes.append(ul, erro);
  }

  // Depois de recusar: tira o selo do cartão e acerta o número do filtro.
  function atualizarMarcas(item) {
    const cartao = document.querySelector(
      '.historico-card[data-id="' + item.id + '"]',
    );
    if (cartao && item.solicitacoes.length === 0) {
      cartao.dataset.solicitado = "nao";
      const selo = cartao.querySelector(".badge-solicitado");
      if (selo) selo.remove();
    }

    const total = itens.filter(function (i) {
      return i.status === "achado" && i.solicitacoes && i.solicitacoes.length;
    }).length;
    const numero = document.querySelector('[data-filtro="solicitado"] span');
    if (numero) numero.textContent = total;

    atualizar();
  }

  if (caixaSolicitacoes) {
    caixaSolicitacoes.addEventListener("click", async function (evento) {
      const botao = evento.target.closest("button[data-usuario]");
      if (!botao || !itemAberto) return;

      const erro = caixaSolicitacoes.querySelector(".solicitacao-erro");
      erro.hidden = true;
      botao.disabled = true;

      try {
        const resposta = await fetch(
          URL_ITENS_ADMIN +
            itemAberto.id +
            "/solicitacoes/" +
            botao.dataset.usuario,
          { method: "DELETE" },
        );
        if (!resposta.ok) {
          let corpo = null;
          try {
            corpo = await resposta.json();
          } catch (e) {
            /* resposta sem JSON */
          }
          throw new Error(
            (corpo && corpo.erro) || "Não foi possível recusar agora.",
          );
        }
        itemAberto.solicitacoes = itemAberto.solicitacoes.filter(function (s) {
          return String(s.usuario_id) !== botao.dataset.usuario;
        });
        mostrarSolicitantes(itemAberto);
        atualizarMarcas(itemAberto);
      } catch (e) {
        erro.textContent = e.message;
        erro.hidden = false;
        botao.disabled = false;
      }
    });
  }

  function fecharPaineis() {
    paineis.forEach(function (p) {
      p.hidden = true;
    });
    acoes.hidden = false;
  }

  function abrirPainel(painel) {
    fecharPaineis();
    painel.hidden = false;
    acoes.hidden = true;
    const campo = painel.querySelector("input");
    if (campo) campo.focus();
  }

  function abrir(id) {
    const item = itens.find(function (i) {
      return String(i.id) === String(id);
    });
    if (!item) return;

    const achado = item.tipo_registro === "achado";
    const verbo = achado ? "achado" : "perdido";
    const entregue = item.status === "entregue";

    $("modal-nome").textContent = item.nome;
    const status = $("modal-status");
    status.className = "badge badge-status mb-2 " + item.status;
    status.textContent = STATUS[item.status] || item.status;

    $("modal-tipo-objeto").textContent = item.tipo;
    $("modal-registro").textContent = achado
      ? "Item achado (registrado pelo administrador)"
      : "Item perdido (registrado por um usuário)";
    $("modal-descricao").textContent = item.descricao;
    $("modal-local-rotulo").textContent = "Local onde foi " + verbo;
    $("modal-local").textContent = item.local;
    $("modal-data-rotulo").textContent = "Data e horário em que foi " + verbo;
    $("modal-data").textContent = formataData(item.data) + " às " + item.horario;
    $("modal-data-registro").textContent = formataData(item.data_registro);
    $("modal-devolucao").textContent = formataData(item.data_devolucao);

    const retirado = $("modal-retirado");
    if (retirado) {
      retirado.textContent = item.retirado_por_nome
        ? item.retirado_por_nome + " (" + item.retirado_por_email + ")"
        : "—";
    }
    
    itemAberto = item;
    mostrarSolicitantes(item);

    // Data da devolução e quem retirou só fazem sentido para itens entregues.
    modalEl.querySelectorAll(".grupo-entregue").forEach(function (el) {
      el.hidden = !entregue;
    });
    // Entregue: ninguém altera. Achado: só o administrador (o usuário vê o aviso).
    const bloqueado = entregue || (!admin && item.status === "achado");
    $("modal-bloqueado-texto").textContent = entregue
      ? "Itens já entregues não podem ser editados nem excluídos."
      : "Seu item foi encontrado! Procure por ele na busca e solicite a devolução. " +
        "Itens achados só podem ser alterados pelo administrador.";
    $("modal-bloqueado").hidden = !bloqueado;
    acoes.hidden = bloqueado;

    fecharPaineis();
    acoes.hidden = bloqueado;

    $("acao-editar").href = urlDe(modalEl.dataset.urlEditar, item.id);
    painelExcluir.action = urlDe(modalEl.dataset.urlExcluir, item.id);
    if (admin) painelEntregar.action = urlDe(modalEl.dataset.urlEntregar, item.id);

    modal.show();
  }

  document.addEventListener("click", function (evento) {
    const cartao = evento.target.closest(".historico-card");
    if (cartao) abrir(cartao.dataset.id);
  });

  $("acao-excluir").addEventListener("click", function () {
    abrirPainel(painelExcluir);
  });
  if (admin) {
    $("acao-entregar").addEventListener("click", function () {
      painelEntregar.reset();
      abrirPainel(painelEntregar);
    });
    painelEntregar.addEventListener("submit", function (evento) {
      if (!painelEntregar.checkValidity()) {
        evento.preventDefault();
        painelEntregar.reportValidity();
      }
    });
  }
  modalEl.querySelectorAll("[data-fechar-painel]").forEach(function (b) {
    b.addEventListener("click", fecharPaineis);
  });
})();
