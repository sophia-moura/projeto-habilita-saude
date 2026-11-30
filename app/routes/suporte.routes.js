const express = require("express");
const router = express.Router();

const banco = require("../config/database");

const {
    exigirLogin,
    exigirAluno,
    exigirProfessor
} = require("../middlewares/autenticacao");

// ==========================================
// ÁREA DO ALUNO — SUPORTE
// ==========================================

// Listar chamados do aluno autenticado
router.get("/aluno/suporte", exigirLogin, exigirAluno, async (req, res) => {
    try {
        const idAluno = req.session.usuario.id;

        const [chamados] = await banco.execute(`
            SELECT
                cs.id_chamado AS id,
                cs.assunto,
                cs.curso,
                cs.descricao AS mensagem,
                cs.status,

                DATE_FORMAT(
                    cs.data_abertura,
                    '%d/%m/%Y %H:%i'
                ) AS data,

                COALESCE(
                    (
                        SELECT mc.mensagem
                        FROM mensagem_chamado mc
                        WHERE mc.id_chamado = cs.id_chamado
                        ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                        LIMIT 1
                    ),
                    cs.descricao
                ) AS ultimaMensagem,

                COALESCE(
                    (
                        SELECT mc.remetente
                        FROM mensagem_chamado mc
                        WHERE mc.id_chamado = cs.id_chamado
                        ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                        LIMIT 1
                    ),
                    'aluno'
                ) AS ultimoRemetente,

                (
                    SELECT COUNT(*)
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                ) + 1 AS totalMensagens,

                (
                    SELECT mc.id_mensagem
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                    AND mc.remetente = 'aluno'
                    ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                    LIMIT 1
                ) AS ultimaMensagemAlunoId,

                (
                    SELECT mc.mensagem
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                    AND mc.remetente = 'aluno'
                    ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                    LIMIT 1
                ) AS ultimaMensagemAluno

            FROM chamado_suporte cs

            WHERE cs.id_aluno = ?

            ORDER BY cs.data_abertura DESC
        `, [idAluno]);

        res.json(chamados);

    } catch (erro) {
        console.error("Erro ao listar chamados:", erro);

        res.status(500).json({
            erro: "Não foi possível carregar seus chamados."
        });
    }
});

// Criar chamado de suporte e notificar o professor responsável
router.post("/aluno/suporte", exigirLogin, exigirAluno, async (req, res) => {
    let conexao;

    try {
        const idAluno = req.session.usuario.id;
        const { assunto, curso, mensagem } = req.body;

        if (!assunto || !mensagem || mensagem.trim().length < 10) {
            return res.status(400).json({
                erro: "Informe o assunto e uma descrição com pelo menos 10 caracteres."
            });
        }

        conexao = await banco.getConnection();
        await conexao.beginTransaction();

        const [alunos] = await conexao.execute(`
            SELECT nome
            FROM aluno
            WHERE id_aluno = ?
        `, [idAluno]);

        const nomeAluno = alunos[0]?.nome || "Aluno";

        let idProfessor = null;

        // Identificar o professor responsável pelo curso selecionado
        if (curso) {
            const [cursos] = await conexao.execute(`
                SELECT c.id_professor
                FROM curso c
                INNER JOIN matricula m ON m.id_curso = c.id_curso
                WHERE c.nome_curso = ?
                  AND m.id_aluno = ?
                LIMIT 1
            `, [curso, idAluno]);

            if (cursos.length === 0) {
                await conexao.rollback();

                return res.status(400).json({
                    erro: "Curso não encontrado ou você não está matriculado nele."
                });
            }

            idProfessor = cursos[0].id_professor;
        }

        // Salvar o chamado
        const [resultado] = await conexao.execute(`
            INSERT INTO chamado_suporte
                (id_aluno, id_professor, assunto, curso, descricao)
            VALUES (?, ?, ?, ?, ?)
        `, [
            idAluno,
            idProfessor,
            assunto,
            curso || null,
            mensagem.trim()
        ]);

        const idChamado = resultado.insertId;

        // Criar notificação para o professor
        if (idProfessor) {
            await conexao.execute(`
                INSERT INTO notificacao
                    (id_professor, id_chamado, titulo, mensagem)
                VALUES (?, ?, ?, ?)
            `, [
                idProfessor,
                idChamado,
                "Novo chamado de suporte",
                `${nomeAluno} abriu um chamado sobre o curso ${curso}: ${assunto}`
            ]);
        }

        await conexao.commit();

        res.status(201).json({
            mensagem: "Chamado enviado com sucesso!",
            id: idChamado
        });

    } catch (erro) {
        if (conexao) {
            await conexao.rollback();
        }

        console.error("Erro ao criar chamado:", erro);

        res.status(500).json({
            erro: "Não foi possível enviar seu chamado."
        });

    } finally {
        if (conexao) {
            conexao.release();
        }
    }
});

