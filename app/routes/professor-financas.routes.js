const express = require("express");
const router = express.Router();

const banco = require("../config/database");
const { exigirProfessor } = require("../middlewares/autenticacao");

// Gamificação do professor — dados reais do banco
router.get("/professor/gamificacao", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const [dados] = await banco.execute(`
            SELECT
                COUNT(*) AS totalCursos,

                SUM(
                    CASE WHEN c.status = 'publicado'
                    THEN 1 ELSE 0 END
                ) AS publicados,

                SUM(
                    CASE WHEN c.status = 'rascunho'
                    THEN 1 ELSE 0 END
                ) AS rascunhos,

                COALESCE((
                    SELECT COUNT(*)
                    FROM matricula m
                    INNER JOIN curso c2
                        ON c2.id_curso = m.id_curso
                    WHERE c2.id_professor = ?
                ), 0) AS matriculas,

                COALESCE((
                    SELECT COUNT(*)
                    FROM matricula m
                    INNER JOIN curso c2
                        ON c2.id_curso = m.id_curso
                    WHERE c2.id_professor = ?
                      AND m.progresso >= 100
                ), 0) AS conclusoes,

                COALESCE((
                    SELECT COUNT(*)
                    FROM aula a
                    INNER JOIN modulo mo
                        ON mo.id_modulo = a.id_modulo
                    INNER JOIN curso c2
                        ON c2.id_curso = mo.id_curso
                    WHERE c2.id_professor = ?
                ), 0) AS conteudos,

                COALESCE((
                    SELECT AVG(av.nota)
                    FROM avaliacao av
                    INNER JOIN matricula m
                        ON m.id_matricula = av.id_matricula
                    INNER JOIN curso c2
                        ON c2.id_curso = m.id_curso
                    WHERE c2.id_professor = ?
                ), 0) AS mediaAvaliacoes,

                SUM(
                    CASE
                        WHEN c.nivel = 'expert'
                        AND c.status = 'publicado'
                        THEN 1
                        ELSE 0
                    END
                ) AS cursosExpert

            FROM curso c
            WHERE c.id_professor = ?
        `, [
            idProfessor,
            idProfessor,
            idProfessor,
            idProfessor,
            idProfessor
        ]);

        const estatisticas = dados[0];

        // Recupera o XP acumulado no histórico
        const [resultadoXP] = await banco.execute(`
            SELECT COALESCE(SUM(quantidade), 0) AS xp
            FROM historico_xp_professor
            WHERE id_professor = ?
        `, [idProfessor]);

        const xp = Number(resultadoXP[0].xp) || 0;

        const nivel = Math.floor(xp / 150) + 1;

        // Verifica as conquistas desbloqueadas
        const conquistas = [
            {
                codigo: "p1",
                desbloqueada: Number(estatisticas.publicados) >= 1
            },
            {
                codigo: "ref",
                desbloqueada:
                    Number(estatisticas.publicados) >= 3 &&
                    Number(estatisticas.mediaAvaliacoes) >= 4.5
            },
            {
                codigo: "m100",
                desbloqueada: Number(estatisticas.matriculas) >= 100
            },
            {
                codigo: "exp",
                desbloqueada: Number(estatisticas.cursosExpert) >= 1
            },
            {
                codigo: "c1",
                desbloqueada: Number(estatisticas.conclusoes) >= 1
            },
            {
                codigo: "n3",
                desbloqueada: nivel >= 3
            }
        ];

        const novasConquistas = [];

        for (const conquista of conquistas) {
            if (!conquista.desbloqueada) continue;

            const [resultado] = await banco.execute(`
                INSERT IGNORE INTO conquista_professor
                    (id_professor, codigo_conquista)
                VALUES (?, ?)
            `, [idProfessor, conquista.codigo]);

            if (resultado.affectedRows > 0) {
                novasConquistas.push(conquista.codigo);
            }
        }

        // Recupera as conquistas persistidas
        const [conquistasSalvas] = await banco.execute(`
            SELECT codigo_conquista, data_desbloqueio
            FROM conquista_professor
            WHERE id_professor = ?
            ORDER BY data_desbloqueio ASC
        `, [idProfessor]);

        res.json({
            ...estatisticas,
            xp,
            nivel,
            conquistas: conquistasSalvas,
            novasConquistas
        });

    } catch (erro) {
        console.error("Erro ao carregar gamificação do professor:", erro);

        res.status(500).json({
            erro: "Não foi possível carregar a gamificação."
        });
    }
});

