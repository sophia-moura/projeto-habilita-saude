const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirProfessor } = require("../middlewares/autenticacao");

// Criar módulo
router.post("/cursos/:id/modulos", exigirProfessor, async (req, res) => {
    try {
        const idCurso = Number(req.params.id);
        const { titulo, ordem, carga_horaria } = req.body;

        const cargaHoraria = Number(carga_horaria);

        if (
            !Number.isFinite(cargaHoraria) ||
            cargaHoraria <= 0 ||
            cargaHoraria > 9999.99
        ) {
            return res.status(400).json({
                erro: "Informe uma carga horária válida para o módulo."
            });
        }

        if (!Number.isInteger(idCurso) || idCurso <= 0) {
            return res.status(400).json({
                erro: "ID do curso inválido."
            });
        }

        if (
            typeof titulo !== "string" ||
            !titulo.trim() ||
            titulo.trim().length > 150
        ) {
            return res.status(400).json({
                erro: "Informe um título válido para o módulo."
            });
        }

        const [cursos] = await banco.execute(`
            SELECT id_curso
            FROM curso
            WHERE id_curso = ?
              AND id_professor = ?
        `, [idCurso, req.session.usuario.id]);

        if (!cursos.length) {
            return res.status(404).json({
                erro: "Curso não encontrado."
            });
        }

        const [modulosExistentes] = await banco.execute(`
            SELECT COUNT(*) AS total
            FROM modulo
            WHERE id_curso = ?
        `, [idCurso]);

        if (Number(modulosExistentes[0].total) >= 10) {
            return res.status(400).json({
                erro: "Este curso já atingiu o limite máximo de 10 módulos."
            });
        }

        let ordemFinal = ordem;

        if (ordemFinal == null) {
            const [resultado] = await banco.execute(
                `SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima
                 FROM modulo
                 WHERE id_curso = ?`,
                [idCurso]
            );

            ordemFinal = resultado[0].proxima;
        }

        const [resultado] = await banco.execute(`
            INSERT INTO modulo (
                id_curso,
                titulo,
                carga_horaria,
                ordem
            )
            VALUES (?, ?, ?, ?)
        `, [
            idCurso,
            titulo.trim(),
            cargaHoraria,
            ordemFinal
        ]);

        res.status(201).json({
            sucesso: true,
            id_modulo: resultado.insertId,
            mensagem: "Módulo criado com sucesso."
        });
    } catch (erro) {
        console.error("Erro ao criar módulo:", erro);

        res.status(500).json({
            erro: "Não foi possível criar o módulo."
        });
    }
});

// Editar módulo
router.put("/modulos/:id", exigirProfessor, async (req, res) => {
    try {
        const idModulo = Number(req.params.id);
        const { titulo, ordem, carga_horaria } = req.body;

        const cargaHoraria = Number(carga_horaria);

        if (
            !Number.isFinite(cargaHoraria) ||
            cargaHoraria <= 0 ||
            cargaHoraria > 9999.99
        ) {
            return res.status(400).json({
                erro: "Informe uma carga horária válida para o módulo."
            });
        }

        if (
            !Number.isInteger(idModulo) ||
            idModulo <= 0 ||
            typeof titulo !== "string" ||
            !titulo.trim() ||
            titulo.trim().length > 150
        ) {
            return res.status(400).json({
                erro: "Dados do módulo inválidos."
            });
        }

        const [resultado] = await banco.execute(`
            UPDATE modulo m
            INNER JOIN curso c ON c.id_curso = m.id_curso
            SET
                m.titulo = ?,
                m.carga_horaria = ?,
                m.ordem = ?
            WHERE m.id_modulo = ?
              AND c.id_professor = ?
        `, [
            titulo.trim(),
            cargaHoraria,
            Number.isInteger(ordem) && ordem > 0 ? ordem : 1,
            idModulo,
            req.session.usuario.id
        ]);

        if (!resultado.affectedRows) {
            return res.status(404).json({
                erro: "Módulo não encontrado."
            });
        }

        res.json({
            sucesso: true,
            mensagem: "Módulo atualizado."
        });
    } catch (erro) {
        console.error("Erro ao editar módulo:", erro);

        res.status(500).json({
            erro: "Não foi possível editar o módulo."
        });
    }
});

// Excluir módulo
router.delete("/modulos/:id", exigirProfessor, async (req, res) => {
    try {
        const idModulo = Number(req.params.id);

        const [resultado] = await banco.execute(`
            DELETE m FROM modulo m
            INNER JOIN curso c ON c.id_curso = m.id_curso
            WHERE m.id_modulo = ?
              AND c.id_professor = ?
        `, [
            idModulo,
            req.session.usuario.id
        ]);

        if (!resultado.affectedRows) {
            return res.status(404).json({
                erro: "Módulo não encontrado."
            });
        }

        res.json({
            sucesso: true,
            mensagem: "Módulo e suas aulas foram excluídos."
        });
    } catch (erro) {
        console.error("Erro ao excluir módulo:", erro);

        res.status(500).json({
            erro: "Não foi possível excluir o módulo."
        });
    }
});

module.exports = router;