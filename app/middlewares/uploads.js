const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");

const pastaUploads = path.resolve(__dirname, "../../uploads");

const pastaImagensCursos = path.join(
    pastaUploads,
    "cursos"
);

const pastaFotosPerfil = path.join(
    pastaUploads,
    "perfis"
);

fs.mkdirSync(pastaImagensCursos, { recursive: true });
fs.mkdirSync(pastaFotosPerfil, { recursive: true });

const tiposPermitidos = [
    "image/jpeg",
    "image/png",
    "image/webp"
];

function validarImagem(req, arquivo, callback) {
    if (!tiposPermitidos.includes(arquivo.mimetype)) {
        return callback(
            new Error("Envie uma imagem PNG, JPG ou WEBP.")
        );
    }

    callback(null, true);
}

// Upload de imagens dos cursos
const armazenamentoImagens = multer.diskStorage({
    destination: (req, arquivo, callback) => {
        callback(null, pastaImagensCursos);
    },

    filename: (req, arquivo, callback) => {
        const extensoesPermitidas = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };

        const extensao = extensoesPermitidas[arquivo.mimetype];

        callback(
            null,
            `${crypto.randomUUID()}${extensao}`
        );
    }
});

const uploadImagemCurso = multer({
    storage: armazenamentoImagens,

    limits: {
        fileSize: 5 * 1024 * 1024
    },

    fileFilter: validarImagem
});

// Upload de fotos de perfil
const armazenamentoFotosPerfil = multer.diskStorage({
    destination: (req, arquivo, callback) => {
        callback(null, pastaFotosPerfil);
    },

    filename: (req, arquivo, callback) => {
        const extensoesPermitidas = {
            "image/jpeg": ".jpg",
            "image/png": ".png",
            "image/webp": ".webp"
        };

        const extensao = extensoesPermitidas[arquivo.mimetype];

        callback(
            null,
            `${crypto.randomUUID()}${extensao}`
        );
    }
});

const uploadFotoPerfil = multer({
    storage: armazenamentoFotosPerfil,

    limits: {
        fileSize: 3 * 1024 * 1024
    },

    fileFilter: validarImagem
});

// Excluir imagem de um curso
async function excluirImagemCurso(imagemUrl) {
    if (
        typeof imagemUrl !== "string" ||
        !imagemUrl.startsWith("/uploads/cursos/")
    ) {
        return;
    }

    const nomeArquivo = path.basename(imagemUrl);

    if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/i.test(nomeArquivo)) {
        return;
    }

    const caminhoArquivo = path.join(
        pastaImagensCursos,
        nomeArquivo
    );

    try {
        await fs.promises.unlink(caminhoArquivo);
    } catch (erro) {
        if (erro.code !== "ENOENT") {
            console.error("Erro ao excluir imagem do curso:", erro);
        }
    }
}

// ==========================================
// UPLOAD DE ARQUIVOS DOS CONTEÚDOS
// ==========================================

const pastaConteudos = path.join(
    pastaUploads,
    "conteudos"
);

fs.mkdirSync(pastaConteudos, { recursive: true });

const armazenamentoConteudos = multer.diskStorage({
    destination: (req, arquivo, callback) => {
        callback(null, pastaConteudos);
    },

    filename: (req, arquivo, callback) => {
        const extensao = path.extname(arquivo.originalname).toLowerCase();

        callback(
            null,
            `${crypto.randomUUID()}${extensao}`
        );
    }
});

const uploadConteudo = multer({
    storage: armazenamentoConteudos,
    limits: {
        fileSize: 500 * 1024 * 1024
    }
});

module.exports = {
    uploadImagemCurso,
    uploadFotoPerfil,
    uploadConteudo,
    excluirImagemCurso,
    pastaImagensCursos,
    pastaFotosPerfil
};