// Dados dos relatórios do professor autenticado
router.get("/professor/relatorios", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        // Período permitido: 30, 90 ou 365 dias
        const periodosPermitidos = [30, 90, 365];
        const diasInformados = Number(req.query.periodo);
        const dias = periodosPermitidos.includes(diasInformados)
            ? diasInformados
            : 30;

        // Curso selecionado (opcional)
        const idCurso = req.query.curso
            ? Number(req.query.curso)
            : null;

        if (
            idCurso !== null &&
            (!Number.isInteger(idCurso) || idCurso <= 0)
        ) {
            return res.status(400).json({
                erro: "Curso inválido."
            });
        }

        // Confirma que o curso pertence ao professor
        if (idCurso !== null) {
            const [cursoExiste] = await banco.execute(`
                SELECT id_curso
                FROM curso
                WHERE id_curso = ?
                  AND id_professor = ?
            `, [idCurso, idProfessor]);

            if (cursoExiste.length === 0) {
                return res.status(404).json({
                    erro: "Curso não encontrado."
                });
            }
        }

        const filtroCurso = idCurso !== null
            ? "AND m.id_curso = ?"
            : "";

        const parametrosMatriculas = idCurso !== null
            ? [idProfessor, dias, idCurso]
            : [idProfessor, dias];

        // Métricas de matrículas
        const [metricas] = await banco.execute(`
            SELECT
                COUNT(*) AS totalInscricoes,

                SUM(
                    CASE
                        WHEN m.situacao = 'aprovado'
                          OR m.progresso >= 100
                        THEN 1 ELSE 0
                    END
                ) AS totalConcluidos,

                SUM(
                    CASE
                        WHEN m.situacao = 'em_andamento'
                         AND m.progresso < 100
                        THEN 1 ELSE 0
                    END
                ) AS alunosEmAndamento

            FROM matricula m
            INNER JOIN curso c
                ON c.id_curso = m.id_curso

            WHERE c.id_professor = ?
              AND m.data_matricula >= DATE_SUB(
                  CURDATE(),
                  INTERVAL ? DAY
              )
              ${filtroCurso}
        `, parametrosMatriculas);

        // Receita de compras efetivamente pagas
        const parametrosReceita = idCurso !== null
            ? [idProfessor, dias, idCurso]
            : [idProfessor, dias];

        const filtroReceita = idCurso !== null
            ? "AND ic.id_curso = ?"
            : "";

        const [receita] = await banco.execute(`
            SELECT
                COALESCE(SUM(ic.valor_unitario), 0) AS receitaTotal

            FROM item_compra ic
            INNER JOIN compra cp
                ON cp.id_compra = ic.id_compra
            INNER JOIN curso c
                ON c.id_curso = ic.id_curso

            WHERE c.id_professor = ?
              AND cp.status = 'paga'
              AND cp.data_compra >= DATE_SUB(
                  CURDATE(),
                  INTERVAL ? DAY
              )
              ${filtroReceita}
        `, parametrosReceita);

        // Inscrições agrupadas por curso
        const [cursos] = await banco.execute(`
            SELECT
                c.id_curso AS cursoId,
                c.nome_curso AS cursoNome,
                COUNT(m.id_matricula) AS inscricoes,

                SUM(
                    CASE
                        WHEN m.situacao = 'aprovado'
                          OR m.progresso >= 100
                        THEN 1 ELSE 0
                    END
                ) AS concluidos

            FROM curso c
            LEFT JOIN matricula m
                ON m.id_curso = c.id_curso
                AND m.data_matricula >= DATE_SUB(
                    CURDATE(),
                    INTERVAL ? DAY
                )

            WHERE c.id_professor = ?
              ${idCurso !== null ? "AND c.id_curso = ?" : ""}

            GROUP BY c.id_curso, c.nome_curso
            ORDER BY inscricoes DESC
        `, idCurso !== null
            ? [dias, idProfessor, idCurso]
            : [dias, idProfessor]
        );

        const dados = metricas[0];

        const totalInscricoes = Number(dados.totalInscricoes) || 0;
        const totalConcluidos = Number(dados.totalConcluidos) || 0;
        const alunosEmAndamento = Number(dados.alunosEmAndamento) || 0;

        return res.json({
            sucesso: true,

            periodo: dias,
            curso: idCurso,

            metricas: {
                totalInscricoes,
                totalConcluidos,
                alunosEmAndamento,
                receitaTotal: Number(receita[0].receitaTotal) || 0
            },

            status: {
                concluidos: totalConcluidos,
                emAndamento: alunosEmAndamento
            },

            cursos: cursos.map(c => ({
                cursoId: Number(c.cursoId),
                cursoNome: c.cursoNome,
                inscricoes: Number(c.inscricoes) || 0,
                concluidos: Number(c.concluidos) || 0
            }))
        });

    } catch (erro) {
        console.error("Erro ao carregar relatórios do professor:", erro);

        return res.status(500).json({
            erro: "Não foi possível carregar os relatórios."
        });
    }
});

