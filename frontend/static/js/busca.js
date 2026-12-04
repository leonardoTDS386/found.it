/* Found.it - Página de busca de itens
 *
 * Os itens vêm da API REST, pela rota /api/itens do próprio site.
 * Os resultados aparecem de 10 em 10, com o botão "Mostrar mais".
 */
(function () {
  "use strict";

  const form = document.getElementById("busca-form");
  const botao = document.getElementById("busca-botao");
  const rotuloBotao = botao.querySelector(".rotulo");
  const area = document.getElementById("resultados");
  const campoNome = document.getElementById("nome");
  const campoTipo = document.getElementById("tipo");
  const campoLocal = document.getElementById("local");
  const campoData = document.getElementById("data");

  const modalEl = document.getElementById("item-modal");
  const modal = new bootstrap.Modal(modalEl);
  const botaoSolicitar = document.getElementById("modal-solicitar");
  const avisoModal = document.getElementById("modal-aviso");

  let itensEncontrados = [];
  let itemAberto = null;

  // A data da busca não pode ser no futuro (usa o dia local do usuário).
  campoData.max = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

  // ---------- Utilitários ----------
  // Ignora maiúsculas, minúsculas e acentos ("Óculos" encontra "oculos").
  const normaliza = (texto) =>
    (texto || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim();

  function formataData(iso) {
    const [ano, mes, dia] = iso.split("-");
    return dia + "/" + mes + "/" + ano;
  }

  // Cria elementos com textContent (nunca innerHTML), para evitar injeção de HTML.
  function criar(tag, classe, texto) {
    const el = document.createElement(tag);
    if (classe) el.className = classe;
    if (texto !== undefined) el.textContent = texto;
    return el;
  }

  function icone(nome) {
    const i = criar("i", "bi " + nome);
    i.setAttribute("aria-hidden", "true");
    return i;
  }

  const STATUS = { perdido: "Perdido", achado: "Achado", entregue: "Entregue" };

  // Quantos resultados aparecem de cada vez.
  const TAMANHO_PAGINA = 10;

  // Tipo do objeto (aceita "categoria" para compatibilidade com dados antigos).
  const tipoDoItem = (item) => item.tipo || item.categoria || "Não informado";

  // ---------- Acesso aos dados ----------
  // TODO: trocar por uma chamada à API REST, por exemplo:
  //   GET /api/itens?nome=...&tipo=...&local=...&data=...
  async function buscarItens(filtros) {
    const resposta = await fetch(form.dataset.itensUrl);
    if (!resposta.ok) throw new Error("Falha ao carregar os itens.");
    const itens = await resposta.json();

    return itens.filter(function (item) {
      // Itens já entregues ficam só no histórico, não aparecem na busca.
      if (item.status === "entregue") return false;
      if (filtros.nome && !normaliza(item.nome).includes(filtros.nome))
        return false;
      if (filtros.tipo && normaliza(tipoDoItem(item)) !== filtros.tipo)
        return false;
      if (filtros.local && !normaliza(item.local).includes(filtros.local))
        return false;
      if (filtros.data && item.data !== filtros.data) return false;
      return true;
    });
  }

  // ---------- Exibição dos resultados ----------
  function mostrarVazio() {
    const bloco = criar("div", "estado-vazio");
    bloco.appendChild(icone("bi-emoji-frown"));
    bloco.appendChild(criar("h2", null, "Nenhum item encontrado"));
    bloco.appendChild(
      criar(
        "p",
        null,
        "Não encontramos nenhum item com os dados informados. " +
          "Confira o nome, o tipo, o local e a data, ou tente buscar com menos filtros.",
      ),
    );

    const link = criar("a", "btn btn-outline-primary btn-sm");
    link.href = form.dataset.cadastrarUrl;
    link.appendChild(icone("bi-plus-circle"));
    link.appendChild(document.createTextNode(" Cadastrar item perdido"));
    bloco.appendChild(link);

    area.replaceChildren(bloco);
  }

  function mostrarErro() {
    const bloco = criar("div", "estado-vazio");
    bloco.appendChild(icone("bi-exclamation-triangle"));
    bloco.appendChild(criar("h2", null, "Não foi possível buscar agora"));
    bloco.appendChild(
      criar(
        "p",
        null,
        "Ocorreu um erro ao carregar os itens. Tente novamente em instantes.",
      ),
    );
    area.replaceChildren(bloco);
  }

  function criarCartao(item) {
    const coluna = criar("div", "col");

    const cartao = criar("button", "item-card");
    cartao.type = "button";
    cartao.dataset.id = item.id;
    cartao.setAttribute(
      "aria-label",
      item.nome + " (" + (STATUS[item.status] || item.status) + ") - ver detalhes",
    );

    const iconeBox = criar("span", "item-card-icon");
    iconeBox.appendChild(icone("bi-box-seam"));

    const corpo = criar("span", "item-card-body");
    corpo.appendChild(criar("strong", "item-card-nome", item.nome));

    const data = criar("span", "item-card-meta");
    data.appendChild(icone("bi-calendar-event"));
    data.appendChild(criar("span", null, formataData(item.data)));
    corpo.appendChild(data);

    const local = criar("span", "item-card-meta");
    local.appendChild(icone("bi-geo-alt"));
    local.appendChild(criar("span", null, item.local));
    corpo.appendChild(local);

    const tipo = criar("span", "item-card-meta");
    tipo.appendChild(icone("bi-grid"));
    tipo.appendChild(criar("span", null, tipoDoItem(item)));
    corpo.appendChild(tipo);

    // Selo com o status (Perdido ou Achado), nas cores do sistema.
    const selo = criar(
      "span",
      "badge badge-status " + item.status,
      STATUS[item.status] || item.status,
    );

    cartao.appendChild(iconeBox);
    cartao.appendChild(corpo);
    cartao.appendChild(selo);
    cartao.appendChild(icone("bi-chevron-right item-card-seta"));
    coluna.appendChild(cartao);
    return coluna;
  }

  function mostrarResultados(itens) {
    const total = itens.length;
    let exibidos = 0;

    const titulo = criar(
      "h2",
      "resultados-titulo",
      total + (total === 1 ? " item encontrado" : " itens encontrados"),
    );

    const grade = criar(
      "div",
      "row row-cols-1 row-cols-md-2 row-cols-xl-3 g-3",
    );

    // Rodapé com "Mostrando X de Y" e o botão para ver os próximos itens.
    const rodape = criar("div", "mostrar-mais");
    const info = criar("p", "mostrar-mais-info");
    info.setAttribute("aria-live", "polite");
    const maisBotao = criar("button", "btn btn-outline-primary");
    maisBotao.type = "button";
    const maisRotulo = criar("span");
    maisBotao.appendChild(icone("bi-arrow-down-circle"));
    maisBotao.appendChild(document.createTextNode(" "));
    maisBotao.appendChild(maisRotulo);
    rodape.appendChild(info);
    rodape.appendChild(maisBotao);

    function mostrarMais() {
      const inicio = exibidos;
      itens.slice(inicio, inicio + TAMANHO_PAGINA).forEach(function (item) {
        grade.appendChild(criarCartao(item));
      });
      exibidos = grade.children.length;

      const restantes = total - exibidos;
      rodape.hidden = restantes <= 0;
      info.textContent = "Mostrando " + exibidos + " de " + total;
      maisRotulo.textContent =
        "Mostrar mais " + Math.min(TAMANHO_PAGINA, restantes);

      // Depois de "Mostrar mais", leva o foco ao primeiro item novo.
      if (inicio > 0 && grade.children[inicio]) {
        grade.children[inicio].querySelector(".item-card").focus();
      }
    }

    maisBotao.addEventListener("click", mostrarMais);

    area.replaceChildren(titulo, grade, rodape);
    mostrarMais();
  }

  // ---------- Balão de detalhes ----------
  function abrirDetalhes(id) {
    const item = itensEncontrados.find(function (i) {
      return String(i.id) === String(id);
    });
    if (!item) return;

    const achado = item.status === "achado";
    const verbo = achado ? "achado" : "perdido";

    document.getElementById("modal-nome").textContent = item.nome;

    const status = document.getElementById("modal-status");
    status.className = "badge badge-status mb-2 " + item.status;
    status.textContent = STATUS[item.status] || item.status;

    document.getElementById("modal-tipo-objeto").textContent = tipoDoItem(item);
    document.getElementById("modal-registro").textContent = achado
      ? "Item achado (registrado pelo administrador)"
      : "Item perdido (registrado por um usuário)";
    document.getElementById("modal-descricao").textContent = item.descricao;
    document.getElementById("modal-local-rotulo").textContent =
      "Local onde foi " + verbo;
    document.getElementById("modal-local").textContent = item.local;
    document.getElementById("modal-data-rotulo").textContent =
      "Data e horário em que foi " + verbo;
    document.getElementById("modal-data").textContent =
      formataData(item.data) + " às " + item.horario;

    // Só itens achados podem ter a devolução solicitada.
    itemAberto = item;
    avisoModal.classList.add("d-none");
    fecharConfirmacao();
    atualizarSolicitacao(item, achado);

    modal.show();
  }

  area.addEventListener("click", function (evento) {
    const cartao = evento.target.closest(".item-card");
    if (cartao) abrirDetalhes(cartao.dataset.id);
  });

  // ---------- Solicitação de devolução ----------
  const URL_SOLICITAR = "/api/solicitar/";
  const URL_MINHAS = "/api/minhas-solicitacoes";

  const idsSolicitados = new Set(); // itens que este usuário já solicitou
  let dadosRetirada = null; // vem do servidor (arquivo retirada.py)

  // Botão "Cancelar solicitação", criado ao lado do botão de solicitar.
  const botaoCancelar = criar("button", "btn btn-outline-danger d-none");
  botaoCancelar.type = "button";
  botaoCancelar.appendChild(icone("bi-x-circle"));
  botaoCancelar.appendChild(document.createTextNode(" Cancelar solicitação"));
  botaoSolicitar.after(botaoCancelar);

  // Quadro com as instruções de retirada, logo abaixo do aviso do balão.
  const quadroRetirada = criar("div", "retirada-box d-none");
  avisoModal.after(quadroRetirada);

  // Painel "Confirma a solicitação?", dentro do balão (mesmo padrão do "Excluir").
  const rodapeModal = modalEl.querySelector(".modal-footer");
  const painelConfirmar = criar("div", "painel-acao");
  painelConfirmar.hidden = true;
  painelConfirmar.setAttribute("role", "group");
  painelConfirmar.setAttribute("aria-label", "Confirmar solicitação de devolução");

  const confirmarTexto = criar("p", "mb-3");
  const confirmarVoltar = criar("button", "btn btn-outline-primary btn-sm", "Voltar");
  confirmarVoltar.type = "button";
  const confirmarSim = criar("button", "btn btn-primary btn-sm");
  confirmarSim.type = "button";
  confirmarSim.appendChild(icone("bi-check-circle"));
  confirmarSim.appendChild(document.createTextNode(" Sim, solicitar"));
  const confirmarAcoes = criar("div", "d-flex gap-2 justify-content-end");
  confirmarAcoes.appendChild(confirmarVoltar);
  confirmarAcoes.appendChild(confirmarSim);

  painelConfirmar.appendChild(criar("h3", null, "Confirmar solicitação?"));
  painelConfirmar.appendChild(confirmarTexto);
  painelConfirmar.appendChild(confirmarAcoes);
  quadroRetirada.after(painelConfirmar);

  function fecharConfirmacao() {
    painelConfirmar.hidden = true;
    rodapeModal.hidden = false;
  }

  function linhaRetirada(nomeIcone, rotulo, valor, negrito) {
    const li = criar("li");
    li.appendChild(icone(nomeIcone));
    const texto = criar("div");
    texto.appendChild(criar("small", null, rotulo));
    texto.appendChild(criar(negrito ? "strong" : "span", null, valor));
    li.appendChild(texto);
    return li;
  }

  function montarQuadro(item) {
    const r = dadosRetirada;
    const lista = criar("ul", "retirada-lista");
    lista.appendChild(linhaRetirada("bi-box-seam", "Item", item.nome, true));
    lista.appendChild(
      linhaRetirada("bi-geo-alt", "Local", r.empresa + " - " + r.setor),
    );
    lista.appendChild(linhaRetirada("bi-clock", "Horário", r.horario));
    lista.appendChild(linhaRetirada("bi-person-vcard", "Leve", r.orientacoes));

    const mapa = criar("a", "btn btn-sm btn-outline-primary");
    mapa.href = r.mapa;
    mapa.target = "_blank";
    mapa.rel = "noopener noreferrer";
    mapa.appendChild(icone("bi-map"));
    mapa.appendChild(document.createTextNode(" Ver no Google Maps"));

    quadroRetirada.replaceChildren(
      criar(
        "strong",
        "retirada-titulo",
        "Solicitação registrada! Veja como retirar este item.",
      ),
      lista,
      mapa,
    );
  }

  // Mostra o botão certo e o quadro, conforme o estado do item aberto.
  function atualizarSolicitacao(item, achado) {
    const pedido = achado && idsSolicitados.has(item.id);
    botaoSolicitar.classList.toggle("d-none", !achado || pedido);
    botaoCancelar.classList.toggle("d-none", !pedido);

    const mostrarQuadro = pedido && dadosRetirada;
    if (mostrarQuadro) montarQuadro(item);
    quadroRetirada.classList.toggle("d-none", !mostrarQuadro);
  }

  // Chamada ao servidor do site. Devolve o JSON ou lança um erro com mensagem.
  async function chamar(metodo, id) {
    const resposta = await fetch(URL_SOLICITAR + id, { method: metodo });
    let corpo = null;
    try {
      corpo = await resposta.json();
    } catch (e) {
      /* resposta sem JSON */
    }
    if (!resposta.ok) {
      throw new Error(
        (corpo && corpo.erro) || "Não foi possível concluir. Tente novamente.",
      );
    }
    return corpo;
  }

  function mostrarAvisoModal(mensagem) {
    avisoModal.textContent = mensagem;
    avisoModal.classList.remove("d-none");
  }

  // 1º passo: o botão só abre a pergunta de confirmação.
  botaoSolicitar.addEventListener("click", function () {
    if (!itemAberto) return;
    avisoModal.classList.add("d-none");
    confirmarTexto.replaceChildren(
      document.createTextNode("Você confirma a solicitação de devolução de "),
      criar("strong", null, itemAberto.nome),
      document.createTextNode(
        "? O pedido ficará registrado para o administrador e você verá como retirar o item.",
      ),
    );
    painelConfirmar.hidden = false;
    rodapeModal.hidden = true;
    confirmarSim.focus();
  });

  confirmarVoltar.addEventListener("click", fecharConfirmacao);

  // 2º passo: só depois do "Sim" o pedido é enviado ao servidor.
  confirmarSim.addEventListener("click", async function () {
    if (!itemAberto) return;
    confirmarSim.disabled = true;
    try {
      const corpo = await chamar("POST", itemAberto.id);
      dadosRetirada = corpo.retirada;
      idsSolicitados.add(itemAberto.id);
      fecharConfirmacao();
      atualizarSolicitacao(itemAberto, true);
    } catch (erro) {
      fecharConfirmacao();
      mostrarAvisoModal(erro.message);
    } finally {
      confirmarSim.disabled = false;
    }
  });

  botaoCancelar.addEventListener("click", async function () {
    if (!itemAberto) return;
    botaoCancelar.disabled = true;
    avisoModal.classList.add("d-none");
    try {
      await chamar("DELETE", itemAberto.id);
      idsSolicitados.delete(itemAberto.id);
      atualizarSolicitacao(itemAberto, true);
    } catch (erro) {
      mostrarAvisoModal(erro.message);
    } finally {
      botaoCancelar.disabled = false;
    }
  });

  // Ao abrir a página, descobre quais itens o usuário já solicitou.
  (async function carregarSolicitacoes() {
    try {
      const resposta = await fetch(URL_MINHAS);
      if (!resposta.ok) return;
      const dados = await resposta.json();
      dados.ids.forEach(function (id) {
        idsSolicitados.add(id);
      });
      dadosRetirada = dados.retirada;
    } catch (e) {
      /* sem as solicitações antigas, a busca continua funcionando */
    }
  })();

  // ---------- Envio da busca ----------
  form.addEventListener("submit", async function (evento) {
    evento.preventDefault();

    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }

    const filtros = {
      nome: normaliza(campoNome.value),
      tipo: normaliza(campoTipo.value),
      local: normaliza(campoLocal.value),
      data: campoData.value,
    };

    botao.disabled = true;
    rotuloBotao.textContent = "Buscando...";

    try {
      itensEncontrados = await buscarItens(filtros);
      if (itensEncontrados.length === 0) {
        mostrarVazio();
      } else {
        mostrarResultados(itensEncontrados);
      }
    } catch (erro) {
      mostrarErro();
    } finally {
      botao.disabled = false;
      rotuloBotao.textContent = "Buscar";
    }
  });
})();
