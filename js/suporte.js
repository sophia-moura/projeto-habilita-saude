(function () {
  const esc =
    (window.HS && HS.esc) ||
    ((t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));

  function formatarData(data) {
    if (!data) return "—";

    const dataConvertida = new Date(data);

    if (Number.isNaN(dataConvertida.getTime())) return "—";

    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(dataConvertida);
  }

  // Os chamados agora são carregados diretamente do banco de dados
  let tickets = [];

  async function carregarTickets() {
    try {
      const dados = await API.get("/professor/suporte");

      if (!Array.isArray(dados)) {
        throw new Error("A resposta da API possui um formato inválido.");
      }

      tickets = dados.map((chamado) => {
        const statusMapeado = {
          aberto: "Aberto",
          lido: "Aberto",
          em_atendimento: "Andamento",
          resolvido: "Resolvido"
        };

        return {
            id: chamado.id,
            idAluno: chamado.id_aluno,
            nomeAluno: chamado.nomeAluno,
            titulo: chamado.titulo,
            curso: chamado.curso,
            mensagem: chamado.mensagem,

            ultimaMensagem: chamado.ultimaMensagem || chamado.mensagem,
            ultimoRemetente: chamado.ultimoRemetente || "aluno",

            ultimaMensagemProfessorId: chamado.ultimaMensagemProfessorId,
            ultimaMensagemProfessor: chamado.ultimaMensagemProfessor,

            status: statusMapeado[chamado.status] || "Aberto",
            statusOriginal: chamado.status,

            criadoEm: chamado.criadoEm,
            totalMensagens: Number(chamado.totalMensagens) || 1,

            mensagens: []
        };
      });

      renderizarTickets();
      atualizarMetricas();

    } catch (erro) {
      console.error("Erro ao carregar chamados:", erro);

      listaTickets.innerHTML = `
        <div class="ticket-card">
          <h3>Não foi possível carregar os chamados.</h3>
          <p>${esc(erro.message)}</p>
        </div>`;
    }
  }
  const listaTickets = document.getElementById("listaTickets");
  const modalChat = document.getElementById("modalChat");
  const mensagensTicket = document.getElementById("mensagensTicket");
  const filtroStatus = document.getElementById("filtroStatus");
  const campoNovaMensagem = document.getElementById("novaMensagem");
  const btnEnviarMensagem = document.getElementById("btnEnviarMensagem");

  if (!listaTickets || !modalChat) return;

    let ticketAtual = null;

    const mensagensDe = (ticket) => (Array.isArray(ticket?.mensagens) ? ticket.mensagens : []);
    
  function renderizarTickets() {
    const filtro = filtroStatus?.value || "Todos";

    const ticketsFiltrados =
        filtro === "Todos"
            ? tickets
            : tickets.filter(ticket => ticket.status === filtro);

    if (!ticketsFiltrados.length) {
        listaTickets.innerHTML = `
            <div class="ticket-card">
                <h3>Nenhum chamado encontrado.</h3>
            </div>`;
        return;
    }

    listaTickets.innerHTML = ticketsFiltrados.map(ticket => {

        const status = String(ticket.status || "Aberto");

        const classeStatus =
            status === "Aberto"
                ? "aberto"
                : status === "Andamento"
                    ? "andamento"
                    : "resolvido";

        const resolvido = status === "Resolvido";

        const remetente =
            ticket.ultimoRemetente === "professor"
                ? "Professor"
                : "Aluno";

        const podeEditar =
            !resolvido && ticket.ultimaMensagemProfessorId;

        return `
            <div class="ticket-card">

                <div class="ticket-esquerda">
                    <i class="fa-solid fa-ticket ticket-icon"></i>
                </div>

                <div class="ticket-centro">

                  <div class="ticket-topo">
                    <h3>${esc(ticket.titulo || "Chamado")}</h3>

                    <div class="ticket-status-acoes">
                      <span class="status ${classeStatus}">
                          ${esc(status)}
                      </span>

                      ${!resolvido ? `
                          <button class="btn-resolver"
                              onclick="marcarComoResolvido('${ticket.id}')">
                              <i class="fas fa-check"></i>
                              Marcar como resolvido
                          </button>
                      ` : ''}
                    </div>
                </div>

                    <div class="ticket-ultima-mensagem">
                        <strong>Última mensagem — ${remetente}:</strong>
                        <p>${esc(ticket.ultimaMensagem || "Nenhuma mensagem.")}</p>
                    </div>
          
                    <div class="ticket-info">
                        <span>
                            <i class="fa-solid fa-book"></i>
                            ${esc(ticket.curso || "Não relacionado a um curso")}
                        </span>

                        <span>
                            <i class="fa-regular fa-comments"></i>
                            ${ticket.totalMensagens} mensagens
                        </span>

                        <span>
                            <i class="fa-regular fa-clock"></i>
                            ${esc(formatarData(ticket.criadoEm))}
                        </span>
                    </div>

                </div>

                <div class="ticket-acoes">

                    <button
                        class="btn-abrir"
                        type="button"
                        data-abrir="${esc(ticket.id)}">
                        Abrir
                    </button>

                    <button
                        class="btn-editar"
                        type="button"
                        data-editar="${esc(ticket.id)}"
                        ${!podeEditar ? "disabled" : ""}
                        title="${podeEditar ? "Editar sua última mensagem" : "Você ainda não enviou uma mensagem"}"
                        aria-label="Editar mensagem">
                        <i class="fa-solid fa-pen"></i>
                    </button>

                    <button
                        class="btn-excluir"
                        type="button"
                        data-excluir="${esc(ticket.id)}"
                        aria-label="Excluir chamado">
                        <i class="fa-solid fa-trash"></i>
                    </button>

                </div>

            </div>
        `;
    }).join("");
  }

  function atualizarMetricas() {
    const contar = (status) => tickets.filter((ticket) => ticket.status === status).length;
    const mensagens = tickets.reduce(
      (total, ticket) => total + Number(ticket.totalMensagens ?? mensagensDe(ticket).length),
      0
    );
    const set = (id, valor) => {
      const el = document.getElementById(id);
      if (el) el.textContent = valor;
    };
    set("totalAbertos", contar("Aberto"));
    set("totalAndamento", contar("Andamento"));
    set("totalResolvidos", contar("Resolvido"));
    set("totalMensagens", mensagens);
  }

  function abrirModal(modal) {
    modal.classList.add("ativo");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    const foco = modal.querySelector("input, textarea, select, button");
    if (foco) setTimeout(() => foco.focus(), 30);
  }

  function fecharModal(modal) {
    modal.classList.remove("ativo");
    modal.setAttribute("aria-hidden", "true");

    if (!modalChat.classList.contains("ativo")) {
      document.body.style.overflow = "";
    }
  }

  async function excluirTicket(id) {
    if (!confirm("Deseja realmente excluir este chamado?")) return;

    try {
      await API.delete(`/professor/suporte/${id}`);

      tickets = tickets.filter(
        (ticket) => String(ticket.id) !== String(id)
      );

      if (ticketAtual && String(ticketAtual.id) === String(id)) {
        ticketAtual = null;
        fecharModal(modalChat);
      }

      renderizarTickets();
      atualizarMetricas();

    } catch (erro) {
      console.error("Erro ao excluir chamado:", erro);
      alert(erro.message);
    }
  }

  async function editarUltimaMensagem(id) {
    const ticket = tickets.find(
        item => String(item.id) === String(id)
    );

    if (!ticket || !ticket.ultimaMensagemProfessorId) return;

    if (ticket.status === "Resolvido") {
        alert("Este chamado já foi resolvido.");
        return;
    }

    const novaMensagem = prompt(
        "Edite sua última mensagem:",
        ticket.ultimaMensagemProfessor
    );

    if (novaMensagem === null) return;

    if (!novaMensagem.trim()) {
        alert("A mensagem não pode ficar vazia.");
        return;
    }

    try {
        await API.request(
            `/professor/suporte/${ticket.id}/mensagens/${ticket.ultimaMensagemProfessorId}`,
            {
                method: "PATCH",
                body: JSON.stringify({
                    mensagem: novaMensagem.trim().slice(0, 2000)
                })
            }
        );

        await carregarTickets();

        if (ticketAtual && String(ticketAtual.id) === String(id)) {
            await abrirTicket(id);
        }

        alert("Mensagem editada com sucesso!");

    } catch (erro) {
        console.error("Erro ao editar mensagem:", erro);
        alert(erro.message);
    }
  }

  async function marcarComoResolvido(id) {
    const ticket = tickets.find(
        item => String(item.id) === String(id)
    );

    if (!ticket || ticket.status === "Resolvido") return;

    const confirmar = confirm(
        "Deseja marcar este chamado como resolvido?\n\nDepois disso, nem você nem o aluno poderão enviar novas mensagens."
    );

    if (!confirmar) return;

    try {
        await API.request(
            `/professor/suporte/${id}/resolver`,
            {
                method: "PATCH",
                body: JSON.stringify({})
            }
        );

        ticket.status = "Resolvido";
        ticket.statusOriginal = "resolvido";

        if (ticketAtual && String(ticketAtual.id) === String(id)) {
            const campo = campoNovaMensagem;
            if (campo) {
                campo.disabled = true;
                campo.placeholder = "Este chamado foi resolvido.";
            }

            if (btnEnviarMensagem) {
                btnEnviarMensagem.disabled = true;
            }
        }

        renderizarTickets();
        atualizarMetricas();

        alert("Chamado marcado como resolvido!");

    } catch (erro) {
        console.error("Erro ao resolver chamado:", erro);
        alert(erro.message);
    }
  }

  function renderizarMensagens() {
    if (!ticketAtual || !mensagensTicket) return;

    const resolvido = ticketAtual.status === "Resolvido";

    mensagensTicket.innerHTML = mensagensDe(ticketAtual)
        .map((msg) => `
            <div class="mensagem ${msg.autor === "suporte" ? "suporte" : "usuario"}">

                <div class="mensagem-cabecalho">
                    <strong>${esc(msg.nomeAutor || (msg.autor === "suporte" ? "Professor" : "Aluno"))}</strong>

                    <span>${esc(formatarData(msg.data))}</span>
                </div>

                <div class="mensagem-texto">${esc(msg.texto)}</div>

                ${msg.autor === "suporte" && msg.id && !resolvido ? `
                    <div class="mensagem-acoes">
                        <button
                            type="button"
                            data-editar-mensagem="${esc(msg.id)}"
                            title="Editar mensagem">
                            <i class="fa-solid fa-pen"></i>
                            Editar
                        </button>
                    </div>
                ` : ""}

            </div>
        `)
        .join("");

    mensagensTicket.scrollTop = mensagensTicket.scrollHeight;
  }

  async function editarMensagem(id) {
    if (!ticketAtual || ticketAtual.status === "Resolvido") return;

    const mensagem = mensagensDe(ticketAtual).find(
        msg => String(msg.id) === String(id)
    );

    if (!mensagem || mensagem.autor !== "suporte") return;

    const novoTexto = prompt(
        "Edite sua mensagem:",
        mensagem.texto
    );

    if (novoTexto === null) return;

    if (!novoTexto.trim()) {
        alert("A mensagem não pode ficar vazia.");
        return;
    }

    const idTicket = ticketAtual.id;

    try {
        await API.request(
            `/professor/suporte/${idTicket}/mensagens/${id}`,
            {
                method: "PATCH",
                body: JSON.stringify({
                    mensagem: novoTexto.trim().slice(0, 2000)
                })
            }
        );

        await carregarTickets();
        await abrirTicket(idTicket);

        alert("Mensagem editada com sucesso!");

    } catch (erro) {
        console.error("Erro ao editar mensagem:", erro);
        alert(erro.message);
    }
  }

  mensagensTicket?.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-editar-mensagem]");

    if (!botao) return;

    editarMensagem(botao.dataset.editarMensagem);
  });

  async function abrirTicket(id) {
    ticketAtual = tickets.find(
      (ticket) => String(ticket.id) === String(id)
    ) || null;

    if (!ticketAtual) {
      alert("Chamado não encontrado.");
      return;
    }

    const chamadoSelecionado = ticketAtual;

    const chamadoResolvido =
    chamadoSelecionado.status === "Resolvido";

    if (campoNovaMensagem) {
        campoNovaMensagem.disabled = chamadoResolvido;
        campoNovaMensagem.placeholder = chamadoResolvido
            ? "Este chamado foi resolvido."
            : "Digite sua mensagem";
    }

    if (btnEnviarMensagem) {
        btnEnviarMensagem.disabled = chamadoResolvido;
    }

    mensagensTicket.innerHTML = "<p>Carregando conversa...</p>";

    const tituloModal = modalChat.querySelector("h2");
    if (tituloModal) {
      tituloModal.textContent = chamadoSelecionado.titulo || "Chamado";
    }

    abrirModal(modalChat);

    try {
      const dados = await API.get(
        `/professor/suporte/${chamadoSelecionado.id}/mensagens`
      );

      chamadoSelecionado.mensagens = (dados.mensagens || []).map((msg) => ({
        id: msg.id ?? msg.id_mensagem ?? msg.mensagem_id,

        autor: msg.remetente === "professor"
            ? "suporte"
            : "usuario",

        nomeAutor: msg.remetente === "professor"
            ? (dados.chamado.nomeProfessor || "Professor")
            : (dados.chamado.nomeAluno || chamadoSelecionado.nomeAluno || "Aluno"),

        texto: msg.mensagem,
        data: msg.data
      }));

      if (ticketAtual === chamadoSelecionado) {
        renderizarMensagens();
      }

    } catch (erro) {
      console.error("Erro ao carregar conversa:", erro);
      mensagensTicket.innerHTML = `
        <p>${esc(erro.message)}</p>
      `;
    }
  }

  
  listaTickets.addEventListener("click", (e) => {

    const resolver = e.target.closest("[data-resolver]");

    if (resolver) {
        marcarComoResolvido(resolver.dataset.resolver);
        return;
    }

    const abrir = e.target.closest("[data-abrir]");

    if (abrir) {
        abrirTicket(abrir.dataset.abrir);
        return;
    }

    const editar = e.target.closest("[data-editar]");

    if (editar) {
        editarUltimaMensagem(editar.dataset.editar);
        return;
    }

    const excluir = e.target.closest("[data-excluir]");

    if (excluir) {
        excluirTicket(excluir.dataset.excluir);
    }

  });

  btnEnviarMensagem?.addEventListener("click", async () => {
  const texto = campoNovaMensagem?.value.trim() || "";

  if (!texto) return;

  if (!ticketAtual) {
    alert("Abra um chamado antes de enviar uma mensagem.");
    return;
  }

  const chamadoSelecionado = ticketAtual;

  try {
    btnEnviarMensagem.disabled = true;

    await API.post(
      `/professor/suporte/${chamadoSelecionado.id}/mensagens`,
      {
        mensagem: texto.slice(0, 2000)
      }
    );

    if (campoNovaMensagem) {
      campoNovaMensagem.value = "";
    }

    // Atualiza a conversa com as mensagens salvas no banco
    await abrirTicket(chamadoSelecionado.id);

    // Atualiza a quantidade de mensagens exibida na listagem
    await carregarTickets();

  } catch (erro) {
    console.error("Erro ao enviar mensagem:", erro);
    alert(erro.message);
  } finally {
    btnEnviarMensagem.disabled = false;
  }
  });

  campoNovaMensagem?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      btnEnviarMensagem?.click();
    }
  });

  filtroStatus?.addEventListener("change", renderizarTickets);

  [modalChat].forEach((modal) => {
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-hidden", "true");
    modal.addEventListener("click", (e) => {
      if (e.target === modal) fecharModal(modal);
    });
    modal.querySelectorAll("[data-fechar-modal]").forEach((btn) => {
      btn.addEventListener("click", () => fecharModal(modal));
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && modalChat.classList.contains("ativo")) {
      fecharModal(modalChat);
    }
  });

  carregarTickets();
})();

