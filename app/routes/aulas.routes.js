const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirProfessor } = require("../middlewares/autenticacao");
const {
    registrarXpProfessor
} = require("../services/gamificacao-professor.service");

// Adicionar aula a um módulo
router.post("/modulos/:id/aulas", exigirProfessor, async (req, res) => {
    try {
        const idModulo = Number(req.params.id);

        const {
            titulo,
            conteudo,
            tipo,
            arquivo_url,
            metadados,
            ordem
        } = req.body;

        const tiposPermitidos = [
            "video", "pdf", "ebook", "slide", "mapa",
            "quiz", "caso", "material", "link", "texto"
        ];

        if (
            !Number.isInteger(idModulo) ||
            idModulo <= 0 ||
            typeof titulo !== "string" ||
            !titulo.trim() ||
            titulo.trim().length > 150 ||
            !tiposPermitidos.includes(tipo)
        ) {
            return res.status(400).json({
                erro: "Dados da aula inválidos."
            });
        }

        const [modulos] = await banco.execute(`
            SELECT m.id_modulo
            FROM modulo m
            INNER JOIN curso c ON c.id_curso = m.id_curso
            WHERE m.id_modulo = ?
              AND c.id_professor = ?
        `, [
            idModulo,
            req.session.usuario.id
        ]);

        if (!modulos.length) {
            return res.status(404).json({
                erro: "Módulo não encontrado."
            });
        }

        const [resultado] = await banco.execute(`
            INSERT INTO aula (
                id_modulo,
                titulo,
                conteudo,
                tipo,
                arquivo_url,
                metadados,
                ordem
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `, [
            idModulo,
            titulo.trim(),
            conteudo || null,
            tipo,
            arquivo_url || null,
            metadados == null ? null : JSON.stringify(metadados),
            Number.isInteger(ordem) && ordem > 0 ? ordem : 1
        ]);

        // Registrar 5 XP pela criação de conteúdo.
        await registrarXpProfessor(
            banco,
            req.session.usuario.id,
            5,
            "Criação de conteúdo",
            `aula:${resultado.insertId}`
        );

        res.status(201).json({
            sucesso: true,
            id_aula: resultado.insertId,
            mensagem: "Aula adicionada com sucesso."
        });

    } catch (erro) {
        console.error("Erro ao adicionar aula:", erro);

        res.status(500).json({
            erro: "Não foi possível adicionar a aula."
        });
    }
});

// Editar aula
router.put("/aulas/:id", exigirProfessor, async (req, res) => {
    try {
        const idAula = Number(req.params.id);

        const {
            titulo,
            conteudo,
            tipo,
            arquivo_url,
            metadados,
            ordem
        } = req.body;

        const tiposPermitidos = [
            "video", "pdf", "ebook", "slide", "mapa",
            "quiz", "caso", "material", "link", "texto"
        ];

        if (
            !Number.isInteger(idAula) ||
            idAula <= 0 ||
            typeof titulo !== "string" ||
            !titulo.trim() ||
            titulo.trim().length > 150 ||
            !tiposPermitidos.includes(tipo)
        ) {
            return res.status(400).json({
                erro: "Dados da aula inválidos."
            });
        }

        const [resultado] = await banco.execute(`
            UPDATE aula a
            INNER JOIN modulo m ON m.id_modulo = a.id_modulo
            INNER JOIN curso c ON c.id_curso = m.id_curso
            SET
                a.titulo = ?,
                a.conteudo = ?,
                a.tipo = ?,
                a.arquivo_url = ?,
                a.metadados = ?,
                a.ordem = ?
            WHERE a.id_aula = ?
              AND c.id_professor = ?
        `, [
            titulo.trim(),
            conteudo || null,
            tipo,
            arquivo_url || null,
            metadados == null ? null : JSON.stringify(metadados),
            Number.isInteger(ordem) && ordem > 0 ? ordem : 1,
            idAula,
            req.session.usuario.id
        ]);

        if (!resultado.affectedRows) {
            return res.status(404).json({
                erro: "Aula não encontrada."
            });
        }

        res.json({
            sucesso: true,
            mensagem: "Aula atualizada com sucesso."
        });

    } catch (erro) {
        console.error("Erro ao editar aula:", erro);

        res.status(500).json({
            erro: "Não foi possível editar a aula."
        });
    }
});

// Excluir aula
router.delete("/aulas/:id", exigirProfessor, async (req, res) => {
    try {
        const idAula = Number(req.params.id);

        const [resultado] = await banco.execute(`
            DELETE a FROM aula a
            INNER JOIN modulo m ON m.id_modulo = a.id_modulo
            INNER JOIN curso c ON c.id_curso = m.id_curso
            WHERE a.id_aula = ?
              AND c.id_professor = ?
        `, [
            idAula,
            req.session.usuario.id
        ]);

        if (!resultado.affectedRows) {
            return res.status(404).json({
                erro: "Aula não encontrada."
            });
        }

        res.json({
            sucesso: true,
            mensagem: "Aula excluída com sucesso."
        });

    } catch (erro) {
        console.error("Erro ao excluir aula:", erro);

        res.status(500).json({
            erro: "Não foi possível excluir a aula."
        });
    }
});

module.exports = router;