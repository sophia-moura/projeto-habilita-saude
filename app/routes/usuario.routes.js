const express = require("express");
const router = express.Router();

// Consultar usuário logado
router.get("/usuario-logado", (req, res) => {
    res.set("Cache-Control", "no-store");

    if (!req.session.usuario) {
        return res.status(401).json({
            autenticado: false
        });
    }

    res.json({
        autenticado: true,
        usuario: req.session.usuario
    });
});

module.exports = router;