// ==========================================
// FAQ DO PROFESSOR
// ==========================================

(function () {
  const esc =
    (window.HS && HS.esc) ||
    ((t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]));

  const perguntasFaqProfessor = [
    {
      pergunta: "Como criar um novo curso?",
      resposta:
        "Acesse a opção 'Criar curso' no menu lateral. Nessa área você poderá cadastrar as informações do curso, definir sua estrutura e adicionar os conteúdos das aulas."
    },
    {
      pergunta: "Como editar um curso que já foi criado?",
      resposta:
        "Acesse 'Meus cursos' para consultar seus cursos cadastrados. Selecione o curso desejado para acessar as opções de gerenciamento disponíveis."
    },
    {
      pergunta: "Como adicionar conteúdos às aulas?",
      resposta:
        "Na organização do curso, você poderá estruturar os módulos e suas aulas, adicionando conteúdos como vídeos, materiais em PDF, lições em texto, questionários e atividades, conforme os recursos disponíveis."
    },
    {
      pergunta: "Como acompanho o desempenho dos alunos?",
      resposta:
        "Acesse a opção 'Relatórios' no menu lateral. Nessa área você poderá consultar informações relacionadas ao desempenho e ao andamento dos cursos."
    },
    {
      pergunta: "Como consultar os usuários cadastrados?",
      resposta:
        "Acesse 'Usuários' no menu lateral para consultar os usuários registrados na plataforma e visualizar as informações disponibilizadas pelo sistema."
    },
    {
      pergunta: "Como responder a um chamado de um aluno?",
      resposta:
        "Na seção de chamados, localize o chamado desejado e clique em 'Abrir'. Você poderá visualizar a conversa e enviar uma resposta diretamente ao aluno pelo campo de mensagens."
    },
    {
      pergunta: "O que significam os status dos chamados?",
      resposta:
        "Aberto: chamado recebido e aguardando atendimento. Andamento: chamado que está sendo atendido. Resolvido: chamado cujo atendimento foi finalizado."
    },
    {
      pergunta: "Como acompanho os chamados recebidos?",
      resposta:
        "Na parte inferior da página de suporte, utilize o filtro de status para visualizar todos os chamados ou somente aqueles que estão abertos, em andamento ou resolvidos."
    },
    {
      pergunta: "Onde posso consultar as informações financeiras?",
      resposta:
        "Acesse a opção 'Finanças' no menu lateral para consultar as informações financeiras disponibilizadas na plataforma."
    },
    {
      pergunta: "Como altero minhas informações de perfil?",
      resposta:
        "Clique no seu perfil, localizado no canto superior direito da plataforma, para acessar suas informações cadastrais."
    }
  ];

  const lista = document.getElementById("listaFaqProfessor");
  const busca = document.getElementById("buscaFaqProfessor");

  if (!lista || !busca) return;

  function renderizarFaq(termo = "") {
    const filtradas = perguntasFaqProfessor.filter(item =>
      item.pergunta.toLowerCase().includes(termo.toLowerCase()) ||
      item.resposta.toLowerCase().includes(termo.toLowerCase())
    );

    if (!filtradas.length) {
      lista.innerHTML = `
        <p class="vazio">
          Nenhuma pergunta encontrada.
        </p>
      `;
      return;
    }

    lista.innerHTML = filtradas.map((item, indice) => `
      <div class="faq-item">
        <button
          class="faq-pergunta"
          type="button"
          aria-expanded="false"
          data-faq="${indice}"
        >
          <span>${esc(item.pergunta)}</span>
          <i class="fa-solid fa-chevron-down"></i>
        </button>

        <div class="faq-resposta">
          <p>${esc(item.resposta)}</p>
        </div>
      </div>
    `).join("");
  }

  lista.addEventListener("click", (e) => {
    const botao = e.target.closest(".faq-pergunta");

    if (!botao) return;

    const item = botao.closest(".faq-item");
    const aberto = item.classList.toggle("aberto");

    botao.setAttribute("aria-expanded", String(aberto));
  });

  busca.addEventListener("input", () => {
    renderizarFaq(busca.value.trim());
  });

  renderizarFaq();
})();