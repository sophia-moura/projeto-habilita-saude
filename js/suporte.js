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
      filtro === "Todos" ? tickets : tickets.filter((ticket) => ticket.status === filtro);

    if (!ticketsFiltrados.length) {
      listaTickets.innerHTML = `
        <div class="ticket-card">
          <h3>Nenhum ticket encontrado.</h3>
        </div>`;
      return;
    }

    listaTickets.innerHTML = ticketsFiltrados
      .map((ticket) => {
        const status = String(ticket.status || "Aberto");
        const classeStatus =
          status === "Aberto" ? "aberto" : status === "Andamento" ? "andamento" : "resolvido";
        return `
      <div class="ticket-card">
        <div class="ticket-esquerda">
          <i class="fa-solid fa-ticket ticket-icon"></i>
        </div>
        <div class="ticket-centro">
          <div class="ticket-topo">
            <div>
              <h3>${esc(ticket.titulo || "Ticket")}</h3>
              <span class="status ${classeStatus}">${esc(status)}</span>
            </div>
          </div>
          <div class="ticket-info">
            <span>Prioridade: ${esc(ticket.prioridade || "—")}</span>
            <span>${ticket.totalMensagens ?? mensagensDe(ticket).length} mensagens</span>
            <span>${esc(formatarData(ticket.criadoEm))}</span>
          </div>
        </div>
        <button class="btn-abrir" type="button" data-abrir="${esc(ticket.id)}">Abrir</button>
        <button class="btn-excluir" type="button" data-excluir="${esc(ticket.id)}" aria-label="Excluir ticket">
          <i class="fa-solid fa-trash"></i>
        </button>
      </div>`;
      })
      .join("");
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

    function renderizarMensagens() {
    if (!ticketAtual || !mensagensTicket) return;

    mensagensTicket.innerHTML = mensagensDe(ticketAtual)
      .map((msg) => `
        <div class="mensagem ${msg.autor === "suporte" ? "suporte" : "usuario"}">
          ${esc(msg.texto || "")}
        </div>
      `)
      .join("");
  }

  async function abrirTicket(id) {
    ticketAtual = tickets.find(
      (ticket) => String(ticket.id) === String(id)
    ) || null;

    if (!ticketAtual) {
      alert("Chamado não encontrado.");
      return;
    }

    const chamadoSelecionado = ticketAtual;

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
        autor: msg.remetente === "professor" ? "suporte" : "usuario",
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
    const abrir = e.target.closest("[data-abrir]");
    if (abrir) {
      abrirTicket(abrir.dataset.abrir);
      return;
    }
    const excluir = e.target.closest("[data-excluir]");
    if (excluir) excluirTicket(excluir.dataset.excluir);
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