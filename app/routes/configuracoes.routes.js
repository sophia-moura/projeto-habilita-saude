const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirProfessor } = require("../middlewares/autenticacao");

// Consultar configurações dos níveis
router.get("/configuracoes/niveis", exigirProfessor, async (req, res) => {
    try {
        const [resultado] = await banco.execute(`
            SELECT configuracao
            FROM configuracoes_niveis
            WHERE id_config = 1
            LIMIT 1
        `);

        if (!resultado.length) {
            return res.status(404).json({
                sucesso: false,
                erro: "Configurações dos níveis não encontradas."
            });
        }

        let configuracao = resultado[0].configuracao;

        if (typeof configuracao === "string") {
            configuracao = JSON.parse(configuracao);
        }

        return res.json({
            sucesso: true,
            configuracao
        });

    } catch (erro) {
        console.error("Erro ao consultar configurações dos níveis:", erro);

        return res.status(500).json({
            sucesso: false,
            erro: "Não foi possível carregar as configurações."
        });
    }
});

// Atualizar configurações dos níveis
router.put("/configuracoes/niveis", exigirProfessor, async (req, res) => {
    try {
        const configuracaoRecebida = req.body.configuracao;

        const camposPermitidos = {
            chMin: [1, 9999],
            chMax: [1, 9999],
            precoMin: [0, 100000],
            precoMax: [0, 100000],
            docente: [0, 100],
            aprovacao: [0, 100],
            notaMin: [0, 10],
            prazo: [1, 365]
        };

        const niveisPermitidos = [
            "operacional",
            "estrategico",
            "expert"
        ];

        if (
            !configuracaoRecebida ||
            typeof configuracaoRecebida !== "object" ||
            Array.isArray(configuracaoRecebida)
        ) {
            return res.status(400).json({
                sucesso: false,
                erro: "Configuração inválida."
            });
        }

        const [atual] = await banco.execute(`
            SELECT configuracao
            FROM configuracoes_niveis
            WHERE id_config = 1
            LIMIT 1
        `);

        if (!atual.length) {
            return res.status(404).json({
                sucesso: false,
                erro: "Configurações não encontradas."
            });
        }

        let configuracaoAtual = atual[0].configuracao;

        if (typeof configuracaoAtual === "string") {
            configuracaoAtual = JSON.parse(configuracaoAtual);
        }

        const novaConfiguracao = JSON.parse(
            JSON.stringify(configuracaoAtual)
        );

        for (const nivel of niveisPermitidos) {
            if (
                !configuracaoRecebida[nivel] ||
                typeof configuracaoRecebida[nivel] !== "object"
            ) {
                return res.status(400).json({
                    sucesso: false,
                    erro: `Configuração inválida para ${nivel}.`
                });
            }

            for (const [campo, limites] of Object.entries(camposPermitidos)) {
                const valor = Number(configuracaoRecebida[nivel][campo]);

                if (
                    configuracaoRecebida[nivel][campo] === "" ||
                    !Number.isFinite(valor) ||
                    valor < limites[0] ||
                    valor > limites[1]
                ) {
                    return res.status(400).json({
                        sucesso: false,
                        erro: `Valor inválido para ${campo} no nível ${nivel}.`
                    });
                }

                novaConfiguracao[nivel][campo] = valor;
            }

            if (
                novaConfiguracao[nivel].chMax <
                novaConfiguracao[nivel].chMin
            ) {
                return res.status(400).json({
                    sucesso: false,
                    erro: `A carga horária máxima do nível ${nivel} não pode ser menor que a mínima.`
                });
            }

            if (
                novaConfiguracao[nivel].precoMax <
                novaConfiguracao[nivel].precoMin
            ) {
                return res.status(400).json({
                    sucesso: false,
                    erro: `O preço máximo do nível ${nivel} não pode ser menor que o mínimo.`
                });
            }
        }

        await banco.execute(`
            UPDATE configuracoes_niveis
            SET configuracao = ?
            WHERE id_config = 1
        `, [JSON.stringify(novaConfiguracao)]);

        return res.json({
            sucesso: true,
            mensagem: "Configurações atualizadas com sucesso.",
            configuracao: novaConfiguracao
        });

    } catch (erro) {
        console.error("Erro ao atualizar configurações dos níveis:", erro);

        return res.status(500).json({
            sucesso: false,
            erro: "Não foi possível atualizar as configurações."
        });
    }
});

module.exports = router;