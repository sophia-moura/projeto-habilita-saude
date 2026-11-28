const express = require("express");
const router = express.Router();

const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const banco = require("../config/database");

const {
    exigirLogin,
    exigirAluno,
    exigirProfessor
} = require("../middlewares/autenticacao");

const {
    generate: gerarPdfCertificado
} = require("../certificados/gerar-pdf.cjs");

const pastaCertificados = process.env.CERTIFICADOS_DIR
    ? path.resolve(process.env.CERTIFICADOS_DIR)
    : path.join(
        __dirname,
        "..",
        "..",
        "uploads",
        "storage-privado",
        "certificados"
    );

fs.mkdirSync(pastaCertificados, { recursive: true });

// ==========================================
// REVOGAÇÃO DE CERTIFICADOS
// ==========================================

router.patch(
    "/professor/certificados/:id/revogar",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        let conexao;

        try {
            const idCertificado = Number(req.params.id);
            const idProfessor = req.session.usuario.id;
            const motivo = String(req.body.motivo || "").trim();

            if (
                !Number.isInteger(idCertificado) ||
                idCertificado <= 0
            ) {
                return res.status(400).json({
                    erro: "ID do certificado inválido."
                });
            }

            if (!motivo || motivo.length > 500) {
                return res.status(400).json({
                    erro: "Informe um motivo com até 500 caracteres."
                });
            }

            conexao = await banco.getConnection();
            await conexao.beginTransaction();

            // Verificar se o certificado pertence a um curso do professor.
            const [certificados] = await conexao.execute(`
                SELECT
                    cert.id_certificado,
                    cert.status
                FROM certificado cert
                INNER JOIN matricula m
                    ON m.id_matricula = cert.id_matricula
                INNER JOIN curso c
                    ON c.id_curso = m.id_curso
                WHERE cert.id_certificado = ?
                  AND c.id_professor = ?
                FOR UPDATE
            `, [idCertificado, idProfessor]);

            if (certificados.length === 0) {
                await conexao.rollback();

                return res.status(404).json({
                    erro: "Certificado não encontrado."
                });
            }

            const certificado = certificados[0];

            if (certificado.status !== "emitido") {
                await conexao.rollback();

                return res.status(409).json({
                    erro: "Somente certificados emitidos podem ser revogados."
                });
            }

            // Atualizar a situação do certificado.
            await conexao.execute(`
                UPDATE certificado
                SET status = 'revogado'
                WHERE id_certificado = ?
            `, [idCertificado]);

            // Registrar a alteração no histórico.
            await conexao.execute(`
                INSERT INTO historico_certificado (
                    id_certificado,
                    status_anterior,
                    status_novo,
                    motivo,
                    autor_emissao
                )
                VALUES (?, 'emitido', 'revogado', ?, ?)
            `, [
                idCertificado,
                motivo,
                req.session.usuario.nome
            ]);

            await conexao.commit();

            return res.json({
                sucesso: true,
                mensagem: "Certificado revogado com sucesso."
            });

        } catch (erro) {
            if (conexao) {
                await conexao.rollback();
            }

            console.error("Erro ao revogar certificado:", erro);

            return res.status(500).json({
                erro: "Não foi possível revogar o certificado."
            });

        } finally {
            if (conexao) {
                conexao.release();
            }
        }
    }
);

// ==========================================
// SUBSTITUIÇÃO DE CERTIFICADOS
// ==========================================

