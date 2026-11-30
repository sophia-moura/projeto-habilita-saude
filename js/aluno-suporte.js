const esc =
  (window.HS && HS.esc) ||
  ((t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));

const perguntasFaq = [
  {
    pergunta: "Como acesso os cursos em que estou matriculado?",
    resposta:
      "Acesse o menu 'Meus cursos' na barra lateral. Lá aparecem todos os cursos em andamento, concluídos e ainda não iniciados, com o percentual de progresso de cada um.",
  },
  {
    pergunta: "Como continuo um curso de onde parei?",
    resposta:
      "Na página inicial há o atalho 'Continuar estudando', que leva direto ao último curso acessado. Você também pode usar o botão 'Continuar curso' na página Meus cursos.",
  },
  {
    pergunta: "Como o meu progresso é calculado?",
    resposta:
      "O progresso é atualizado automaticamente conforme você marca as aulas como concluídas. O percentual considera o total de aulas de cada curso.",
  },
  {
    pergunta: "Quando o meu certificado fica disponível?",
    resposta:
      "O certificado é liberado quando o curso atinge 100% de conclusão e as avaliações obrigatórias são aprovadas. Ele aparece na página inicial, na seção 'Certificados disponíveis'.",
  },
  {
    pergunta: "Posso baixar os materiais das aulas?",
    resposta:
      "Sim, quando o professor autoriza o download. Os materiais liberados ficam disponíveis dentro da sala de aula, na seção de materiais complementares do módulo.",
  },
  {
    pergunta: "Esqueci minha senha. O que fazer?",
    resposta:
      "Na tela de login, escolha seu perfil e use a opção de recuperação de senha. Você receberá um e-mail com as instruções para cadastrar uma nova senha.",
  },
  {
    pergunta: "Como tiro dúvidas sobre o conteúdo com o professor?",
    resposta:
      "Dentro da sala de aula de cada curso existe um canal de comunicação com o professor, quando essa opção está habilitada pelo responsável pelo curso.",
  },
  {
    pergunta: "Como altero meus dados cadastrais?",
    resposta:
      "Os dados de perfil (nome, telefone, formação e área de atuação) podem ser editados na página de perfil do estudante.",
  },
];

const listaFaq = document.getElementById("listaFaq");
const buscaFaq = document.getElementById("buscaFaq");

function renderizarFaq(termo = "") {
  const filtradas = perguntasFaq.filter(
    (item) =>
      item.pergunta.toLowerCase().includes(termo.toLowerCase()) ||
      item.resposta.toLowerCase().includes(termo.toLowerCase()),
  );

  listaFaq.innerHTML = "";

  if (filtradas.length === 0) {
    listaFaq.innerHTML = `<p class="vazio">Nenhuma pergunta encontrada. Abra um chamado ao lado.</p>`;
    return;
  }

  filtradas.forEach((item, indice) => {
    listaFaq.innerHTML += `
      <div class="faq-item" data-indice="${indice}">
        <button class="faq-pergunta" type="button" aria-expanded="false">
          <span>${esc(item.pergunta)}</span>
          <i class="fa-solid fa-chevron-down"></i>
        </button>

        <div class="faq-resposta">
          <p>${esc(item.resposta)}</p>
        </div>
      </div>
    `;
  });

  document.querySelectorAll(".faq-item").forEach((item) => {
    item.querySelector(".faq-pergunta").addEventListener("click", (e) => {
      const aberto = item.classList.toggle("aberto");
      e.currentTarget.setAttribute("aria-expanded", String(aberto));
    });
  });
}

buscaFaq.addEventListener("input", (e) => {
  renderizarFaq(e.target.value.trim());
});

const cursoChamado = document.getElementById("cursoChamado");

async function preencherCursos() {
  try {
    await HS.ready;

    const resposta = await API.get("/aluno/matriculas");

    const cursos = Array.isArray(resposta.cursos)
      ? resposta.cursos
      : [];

    cursoChamado.innerHTML =
      '<option value="">Não relacionado a um curso</option>';

    cursos.forEach((curso) => {
      if (!curso || !curso.nome) return;

      const option = document.createElement("option");
      option.value = curso.nome;
      option.textContent = curso.nome;

      cursoChamado.appendChild(option);
    });

  } catch (erro) {
    console.error("Erro ao carregar cursos do aluno:", erro);
  }
}

