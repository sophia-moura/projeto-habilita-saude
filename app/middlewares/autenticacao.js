// Verificar se o usuário está autenticado
function exigirLogin(req, res, next) {
    if (!req.session.usuario) {
        return res.status(401).json({
            erro: "Você precisa estar autenticado."
        });
    }

    next();
}

// Verificar se o usuário autenticado é aluno
function exigirAluno(req, res, next) {
    if (!req.session.usuario || req.session.usuario.tipo !== "aluno") {
        return res.status(403).json({
            erro: "Acesso permitido somente para alunos."
        });
    }

    next();
}

// Verificar se o usuário autenticado é professor
function exigirProfessor(req, res, next) {
    if (!req.session.usuario || req.session.usuario.tipo !== "professor") {
        return res.status(403).json({
            erro: "Acesso permitido somente para professores."
        });
    }

    next();
}

module.exports = {
    exigirLogin,
    exigirAluno,
    exigirProfessor
};