router.patch(
    "/professor/certificados/:id/substituir",
    exigirLogin,
    exigirProfessor,
    async (req, res) => {
        let conexao;
        let caminhoPdfNovo = null;
        let transacaoConfirmada = false;

        try {
            const idCertificado = Number(req.params.id);
            const idProfessor = req.session.usuario.id;
            const motivo = String(req.body.motivo || "").trim();

            if (!Number.isInteger(idCertificado) || idCertificado <= 0) {
                return res.status(400).json({
                    erro: "ID do certificado inválido."
                });
            }

            if (!motivo || motivo.length > 500) {
                return res.status(400).json({
                    erro: "Informe um motivo com até 500 caracteres."
                });
            }

            conexao = await banco.getConnection();
            await conexao.beginTransaction();

            // Verificar propriedade e bloquear o certificado durante a operação.
            const [certificados] = await conexao.execute(`
                SELECT
                    cert.id_certificado,
                    cert.id_matricula,
                    cert.status,
                    cert.versao_conclusao,
                    cert.versao_template,
                    cert.dados_snapshot
                FROM certificado cert
                INNER JOIN matricula m
                    ON m.id_matricula = cert.id_matricula
                INNER JOIN curso c
                    ON c.id_curso = m.id_curso
                WHERE cert.id_certificado = ?
                  AND c.id_professor = ?
                FOR UPDATE
            `, [idCertificado, idProfessor]);

            if (certificados.length === 0) {
                await conexao.rollback();

                return res.status(404).json({
                    erro: "Certificado não encontrado."
                });
            }

            const certificado = certificados[0];

            if (certificado.status !== "emitido") {
                await conexao.rollback();

                return res.status(409).json({
                    erro: "Somente certificados emitidos podem ser substituídos."
                });
            }

            const novaVersao = certificado.versao_conclusao + 1;
            const novoCodigo = crypto.randomUUID();

            // Atualizar o certificado anterior.
            await conexao.execute(`
                UPDATE certificado
                SET status = 'substituido'
                WHERE id_certificado = ?
            `, [idCertificado]);

            // Registrar a substituição do certificado anterior.
            await conexao.execute(`
                INSERT INTO historico_certificado (
                    id_certificado,
                    status_anterior,
                    status_novo,
                    motivo,
                    autor_emissao
                )
                VALUES (?, 'emitido', 'substituido', ?, ?)
            `, [
                idCertificado,
                motivo,
                req.session.usuario.nome
            ]);

            // Criar o snapshot atualizado para a nova versão.
            const urlPublica = process.env.CERTIFICADO_PUBLIC_URL
                ?.replace(/\/+$/, "");

            if (!urlPublica) {
                throw new Error(
                    "Configure CERTIFICADO_PUBLIC_URL antes de substituir certificados."
                );
            }

            const dadosSnapshot = typeof certificado.dados_snapshot === "string"
                ? JSON.parse(certificado.dados_snapshot)
                : { ...certificado.dados_snapshot };

            dadosSnapshot.codigo = novoCodigo;
            dadosSnapshot.verificationUrl =
                `${urlPublica}/api/certificados/validar/${novoCodigo}`;

            // Criar o novo registro.
            const [novoCertificado] = await conexao.execute(`
                INSERT INTO certificado (
                    id_matricula,
                    codigo_validacao,
                    versao_conclusao,
                    status,
                    versao_template,
                    dados_snapshot
                )
                VALUES (?, ?, ?, 'emitido', ?, ?)
            `, [
                certificado.id_matricula,
                novoCodigo,
                novaVersao,
                certificado.versao_template,
                JSON.stringify(dadosSnapshot)
            ]);

            // Gerar o PDF da nova versão.
            caminhoPdfNovo = path.join(
                pastaCertificados,
                `${novoCodigo}.pdf`
            );

            const resultadoPdf = await gerarPdfCertificado(
                dadosSnapshot,
                caminhoPdfNovo
            );

            // Calcular o hash SHA-256 do PDF.
            const hashPdf = crypto
                .createHash("sha256")
                .update(fs.readFileSync(caminhoPdfNovo))
                .digest("hex");

            // Atualizar os dados do arquivo no banco.
            await conexao.execute(`
                UPDATE certificado
                SET
                    versao_template = ?,
                    hash_pdf = ?,
                    caminho_pdf = ?,
                    dados_snapshot = ?
                WHERE id_certificado = ?
            `, [
                resultadoPdf.versaoTemplate,
                hashPdf,
                caminhoPdfNovo,
                JSON.stringify(dadosSnapshot),
                novoCertificado.insertId
            ]);

            // Registrar a emissão da nova versão.
            await conexao.execute(`
                INSERT INTO historico_certificado (
                    id_certificado,
                    status_anterior,
                    status_novo,
                    motivo,
                    autor_emissao
                )
                VALUES (?, NULL, 'emitido', ?, ?)
            `, [
                novoCertificado.insertId,
                "Nova versão emitida: " + motivo,
                req.session.usuario.nome
            ]);

            await conexao.commit();
            transacaoConfirmada = true;

            return res.json({
                sucesso: true,
                mensagem: "Certificado substituído com sucesso.",
                certificado: {
                    id: novoCertificado.insertId,
                    codigoValidacao: novoCodigo,
                    versao: novaVersao,
                    status: "emitido"
                }
            });

        } catch (erro) {
            if (conexao && !transacaoConfirmada) {
                try {
                    await conexao.rollback();
                } catch (erroRollback) {
                    console.error("Erro ao desfazer transação:", erroRollback);
                }
            }

            if (!transacaoConfirmada && caminhoPdfNovo && fs.existsSync(caminhoPdfNovo)) {
                try {
                    fs.unlinkSync(caminhoPdfNovo);
                } catch (erroArquivo) {
                    console.error("Erro ao remover PDF da substituição:", erroArquivo);
                }
            }

            console.error("Erro ao substituir certificado:", erro);

            return res.status(500).json({
                erro: "Não foi possível substituir o certificado."
            });

        } finally {
            if (conexao) {
                conexao.release();
            }
        }
    }
);

