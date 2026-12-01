const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const {
    exigirLogin,
    exigirAluno
} = require("../middlewares/autenticacao");

const {
    registrarXpProfessor
} = require("../services/gamificacao-professor.service");

// Consultar matrículas do aluno
router.get(
    "/aluno/matriculas",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;

            const [matriculas] = await banco.execute(`
                SELECT
                    av.nota AS avaliacaoAluno,
                    m.id_matricula AS idMatricula,
                    m.id_curso AS id,
                    c.nome_curso AS nome,
                    c.subtitulo AS subtitulo,
                    c.area_tematica AS area,
                    c.area_tematica AS categoria,
                    c.imagem_url AS imagem,
                    c.carga_horaria AS cargaHoraria,
                    c.nivel,
                    c.certificado AS tipoCertificado,
                    p.nome AS professor,
                    m.data_matricula AS dataMatricula,
                    m.ultimo_acesso AS ultimoAcesso,
                    m.progresso,
                    m.nota_final AS notaFinal,
                    m.situacao,
                    cert.id_certificado AS idCertificado,
                    cert.codigo_validacao AS codigoCertificado,
                    cert.data_emissao AS dataEmissaoCertificado,
                    cert.status AS statusCertificado
                FROM matricula m
                INNER JOIN curso c ON c.id_curso = m.id_curso
                INNER JOIN professor p ON p.id_professor = c.id_professor
                LEFT JOIN avaliacao av
                    ON av.id_matricula = m.id_matricula
                LEFT JOIN certificado cert
                    ON cert.id_certificado = (
                        SELECT c2.id_certificado
                        FROM certificado c2
                        WHERE c2.id_matricula = m.id_matricula
                            AND c2.status = 'emitido'
                        ORDER BY c2.versao_conclusao DESC,
                                c2.data_emissao DESC
                        LIMIT 1
                    )
                WHERE m.id_aluno = ?
                ORDER BY m.data_matricula DESC, m.id_matricula DESC
            `, [idAluno]);

            const cursos = matriculas.map((matricula) => {
                const progresso = Number(matricula.progresso) || 0;
                let status = "andamento";

                if (matricula.situacao === "aprovado" || progresso >= 100) {
                    status = "concluido";
                } else if (progresso <= 0) {
                    status = "nao-iniciado";
                }

                return {
                    ...matricula,
                    progresso,
                    cargaHoraria: Number(matricula.cargaHoraria) || 0,
                    ultimoAcesso: matricula.ultimoAcesso || null,
                    status,
                    certificado: matricula.codigoCertificado || null
                };
            });

            res.set("Cache-Control", "no-store");

            return res.json({
                sucesso: true,
                total: cursos.length,
                cursos
            });
        } catch (erro) {
            console.error("Erro ao consultar matrículas do aluno:", erro);

            return res.status(500).json({
                erro: "Não foi possível carregar suas matrículas."
            });
        }
    }
);

// Registrar ou atualizar avaliação de um curso
router.put(
    "/aluno/cursos/:id/avaliacao",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idCurso = Number(req.params.id);
            const nota = Number(req.body.nota);

            if (
                !Number.isInteger(idCurso) ||
                idCurso <= 0 ||
                !Number.isInteger(nota) ||
                nota < 1 ||
                nota > 5
            ) {
                return res.status(400).json({
                    erro: "Avaliação inválida. Selecione de 1 a 5 estrelas."
                });
            }

            // Verifica se o aluno está matriculado e concluiu o curso.
            const [matriculas] = await banco.execute(`
                SELECT
                    id_matricula,
                    progresso,
                    situacao
                FROM matricula
                WHERE id_aluno = ?
                  AND id_curso = ?
                LIMIT 1
            `, [idAluno, idCurso]);

            if (!matriculas.length) {
                return res.status(404).json({
                    erro: "Matrícula não encontrada."
                });
            }

            const matricula = matriculas[0];

            if (
                matricula.situacao !== "aprovado" &&
                Number(matricula.progresso) < 100
            ) {
                return res.status(409).json({
                    erro: "Você precisa concluir o curso antes de avaliá-lo."
                });
            }

            // Salva a primeira avaliação ou atualiza a existente.
            await banco.execute(`
                INSERT INTO avaliacao (
                    id_matricula,
                    nota
                )
                VALUES (?, ?)
                ON DUPLICATE KEY UPDATE
                    nota = VALUES(nota),
                    data_avaliacao = CURRENT_TIMESTAMP
            `, [
                matricula.id_matricula,
                nota
            ]);

            return res.json({
                sucesso: true,
                nota,
                mensagem: "Avaliação registrada com sucesso."
            });

        } catch (erro) {
            console.error("Erro ao registrar avaliação:", erro);

            return res.status(500).json({
                erro: "Não foi possível salvar sua avaliação."
            });
        }
    }
);

