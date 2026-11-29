const express = require("express");
const router = express.Router();

const banco = require("../config/database");

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const {
    exigirLogin,
    exigirAluno
} = require("../middlewares/autenticacao");

const {
    registrarXpProfessor
} = require("../services/gamificacao-professor.service");

const {
    generate: gerarPdfCertificado
} = require("../certificados/gerar-pdf.cjs");

// Diretório privado dos certificados
const pastaCertificados = process.env.CERTIFICADOS_DIR
    ? path.resolve(process.env.CERTIFICADOS_DIR)
    : path.join(
        __dirname,
        "..",
        "..",
        "uploads",
        "storage-privado",
        "certificados"
    );

fs.mkdirSync(pastaCertificados, { recursive: true });

// Marcar uma aula como concluída e atualizar o progresso do curso
router.post(
    "/aluno/aulas/:id/concluir",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        const conexao = await banco.getConnection();
        let caminhoPdfGerado = null;
        let transacaoConfirmada = false;

        try {
            const idAluno = req.session.usuario.id;
            const idAula = Number(req.params.id);

            if (!Number.isInteger(idAula) || idAula <= 0) {
                return res.status(400).json({
                    erro: "ID da aula inválido."
                });
            }

            await conexao.beginTransaction();

            // Descobrir o curso e seu professor responsável.
            const [aulas] = await conexao.execute(`
                SELECT
                    a.id_aula,
                    m.id_curso,
                    c.id_professor
                FROM aula a
                INNER JOIN modulo m
                    ON m.id_modulo = a.id_modulo
                INNER JOIN curso c
                    ON c.id_curso = m.id_curso
                WHERE a.id_aula = ?
            `, [idAula]);

            if (!aulas.length) {
                await conexao.rollback();

                return res.status(404).json({
                    erro: "Aula não encontrada."
                });
            }

            const idCurso = aulas[0].id_curso;

            // Verificar se o aluno está matriculado nesse curso.
            const [matriculas] = await conexao.execute(`
                SELECT
                    m.id_matricula,
                    m.data_matricula,
                    c.certificado AS tipoCertificado,
                    c.nome_curso,
                    c.area_tematica,
                    c.carga_horaria,
                    c.nivel,
                    al.nome AS nome_aluno,
                    al.cpf AS cpf_aluno,
                    p.nome AS nome_professor
                FROM matricula m
                INNER JOIN curso c
                    ON c.id_curso = m.id_curso
                INNER JOIN aluno al
                    ON al.id_aluno = m.id_aluno
                INNER JOIN professor p
                    ON p.id_professor = c.id_professor
                WHERE m.id_aluno = ?
                AND m.id_curso = ?
            `, [idAluno, idCurso]);

            if (!matriculas.length) {
                await conexao.rollback();

                return res.status(403).json({
                    erro: "Você não está matriculado neste curso."
                });
            }

            // Registrar a conclusão sem duplicar a mesma aula.
            await conexao.execute(`
                INSERT IGNORE INTO aula_concluida (
                    id_aluno,
                    id_aula
                )
                VALUES (?, ?)
            `, [idAluno, idAula]);

            // Contar todas as aulas do curso.
            const [totais] = await conexao.execute(`
                SELECT COUNT(*) AS total
                FROM modulo m
                INNER JOIN aula a ON a.id_modulo = m.id_modulo
                WHERE m.id_curso = ?
            `, [idCurso]);

            // Contar as aulas concluídas pelo aluno nesse curso.
            const [concluidas] = await conexao.execute(`
                SELECT COUNT(*) AS total
                FROM aula_concluida ac
                INNER JOIN aula a ON a.id_aula = ac.id_aula
                INNER JOIN modulo m ON m.id_modulo = a.id_modulo
                WHERE ac.id_aluno = ?
                  AND m.id_curso = ?
            `, [idAluno, idCurso]);

            const totalAulas = Number(totais[0].total);
            const totalConcluidas = Number(concluidas[0].total);

            const progresso = totalAulas > 0
                ? Math.round((totalConcluidas / totalAulas) * 100)
                : 0;

            // Verificar se todos os quizzes do curso foram aprovados.
            const [resumoQuizzes] = await conexao.execute(`
                SELECT COUNT(*) AS total
                FROM modulo m
                INNER JOIN aula a
                    ON a.id_modulo = m.id_modulo
                WHERE m.id_curso = ?
                AND a.tipo = 'quiz'
            `, [idCurso]);

            const totalQuizzes = Number(resumoQuizzes[0].total);

            // Curso sem quizzes: não bloqueia a aprovação.
            let todosQuizzesAprovados = totalQuizzes === 0;

            if (totalQuizzes > 0) {
                const [configuracoes] = await conexao.execute(`
                    SELECT configuracao
                    FROM configuracoes_niveis
                    WHERE id_config = 1
                    LIMIT 1
                `);

                if (!configuracoes.length) {
                    throw new Error("Configurações dos níveis não encontradas.");
                }

                const configuracao = typeof configuracoes[0].configuracao === "string"
                    ? JSON.parse(configuracoes[0].configuracao)
                    : configuracoes[0].configuracao;

                const nivel = String(matriculas[0].nivel || "")
                    .trim()
                    .toLowerCase();

                const percentualAprovacao = Number(
                    configuracao?.[nivel]?.aprovacao
                );

                if (
                    !Number.isFinite(percentualAprovacao) ||
                    percentualAprovacao < 0 ||
                    percentualAprovacao > 100
                ) {
                    throw new Error("Limite de aprovação inválido para o nível do curso.");
                }

                const notaMinima = percentualAprovacao / 10;

                const [resultadoAprovacao] = await conexao.execute(`
                    SELECT COUNT(*) AS aprovados
                    FROM modulo m
                    INNER JOIN aula a
                        ON a.id_modulo = m.id_modulo
                    INNER JOIN quiz_resultado_aluno qra
                        ON qra.id_aula = a.id_aula
                    AND qra.id_aluno = ?
                    WHERE m.id_curso = ?
                    AND a.tipo = 'quiz'
                    AND qra.melhor_nota >= ?
                `, [idAluno, idCurso, notaMinima]);

                todosQuizzesAprovados =
                    Number(resultadoAprovacao[0].aprovados) === totalQuizzes;
            }

            const cursoAprovado =
                progresso >= 100 && todosQuizzesAprovados;
            
            // Garantir que o aluno tenha um registro de gamificação.
            await conexao.execute(`
                INSERT IGNORE INTO gamificacao_aluno (id_aluno)
                VALUES (?)
            `, [idAluno]);

            // Conceder 30 XP pela conclusão desta aula, sem duplicar.
            const [xpAula] = await conexao.execute(`
                INSERT IGNORE INTO historico_xp (
                    id_aluno,
                    quantidade,
                    motivo,
                    chave_evento
                )
                VALUES (?, 30, 'Aula concluída', ?)
            `, [idAluno, `aula-${idAula}`]);

            if (xpAula.affectedRows > 0) {
                await conexao.execute(`
                    UPDATE gamificacao_aluno
                    SET xp = xp + 30
                    WHERE id_aluno = ?
                `, [idAluno]);
            }

            // Conceder 100 XP ao concluir o curso, apenas uma vez.
            if (cursoAprovado) {
                const [xpCurso] = await conexao.execute(`
                    INSERT IGNORE INTO historico_xp (
                        id_aluno,
                        quantidade,
                        motivo,
                        chave_evento
                    )
                    VALUES (?, 100, 'Curso concluído', ?)
                `, [idAluno, `curso-concluido-${idCurso}`]);

                if (xpCurso.affectedRows > 0) {
                    await conexao.execute(`
                        UPDATE gamificacao_aluno
                        SET xp = xp + 100
                        WHERE id_aluno = ?
                    `, [idAluno]);
                }
            }

            // Atualizar o progresso e o último acesso da matrícula.
            await conexao.execute(`
                UPDATE matricula
                SET progresso = ?,
                    situacao = CASE
                        WHEN ? = 1 THEN 'aprovado'
                        ELSE situacao
                    END,
                    ultimo_acesso = NOW()
                WHERE id_aluno = ?
                AND id_curso = ?
            `, [progresso, cursoAprovado ? 1 : 0, idAluno, idCurso]);

            // Conceder 25 XP ao professor pela conclusão do curso.
            if (cursoAprovado) {
                await registrarXpProfessor(
                    conexao,
                    aulas[0].id_professor,
                    25,
                    "Aluno concluiu o curso",
                    `conclusao:${matriculas[0].id_matricula}`
                );
            }

            // Emitir certificado automaticamente quando o curso for concluído.
            let certificadoEmitido = false;

            if (
                cursoAprovado &&
                matriculas[0].tipoCertificado !== "Sem Certificado"
            ) {
                // Verificar se já existe certificado para esta matrícula.
                const [certificadosExistentes] = await conexao.execute(`
                    SELECT id_certificado
                    FROM certificado
                    WHERE id_matricula = ?
                    LIMIT 1
                    FOR UPDATE
                `, [matriculas[0].id_matricula]);

                // Emitir somente se ainda não existir certificado.
                if (certificadosExistentes.length === 0) {
                    const [modulosCertificado] = await conexao.execute(`
                        SELECT
                            titulo,
                            carga_horaria
                        FROM modulo
                        WHERE id_curso = ?
                        ORDER BY ordem, id_modulo
                    `, [idCurso]);

                    const modulos = modulosCertificado.map(modulo => ({
                        titulo: modulo.titulo,
                        horas: Number(modulo.carga_horaria)
                    }));

                    const cargaHorariaTotal = modulos.reduce(
                        (total, modulo) => total + modulo.horas,
                        0
                    );

                    const cargaHorariaCurso = Number(matriculas[0].carga_horaria);

                    if (
                        modulos.length === 0 ||
                        modulos.some(modulo => !Number.isFinite(modulo.horas) || modulo.horas <= 0) ||
                        Math.abs(cargaHorariaTotal - cargaHorariaCurso) > 0.01
                    ) {
                        throw new Error(
                            "As cargas horárias dos módulos não correspondem à carga horária do curso."
                        );
                    }

                    const cpfNumeros = String(matriculas[0].cpf_aluno || "")
                        .replace(/\D/g, "");

                    if (cpfNumeros.length !== 11) {
                        throw new Error(
                            "Não foi possível emitir o certificado: CPF do aluno não encontrado ou inválido."
                        );
                    }

                    const cpfMascarado = `***.***.***-${cpfNumeros.slice(-2)}`;

                    const codigoValidacao = crypto.randomUUID();

                    const dataEmissao = new Date().toISOString().slice(0, 10);

                    const dataInicio = new Date(matriculas[0].data_matricula)
                        .toISOString()
                        .slice(0, 10);

                    const ambienteDemonstracao = process.env.NODE_ENV !== "production";

                    const urlPublica = (
                        process.env.CERTIFICADO_PUBLIC_URL ||
                        (ambienteDemonstracao ? "http://localhost:3000" : "")
                    ).replace(/\/+$/, "");

                    if (!urlPublica) {
                        throw new Error(
                            "Configure CERTIFICADO_PUBLIC_URL antes de emitir certificados."
                        );
                    }

                    const nivelCertificado = String(matriculas[0].nivel || "")
                        .trim()
                        .toLowerCase();

                    if (!["operacional", "estrategico", "expert"].includes(nivelCertificado)) {
                        throw new Error(
                            "O nível do curso não corresponde a um nível válido de certificado."
                        );
                    }

                    const dadosSnapshot = {
                        schemaVersion: "2.0",
                        nivel: nivelCertificado,
                        demo: ambienteDemonstracao,

                        alunoNome: matriculas[0].nome_aluno,
                        cpfMascarado,

                        cursoTitulo: matriculas[0].nome_curso,
                        area: matriculas[0].area_tematica,
                        professorNome: matriculas[0].nome_professor,

                        cargaHoraria: cargaHorariaCurso,
                        dataInicio,
                        dataConclusao: dataEmissao,
                        dataEmissao,

                        codigo: codigoValidacao,

                        verificationUrl:
                            `${urlPublica}/api/certificados/validar/${codigoValidacao}`,

                        razaoSocial: process.env.INSTITUICAO_RAZAO_SOCIAL || "",
                        cnpj: process.env.INSTITUICAO_CNPJ || "",

                        criterios:
                            "Conclusão integral das aulas e aprovação na avaliação cadastrada para o curso.",

                        modulos
                    };

                    const [resultadoCertificado] = await conexao.execute(`
                        INSERT INTO certificado (
                            id_matricula,
                            codigo_validacao,
                            versao_conclusao,
                            status,
                            versao_template,
                            dados_snapshot
                        )
                        VALUES (?, ?, 1, 'emitido', ?, ?)
                    `, [
                        matriculas[0].id_matricula,
                        codigoValidacao,
                        "2.0.0",
                        JSON.stringify(dadosSnapshot)
                    ]);

                    if (resultadoCertificado.affectedRows > 0) {
                        caminhoPdfGerado = path.join(
                            pastaCertificados,
                            `${codigoValidacao}.pdf`
                        );

                        try {
                            const resultadoPdf = await gerarPdfCertificado(
                                dadosSnapshot,
                                caminhoPdfGerado
                            );

                            const hashPdf = crypto
                                .createHash("sha256")
                                .update(fs.readFileSync(caminhoPdfGerado))
                                .digest("hex");

                            await conexao.execute(`
                                UPDATE certificado
                                SET
                                    versao_template = ?,
                                    hash_pdf = ?,
                                    caminho_pdf = ?
                                WHERE id_certificado = ?
                            `, [
                                resultadoPdf.versaoTemplate,
                                hashPdf,
                                caminhoPdfGerado,
                                resultadoCertificado.insertId
                            ]);

                        } catch (erro) {
                            if (fs.existsSync(caminhoPdfGerado)) {
                                fs.unlinkSync(caminhoPdfGerado);
                            }

                            throw erro;
                        }
                    }

                    certificadoEmitido = resultadoCertificado.affectedRows > 0;

                    if (certificadoEmitido) {
                        await conexao.execute(`
                            INSERT INTO historico_certificado (
                                id_certificado,
                                status_anterior,
                                status_novo,
                                motivo,
                                autor_emissao
                            )
                            VALUES (?, NULL, 'emitido', ?, ?)
                        `, [
                            resultadoCertificado.insertId,
                            "Emissão automática após conclusão do curso",
                            "Sistema"
                        ]);
                    }
                }
            }

            await conexao.commit();

            transacaoConfirmada = true;

            return res.json({
                sucesso: true,
                mensagem: "Aula concluída com sucesso.",
                progresso,
                aulasConcluidas: totalConcluidas,
                totalAulas
            });

            } catch (erro) {
                if (!transacaoConfirmada) {
                    try {
                        await conexao.rollback();
                    } catch (erroRollback) {
                        console.error("Erro ao desfazer transação:", erroRollback);
                    }

                    if (
                        caminhoPdfGerado &&
                        fs.existsSync(caminhoPdfGerado)
                    ) {
                        try {
                            fs.unlinkSync(caminhoPdfGerado);
                        } catch (erroArquivo) {
                            console.error(
                                "Erro ao remover PDF da emissão:",
                                erroArquivo
                            );
                        }
                    }
                }

            console.error("Erro ao concluir aula:", erro);

            return res.status(500).json({
                erro: "Não foi possível registrar a conclusão da aula."
            });

        } finally {
            conexao.release();
        }
    }
);