// Dados financeiros do professor autenticado
router.get("/professor/financas", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;
        const mes = req.query.mes || "";

        // Validar o mês recebido no formato AAAA-MM
        if (mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
            return res.status(400).json({
                erro: "Mês inválido."
            });
        }

        const parametros = [idProfessor];
        let filtroMes = "";

        if (mes) {
            filtroMes = `
                AND cp.data_compra >= ?
                AND cp.data_compra < DATE_ADD(?, INTERVAL 1 MONTH)
            `;

            parametros.push(`${mes}-01`, `${mes}-01`);
        }

        // Vendas pagas agrupadas por curso
        const [cursos] = await banco.execute(`
            SELECT
                c.id_curso AS cursoId,
                c.nome_curso AS cursoNome,
                c.nivel AS nivel,
                MAX(cp.data_compra) AS ultimaVenda,
                COUNT(DISTINCT cp.id_compra) AS vendas,
                COALESCE(SUM(ic.valor_unitario), 0) AS faturamentoBruto

            FROM curso c

            INNER JOIN item_compra ic
                ON ic.id_curso = c.id_curso

            INNER JOIN compra cp
                ON cp.id_compra = ic.id_compra

            WHERE c.id_professor = ?
              AND cp.status = 'paga'
              ${filtroMes}

            GROUP BY
                c.id_curso,
                c.nome_curso,
                c.nivel

            ORDER BY ultimaVenda DESC
        `, parametros);

        // Total de compras pagas do professor no período.
        // COUNT DISTINCT evita contar duas vezes uma compra com vários cursos.
        const parametrosTotal = [idProfessor];
        let filtroMesTotal = "";

        if (mes) {
            filtroMesTotal = `
                AND cp.data_compra >= ?
                AND cp.data_compra < DATE_ADD(?, INTERVAL 1 MONTH)
            `;

            parametrosTotal.push(`${mes}-01`, `${mes}-01`);
        }

        const [totalVendas] = await banco.execute(`
            SELECT COUNT(DISTINCT cp.id_compra) AS total
            FROM compra cp
            INNER JOIN item_compra ic
                ON ic.id_compra = cp.id_compra
            INNER JOIN curso c
                ON c.id_curso = ic.id_curso
            WHERE c.id_professor = ?
              AND cp.status = 'paga'
              ${filtroMesTotal}
        `, parametrosTotal);

        // Busca os percentuais configurados dos níveis.
        const [configuracoes] = await banco.execute(`
            SELECT configuracao
            FROM configuracoes_niveis
            WHERE id_config = 1
            LIMIT 1
        `);

        if (!configuracoes.length) {
            throw new Error("Configurações de níveis não encontradas.");
        }

        const niveis = typeof configuracoes[0].configuracao === "string"
            ? JSON.parse(configuracoes[0].configuracao)
            : configuracoes[0].configuracao;

        const percentualOperacional =
            (Number(niveis.operacional?.docente || 0) - 15) / 100;

        const percentualEstrategico =
            (Number(niveis.estrategico?.docente || 0) - 15) / 100;

        const percentualExpert =
            (Number(niveis.expert?.docente || 0) - 15) / 100;

        // Calcula a receita líquida de todas as vendas pagas,
        // sem aplicar o filtro mensal.
        const [receitaGeral] = await banco.execute(`
            SELECT COALESCE(SUM(
                ic.valor_unitario *
                CASE LOWER(TRIM(c.nivel))
                    WHEN 'operacional' THEN ?
                    WHEN 'estrategico' THEN ?
                    WHEN 'expert' THEN ?
                    ELSE 0
                END
            ), 0) AS total
            FROM curso c
            INNER JOIN item_compra ic
                ON ic.id_curso = c.id_curso
            INNER JOIN compra cp
                ON cp.id_compra = ic.id_compra
            WHERE c.id_professor = ?
              AND cp.status = 'paga'
        `, [
            percentualOperacional,
            percentualEstrategico,
            percentualExpert,
            idProfessor
        ]);

        // Desconta os saques que já comprometem o saldo.
        const [saques] = await banco.execute(`
            SELECT COALESCE(SUM(valor), 0) AS total
            FROM solicitacao_saque
            WHERE id_professor = ?
              AND status IN ('solicitado', 'aprovado', 'pago')
        `, [idProfessor]);

        const saldoDisponivel = Math.max(
            0,
            Number(receitaGeral[0].total || 0) -
            Number(saques[0].total || 0)
        );

        return res.json({
            sucesso: true,
            mes: mes || null,
            totalVendas: Number(totalVendas[0].total) || 0,
            saldoDisponivel: Number(saldoDisponivel.toFixed(2)),
            cursos: cursos.map(curso => ({
                cursoId: Number(curso.cursoId),
                cursoNome: curso.cursoNome,
                nivel: curso.nivel,
                ultimaVenda: curso.ultimaVenda,
                vendas: Number(curso.vendas) || 0,
                faturamentoBruto: Number(curso.faturamentoBruto) || 0
            }))
        });

    } catch (erro) {
        console.error("Erro ao carregar finanças do professor:", erro);

        return res.status(500).json({
            erro: "Não foi possível carregar os dados financeiros."
        });
    }
});

