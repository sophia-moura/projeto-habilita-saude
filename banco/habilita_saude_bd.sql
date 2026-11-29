CREATE DATABASE IF NOT EXISTS habilita_saude
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE habilita_saude;

-- usuário
CREATE TABLE aluno (
    id_aluno    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome        VARCHAR(150) NOT NULL,
    cpf         CHAR(11) NULL,
    email       VARCHAR(150) NOT NULL,
    telefone    VARCHAR(11) NULL,
    cep         CHAR(8) NULL,
    estado      CHAR(2) NULL,
    cidade      VARCHAR(100) NULL,
    bairro      VARCHAR(100) NULL,
    rua         VARCHAR(150) NULL,
    numero      VARCHAR(20) NULL,
    complemento VARCHAR(100) NULL,
    senha_hash  VARCHAR(255) NOT NULL,
    foto_perfil VARCHAR(255) NULL,
    CONSTRAINT pk_aluno PRIMARY KEY (id_aluno),
    CONSTRAINT uk_aluno_email UNIQUE (email)
) ENGINE=InnoDB;

CREATE TABLE professor (
    id_professor          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    nome                  VARCHAR(150) NOT NULL,
    email                 VARCHAR(150) NOT NULL,
    telefone              VARCHAR(11) NULL,
    cep                   CHAR(8) NULL,
    estado                CHAR(2) NULL,
    cidade                VARCHAR(100) NULL,
    bairro                VARCHAR(100) NULL,
    rua                   VARCHAR(150) NULL,
    numero                VARCHAR(20) NULL,
    complemento           VARCHAR(100) NULL,
    formacao_academica    VARCHAR(150) NULL,
    titulacao             VARCHAR(50) NULL,
    conselho_profissional VARCHAR(50) NULL,
    numero_registro       VARCHAR(30) NULL,
    uf_registro           CHAR(2) NULL,
    senha_hash            VARCHAR(255) NOT NULL,
    foto_perfil           VARCHAR(255) NULL,
    curriculo             TEXT NULL,
    CONSTRAINT pk_professor PRIMARY KEY (id_professor),
    CONSTRAINT uk_professor_email UNIQUE (email)
) ENGINE=InnoDB;

CREATE TABLE curso (
    id_curso      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor  INT UNSIGNED NOT NULL,
    nome_curso    VARCHAR(150) NOT NULL,
    subtitulo     VARCHAR(200) NULL,
    descricao     TEXT NULL,
    area_tematica VARCHAR(80) NULL,
    publico_alvo  VARCHAR(200) NULL,
    carga_horaria SMALLINT UNSIGNED NULL,
    nivel         VARCHAR(50) NULL,
    certificado   VARCHAR(50) NULL,
    checklist     JSON NULL,
    imagem_url    VARCHAR(500) NULL,
    curso_demo    BOOLEAN NOT NULL DEFAULT FALSE,
    preco         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status        ENUM('rascunho','publicado')
                  NOT NULL DEFAULT 'rascunho',
    data_criacao  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_curso PRIMARY KEY (id_curso),
    CONSTRAINT fk_curso_professor FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor),
    CONSTRAINT chk_curso_preco CHECK (preco >= 0)
) ENGINE=InnoDB;

CREATE TABLE modulo (
    id_modulo  	  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_curso      INT UNSIGNED NOT NULL,
    titulo        VARCHAR(150) NOT NULL,
    carga_horaria DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    ordem         INT UNSIGNED NOT NULL,
    CONSTRAINT pk_modulo PRIMARY KEY (id_modulo),
    CONSTRAINT fk_modulo_curso FOREIGN KEY (id_curso)
        REFERENCES curso (id_curso) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE aula (
    id_aula    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_modulo  INT UNSIGNED NOT NULL,

    titulo     VARCHAR(150) NOT NULL,
    conteudo   TEXT NULL,

    tipo ENUM(
        'video',
        'pdf',
        'ebook',
        'slide',
        'mapa',
        'quiz',
        'caso',
        'material',
        'link',
        'texto'
    ) NOT NULL DEFAULT 'texto',

    arquivo_url VARCHAR(500) NULL,
    metadados   JSON NULL,

    ordem      INT UNSIGNED NOT NULL,

    CONSTRAINT pk_aula PRIMARY KEY (id_aula),

    CONSTRAINT fk_aula_modulo FOREIGN KEY (id_modulo)
        REFERENCES modulo (id_modulo) ON DELETE CASCADE

) ENGINE=InnoDB;

-- vendas e aprendizagem
CREATE TABLE compra (
    id_compra    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno     INT UNSIGNED NOT NULL,
    data_compra  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valor_total  DECIMAL(10,2) NOT NULL,
    status       ENUM('pendente','paga','cancelada') NOT NULL DEFAULT 'pendente',
    CONSTRAINT pk_compra PRIMARY KEY (id_compra),
    CONSTRAINT fk_compra_aluno FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno),
    CONSTRAINT chk_compra_valor CHECK (valor_total >= 0)
) ENGINE=InnoDB;

