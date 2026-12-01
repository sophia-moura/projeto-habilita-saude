const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirProfessor } = require("../middlewares/autenticacao");

// Listar cursos do professor autenticado
router.get("/professor/cursos", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const [cursos] = await banco.execute(`
            SELECT
                c.id_curso,
                c.nome_curso,
                c.nome_curso AS nome,
                c.subtitulo,
                c.descricao,
                c.area_tematica,
                c.publico_alvo,
                c.carga_horaria,
                c.nivel,
                c.certificado,
                c.checklist,
                c.imagem_url,
                c.preco,
                c.status,
                c.data_criacao,
                COALESCE(v.vendas, 0) AS vendas,
                COALESCE(av.avaliacao, 0) AS avaliacao,
                COALESCE(av.totalAvaliacoes, 0) AS totalAvaliacoes,
                COALESCE(mat.alunos, 0) AS alunos
            FROM curso c
            LEFT JOIN (
                SELECT
                    ic.id_curso,
                    COUNT(*) AS vendas
                FROM item_compra ic
                INNER JOIN compra cp
                    ON cp.id_compra = ic.id_compra
                WHERE cp.status = 'paga'
                GROUP BY ic.id_curso
            ) v ON v.id_curso = c.id_curso
            LEFT JOIN (
                SELECT
                    m.id_curso,
                    AVG(a.nota) AS avaliacao,
                    COUNT(a.id_avaliacao) AS totalAvaliacoes
                FROM avaliacao a
                INNER JOIN matricula m
                    ON m.id_matricula = a.id_matricula
                GROUP BY m.id_curso
            ) av ON av.id_curso = c.id_curso
            LEFT JOIN (
                SELECT
                    id_curso,
                    COUNT(*) AS alunos
                FROM matricula
                GROUP BY id_curso
            ) mat ON mat.id_curso = c.id_curso
            WHERE c.id_professor = ?
            ORDER BY c.id_curso DESC
        `, [idProfessor]);

        res.json(cursos);
    } catch (erro) {
        console.error("Erro ao listar cursos do professor:", erro);
        res.status(500).json({
            erro: "Não foi possível listar seus cursos."
        });
    }
});

// Listar alunos matriculados nos cursos do professor
router.get("/professor/usuarios", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const [matriculas] = await banco.execute(`
            SELECT
                a.id_aluno AS alunoId,
                a.nome,
                a.email AS email,
                a.foto_perfil AS foto,
                c.id_curso AS cursoId,
                c.nome_curso AS cursoNome,
                m.progresso,
                m.situacao,
                media_quiz.nota AS nota,
                m.data_matricula AS dataMatricula,
                cert.codigo_validacao AS certificado
            FROM matricula m
            INNER JOIN aluno a
                ON a.id_aluno = m.id_aluno
            INNER JOIN curso c
                ON c.id_curso = m.id_curso
            LEFT JOIN (
                SELECT
                    qra.id_aluno,
                    mo.id_curso,
                    ROUND(AVG(qra.melhor_nota), 2) AS nota
                FROM quiz_resultado_aluno qra
                INNER JOIN aula au
                    ON au.id_aula = qra.id_aula
                INNER JOIN modulo mo
                    ON mo.id_modulo = au.id_modulo
                WHERE au.tipo = 'quiz'
                AND qra.melhor_nota IS NOT NULL
                GROUP BY
                    qra.id_aluno,
                    mo.id_curso
            ) media_quiz
                ON media_quiz.id_aluno = m.id_aluno
            AND media_quiz.id_curso = m.id_curso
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
            WHERE c.id_professor = ?
            ORDER BY m.data_matricula DESC
        `, [idProfessor]);

        const alunos = matriculas.map((m) => {
            const progresso = Number(m.progresso) || 0;

            return {
                ...m,
                progresso,
                nota: m.nota !== null ? Number(m.nota) : null,
                status:
                    m.situacao === "aprovado" || progresso >= 100
                        ? "concluido"
                        : "ativo"
            };
        });

        const idsAlunos = new Set(alunos.map((a) => a.alunoId));

        const ativos = new Set(
            alunos
                .filter((a) => a.status === "ativo")
                .map((a) => a.alunoId)
        );

        const concluintes = new Set(
            alunos
                .filter((a) => a.status === "concluido")
                .map((a) => a.alunoId)
        );

        const limiteSemana = Date.now() - 7 * 24 * 60 * 60 * 1000;

        const novos = new Set(
            alunos
                .filter((a) => {
                    const data = new Date(a.dataMatricula);
                    return !isNaN(data) && data.getTime() >= limiteSemana;
                })
                .map((a) => a.alunoId)
        );

        return res.json({
            sucesso: true,
            metricas: {
                totalAlunos: idsAlunos.size,
                alunosAtivos: ativos.size,
                concluintes: concluintes.size,
                novosSemana: novos.size
            },
            matriculas: alunos
        });
    } catch (erro) {
        console.error("Erro ao listar usuários do professor:", erro);
        return res.status(500).json({
            erro: "Não foi possível carregar os alunos."
        });
    }
});

// Consultar um curso específico do professor autenticado
router.get("/professor/cursos/:id", exigirProfessor, async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                erro: "ID do curso inválido."
            });
        }

        const [cursos] = await banco.execute(`
            SELECT
                id_curso,
                nome_curso,
                subtitulo,
                descricao,
                area_tematica,
                publico_alvo,
                carga_horaria,
                nivel,
                certificado,
                checklist,
                imagem_url,
                preco,
                status,
                data_criacao
            FROM curso
            WHERE id_curso = ?
              AND id_professor = ?
        `, [id, req.session.usuario.id]);

        if (cursos.length === 0) {
            return res.status(404).json({
                erro: "Curso não encontrado ou não pertence a você."
            });
        }

        res.json(cursos[0]);
    } catch (erro) {
        console.error("Erro ao consultar curso:", erro);
        res.status(500).json({
            erro: "Não foi possível consultar o curso."
        });
    }
});

module.exports = router;