// Consultar dados bancários do professor autenticado
router.get("/professor/dados-bancarios", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const [dados] = await banco.execute(`
            SELECT banco, agencia, conta
            FROM dados_bancarios_professor
            WHERE id_professor = ?
            LIMIT 1
        `, [idProfessor]);

        return res.json({
            sucesso: true,
            dados: dados.length ? dados[0] : null
        });

    } catch (erro) {
        console.error("Erro ao consultar dados bancários:", erro);

        return res.status(500).json({
            erro: "Não foi possível consultar os dados bancários."
        });
    }
});

// Cadastrar ou atualizar dados bancários do professor
router.put("/professor/dados-bancarios", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;

        const bancoNome = String(req.body.banco || "").trim();
        const agencia = String(req.body.agencia || "").trim();
        const conta = String(req.body.conta || "").trim();

        if (!bancoNome || !agencia || !conta) {
            return res.status(400).json({
                erro: "Preencha banco, agência e conta."
            });
        }

        if (
            bancoNome.length > 100 ||
            agencia.length > 30 ||
            conta.length > 40
        ) {
            return res.status(400).json({
                erro: "Um ou mais campos ultrapassaram o tamanho permitido."
            });
        }

        await banco.execute(`
            INSERT INTO dados_bancarios_professor
                (id_professor, banco, agencia, conta)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                banco = VALUES(banco),
                agencia = VALUES(agencia),
                conta = VALUES(conta)
        `, [idProfessor, bancoNome, agencia, conta]);

        return res.json({
            sucesso: true,
            mensagem: "Dados bancários salvos com sucesso."
        });

    } catch (erro) {
        console.error("Erro ao salvar dados bancários:", erro);

        return res.status(500).json({
            erro: "Não foi possível salvar os dados bancários."
        });
    }
});