CREATE TABLE item_compra (
    id_compra       INT UNSIGNED NOT NULL,
    id_curso        INT UNSIGNED NOT NULL,
    valor_unitario  DECIMAL(10,2) NOT NULL,
    CONSTRAINT pk_item_compra PRIMARY KEY (id_compra, id_curso),
    CONSTRAINT fk_item_compra_compra FOREIGN KEY (id_compra)
        REFERENCES compra (id_compra) ON DELETE CASCADE,
    CONSTRAINT fk_item_compra_curso FOREIGN KEY (id_curso)
        REFERENCES curso (id_curso),
    CONSTRAINT chk_item_valor CHECK (valor_unitario >= 0)
) ENGINE=InnoDB;

CREATE TABLE matricula (
    id_matricula    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno        INT UNSIGNED NOT NULL,
    id_curso        INT UNSIGNED NOT NULL,
    data_matricula  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    progresso       DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    nota_final      DECIMAL(5,2) NULL,
    situacao        ENUM('em_andamento','aprovado','reprovado') NOT NULL DEFAULT 'em_andamento',
    ultimo_acesso   DATETIME NULL DEFAULT NULL,
    CONSTRAINT pk_matricula PRIMARY KEY (id_matricula),
    CONSTRAINT uk_matricula_aluno_curso UNIQUE (id_aluno, id_curso),
    CONSTRAINT fk_matricula_aluno FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno),
    CONSTRAINT fk_matricula_curso FOREIGN KEY (id_curso)
        REFERENCES curso (id_curso),
    CONSTRAINT chk_matricula_progresso CHECK (progresso BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE certificado (
    id_certificado INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_matricula INT UNSIGNED NOT NULL,

    codigo_validacao CHAR(36) NOT NULL,
    versao_conclusao SMALLINT UNSIGNED NOT NULL DEFAULT 1,

    status ENUM(
        'emitido',
        'revogado',
        'substituido'
    ) NOT NULL DEFAULT 'emitido',

    versao_template VARCHAR(20) NOT NULL DEFAULT '2.0.0',
    dados_snapshot JSON NULL,

    hash_pdf CHAR(64) NULL,
    caminho_pdf VARCHAR(500) NULL,

    data_emissao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT pk_certificado
        PRIMARY KEY (id_certificado),

    CONSTRAINT uk_certificado_codigo
        UNIQUE (codigo_validacao),

    CONSTRAINT uk_certificado_versao
        UNIQUE (id_matricula, versao_conclusao),

    CONSTRAINT fk_certificado_matricula
        FOREIGN KEY (id_matricula)
        REFERENCES matricula (id_matricula),

    INDEX idx_certificado_status (status)
) ENGINE=InnoDB;

CREATE TABLE historico_certificado (
    id_historico INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_certificado INT UNSIGNED NOT NULL,

    status_anterior ENUM(
        'emitido',
        'revogado',
        'substituido'
    ) NULL,

    status_novo ENUM(
        'emitido',
        'revogado',
        'substituido'
    ) NOT NULL,

    motivo VARCHAR(500) NOT NULL,
    autor_emissao VARCHAR(150) NOT NULL,

    data_alteracao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_historico_certificado
        PRIMARY KEY (id_historico),

    CONSTRAINT fk_historico_certificado
        FOREIGN KEY (id_certificado)
        REFERENCES certificado (id_certificado),

    INDEX idx_historico_certificado (id_certificado),
    INDEX idx_historico_data (data_alteracao)
) ENGINE=InnoDB;

CREATE TABLE avaliacao (
    id_avaliacao     INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_matricula     INT UNSIGNED NOT NULL,
    nota             TINYINT UNSIGNED NOT NULL,
    comentario       TEXT NULL,
    data_avaliacao   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pk_avaliacao PRIMARY KEY (id_avaliacao),
    CONSTRAINT uk_avaliacao_matricula UNIQUE (id_matricula),
    CONSTRAINT fk_avaliacao_matricula FOREIGN KEY (id_matricula)
        REFERENCES matricula (id_matricula),
    CONSTRAINT chk_avaliacao_nota CHECK (nota BETWEEN 1 AND 5)
) ENGINE=InnoDB;

-- relatórios, notificações e suporte
CREATE TABLE relatorio (
    id_relatorio    INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor    INT UNSIGNED NOT NULL,
    id_curso        INT UNSIGNED NULL,
    tipo            ENUM('vendas','matriculas','avaliacoes','desempenho') NOT NULL,
    periodo_inicio  DATE NOT NULL,
    periodo_fim     DATE NOT NULL,
    data_geracao    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    conteudo        LONGTEXT NULL,
    CONSTRAINT pk_relatorio PRIMARY KEY (id_relatorio),
    CONSTRAINT fk_relatorio_professor FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor),
    CONSTRAINT fk_relatorio_curso FOREIGN KEY (id_curso)
        REFERENCES curso (id_curso),
    CONSTRAINT chk_relatorio_periodo CHECK (periodo_fim >= periodo_inicio)
) ENGINE=InnoDB;

