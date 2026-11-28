const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirLogin } = require("../middlewares/autenticacao");

// ==========================================
// NOTIFICAÇÕES
// ==========================================

 // Criar uma notificação para um usuário
router.post("/notificacoes", exigirLogin, async (req, res) => {
    try {
        const { titulo, mensagem, destinatarioTipo, destinatarioId } = req.body;

        if (!titulo || !mensagem || !destinatarioTipo || !destinatarioId) {
            return res.status(400).json({
                erro: "Informe título, mensagem e destinatário."
            });
        }

        if (!["aluno", "professor"].includes(destinatarioTipo)) {
            return res.status(400).json({
                erro: "Tipo de destinatário inválido."
            });
        }

        const id = Number(destinatarioId);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                erro: "Destinatário inválido."
            });
        }

        const coluna = destinatarioTipo === "aluno"
            ? "id_aluno"
            : "id_professor";

        const [resultado] = await banco.execute(
            `INSERT INTO notificacao (${coluna}, titulo, mensagem)
             VALUES (?, ?, ?)`,
            [id, String(titulo).trim(), String(mensagem).trim()]
        );

        return res.status(201).json({
            mensagem: "Notificação criada.",
            id: resultado.insertId
        });

    } catch (erro) {
        console.error("Erro ao criar notificação:", erro);

        return res.status(500).json({
            erro: "Não foi possível criar a notificação."
        });
    }
});

// Listar notificações do usuário autenticado
router.get("/notificacoes", exigirLogin, async (req, res) => {
    try {
        const usuario = req.session.usuario;

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : usuario.tipo === "professor"
                ? "id_professor"
                : null;

        if (!coluna) {
            return res.status(403).json({
                erro: "Tipo de usuário não permitido."
            });
        }

        const [notificacoes] = await banco.execute(`
            SELECT
                id_notificacao AS id,
                titulo,
                mensagem,
                data_envio AS data,
                lida
            FROM notificacao
            WHERE ${coluna} = ?
            ORDER BY data_envio DESC, id_notificacao DESC
        `, [usuario.id]);

        return res.json(notificacoes);

    } catch (erro) {
        console.error("Erro ao listar notificações:", erro);

        return res.status(500).json({
            erro: "Não foi possível carregar as notificações."
        });
    }
});

// Marcar uma notificação como lida
router.patch("/notificacoes/:id/lida", exigirLogin, async (req, res) => {
    let conexao;

    try {
        const usuario = req.session.usuario;

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : usuario.tipo === "professor"
                ? "id_professor"
                : null;

        if (!coluna) {
            return res.status(403).json({
                erro: "Tipo de usuário não permitido."
            });
        }

        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                erro: "Notificação inválida."
            });
        }

        conexao = await banco.getConnection();
        await conexao.beginTransaction();

        // Verificar se a notificação existe e pertence ao usuário.
        const [notificacoes] = await conexao.execute(`
            SELECT id_notificacao
            FROM notificacao
            WHERE id_notificacao = ?
            AND ${coluna} = ?
        `, [id, usuario.id]);

        if (notificacoes.length === 0) {
            await conexao.rollback();

            return res.status(404).json({
                erro: "Notificação não encontrada."
            });
        }

        // Marcar como lida, mesmo que ela já estivesse lida.
        await conexao.execute(`
            UPDATE notificacao
            SET lida = TRUE
            WHERE id_notificacao = ?
            AND ${coluna} = ?
        `, [id, usuario.id]);

        // Se for uma notificação de suporte, atualizar o chamado.
        // Somente chamados ainda abertos passam para o status "lido".
        if (usuario.tipo === "professor") {
            const [atualizacao] = await conexao.execute(`
                UPDATE chamado_suporte cs
                INNER JOIN notificacao n
                    ON n.id_chamado = cs.id_chamado
                SET cs.status = 'lido'
                WHERE n.id_notificacao = ?
                AND n.id_professor = ?
                AND n.id_chamado IS NOT NULL
                AND cs.status = 'aberto'
            `, [id, usuario.id]);

        // Avisar o aluno quando o professor ler o chamado
        if (atualizacao.affectedRows > 0) {
            await conexao.execute(`
                INSERT INTO notificacao
                    (id_aluno, titulo, mensagem)
                SELECT
                    cs.id_aluno,
                    'Chamado lido pelo professor',
                    'O professor leu seu chamado de suporte.'
                FROM chamado_suporte cs
                INNER JOIN notificacao n
                    ON n.id_chamado = cs.id_chamado
                WHERE n.id_notificacao = ?
                AND n.id_professor = ?
            `, [id, usuario.id]);
        }
    }

        await conexao.commit();

        return res.json({
            mensagem: "Notificação marcada como lida."
        });

    } catch (erro) {
        if (conexao) {
            await conexao.rollback();
        }

        console.error("Erro ao marcar notificação:", erro);

        return res.status(500).json({
            erro: "Não foi possível atualizar a notificação."
        });

    } finally {
        if (conexao) {
            conexao.release();
        }
    }
});

// Excluir uma notificação
router.delete("/notificacoes/:id", exigirLogin, async (req, res) => {
    try {
        const usuario = req.session.usuario;
        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : usuario.tipo === "professor"
                ? "id_professor"
                : null;

        if (!coluna) {
            return res.status(403).json({
                erro: "Tipo de usuário não permitido."
            });
        }

        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                erro: "Notificação inválida."
            });
        }

        const [resultado] = await banco.execute(`
            DELETE FROM notificacao
            WHERE id_notificacao = ? AND ${coluna} = ?
        `, [id, usuario.id]);

        if (resultado.affectedRows === 0) {
            return res.status(404).json({
                erro: "Notificação não encontrada."
            });
        }

        return res.json({
            mensagem: "Notificação excluída."
        });

    } catch (erro) {
        console.error("Erro ao excluir notificação:", erro);

        return res.status(500).json({
            erro: "Não foi possível excluir a notificação."
        });
    }
});

// Excluir todas as notificações do usuário
router.delete("/notificacoes", exigirLogin, async (req, res) => {
    try {
        const usuario = req.session.usuario;
        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : usuario.tipo === "professor"
                ? "id_professor"
                : null;

        if (!coluna) {
            return res.status(403).json({
                erro: "Tipo de usuário não permitido."
            });
        }

        await banco.execute(`
            DELETE FROM notificacao
            WHERE ${coluna} = ?
        `, [usuario.id]);

        return res.json({
            mensagem: "Todas as notificações foram excluídas."
        });

    } catch (erro) {
        console.error("Erro ao excluir notificações:", erro);

        return res.status(500).json({
            erro: "Não foi possível excluir as notificações."
        });
    }
});

module.exports = router;