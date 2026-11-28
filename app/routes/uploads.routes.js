const express = require("express");
const router = express.Router();

const banco = require("../config/database");

const { exigirProfessor } = require("../middlewares/autenticacao");

const {
    uploadImagemCurso,
    uploadConteudo
} = require("../middlewares/uploads");

// ==========================================
// ENVIAR IMAGEM DE UM CURSO
// ==========================================

router.post(
    "/cursos/imagem",
    exigirProfessor,

    (req, res, next) => {
        uploadImagemCurso.single("imagem")(req, res, (erro) => {
            if (erro) {
                return res.status(400).json({
                    erro: erro.message || "Não foi possível enviar a imagem."
                });
            }

            next();
        });
    },

    (req, res) => {
        if (!req.file) {
            return res.status(400).json({
                erro: "Selecione uma imagem para enviar."
            });
        }

        const imagemUrl = `/uploads/cursos/${req.file.filename}`;

        return res.status(201).json({
            sucesso: true,
            imagem_url: imagemUrl
        });
    }
);

// ==========================================
// ENVIAR ARQUIVO DE CONTEÚDO DO CURSO
// ==========================================

router.post(
    "/cursos/:id/conteudos/arquivo",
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

            const [resultado] = await banco.execute(
                `SELECT id_curso
                 FROM curso
                 WHERE id_curso = ?
                   AND id_professor = ?`,
                [idCurso, idProfessor]
            );

            if (!resultado.length) {
                return res.status(403).json({
                    erro: "Você não tem permissão para enviar arquivos para este curso."
                });
            }

            uploadConteudo.single("arquivo")(req, res, (erro) => {
                if (erro) {
                    return res.status(400).json({
                        erro: erro.message || "Falha no envio do arquivo."
                    });
                }

                if (!req.file) {
                    return res.status(400).json({
                        erro: "Selecione um arquivo."
                    });
                }

                return res.status(201).json({
                    sucesso: true,
                    arquivo_url: `/uploads/conteudos/${req.file.filename}`,
                    nome: req.file.originalname,
                    tamanho: req.file.size,
                    mime: req.file.mimetype
                });
            });

        } catch (erro) {
            console.error("Erro no upload do conteúdo:", erro);

            return res.status(500).json({
                erro: "Não foi possível enviar o arquivo."
            });
        }
    }
);

module.exports = router;