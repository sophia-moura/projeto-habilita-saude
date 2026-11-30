require("dotenv").config();

const path = require("path");
const express = require("express");
const session = require("express-session");

const app = express();
const PORT = process.env.PORT || 3000;

// Necessário atrás do proxy HTTPS da hospedagem (Railway/Render)
app.set("trust proxy", 1);

// ==========================================
// MIDDLEWARES GLOBAIS
// ==========================================

app.use(express.json());

app.use(session({
    name: "habilitasaude.sid",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: "auto",
        sameSite: "lax",
        path: "/",
        maxAge: 1000 * 60 * 60 * 2
    }
}));

// ==========================================
// ROTAS
// ==========================================

// Centralizar todas as rotas da aplicação
app.use("/api", require("./routes"));

// ==========================================
// PROTEÇÃO DE ARQUIVOS INTERNOS
// ==========================================

app.use((req, res, next) => {
    let caminho;

    try {
        caminho = decodeURIComponent(req.path);
    } catch {
        return res.sendStatus(400);
    }

    caminho = path.posix.normalize(
        "/" + caminho.replace(/\\/g, "/")
    ).toLowerCase();

    const pastasProtegidas = [
        "/app",
        "/.git",
        "/banco",
        "/uploads/storage-privado"
    ];

    const bloqueado = pastasProtegidas.some(pasta =>
        caminho === pasta ||
        caminho.startsWith(pasta + "/")
    );

    if (bloqueado) {
        return res.sendStatus(404);
    }

    next();
});

// ==========================================
// ARQUIVOS DO FRONTEND
// ==========================================

app.use(express.static(path.join(__dirname, "..")));

// ==========================================
// INICIALIZAÇÃO DO SERVIDOR
// ==========================================

app.listen(PORT, () => {
    console.log(`API rodando em http://localhost:${PORT}`);
});