// ==========================================
// ÁREA DO PROFESSOR — SUPORTE
// ==========================================

// Listar chamados dos alunos destinados ao professor autenticado
router.get("/professor/suporte", exigirLogin, exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const [chamados] = await banco.execute(`
            SELECT
                cs.id_chamado AS id,
                cs.id_aluno,
                a.nome AS nomeAluno,
                cs.assunto AS titulo,
                cs.curso,
                cs.descricao AS mensagem,
                cs.status,
                cs.data_abertura AS criadoEm,

                (
                    SELECT COUNT(*)
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                ) + 1 AS totalMensagens,

                COALESCE(
                    (
                        SELECT mc.mensagem
                        FROM mensagem_chamado mc
                        WHERE mc.id_chamado = cs.id_chamado
                        ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                        LIMIT 1
                    ),
                    cs.descricao
                ) AS ultimaMensagem,

                COALESCE(
                    (
                        SELECT mc.remetente
                        FROM mensagem_chamado mc
                        WHERE mc.id_chamado = cs.id_chamado
                        ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                        LIMIT 1
                    ),
                    'aluno'
                ) AS ultimoRemetente,

                (
                    SELECT mc.id_mensagem
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                      AND mc.remetente = 'professor'
                    ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                    LIMIT 1
                ) AS ultimaMensagemProfessorId,

                (
                    SELECT mc.mensagem
                    FROM mensagem_chamado mc
                    WHERE mc.id_chamado = cs.id_chamado
                      AND mc.remetente = 'professor'
                    ORDER BY mc.data_envio DESC, mc.id_mensagem DESC
                    LIMIT 1
                ) AS ultimaMensagemProfessor

            FROM chamado_suporte cs

            INNER JOIN aluno a
                ON a.id_aluno = cs.id_aluno

            WHERE cs.id_professor = ?

            ORDER BY cs.data_abertura DESC
        `, [idProfessor]);

        return res.json(chamados);

    } catch (erro) {
        console.error("Erro ao listar chamados do professor:", erro);

        return res.status(500).json({
            erro: "Não foi possível carregar os chamados."
        });
    }
});

// Consultar conversa de um chamado do professor
router.get("/professor/suporte/:id/mensagens", exigirLogin, exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;
        const idChamado = Number(req.params.id);

        if (!Number.isInteger(idChamado) || idChamado <= 0) {
            return res.status(400).json({
                erro: "Chamado inválido."
            });
        }

        const [chamados] = await banco.execute(`
            SELECT
                cs.id_chamado,
                cs.descricao,
                cs.data_abertura,
                a.nome AS nomeAluno,
                p.nome AS nomeProfessor
            FROM chamado_suporte cs
            INNER JOIN aluno a
                ON a.id_aluno = cs.id_aluno
            INNER JOIN professor p
                ON p.id_professor = cs.id_professor
            WHERE cs.id_chamado = ?
              AND cs.id_professor = ?
        `, [idChamado, idProfessor]);

        if (chamados.length === 0) {
            return res.status(404).json({
                erro: "Chamado não encontrado."
            });
        }

        const [mensagens] = await banco.execute(`
            SELECT
                id_mensagem AS id,
                remetente,
                mensagem,
                data_envio AS data
            FROM mensagem_chamado
            WHERE id_chamado = ?
            ORDER BY data_envio ASC, id_mensagem ASC
        `, [idChamado]);

        return res.json({
            chamado: chamados[0],
            mensagens: [
                {
                    id: null,
                    remetente: "aluno",
                    mensagem: chamados[0].descricao,
                    data: chamados[0].data_abertura
                },
                ...mensagens
            ]
        });

    } catch (erro) {
        console.error("Erro ao carregar conversa:", erro);

        return res.status(500).json({
            erro: "Não foi possível carregar a conversa."
        });
    }
});