// Matricular aluno em um curso
router.post(
    "/aluno/matriculas",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idAluno = req.session.usuario.id;
            const idCurso = Number(req.body.id_curso);

            if (!Number.isInteger(idCurso) || idCurso <= 0) {
                return res.status(400).json({
                    erro: "ID do curso inválido."
                });
            }

            const [cursos] = await banco.execute(`
                SELECT id_curso, id_professor, preco
                FROM curso
                WHERE id_curso = ?
                  AND status = 'publicado'
            `, [idCurso]);

            if (!cursos.length) {
                return res.status(404).json({
                    erro: "Curso não encontrado ou indisponível."
                });
            }

            const preco = Number(cursos[0].preco);

            if (preco > 0) {
                const [compras] = await banco.execute(`
                    SELECT c.id_compra
                    FROM compra c
                    INNER JOIN item_compra i
                        ON i.id_compra = c.id_compra
                    WHERE c.id_aluno = ?
                      AND i.id_curso = ?
                      AND c.status = 'paga'
                    LIMIT 1
                `, [idAluno, idCurso]);

                if (!compras.length) {
                    return res.status(402).json({
                        erro: "É necessário confirmar o pagamento antes da matrícula."
                    });
                }
            }

            const [existentes] = await banco.execute(`
                SELECT id_matricula
                FROM matricula
                WHERE id_aluno = ?
                  AND id_curso = ?
                LIMIT 1
            `, [idAluno, idCurso]);

            if (existentes.length) {
                return res.status(409).json({
                    erro: "Você já está matriculado neste curso.",
                    id_matricula: existentes[0].id_matricula
                });
            }

            const [resultado] = await banco.execute(`
                INSERT INTO matricula (
                    id_aluno,
                    id_curso,
                    progresso,
                    situacao
                )
                VALUES (?, ?, 0, 'em_andamento')
            `, [idAluno, idCurso]);

            await registrarXpProfessor(
                banco,
                cursos[0].id_professor,
                10,
                "Matrícula recebida",
                `matricula:${resultado.insertId}`
            );

            await banco.execute(`
                INSERT IGNORE INTO gamificacao_aluno (id_aluno)
                VALUES (?)
            `, [idAluno]);

            const [xpMatricula] = await banco.execute(`
                INSERT IGNORE INTO historico_xp (
                    id_aluno,
                    quantidade,
                    motivo,
                    chave_evento
                )
                VALUES (?, 20, 'Matrícula em curso', ?)
            `, [idAluno, `matricula-${resultado.insertId}`]);

            const [totalMatriculas] = await banco.execute(`
                SELECT COUNT(*) AS total
                FROM matricula
                WHERE id_aluno = ?
            `, [idAluno]);

            const total = Number(totalMatriculas[0].total);
            const conquistasMatricula = [];

            if (total >= 1) {
                conquistasMatricula.push("matricula");
            }

            if (total >= 3) {
                conquistasMatricula.push("tres");
            }

            for (const codigo of conquistasMatricula) {
                const [existente] = await banco.execute(`
                    SELECT codigo_conquista
                    FROM conquista_aluno
                    WHERE id_aluno = ?
                      AND codigo_conquista = ?
                    LIMIT 1
                `, [idAluno, codigo]);

                if (existente.length === 0) {
                    await banco.execute(`
                        INSERT INTO conquista_aluno (
                            id_aluno,
                            codigo_conquista
                        )
                        VALUES (?, ?)
                    `, [idAluno, codigo]);
                }
            }

            if (xpMatricula.affectedRows > 0) {
                await banco.execute(`
                    UPDATE gamificacao_aluno
                    SET xp = xp + 20
                    WHERE id_aluno = ?
                `, [idAluno]);
            }

            return res.status(201).json({
                sucesso: true,
                mensagem: "Matrícula realizada com sucesso!",
                id_matricula: resultado.insertId
            });

        } catch (erro) {
            if (erro.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    erro: "Você já está matriculado neste curso."
                });
            }

            console.error("Erro ao matricular aluno:", erro);

            return res.status(500).json({
                erro: "Não foi possível realizar a matrícula."
            });
        }
    }
);

module.exports = router;