CREATE TABLE chamado_suporte (
    id_chamado      INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno        INT UNSIGNED NOT NULL,
    id_professor    INT UNSIGNED NULL,
    assunto         VARCHAR(150) NOT NULL,
    curso           VARCHAR(150) NULL,
    descricao       TEXT NOT NULL,
    status          ENUM('aberto', 'lido', 'em_atendimento', 'resolvido') NOT NULL DEFAULT 'aberto',
    data_abertura   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_chamado PRIMARY KEY (id_chamado),

    CONSTRAINT fk_chamado_aluno FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno),

    CONSTRAINT fk_chamado_professor FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor),

    CONSTRAINT chk_chamado_solicitante CHECK
        (id_aluno IS NOT NULL)
) ENGINE=InnoDB;

-- Dados bancários de cada professor
CREATE TABLE IF NOT EXISTS dados_bancarios_professor (
    id_dados INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor INT UNSIGNED NOT NULL,
    banco VARCHAR(100) NOT NULL,
    agencia VARCHAR(30) NOT NULL,
    conta VARCHAR(40) NOT NULL,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id_dados),
    UNIQUE KEY uk_dados_bancarios_professor (id_professor),

    CONSTRAINT fk_dados_bancarios_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- Solicitações de saque dos professores
CREATE TABLE IF NOT EXISTS solicitacao_saque (
    id_saque INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor INT UNSIGNED NOT NULL,
    valor DECIMAL(10,2) NOT NULL,
    status ENUM(
        'solicitado',
        'aprovado',
        'pago',
        'recusado'
    ) NOT NULL DEFAULT 'solicitado',
    data_solicitacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_saque),
    INDEX idx_saque_professor (id_professor),
    INDEX idx_saque_status (status),

    CONSTRAINT fk_saque_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor)
        ON DELETE CASCADE,

    CONSTRAINT chk_saque_valor CHECK (valor > 0)
) ENGINE=InnoDB;

CREATE TABLE notificacao (
    id_notificacao  INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno        INT UNSIGNED NULL,
    id_professor    INT UNSIGNED NULL,
    id_chamado      INT UNSIGNED NULL,
    titulo          VARCHAR(150) NOT NULL,
    mensagem        TEXT NOT NULL,
    data_envio      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lida            BOOLEAN NOT NULL DEFAULT FALSE,

    CONSTRAINT pk_notificacao PRIMARY KEY (id_notificacao),

    CONSTRAINT fk_notificacao_aluno FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno),

    CONSTRAINT fk_notificacao_professor FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor),

    CONSTRAINT fk_notificacao_chamado FOREIGN KEY (id_chamado)
        REFERENCES chamado_suporte (id_chamado)
        ON DELETE SET NULL,

    CONSTRAINT chk_notificacao_destinatario CHECK (
        (id_aluno IS NOT NULL AND id_professor IS NULL)
        OR
        (id_aluno IS NULL AND id_professor IS NOT NULL)
    )
) ENGINE=InnoDB;