// Professor responde ao chamado do aluno
router.post(
    "/professor/suporte/:id/mensagens",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        let conexao;

        try {
            const idProfessor = req.session.usuario.id;
            const idChamado = Number(req.params.id);
            const mensagem = req.body.mensagem?.trim();

            if (!Number.isInteger(idChamado) || idChamado <= 0) {
                return res.status(400).json({
                    erro: "Chamado inválido."
                });
            }

            if (!mensagem || mensagem.length < 1) {
                return res.status(400).json({
                    erro: "Digite uma mensagem."
                });
            }

            conexao = await banco.getConnection();
            await conexao.beginTransaction();

            // Confirmar que o chamado pertence ao professor
            const [chamados] = await conexao.execute(`
                SELECT id_aluno, status
                FROM chamado_suporte
                WHERE id_chamado = ?
                  AND id_professor = ?
                FOR UPDATE
            `, [idChamado, idProfessor]);

            if (chamados.length === 0) {
                await conexao.rollback();

                return res.status(404).json({
                    erro: "Chamado não encontrado."
                });
            }

            if (chamados[0].status === "resolvido") {
                await conexao.rollback();

                return res.status(403).json({
                    erro: "Este chamado já foi resolvido. Não é possível enviar novas mensagens."
                });
            }

            const idAluno = chamados[0].id_aluno;

            // Salvar resposta do professor
            await conexao.execute(`
                INSERT INTO mensagem_chamado
                    (id_chamado, remetente, mensagem)
                VALUES (?, 'professor', ?)
            `, [idChamado, mensagem]);

            // Atualizar status do chamado
            if (chamados[0].status !== "resolvido") {
                await conexao.execute(`
                    UPDATE chamado_suporte
                    SET status = 'em_atendimento'
                    WHERE id_chamado = ?
                `, [idChamado]);
            }

            // Notificar o aluno sobre a resposta
            await conexao.execute(`
                INSERT INTO notificacao
                    (id_aluno, titulo, mensagem)
                VALUES (?, ?, ?)
            `, [
                idAluno,
                "Nova resposta do professor",
                `Seu professor respondeu ao seu chamado: ${mensagem}`
            ]);

            await conexao.commit();

            return res.status(201).json({
                mensagem: "Resposta enviada com sucesso!"
            });

        } catch (erro) {
            if (conexao) {
                await conexao.rollback();
            }

            console.error("Erro ao responder chamado:", erro);

            return res.status(500).json({
                erro: "Não foi possível enviar a resposta."
            });

        } finally {
            if (conexao) {
                conexao.release();
            }
        }
    }
);

// Professor exclui definitivamente um chamado
router.delete(
    "/professor/suporte/:id",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        try {
            const idProfessor = req.session.usuario.id;
            const idChamado = Number(req.params.id);

            if (!Number.isInteger(idChamado) || idChamado <= 0) {
                return res.status(400).json({
                    erro: "Chamado inválido."
                });
            }

            const [resultado] = await banco.execute(`
                DELETE FROM chamado_suporte
                WHERE id_chamado = ?
                  AND id_professor = ?
            `, [idChamado, idProfessor]);

            if (resultado.affectedRows === 0) {
                return res.status(404).json({
                    erro: "Chamado não encontrado."
                });
            }

            return res.json({
                mensagem: "Chamado excluído com sucesso!"
            });

        } catch (erro) {
            console.error("Erro ao excluir chamado:", erro);

            return res.status(500).json({
                erro: "Não foi possível excluir o chamado."
            });
        }
    }
);

// ==========================================
// CONVERSA, EDIÇÃO E RESOLUÇÃO DOS CHAMADOS
// ==========================================

