require("dotenv").config();

const path = require("path");
const express = require("express");
const session = require("express-session");

const app = express();
const PORT = process.env.PORT || 3000;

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
        secure: false,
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
    const caminho = req.path;

    if (
        caminho === "/app" ||
        caminho.startsWith("/app/") ||
        caminho === "/.git" ||
        caminho.startsWith("/.git/") ||
        caminho === "/banco" ||
        caminho.startsWith("/banco/") ||
        caminho === "/uploads/storage-privado" ||
        caminho.startsWith("/uploads/storage-privado/")
    ) {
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