CREATE TABLE mensagem_chamado (
    id_mensagem INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_chamado INT UNSIGNED NOT NULL,
    remetente ENUM('aluno', 'professor') NOT NULL,
    mensagem TEXT NOT NULL,
    data_envio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_mensagem_chamado
        PRIMARY KEY (id_mensagem),

    CONSTRAINT fk_mensagem_chamado
        FOREIGN KEY (id_chamado)
        REFERENCES chamado_suporte (id_chamado)
        ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE aula_concluida (
    id_aluno INT UNSIGNED NOT NULL,
    id_aula INT UNSIGNED NOT NULL,
    data_conclusao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_aluno, id_aula),

    CONSTRAINT fk_aula_concluida_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
        ON DELETE CASCADE,

    CONSTRAINT fk_aula_concluida_aula
        FOREIGN KEY (id_aula)
        REFERENCES aula (id_aula)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- Dados principais da gamificação de cada aluno
CREATE TABLE IF NOT EXISTS gamificacao_aluno (
    id_aluno INT UNSIGNED NOT NULL,
    xp INT UNSIGNED NOT NULL DEFAULT 0,
    sequencia INT UNSIGNED NOT NULL DEFAULT 0,
    ultimo_dia DATE NULL,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id_aluno),

    CONSTRAINT fk_gamificacao_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
) ENGINE=InnoDB;

-- Histórico de XP recebido
CREATE TABLE IF NOT EXISTS historico_xp (
    id_historico INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno INT UNSIGNED NOT NULL,
    quantidade INT NOT NULL,
    motivo VARCHAR(150) NOT NULL,
    chave_evento VARCHAR(120) NOT NULL,
    data_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_historico),
    UNIQUE KEY uk_historico_evento (id_aluno, chave_evento),

    CONSTRAINT fk_historico_xp_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
) ENGINE=InnoDB;

-- Conquistas desbloqueadas
CREATE TABLE IF NOT EXISTS conquista_aluno (
    id_conquista_aluno INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_aluno INT UNSIGNED NOT NULL,
    codigo_conquista VARCHAR(50) NOT NULL,
    data_desbloqueio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_conquista_aluno),
    UNIQUE KEY uk_conquista_aluno (id_aluno, codigo_conquista),

    CONSTRAINT fk_conquista_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
) ENGINE=InnoDB;

-- Dados principais da gamificação de cada professor
CREATE TABLE IF NOT EXISTS gamificacao_professor (
    id_professor INT UNSIGNED NOT NULL,
    xp INT UNSIGNED NOT NULL DEFAULT 0,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id_professor),

    CONSTRAINT fk_gamificacao_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- Histórico de XP recebido pelos professores
CREATE TABLE IF NOT EXISTS historico_xp_professor (
    id_historico INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor INT UNSIGNED NOT NULL,
    quantidade INT NOT NULL,
    motivo VARCHAR(150) NOT NULL,
    chave_evento VARCHAR(120) NOT NULL,
    data_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_historico),

    UNIQUE KEY uk_historico_xp_professor_evento (
        id_professor,
        chave_evento
    ),

    CONSTRAINT fk_historico_xp_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- Conquistas desbloqueadas pelos professores
CREATE TABLE IF NOT EXISTS conquista_professor (
    id_conquista_professor INT UNSIGNED NOT NULL AUTO_INCREMENT,
    id_professor INT UNSIGNED NOT NULL,
    codigo_conquista VARCHAR(50) NOT NULL,
    data_desbloqueio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id_conquista_professor),

    UNIQUE KEY uk_conquista_professor (
        id_professor,
        codigo_conquista
    ),

    CONSTRAINT fk_conquista_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor (id_professor)
        ON DELETE CASCADE
) ENGINE=InnoDB;

-- Configurações dos níveis de certificação
CREATE TABLE IF NOT EXISTS configuracoes_niveis (
    id_config INT UNSIGNED NOT NULL DEFAULT 1,
    configuracao JSON NOT NULL,
    data_atualizacao DATETIME NOT NULL
        DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id_config)
) ENGINE=InnoDB;