const assuntoChamado = document.getElementById("assuntoChamado");
const mensagemChamado = document.getElementById("mensagemChamado");
const mensagemRetorno = document.getElementById("mensagemRetorno");
const btnEnviarChamado = document.getElementById("btnEnviarChamado");

async function enviarChamado() {
  const assunto = assuntoChamado.value;
  const mensagem = mensagemChamado.value.trim();

  if (!assunto) {
    mensagemRetorno.className = "mensagem-retorno erro";
    mensagemRetorno.textContent = "Selecione o assunto do chamado.";
    return;
  }

  if (mensagem.length < 10) {
    mensagemRetorno.className = "mensagem-retorno erro";
    mensagemRetorno.textContent =
      "Descreva sua dúvida com pelo menos 10 caracteres.";
    return;
  }

  btnEnviarChamado.disabled = true;

  try {
    const resposta = await fetch("/api/aluno/suporte", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        assunto,
        curso: cursoChamado.value || null,
        mensagem
      })
    });

    const dados = await resposta.json();

    if (!resposta.ok) {
      throw new Error(dados.erro || "Não foi possível enviar o chamado.");
    }

    mensagemRetorno.className = "mensagem-retorno sucesso";
    mensagemRetorno.textContent = dados.mensagem;

    assuntoChamado.value = "";
    cursoChamado.value = "";
    mensagemChamado.value = "";

    await renderizarChamados();

  } catch (erro) {
    mensagemRetorno.className = "mensagem-retorno erro";
    mensagemRetorno.textContent = erro.message;

  } finally {
    btnEnviarChamado.disabled = false;
  }
}

btnEnviarChamado.addEventListener("click", enviarChamado);

const listaChamados = document.getElementById("listaChamados");

const rotulosStatusChamado = {
  aberto: { texto: "Aberto", classe: "chamado-aberto" },
  respondido: { texto: "Respondido", classe: "chamado-respondido" },
  encerrado: { texto: "Encerrado", classe: "chamado-encerrado" },
};


async function renderizarChamados() {
  listaChamados.innerHTML = "<p>Carregando chamados...</p>";

  try {
    const resposta = await fetch("/api/aluno/suporte");

    if (!resposta.ok) {
      throw new Error("Não foi possível carregar seus chamados.");
    }

    const chamados = await resposta.json();

    listaChamados.innerHTML = "";

    if (!chamados.length) {
      listaChamados.innerHTML = `
        <div class="lista-vazia">
          <i class="fa-regular fa-comments"></i>
          <p>Você ainda não abriu nenhum chamado.</p>
        </div>
      `;
      return;
    }

    chamados.forEach((chamado) => {
      const status = {
        aberto: {
          texto: "Aberto",
          classe: "chamado-aberto"
        },
        lido: {
          texto: "Lido",
          classe: "chamado-respondido"
        },
        em_atendimento: {
          texto: "Em andamento",
          classe: "chamado-respondido"
        },
        resolvido: {
          texto: "Resolvido",
          classe: "chamado-encerrado"
        }
      }[chamado.status] || {
        texto: chamado.status,
        classe: "chamado-aberto"
      };

      const resolvido = chamado.status === "resolvido";

      const remetente =
        chamado.ultimoRemetente === "professor"
          ? "Professor"
          : "Você";

      const ultimaMensagem =
        chamado.ultimaMensagem || chamado.mensagem || "";

      const mensagemAluno =
        chamado.ultimaMensagemAluno || chamado.mensagem || "";

      const totalMensagens =
        Number(chamado.totalMensagens) || 1;

      listaChamados.innerHTML += `
        <div class="chamado-item" data-id="${Number(chamado.id)}">

          <div class="chamado-topo">
            <div>
              <strong>${esc(chamado.assunto || "Chamado")}</strong>
              <span class="protocolo">#${Number(chamado.id)}</span>
            </div>

            <div class="chamado-status-acoes">
              ${
                !resolvido
                  ? `
                    <button
                      type="button"
                      class="btn-resolver-chamado"
                      data-acao="resolver"
                      data-id="${Number(chamado.id)}"
                    >
                      <i class="fa-solid fa-check"></i>
                      Marcar como resolvido
                    </button>
                  `
                  : ""
              }

              <span class="status-chamado ${status.classe}">
                ${esc(status.texto)}
              </span>
            </div>
          </div>

          <div class="chamado-ultima-mensagem">
            <strong>Última mensagem — ${remetente}:</strong>
            <p>${esc(ultimaMensagem)}</p>
          </div>

          <div class="chamado-rodape">
            <span>
              <i class="fa-solid fa-book"></i>
              ${esc(chamado.curso || "Não relacionado a um curso")}
            </span>

            <span>
              <i class="fa-regular fa-comments"></i>
              ${totalMensagens} mensagens
            </span>

            <span>
              <i class="fa-regular fa-clock"></i>
              ${esc(chamado.data || "—")}
            </span>
          </div>

          <div class="chamado-acoes">

            <button
              type="button"
              class="btn-abrir-chamado"
              data-acao="abrir"
              data-id="${Number(chamado.id)}"
              aria-label="Abrir chamado"
              title="Abrir chamado"
            >
              Abrir
            </button>

            ${
              !resolvido
                ? `
                  <button
                    type="button"
                    class="btn-editar-chamado btn-acao-icone"
                    data-acao="editar"
                    data-id="${Number(chamado.id)}"
                    data-mensagem="${esc(mensagemAluno)}"
                    data-mensagem-id="${Number(chamado.ultimaMensagemAlunoId) || ""}"
                    aria-label="Editar mensagem"
                    title="Editar mensagem"
                  >
                    <i class="fa-solid fa-pen"></i>
                  </button>
                `
                : ""
            }

            <button
              type="button"
              class="btn-excluir-chamado"
              data-acao="excluir"
              data-id="${Number(chamado.id)}"
              aria-label="Excluir chamado"
              title="Excluir chamado"
            >
              <i class="fa-solid fa-trash"></i>
            </button>

          </div>
        </div>
      `;
    });

  } catch (erro) {
    listaChamados.innerHTML = `
      <div class="lista-vazia">
        <p>${esc(erro.message)}</p>
      </div>
    `;
  }
}