// ==========================================
// VALIDAÇÃO PÚBLICA DE CERTIFICADOS
// ==========================================

router.get("/certificados/validar/:codigo", async (req, res) => {
    try {
        const codigo = String(req.params.codigo || "").trim();

        // Validação do formato UUID v4.
        const uuidV4Regex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        if (!uuidV4Regex.test(codigo)) {
            return res.status(404).json({
                valido: false,
                mensagem: "Certificado não encontrado."
            });
        }

        const [certificados] = await banco.execute(`
            SELECT
                cert.codigo_validacao AS codigo,
                cert.status AS status,
                cert.data_emissao AS dataEmissao,
                a.nome AS aluno,
                c.nome_curso AS curso,
                c.carga_horaria AS cargaHoraria
            FROM certificado cert
            INNER JOIN matricula m
                ON m.id_matricula = cert.id_matricula
            INNER JOIN aluno a
                ON a.id_aluno = m.id_aluno
            INNER JOIN curso c
                ON c.id_curso = m.id_curso
            WHERE cert.codigo_validacao = ?
            LIMIT 1
        `, [codigo]);

        if (!certificados.length) {
            return res.status(404).json({
                valido: false,
                mensagem: "Certificado não encontrado."
            });
        }

        const certificado = certificados[0];

        if (certificado.status !== "emitido") {
            const mensagens = {
                revogado: "Este certificado foi revogado.",
                substituido: "Este certificado foi substituído por uma nova versão."
            };

            return res.status(200).json({
                valido: false,
                status: certificado.status,
                mensagem: mensagens[certificado.status] || "Certificado indisponível."
            });
        }

        return res.json({
            valido: true,
            mensagem: "Certificado autêntico.",
            certificado: {
                codigo: certificado.codigo,
                aluno: certificado.aluno,
                curso: certificado.curso,
                cargaHoraria: Number(certificado.cargaHoraria) || 0,
                data: certificado.dataEmissao
            }
        });

    } catch (erro) {
        console.error("Erro ao validar certificado:", erro);

        return res.status(500).json({
            valido: false,
            mensagem: "Não foi possível validar o certificado."
        });
    }
});

router.get(
    "/aluno/certificados/:codigo/pdf",
    exigirLogin,
    exigirAluno,
    async (req, res) => {
        try {
            const codigo = String(req.params.codigo || "").trim();
            const idAluno = req.session.usuario.id;

            const [certificados] = await banco.execute(`
                SELECT cert.caminho_pdf
                FROM certificado cert
                INNER JOIN matricula m
                    ON m.id_matricula = cert.id_matricula
                WHERE cert.codigo_validacao = ?
                AND m.id_aluno = ?
                AND cert.status = 'emitido'
                LIMIT 1
            `, [codigo, idAluno]);

            if (!certificados.length || !certificados[0].caminho_pdf) {
                return res.status(404).json({
                    erro: "Certificado não encontrado."
                });
            }

            const caminhoPdf = path.resolve(
                certificados[0].caminho_pdf
            );

            const caminhoBase = path.resolve(pastaCertificados)
                + path.sep;

            if (!caminhoPdf.startsWith(caminhoBase)) {
                return res.status(403).json({
                    erro: "Acesso ao arquivo não permitido."
                });
            }

            if (!fs.existsSync(caminhoPdf)) {
                return res.status(404).json({
                    erro: "Arquivo do certificado não encontrado."
                });
            }

            const visualizar = req.query.visualizar === "1";

            return res.sendFile(
                caminhoPdf,
                {
                    headers: {
                        "Content-Type": "application/pdf",
                        "Content-Disposition": visualizar
                            ? "inline"
                            : "attachment"
                    }
                }
            );

        } catch (erro) {
            console.error("Erro ao baixar certificado:", erro);

            return res.status(500).json({
                erro: "Não foi possível baixar o certificado."
            });
        }
    }
);

module.exports = router;