// ALUNO: consultar conversa
router.get(
    "/aluno/suporte/:id/mensagens",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);
       
            const [chamados] = await banco.execute(`
                SELECT
                    cs.id_chamado AS id,
                    cs.assunto AS assunto,
                    cs.descricao AS descricao,
                    cs.data_abertura AS data,
                    cs.status AS status,

                    a.nome AS nomeAluno,

                    COALESCE(p.nome, pc.nome) AS nomeProfessor

                FROM chamado_suporte cs

                INNER JOIN aluno a
                    ON a.id_aluno = cs.id_aluno

                LEFT JOIN professor p
                    ON p.id_professor = cs.id_professor

                LEFT JOIN curso c
                    ON c.nome_curso = cs.curso

                LEFT JOIN professor pc
                    ON pc.id_professor = c.id_professor

                WHERE cs.id_chamado = ?
                AND cs.id_aluno = ?

                LIMIT 1
            `, [idChamado, idAluno]);

            if (!chamados.length) {
                return res.status(404).json({ erro: "Chamado não encontrado." });
            }

            const [mensagens] = await banco.execute(`
                SELECT
                    id_mensagem AS id,
                    remetente,
                    mensagem,
                    DATE_FORMAT(data_envio, '%d/%m/%Y %H:%i') AS data
                FROM mensagem_chamado
                WHERE id_chamado = ?
                ORDER BY data_envio ASC, id_mensagem ASC
            `, [idChamado]);

            return res.json({
                chamado: chamados[0],
                mensagens: [
                    {
                        id: null,
                        remetente: "aluno",
                        mensagem: chamados[0].descricao,
                        data: chamados[0].data
                    },
                    ...mensagens
                ]
            });

        } catch (erro) {
            console.error("Erro ao consultar conversa do aluno:", erro);
            return res.status(500).json({
                erro: "Não foi possível carregar a conversa."
            });
        }
    }
);

// ALUNO: responder ao professor
router.post(
    "/aluno/suporte/:id/mensagens",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        let conexao;

        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);
            const mensagem = req.body.mensagem?.trim();

            if (!mensagem) {
                return res.status(400).json({ erro: "Digite uma mensagem." });
            }

            conexao = await banco.getConnection();
            await conexao.beginTransaction();

            const [chamados] = await conexao.execute(`
                SELECT id_professor, status
                FROM chamado_suporte
                WHERE id_chamado = ? AND id_aluno = ?
                FOR UPDATE
            `, [idChamado, idAluno]);

            if (!chamados.length) {
                await conexao.rollback();
                return res.status(404).json({ erro: "Chamado não encontrado." });
            }

            if (chamados[0].status === "resolvido") {
                await conexao.rollback();
                return res.status(403).json({
                    erro: "Este chamado já foi resolvido. Não é possível enviar mensagens."
                });
            }

            await conexao.execute(`
                INSERT INTO mensagem_chamado
                    (id_chamado, remetente, mensagem)
                VALUES (?, 'aluno', ?)
            `, [idChamado, mensagem.slice(0, 2000)]);

            if (chamados[0].id_professor) {
                await conexao.execute(`
                    INSERT INTO notificacao
                        (id_professor, id_chamado, titulo, mensagem)
                    VALUES (?, ?, ?, ?)
                `, [
                    chamados[0].id_professor,
                    idChamado,
                    "Nova mensagem de aluno",
                    "Um aluno enviou uma nova mensagem em um chamado."
                ]);
            }

            await conexao.commit();

            return res.status(201).json({
                mensagem: "Mensagem enviada com sucesso!"
            });

        } catch (erro) {
            if (conexao) await conexao.rollback();

            console.error("Erro ao responder chamado:", erro);
            return res.status(500).json({
                erro: "Não foi possível enviar a mensagem."
            });

        } finally {
            if (conexao) conexao.release();
        }
    }
);

// ALUNO: editar a descrição inicial do próprio chamado
router.patch(
    "/aluno/suporte/:id/mensagem-inicial",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);
            const mensagem = req.body.mensagem?.trim();

            if (!mensagem) {
                return res.status(400).json({ erro: "Digite uma mensagem." });
            }

            const [resultado] = await banco.execute(`
                UPDATE chamado_suporte
                SET descricao = ?
                WHERE id_chamado = ?
                  AND id_aluno = ?
                  AND status <> 'resolvido'
            `, [mensagem.slice(0, 2000), idChamado, idAluno]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Chamado não encontrado ou já resolvido."
                });
            }

            return res.json({ mensagem: "Mensagem editada com sucesso!" });

        } catch (erro) {
            console.error("Erro ao editar mensagem inicial:", erro);
            return res.status(500).json({
                erro: "Não foi possível editar a mensagem."
            });
        }
    }
);

