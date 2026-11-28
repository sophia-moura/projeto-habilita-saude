const express = require("express");
const router = express.Router();

const banco = require("../config/database");

// Consultar se o usuário já assistiu ao vídeo de boas-vindas
router.get("/boas-vindas", async (req, res) => {
    try {
        const usuario = req.session.usuario;

        if (!usuario) {
            return res.status(401).json({
                erro: "Faça login para consultar suas preferências."
            });
        }

        if (!["aluno", "professor"].includes(usuario.tipo)) {
            return res.status(403).json({
                erro: "Tipo de usuário inválido."
            });
        }

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : "id_professor";

        const [preferencias] = await banco.execute(`
            SELECT boas_vindas_vista
            FROM preferencias_usuario
            WHERE ${coluna} = ?
            LIMIT 1
        `, [usuario.id]);

        return res.json({
            boasVindasVista: preferencias.length > 0
                && Boolean(preferencias[0].boas_vindas_vista)
        });

    } catch (erro) {
        console.error("Erro ao consultar preferência:", erro);

        return res.status(500).json({
            erro: "Não foi possível consultar a preferência."
        });
    }
});

// Registrar que o usuário já assistiu ao vídeo
router.put("/boas-vindas", async (req, res) => {
    try {
        const usuario = req.session.usuario;

        if (!usuario) {
            return res.status(401).json({
                erro: "Faça login para atualizar suas preferências."
            });
        }

        if (!["aluno", "professor"].includes(usuario.tipo)) {
            return res.status(403).json({
                erro: "Tipo de usuário inválido."
            });
        }

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : "id_professor";

        await banco.execute(`
            INSERT INTO preferencias_usuario (
                ${coluna},
                boas_vindas_vista
            )
            VALUES (?, TRUE)
            ON DUPLICATE KEY UPDATE
                boas_vindas_vista = TRUE
        `, [usuario.id]);

        return res.json({
            sucesso: true,
            boasVindasVista: true
        });

    } catch (erro) {
        console.error("Erro ao salvar preferência:", erro);

        return res.status(500).json({
            erro: "Não foi possível salvar a preferência."
        });
    }
});

// Consultar tema
router.get("/tema", async (req, res) => {
    try {
        const usuario = req.session.usuario;

        if (!usuario) {
            return res.status(401).json({
                erro: "Faça login para consultar seu tema."
            });
        }

        if (!["aluno", "professor"].includes(usuario.tipo)) {
            return res.status(403).json({
                erro: "Tipo de usuário inválido."
            });
        }

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : "id_professor";

        const [preferencias] = await banco.execute(`
            SELECT tema
            FROM preferencias_usuario
            WHERE ${coluna} = ?
            LIMIT 1
        `, [usuario.id]);

        return res.json({
            tema: preferencias.length > 0
                ? preferencias[0].tema
                : null
        });

    } catch (erro) {
        console.error("Erro ao consultar tema:", erro);

        return res.status(500).json({
            erro: "Não foi possível consultar o tema."
        });
    }
});

// Salvar tema
router.put("/tema", async (req, res) => {
    try {
        const usuario = req.session.usuario;

        if (!usuario) {
            return res.status(401).json({
                erro: "Faça login para salvar seu tema."
            });
        }

        if (!["aluno", "professor"].includes(usuario.tipo)) {
            return res.status(403).json({
                erro: "Tipo de usuário inválido."
            });
        }

        const { tema } = req.body;

        if (!["dark", "light"].includes(tema)) {
            return res.status(400).json({
                erro: "Tema inválido. Utilize dark ou light."
            });
        }

        const coluna = usuario.tipo === "aluno"
            ? "id_aluno"
            : "id_professor";

        await banco.execute(`
            INSERT INTO preferencias_usuario (
                ${coluna},
                tema
            )
            VALUES (?, ?)
            ON DUPLICATE KEY UPDATE
                tema = VALUES(tema)
        `, [usuario.id, tema]);

        return res.json({
            sucesso: true,
            tema
        });

    } catch (erro) {
        console.error("Erro ao salvar tema:", erro);

        return res.status(500).json({
            erro: "Não foi possível salvar o tema."
        });
    }
});

module.exports = router;