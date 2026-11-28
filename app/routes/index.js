const express = require("express");
const router = express.Router();

router.use(require("./autenticacao.routes"));
router.use(require("./usuario.routes"));

router.use("/preferencias", require("./preferencias.routes"));
router.use(require("./perfil.routes"));
router.use(require("./configuracoes.routes"));
router.use(require("./suporte.routes"));
router.use(require("./cursos.routes"));
router.use(require("./professor-cursos.routes"));
router.use(require("./professor-financas.routes"));
router.use(require("./conteudos.routes"));
router.use(require("./modulos.routes"));
router.use(require("./aulas.routes"));
router.use(require("./matriculas.routes"));
router.use(require("./pagamentos.routes"));
router.use(require("./cursos-admin.routes"));
router.use(require("./certificados.routes"));
router.use(require("./notificacoes.routes"));
router.use(require("./uploads.routes"));
router.use(require("./progresso.routes"));
router.use(require("./gamificacao-aluno.routes"));

module.exports = router;