-- Configuração inicial dos níveis
INSERT INTO configuracoes_niveis (
    id_config,
    configuracao
)
VALUES (
    1,
    JSON_OBJECT(
        'operacional', JSON_OBJECT(
            'trilha', 'Qualificação e Capacitação',
            'nome', 'Nível Operacional',
            'chMin', 4,
            'chMax', 8,
            'precoMin', 49,
            'precoMax', 97,
            'docente', 85,
            'aprovacao', 70,
            'notaMin', 6.0,
            'prazo', 3
        ),
        'estrategico', JSON_OBJECT(
            'trilha', 'Atualização e Aperfeiçoamento',
            'nome', 'Nível Estratégico',
            'chMin', 12,
            'chMax', 20,
            'precoMin', 197,
            'precoMax', 397,
            'docente', 90,
            'aprovacao', 75,
            'notaMin', 7.5,
            'prazo', 7
        ),
        'expert', JSON_OBJECT(
            'trilha', 'Proficiência Avançada',
            'nome', 'Nível Expert',
            'chMin', 30,
            'chMax', 9999,
            'precoMin', 497,
            'precoMax', 997,
            'docente', 92,
            'aprovacao', 80,
            'notaMin', 8.0,
            'prazo', 15
        )
    )
)
ON DUPLICATE KEY UPDATE
    id_config = id_config;

CREATE TABLE IF NOT EXISTS quiz_resultado_aluno (
    id_aluno INT UNSIGNED NOT NULL,
    id_aula INT UNSIGNED NOT NULL,
    tentativas INT UNSIGNED NOT NULL DEFAULT 0,
    melhor_nota DECIMAL(4,2) NULL,
    data_ultima_tentativa DATETIME NULL,

    PRIMARY KEY (id_aluno, id_aula),

    CONSTRAINT fk_quiz_resultado_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
        ON DELETE CASCADE,

    CONSTRAINT fk_quiz_resultado_aula
        FOREIGN KEY (id_aula)
        REFERENCES aula (id_aula)
        ON DELETE CASCADE,

    CONSTRAINT chk_quiz_melhor_nota
        CHECK (
            melhor_nota IS NULL
            OR melhor_nota BETWEEN 0 AND 10
        )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS progresso_video_aluno (
    id_aluno INT UNSIGNED NOT NULL,
    id_aula INT UNSIGNED NOT NULL,
    posicao_segundos INT UNSIGNED NOT NULL DEFAULT 0,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (id_aluno, id_aula),

    CONSTRAINT fk_progresso_video_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno (id_aluno)
        ON DELETE CASCADE,

    CONSTRAINT fk_progresso_video_aula
        FOREIGN KEY (id_aula)
        REFERENCES aula (id_aula)
        ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS preferencias_usuario (
    id_preferencia INT UNSIGNED NOT NULL AUTO_INCREMENT,

    id_aluno INT UNSIGNED NULL,
    id_professor INT UNSIGNED NULL,

    boas_vindas_vista BOOLEAN NOT NULL DEFAULT FALSE,
    tema VARCHAR(5) NULL DEFAULT NULL,

    PRIMARY KEY (id_preferencia),

    UNIQUE KEY uk_preferencias_aluno (id_aluno),
    UNIQUE KEY uk_preferencias_professor (id_professor),

    CONSTRAINT fk_preferencias_aluno
        FOREIGN KEY (id_aluno)
        REFERENCES aluno(id_aluno)
        ON DELETE CASCADE,

    CONSTRAINT fk_preferencias_professor
        FOREIGN KEY (id_professor)
        REFERENCES professor(id_professor)
        ON DELETE CASCADE,

    CONSTRAINT chk_preferencias_tema
        CHECK (tema IS NULL OR tema IN ('light', 'dark')),

    CONSTRAINT chk_preferencias_usuario
        CHECK (
            (id_aluno IS NOT NULL AND id_professor IS NULL)
            OR
            (id_aluno IS NULL AND id_professor IS NOT NULL)
        )
) ENGINE=InnoDB;

-- ações
SHOW TABLES;            
DESCRIBE matricula;     
SHOW CREATE TABLE notificacao;

-- vendas por professor, calculadas sem tabela de finanças:
SELECT p.nome, SUM(ic.valor_unitario) AS total_vendas
FROM item_compra ic
JOIN compra c    ON c.id_compra = ic.id_compra AND c.status = 'paga'
JOIN curso cs    ON cs.id_curso = ic.id_curso
JOIN professor p ON p.id_professor = cs.id_professor
GROUP BY p.id_professor, p.nome;