// ALUNO: editar uma resposta própria
router.patch(
    "/aluno/suporte/:id/mensagens/:idMensagem",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);
            const idMensagem = Number(req.params.idMensagem);
            const mensagem = req.body.mensagem?.trim();

            if (!mensagem) {
                return res.status(400).json({ erro: "Digite uma mensagem." });
            }

            const [resultado] = await banco.execute(`
                UPDATE mensagem_chamado mc
                INNER JOIN chamado_suporte cs
                    ON cs.id_chamado = mc.id_chamado
                SET mc.mensagem = ?
                WHERE mc.id_mensagem = ?
                  AND mc.id_chamado = ?
                  AND mc.remetente = 'aluno'
                  AND cs.id_aluno = ?
                  AND cs.status <> 'resolvido'
            `, [mensagem.slice(0, 2000), idMensagem, idChamado, idAluno]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Mensagem não encontrada, não pertence a você ou o chamado já foi resolvido."
                });
            }

            return res.json({ mensagem: "Mensagem editada com sucesso!" });

        } catch (erro) {
            console.error("Erro ao editar mensagem do aluno:", erro);
            return res.status(500).json({
                erro: "Não foi possível editar a mensagem."
            });
        }
    }
);

// PROFESSOR: editar uma resposta própria
router.patch(
    "/professor/suporte/:id/mensagens/:idMensagem",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        try {
            const idProfessor = req.session.usuario.id;
            const idChamado = Number(req.params.id);
            const idMensagem = Number(req.params.idMensagem);
            const mensagem = req.body.mensagem?.trim();

            if (!mensagem) {
                return res.status(400).json({ erro: "Digite uma mensagem." });
            }

            const [resultado] = await banco.execute(`
                UPDATE mensagem_chamado mc
                INNER JOIN chamado_suporte cs
                    ON cs.id_chamado = mc.id_chamado
                SET mc.mensagem = ?
                WHERE mc.id_mensagem = ?
                  AND mc.id_chamado = ?
                  AND mc.remetente = 'professor'
                  AND cs.id_professor = ?
                  AND cs.status <> 'resolvido'
            `, [mensagem.slice(0, 2000), idMensagem, idChamado, idProfessor]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Mensagem não encontrada, não pertence a você ou o chamado já foi resolvido."
                });
            }

            return res.json({ mensagem: "Mensagem editada com sucesso!" });

        } catch (erro) {
            console.error("Erro ao editar mensagem do professor:", erro);
            return res.status(500).json({
                erro: "Não foi possível editar a mensagem."
            });
        }
    }
);

// ALUNO: marcar chamado como resolvido
router.patch(
    "/aluno/suporte/:id/resolver",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);

            const [resultado] = await banco.execute(`
                UPDATE chamado_suporte
                SET status = 'resolvido'
                WHERE id_chamado = ?
                  AND id_aluno = ?
                  AND status <> 'resolvido'
            `, [idChamado, idAluno]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Chamado não encontrado ou já resolvido."
                });
            }

            return res.json({ mensagem: "Chamado marcado como resolvido!" });

        } catch (erro) {
            console.error("Erro ao resolver chamado do aluno:", erro);
            return res.status(500).json({
                erro: "Não foi possível resolver o chamado."
            });
        }
    }
);

// ALUNO: excluir o próprio chamado
router.delete(
    "/aluno/suporte/:id",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idChamado = Number(req.params.id);

            if (!Number.isInteger(idChamado) || idChamado <= 0) {
                return res.status(400).json({
                    erro: "Chamado inválido."
                });
            }

            const [resultado] = await banco.execute(`
                DELETE FROM chamado_suporte
                WHERE id_chamado = ?
                  AND id_aluno = ?
            `, [idChamado, idAluno]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Chamado não encontrado."
                });
            }

            return res.json({
                mensagem: "Chamado excluído com sucesso!"
            });

        } catch (erro) {
            console.error("Erro ao excluir chamado do aluno:", erro);

            return res.status(500).json({
                erro: "Não foi possível excluir o chamado."
            });
        }
    }
);

// PROFESSOR: marcar chamado como resolvido
router.patch(
    "/professor/suporte/:id/resolver",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        try {
            const idProfessor = req.session.usuario.id;
            const idChamado = Number(req.params.id);

            const [resultado] = await banco.execute(`
                UPDATE chamado_suporte
                SET status = 'resolvido'
                WHERE id_chamado = ?
                  AND id_professor = ?
                  AND status <> 'resolvido'
            `, [idChamado, idProfessor]);

            if (!resultado.affectedRows) {
                return res.status(404).json({
                    erro: "Chamado não encontrado ou já resolvido."
                });
            }

            return res.json({ mensagem: "Chamado marcado como resolvido!" });

        } catch (erro) {
            console.error("Erro ao resolver chamado do professor:", erro);
            return res.status(500).json({
                erro: "Não foi possível resolver o chamado."
            });
        }
    }
);

module.exports = router;