// Consultar a posição salva de um vídeo.
router.get("/aluno/aulas/:id/progresso-video", exigirLogin, exigirAluno, async (req, res) => {
    try {
        const idAluno = req.session.usuario.id;
        const idAula = Number(req.params.id);

        if (!Number.isInteger(idAula) || idAula <= 0) {
            return res.status(400).json({
                erro: "Identificador da aula inválido."
            });
        }

        const [aulas] = await banco.execute(`
            SELECT a.id_aula
            FROM aula a
            INNER JOIN modulo m ON m.id_modulo = a.id_modulo
            INNER JOIN matricula ma ON ma.id_curso = m.id_curso
            WHERE a.id_aula = ?
              AND a.tipo = 'video'
              AND ma.id_aluno = ?
            LIMIT 1
        `, [idAula, idAluno]);

        if (!aulas.length) {
            return res.status(404).json({
                erro: "Vídeo não encontrado ou acesso não autorizado."
            });
        }

        const [resultados] = await banco.execute(`
            SELECT posicao_segundos
            FROM progresso_video_aluno
            WHERE id_aluno = ? AND id_aula = ?
            LIMIT 1
        `, [idAluno, idAula]);

        return res.json({
            posicao: resultados.length
                ? Number(resultados[0].posicao_segundos)
                : 0
        });

    } catch (erro) {
        console.error("Erro ao consultar posição do vídeo:", erro);

        return res.status(500).json({
            erro: "Não foi possível consultar a posição do vídeo."
        });
    }
});