// AÇÕES DOS CHAMADOS DO ALUNO
listaChamados.addEventListener("click", async (evento) => {
  const botao = evento.target.closest("button[data-acao]");

  if (!botao) return;

  const id = Number(botao.dataset.id);
  const acao = botao.dataset.acao;

  if (!id) return;

  if (acao === "resolver") {
    if (!confirm("Deseja realmente marcar este chamado como resolvido? Você e o professor não poderão enviar novas mensagens.")) {
      return;
    }

    try {
      const resposta = await fetch(
        `/api/aluno/suporte/${id}/resolver`,
        { method: "PATCH" }
      );

      const dados = await resposta.json();

      if (!resposta.ok) {
        throw new Error(dados.erro || "Não foi possível resolver o chamado.");
      }

      alert(dados.mensagem);
      await renderizarChamados();

    } catch (erro) {
      alert(erro.message);
    }
  }

  if (acao === "editar") {
    const mensagemAtual = botao.dataset.mensagem || "";
    const idMensagem = botao.dataset.mensagemId;

    const novaMensagem = prompt(
      "Edite sua mensagem:",
      mensagemAtual
    );

    if (novaMensagem === null) return;

    if (!novaMensagem.trim()) {
      alert("A mensagem não pode ficar vazia.");
      return;
    }

    try {
      const url = idMensagem
        ? `/api/aluno/suporte/${id}/mensagens/${idMensagem}`
        : `/api/aluno/suporte/${id}/mensagem-inicial`;

      const resposta = await fetch(url, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          mensagem: novaMensagem.trim()
        })
      });

      const dados = await resposta.json();

      if (!resposta.ok) {
        throw new Error(dados.erro || "Não foi possível editar a mensagem.");
      }

      alert(dados.mensagem);
      await renderizarChamados();

    } catch (erro) {
      alert(erro.message);
    }
  }

  if (acao === "excluir") {
    if (!confirm("Tem certeza que deseja excluir este chamado? Todas as mensagens serão excluídas também.")) {
      return;
    }

    try {
      const resposta = await fetch(
        `/api/aluno/suporte/${id}`,
        { method: "DELETE" }
      );

      const dados = await resposta.json();

      if (!resposta.ok) {
        throw new Error(dados.erro || "Não foi possível excluir o chamado.");
      }

      alert(dados.mensagem);
      await renderizarChamados();

    } catch (erro) {
      alert(erro.message);
    }
  }

  if (acao === "abrir") {
    abrirConversaAluno(id);
  }
});

renderizarFaq();
preencherCursos();
renderizarChamados();
