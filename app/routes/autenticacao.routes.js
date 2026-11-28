const express = require("express");
const bcrypt = require("bcrypt");
const router = express.Router();

const banco = require("../config/database");

// Verificar conexão com o banco
router.get("/status", async (req, res) => {
    try {
        await banco.query("SELECT 1");

        res.json({
            sucesso: true,
            mensagem: "API conectada ao MySQL!"
        });
    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro: "Erro ao conectar ao banco."
        });
    }
});

// Função compartilhada pelos cadastros
async function cadastrarUsuario(req, res, tipo) {
    try {
        const {
            nome,
            email,
            senha,
            cpf,
            telefone,
            cep,
            estado,
            cidade,
            bairro,
            rua,
            numero,
            complemento,
            formacao_academica,
            titulacao,
            conselho_profissional,
            numero_registro,
            uf_registro,
            curriculo
        } = req.body;

        if (
            typeof nome !== "string" ||
            typeof email !== "string" ||
            typeof senha !== "string"
        ) {
            return res.status(400).json({
                erro: "Informe nome, e-mail e senha."
            });
        }

        const nomeLimpo = nome.trim();
        const emailLimpo = email.trim().toLowerCase();

        if (
            !nomeLimpo ||
            nomeLimpo.length > 150 ||
            emailLimpo.length > 150 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo) ||
            senha.length < 6
        ) {
            return res.status(400).json({
                erro: "Confira o nome, o e-mail e a senha. Use pelo menos 6 caracteres na senha."
            });
        }

        const tabela = tipo === "aluno" ? "aluno" : "professor";

        const limparNumero = (valor) =>
            String(valor || "").replace(/\D/g, "");

        const dadosComuns = {
            telefone: limparNumero(telefone),
            cep: limparNumero(cep),
            estado: String(estado || "").trim().toUpperCase(),
            cidade: String(cidade || "").trim(),
            bairro: String(bairro || "").trim(),
            rua: String(rua || "").trim(),
            numero: String(numero || "").trim(),
            complemento: String(complemento || "").trim()
        };

        if (tipo === "aluno") {
            const cpfLimpo = limparNumero(cpf);

            if (cpfLimpo.length !== 11) {
                return res.status(400).json({
                    erro: "Informe um CPF válido."
                });
            }

            const [cpfExistente] = await banco.execute(
                "SELECT cpf FROM aluno WHERE cpf = ?",
                [cpfLimpo]
            );

            if (cpfExistente.length > 0) {
                return res.status(409).json({
                    erro: "Este CPF já está cadastrado."
                });
            }

            dadosComuns.cpf = cpfLimpo;
        } else {
            dadosComuns.formacao_academica =
                String(formacao_academica || "").trim();

            dadosComuns.titulacao =
                String(titulacao || "").trim();

            dadosComuns.conselho_profissional =
                String(conselho_profissional || "").trim();

            dadosComuns.numero_registro =
                String(numero_registro || "").trim();

            dadosComuns.uf_registro =
                String(uf_registro || "").trim().toUpperCase();

            dadosComuns.curriculo =
                String(curriculo || "").trim();
        }

        const [existentes] = await banco.execute(
            `SELECT email FROM ${tabela} WHERE email = ?`,
            [emailLimpo]
        );

        if (existentes.length > 0) {
            return res.status(409).json({
                erro: "Este e-mail já está cadastrado neste perfil."
            });
        }

        const senhaHash = await bcrypt.hash(senha, 12);

        const colunas = [
            "nome",
            "email",
            "senha_hash",
            ...Object.keys(dadosComuns)
        ];

        const valores = [
            nomeLimpo,
            emailLimpo,
            senhaHash,
            ...Object.values(dadosComuns)
        ];

        const placeholders = colunas.map(() => "?").join(", ");

        const [resultado] = await banco.execute(
            `INSERT INTO ${tabela} (${colunas.join(", ")})
            VALUES (${placeholders})`,
            valores
        );

        return res.status(201).json({
            sucesso: true,
            mensagem: "Cadastro realizado com sucesso!",
            usuario: {
                id: resultado.insertId,
                nome: nomeLimpo,
                email: emailLimpo,
                tipo
            }
        });

    } catch (erro) {
        if (erro.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                erro: "Este e-mail já está cadastrado."
            });
        }

        console.error("Erro no cadastro:", erro);

        return res.status(500).json({
            erro: "Não foi possível realizar o cadastro."
        });
    }
}

// Cadastro de aluno
router.post("/alunos", (req, res) => {
    return cadastrarUsuario(req, res, "aluno");
});

// Cadastro de professor
router.post("/professores", (req, res) => {
    return cadastrarUsuario(req, res, "professor");
});

// Login
router.post("/login", async (req, res) => {
    try {
        const { email, senha, tipo } = req.body;

        if (!email || !senha || !tipo) {
            return res.status(400).json({
                erro: "Informe email, senha e tipo de usuário."
            });
        }

        if (!["aluno", "professor"].includes(tipo)) {
            return res.status(400).json({
                erro: "Tipo de usuário inválido."
            });
        }

        const tabela = tipo === "aluno" ? "aluno" : "professor";
        const colunaId = tipo === "aluno" ? "id_aluno" : "id_professor";

        const [usuarios] = await banco.execute(
            `SELECT ${colunaId} AS id, nome, email, senha_hash, foto_perfil
             FROM ${tabela}
             WHERE email = ?
             LIMIT 1`,
            [email.toLowerCase()]
        );

        if (usuarios.length === 0) {
            return res.status(401).json({
                erro: "Email ou senha incorretos."
            });
        }

        const usuario = usuarios[0];

        const senhaValida = await bcrypt.compare(
            senha,
            usuario.senha_hash
        );

        if (!senhaValida) {
            return res.status(401).json({
                erro: "Email ou senha incorretos."
            });
        }

        req.session.usuario = {
            id: usuario.id,
            nome: usuario.nome,
            email: usuario.email,
            tipo: tipo,
            foto: usuario.foto_perfil || null
        };

        req.session.save((erro) => {
            if (erro) {
                console.error("Erro ao salvar sessão:", erro);

                return res.status(500).json({
                    erro: "Não foi possível salvar sua sessão."
                });
            }

            return res.json({
                sucesso: true,
                mensagem: "Login realizado!",
                usuario: req.session.usuario
            });
        });

    } catch (erro) {
        console.error(erro);

        res.status(500).json({
            erro: "Erro ao realizar login."
        });
    }
});

// Logout
router.post("/logout", (req, res) => {
    req.session.destroy((erro) => {
        if (erro) {
            return res.status(500).json({
                erro: "Erro ao encerrar sessão."
            });
        }

        res.clearCookie("habilitasaude.sid", {
            path: "/"
        });

        res.json({
            sucesso: true,
            mensagem: "Logout realizado."
        });
    });
});

module.exports = router;