// Salvar a posição atual de um vídeo.
router.put("/aluno/aulas/:id/progresso-video", exigirLogin, exigirAluno, async (req, res) => {
    try {
        const idAluno = req.session.usuario.id;
        const idAula = Number(req.params.id);
        const posicao = Number(req.body.posicao);

        if (
            !Number.isInteger(idAula) ||
            idAula <= 0 ||
            !Number.isFinite(posicao) ||
            posicao < 0
        ) {
            return res.status(400).json({
                erro: "Dados de progresso inválidos."
            });
        }

        const [aulas] = await banco.execute(`
            SELECT a.id_aula
            FROM aula a
            INNER JOIN modulo m ON m.id_modulo = a.id_modulo
            INNER JOIN matricula ma ON ma.id_curso = m.id_curso
            WHERE a.id_aula = ?
              AND a.tipo = 'video'
              AND ma.id_aluno = ?
            LIMIT 1
        `, [idAula, idAluno]);

        if (!aulas.length) {
            return res.status(404).json({
                erro: "Vídeo não encontrado ou acesso não autorizado."
            });
        }

        await banco.execute(`
            INSERT INTO progresso_video_aluno (
                id_aluno,
                id_aula,
                posicao_segundos
            )
            VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE
                posicao_segundos = VALUES(posicao_segundos),
                data_atualizacao = CURRENT_TIMESTAMP
        `, [idAluno, idAula, Math.floor(posicao)]);

        return res.json({
            sucesso: true,
            posicao: Math.floor(posicao)
        });

    } catch (erro) {
        console.error("Erro ao salvar posição do vídeo:", erro);

        return res.status(500).json({
            erro: "Não foi possível salvar a posição do vídeo."
        });
    }
});

module.exports = router;