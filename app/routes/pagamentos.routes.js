const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const {
    exigirLogin,
    exigirAluno
} = require("../middlewares/autenticacao");

// Pagamento simulado — somente ambiente de testes
router.post(
    "/pagamentos/simular",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        if (
            process.env.NODE_ENV === "production" ||
            process.env.PAGAMENTO_SIMULADO !== "true"
        ) {
            return res.status(403).json({
                erro: "Pagamento simulado desabilitado."
            });
        }

        const conexao = await banco.getConnection();

        try {
            const idAluno = req.session.usuario.id;
            const idCurso = Number(req.body.id_curso);

            if (!Number.isInteger(idCurso) || idCurso <= 0) {
                return res.status(400).json({
                    erro: "ID do curso inválido."
                });
            }

            await conexao.beginTransaction();

            const [cursos] = await conexao.execute(`
                SELECT id_curso, nome_curso, preco
                FROM curso
                WHERE id_curso = ?
                  AND status = 'publicado'
            `, [idCurso]);

            if (!cursos.length) {
                await conexao.rollback();

                return res.status(404).json({
                    erro: "Curso não encontrado ou indisponível."
                });
            }

            const curso = cursos[0];
            const valor = Number(curso.preco);

            if (valor <= 0) {
                await conexao.rollback();

                return res.status(400).json({
                    erro: "Este curso não precisa de pagamento."
                });
            }

            const [matriculas] = await conexao.execute(`
                SELECT id_matricula
                FROM matricula
                WHERE id_aluno = ?
                  AND id_curso = ?
            `, [idAluno, idCurso]);

            if (matriculas.length) {
                await conexao.rollback();

                return res.status(409).json({
                    erro: "Você já está matriculado neste curso."
                });
            }

            const [comprasExistentes] = await conexao.execute(`
                SELECT c.id_compra
                FROM compra c
                INNER JOIN item_compra i
                    ON i.id_compra = c.id_compra
                WHERE c.id_aluno = ?
                  AND i.id_curso = ?
                  AND c.status = 'paga'
                LIMIT 1
            `, [idAluno, idCurso]);

            if (comprasExistentes.length) {
                await conexao.rollback();

                return res.json({
                    sucesso: true,
                    pagamento: "aprovado",
                    mensagem: "Este curso já possui pagamento confirmado."
                });
            }

            const [compra] = await conexao.execute(`
                INSERT INTO compra (
                    id_aluno,
                    valor_total,
                    status
                )
                VALUES (?, ?, 'paga')
            `, [idAluno, valor]);

            await conexao.execute(`
                INSERT INTO item_compra (
                    id_compra,
                    id_curso,
                    valor_unitario
                )
                VALUES (?, ?, ?)
            `, [compra.insertId, idCurso, valor]);

            await conexao.commit();

            return res.json({
                sucesso: true,
                pagamento: "aprovado",
                simulado: true,
                id_compra: compra.insertId,
                curso: curso.nome_curso,
                valor
            });

        } catch (erro) {
            await conexao.rollback();

            console.error("Erro no pagamento simulado:", erro);

            return res.status(500).json({
                erro: "Não foi possível simular o pagamento."
            });

        } finally {
            conexao.release();
        }
    }
);

module.exports = router;