// Solicitar saque do professor autenticado
router.post("/professor/solicitar-saque", exigirProfessor, async (req, res) => {
    let conexao;

    try {
        const idProfessor = req.session.usuario.id;

        conexao = await banco.getConnection();
        await conexao.beginTransaction();

        // Busca os percentuais configurados para cada nível.
        const [configuracoes] = await conexao.execute(`
            SELECT configuracao
            FROM configuracoes_niveis
            WHERE id_config = 1
            LIMIT 1
        `);

        if (!configuracoes.length) {
            throw new Error("Configurações de níveis não encontradas.");
        }

        const niveis = typeof configuracoes[0].configuracao === "string"
            ? JSON.parse(configuracoes[0].configuracao)
            : configuracoes[0].configuracao;

        const percentualOperacional =
            (Number(niveis.operacional?.docente || 0) - 15) / 100;

        const percentualEstrategico =
            (Number(niveis.estrategico?.docente || 0) - 15) / 100;

        const percentualExpert =
            (Number(niveis.expert?.docente || 0) - 15) / 100;

        // Bloqueia o registro do professor para evitar saques simultâneos.
        await conexao.execute(`
            SELECT id_professor
            FROM professor
            WHERE id_professor = ?
            FOR UPDATE
        `, [idProfessor]);

        // Verifica se existem dados bancários cadastrados.
        const [dadosBancarios] = await conexao.execute(`
            SELECT banco, agencia, conta
            FROM dados_bancarios_professor
            WHERE id_professor = ?
            LIMIT 1
        `, [idProfessor]);

        if (
            !dadosBancarios.length ||
            !dadosBancarios[0].banco ||
            !dadosBancarios[0].agencia ||
            !dadosBancarios[0].conta
        ) {
            await conexao.rollback();

            return res.status(400).json({
                sucesso: false,
                erro: "Cadastre seus dados bancários antes de solicitar o saque."
            });
        }

        // Calcula a receita líquida de todas as vendas pagas.
        const [resultadoFinanceiro] = await conexao.execute(`
            SELECT
                COALESCE(
                    SUM(
                        ic.valor_unitario *
                        (
                            CASE LOWER(TRIM(c.nivel))
                                WHEN 'operacional' THEN ?
                                WHEN 'estrategico' THEN ?
                                WHEN 'expert' THEN ?
                                ELSE 0
                            END
                        )
                    ), 0
                ) AS receita_liquida

            FROM curso c

            INNER JOIN item_compra ic
                ON ic.id_curso = c.id_curso

            INNER JOIN compra cp
                ON cp.id_compra = ic.id_compra

            WHERE c.id_professor = ?
                AND cp.status = 'paga'
            `, [
                percentualOperacional,
                percentualEstrategico,
                percentualExpert,
                idProfessor
            ]);

        const receitaLiquida =
            Number(resultadoFinanceiro[0].receita_liquida) || 0;

        // Soma os saques que comprometem o saldo.
        const [resultadoSaques] = await conexao.execute(`
            SELECT COALESCE(SUM(valor), 0) AS total_saques
            FROM solicitacao_saque
            WHERE id_professor = ?
              AND status IN ('solicitado', 'aprovado', 'pago')
        `, [idProfessor]);

        const totalSaques =
            Number(resultadoSaques[0].total_saques) || 0;

        const saldoDisponivel = Math.max(
            0,
            Number((receitaLiquida - totalSaques).toFixed(2))
        );

        if (saldoDisponivel <= 0) {
            await conexao.rollback();

            return res.status(400).json({
                sucesso: false,
                erro: "Não há saldo disponível para saque."
            });
        }

        // Registra a solicitação do valor disponível.
        await conexao.execute(`
            INSERT INTO solicitacao_saque (
                id_professor,
                valor,
                status
            )
            VALUES (?, ?, 'solicitado')
        `, [idProfessor, saldoDisponivel]);

        // Registra uma notificação para o professor.
        await conexao.execute(`
            INSERT INTO notificacao (
                id_professor,
                titulo,
                mensagem
            )
            VALUES (?, ?, ?)
        `, [
            idProfessor,
            "Saque solicitado",
            `Sua solicitação de R$ ${saldoDisponivel.toFixed(2).replace(".", ",")} foi enviada com sucesso.`
        ]);

        await conexao.commit();

        return res.json({
            sucesso: true,
            mensagem: "Solicitação de saque registrada com sucesso.",
            valor: saldoDisponivel
        });

    } catch (erro) {
        if (conexao) {
            await conexao.rollback();
        }

        console.error("Erro ao solicitar saque:", erro);

        return res.status(500).json({
            sucesso: false,
            erro: "Não foi possível processar sua solicitação de saque."
        });

    } finally {
        if (conexao) {
            conexao.release();
        }
    }
});

 // Histórico de saques do professor autenticado
router.get("/professor/saques", exigirProfessor, async (req, res) => {
    try {
        const idProfessor = req.session.usuario.id;
        const mes = req.query.mes || "";

        // Validar o mês recebido no formato AAAA-MM
        if (mes && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
            return res.status(400).json({
                sucesso: false,
                erro: "Mês inválido."
            });
        }

        const parametros = [idProfessor];
        let filtroMes = "";

        // Filtrar o histórico pelo mês selecionado, se houver
        if (mes) {
            filtroMes = `
                AND data_solicitacao >= ?
                AND data_solicitacao < DATE_ADD(?, INTERVAL 1 MONTH)
            `;

            parametros.push(`${mes}-01`, `${mes}-01`);
        }

        const [saques] = await banco.execute(`
            SELECT
                id_saque AS idSaque,
                valor,
                status,
                data_solicitacao AS dataSolicitacao
            FROM solicitacao_saque
            WHERE id_professor = ?
            ${filtroMes}
            ORDER BY data_solicitacao DESC, id_saque DESC
        `, parametros);

        return res.json({
            sucesso: true,
            saques: saques.map(saque => ({
                idSaque: Number(saque.idSaque),
                valor: Number(saque.valor),
                status: saque.status,
                dataSolicitacao: saque.dataSolicitacao
            }))
        });

    } catch (erro) {
        console.error("Erro ao carregar histórico de saques:", erro);

        return res.status(500).json({
            sucesso: false,
            erro: "Não foi possível carregar o histórico de saques."
        });
    }
});

module.exports = router;