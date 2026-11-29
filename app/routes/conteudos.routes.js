const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const {
    exigirLogin,
    exigirAluno,
    exigirProfessor
} = require("../middlewares/autenticacao");

// Verificar se o curso pertence ao professor autenticado
async function professorEhDonoDoCurso(idCurso, idProfessor) {
    const [resultado] = await banco.execute(
        `SELECT id_curso
         FROM curso
         WHERE id_curso = ?
           AND id_professor = ?`,
        [idCurso, idProfessor]
    );

    return resultado.length > 0;
}

// Conteúdos do curso na área do professor
router.get(
    "/professor/cursos/:id/conteudos",
    exigirProfessor,
    async (req, res) => {
        try {
            const idCurso = Number(req.params.id);
            const idProfessor = req.session.usuario.id;

            if (!Number.isInteger(idCurso) || idCurso <= 0) {
                return res.status(400).json({
                    erro: "ID do curso inválido."
                });
            }

            const pertence = await professorEhDonoDoCurso(
                idCurso,
                idProfessor
            );

            if (!pertence) {
                return res.status(404).json({
                    erro: "Curso não encontrado."
                });
            }

            const [modulos] = await banco.execute(`
                SELECT
                    id_modulo,
                    titulo,
                    ordem
                FROM modulo
                WHERE id_curso = ?
                ORDER BY ordem ASC
            `, [idCurso]);

            const [aulas] = await banco.execute(`
                SELECT
                    a.id_aula,
                    a.id_modulo,
                    a.titulo,
                    a.conteudo,
                    a.tipo,
                    a.arquivo_url,
                    a.metadados,
                    a.ordem
                FROM aula a
                INNER JOIN modulo m
                    ON m.id_modulo = a.id_modulo
                WHERE m.id_curso = ?
                ORDER BY a.ordem ASC
            `, [idCurso]);

            const resultado = modulos.map(modulo => ({
                ...modulo,
                aulas: aulas
                    .filter(aula =>
                        aula.id_modulo === modulo.id_modulo
                    )
                    .map(aula => {
                        if (typeof aula.metadados === "string") {
                            try {
                                aula.metadados = JSON.parse(aula.metadados);
                            } catch {
                                aula.metadados = null;
                            }
                        }

                        return aula;
                    })
            }));

            res.json(resultado);
        } catch (erro) {
            console.error("Erro ao listar conteúdos:", erro);

            res.status(500).json({
                erro: "Não foi possível listar os conteúdos."
            });
        }
    }
);

// Conteúdos do curso na área do aluno
router.get(
    "/aluno/cursos/:id/conteudos",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const idCurso = Number(req.params.id);
            const idAluno = req.session.usuario.id;

            if (!Number.isInteger(idCurso) || idCurso <= 0) {
                return res.status(400).json({
                    erro: "ID do curso inválido."
                });
            }

            const [matriculas] = await banco.execute(`
                SELECT
                    m.id_matricula,
                    c.nivel
                FROM matricula m
                INNER JOIN curso c
                    ON c.id_curso = m.id_curso
                WHERE m.id_aluno = ?
                AND m.id_curso = ?
            `, [idAluno, idCurso]);

            if (!matriculas.length) {
                return res.status(403).json({
                    erro: "Você não está matriculado neste curso."
                });
            }

            const [resultadoConfig] = await banco.execute(`
                SELECT configuracao
                FROM configuracoes_niveis
                WHERE id_config = 1
                LIMIT 1
            `);

            if (!resultadoConfig.length) {
                throw new Error("Configurações dos níveis não encontradas.");
            }

            let configuracao = resultadoConfig[0].configuracao;

            if (typeof configuracao === "string") {
                configuracao = JSON.parse(configuracao);
            }

            const nivel = String(matriculas[0].nivel || "")
                .trim()
                .toLowerCase();

            const aprovacao = Number(configuracao?.[nivel]?.aprovacao);

            if (!Number.isFinite(aprovacao)) {
                throw new Error("Configuração de aprovação inválida.");
            }

            const [modulos] = await banco.execute(`
                SELECT
                    id_modulo,
                    titulo,
                    ordem
                FROM modulo
                WHERE id_curso = ?
                ORDER BY ordem ASC
            `, [idCurso]);

            const [aulas] = await banco.execute(`
                SELECT
                    a.id_aula,
                    a.id_modulo,
                    a.titulo,
                    a.conteudo,
                    a.tipo,
                    a.arquivo_url,
                    a.metadados,
                    a.ordem,
                    CASE
                        WHEN ac.id_aula IS NOT NULL THEN TRUE
                        ELSE FALSE
                    END AS concluida
                FROM aula a
                INNER JOIN modulo m
                    ON m.id_modulo = a.id_modulo
                LEFT JOIN aula_concluida ac
                    ON ac.id_aula = a.id_aula
                   AND ac.id_aluno = ?
                WHERE m.id_curso = ?
                ORDER BY m.ordem ASC, a.ordem ASC
            `, [idAluno, idCurso]);

            const resultado = modulos.map(modulo => ({
                ...modulo,
                aulas: aulas
                    .filter(aula =>
                        Number(aula.id_modulo) === Number(modulo.id_modulo)
                    )
                    .map(aula => {
                        if (typeof aula.metadados === "string") {
                            try {
                                aula.metadados = JSON.parse(aula.metadados);
                            } catch {
                                aula.metadados = null;
                            }
                        }

                        return {
                            ...aula,
                            concluida: Boolean(aula.concluida)
                        };
                    })
            }));

            res.set("Cache-Control", "no-store");

            return res.json({
                sucesso: true,
                modulos: resultado,
                aprovacao
            });
        } catch (erro) {
            console.error("Erro ao consultar conteúdos do aluno:", erro);

            return res.status(500).json({
                erro: "Não foi possível carregar os conteúdos do curso."
            });
        }
    }
);

module.exports = router;