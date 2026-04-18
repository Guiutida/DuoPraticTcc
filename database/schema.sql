CREATE DATABASE IF NOT EXISTS duopratic_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE duopratic_db;

CREATE TABLE IF NOT EXISTS perfis (
    id_perfil INT AUTO_INCREMENT PRIMARY KEY,
    nome_perfil VARCHAR(30) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(120) NOT NULL,
    email VARCHAR(120) NOT NULL UNIQUE,
    senha_hash VARCHAR(255) NOT NULL,
    bio TEXT,
    foto_perfil LONGTEXT,
    id_perfil INT NOT NULL,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status_usuario ENUM('ativo', 'inativo') NOT NULL DEFAULT 'ativo',
    INDEX idx_usuarios_perfil (id_perfil),
    CONSTRAINT fk_usuario_perfil
        FOREIGN KEY (id_perfil) REFERENCES perfis(id_perfil)
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS onboarding_usuario (
    id_onboarding INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    objetivo_estudo VARCHAR(80) NOT NULL,
    disciplina_foco VARCHAR(80) NOT NULL,
    ritmo_estudo VARCHAR(40) NOT NULL,
    codigo_turma VARCHAR(12) NULL,
    concluido_em DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_onboarding_usuario (id_usuario),
    CONSTRAINT fk_onboarding_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS recuperacoes_senha (
    id_recuperacao INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    token_recuperacao VARCHAR(120) NOT NULL UNIQUE,
    data_expiracao DATETIME NOT NULL,
    usado BOOLEAN NOT NULL DEFAULT FALSE,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_recuperacoes_usuario (id_usuario),
    CONSTRAINT fk_recuperacao_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS notificacoes (
    id_notificacao INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    titulo VARCHAR(140) NOT NULL,
    mensagem TEXT NOT NULL,
    tipo_notificacao VARCHAR(40) NOT NULL,
    link_url VARCHAR(255),
    lida BOOLEAN NOT NULL DEFAULT FALSE,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_notificacoes_usuario (id_usuario, lida),
    CONSTRAINT fk_notificacao_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS disciplinas (
    id_disciplina INT AUTO_INCREMENT PRIMARY KEY,
    nome VARCHAR(80) NOT NULL UNIQUE,
    descricao TEXT
);

CREATE TABLE IF NOT EXISTS modulos (
    id_modulo INT AUTO_INCREMENT PRIMARY KEY,
    id_disciplina INT NOT NULL,
    titulo VARCHAR(120) NOT NULL,
    descricao TEXT,
    ordem_modulo INT NOT NULL,
    UNIQUE KEY uq_modulo_disciplina_titulo (id_disciplina, titulo),
    INDEX idx_modulos_disciplina (id_disciplina),
    CONSTRAINT fk_modulo_disciplina
        FOREIGN KEY (id_disciplina) REFERENCES disciplinas(id_disciplina)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS aulas (
    id_aula INT AUTO_INCREMENT PRIMARY KEY,
    id_modulo INT NOT NULL,
    titulo VARCHAR(120) NOT NULL,
    tipo_conteudo ENUM('video', 'texto', 'quiz', 'pdf') NOT NULL,
    conteudo_url VARCHAR(255),
    conteudo_texto LONGTEXT,
    ordem_aula INT NOT NULL,
    UNIQUE KEY uq_aula_modulo_titulo (id_modulo, titulo),
    INDEX idx_aulas_modulo (id_modulo),
    CONSTRAINT fk_aula_modulo
        FOREIGN KEY (id_modulo) REFERENCES modulos(id_modulo)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS exercicios (
    id_exercicio INT AUTO_INCREMENT PRIMARY KEY,
    id_aula INT NOT NULL,
    enunciado TEXT NOT NULL,
    nivel_dificuldade ENUM('facil', 'medio', 'dificil') NOT NULL,
    resposta_correta TEXT,
    UNIQUE KEY uq_exercicio_aula_enunciado (id_aula, enunciado(255)),
    INDEX idx_exercicios_aula (id_aula),
    CONSTRAINT fk_exercicio_aula
        FOREIGN KEY (id_aula) REFERENCES aulas(id_aula)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS turmas (
    id_turma INT AUTO_INCREMENT PRIMARY KEY,
    nome_turma VARCHAR(80) NOT NULL,
    codigo_entrada VARCHAR(12) NOT NULL UNIQUE,
    ano_letivo YEAR NOT NULL,
    id_professor INT NOT NULL,
    INDEX idx_turmas_professor (id_professor),
    CONSTRAINT fk_turma_professor
        FOREIGN KEY (id_professor) REFERENCES usuarios(id_usuario)
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS matriculas (
    id_matricula INT AUTO_INCREMENT PRIMARY KEY,
    id_turma INT NOT NULL,
    id_aluno INT NOT NULL,
    data_matricula DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_turma_aluno (id_turma, id_aluno),
    INDEX idx_matriculas_turma (id_turma),
    INDEX idx_matriculas_aluno (id_aluno),
    CONSTRAINT fk_matricula_turma
        FOREIGN KEY (id_turma) REFERENCES turmas(id_turma)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_matricula_aluno
        FOREIGN KEY (id_aluno) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS avisos_turma (
    id_aviso INT AUTO_INCREMENT PRIMARY KEY,
    id_turma INT NOT NULL,
    id_autor INT NOT NULL,
    titulo VARCHAR(140) NOT NULL,
    mensagem TEXT NOT NULL,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_avisos_turma (id_turma, data_criacao),
    CONSTRAINT fk_aviso_turma
        FOREIGN KEY (id_turma) REFERENCES turmas(id_turma)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_aviso_autor
        FOREIGN KEY (id_autor) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS comentarios_aviso_turma (
    id_comentario INT AUTO_INCREMENT PRIMARY KEY,
    id_aviso INT NOT NULL,
    id_autor INT NOT NULL,
    comentario TEXT NOT NULL,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_comentarios_aviso (id_aviso),
    CONSTRAINT fk_comentario_aviso
        FOREIGN KEY (id_aviso) REFERENCES avisos_turma(id_aviso)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_comentario_autor
        FOREIGN KEY (id_autor) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS desafios_turma (
    id_desafio INT AUTO_INCREMENT PRIMARY KEY,
    id_turma INT NOT NULL,
    titulo VARCHAR(140) NOT NULL,
    descricao TEXT NOT NULL,
    pontos_bonus INT NOT NULL DEFAULT 50,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_desafios_turma (id_turma),
    CONSTRAINT fk_desafio_turma
        FOREIGN KEY (id_turma) REFERENCES turmas(id_turma)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS conclusoes_desafio_turma (
    id_conclusao INT AUTO_INCREMENT PRIMARY KEY,
    id_desafio INT NOT NULL,
    id_aluno INT NOT NULL,
    data_conclusao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_desafio_aluno (id_desafio, id_aluno),
    INDEX idx_conclusoes_aluno (id_aluno),
    CONSTRAINT fk_conclusao_desafio
        FOREIGN KEY (id_desafio) REFERENCES desafios_turma(id_desafio)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_conclusao_aluno
        FOREIGN KEY (id_aluno) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS atividades_turma (
    id_atividade INT AUTO_INCREMENT PRIMARY KEY,
    id_turma INT NOT NULL,
    id_autor INT NOT NULL,
    titulo VARCHAR(140) NOT NULL,
    descricao TEXT NOT NULL,
    tipo_atividade ENUM('atividade', 'prova', 'trabalho') NOT NULL DEFAULT 'atividade',
    data_entrega DATETIME NOT NULL,
    pontos INT NOT NULL DEFAULT 100,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    data_criacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_atividades_turma (id_turma),
    CONSTRAINT fk_atividade_turma
        FOREIGN KEY (id_turma) REFERENCES turmas(id_turma)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_atividade_autor
        FOREIGN KEY (id_autor) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS envios_atividade_turma (
    id_envio INT AUTO_INCREMENT PRIMARY KEY,
    id_atividade INT NOT NULL,
    id_aluno INT NOT NULL,
    resposta_texto TEXT,
    arquivo_url VARCHAR(255),
    nota DECIMAL(5,2) NULL,
    feedback_professor TEXT,
    status_envio ENUM('pendente', 'enviado', 'avaliado', 'atrasado') NOT NULL DEFAULT 'pendente',
    data_envio DATETIME NULL,
    data_avaliacao DATETIME NULL,
    UNIQUE KEY uq_envio_atividade_aluno (id_atividade, id_aluno),
    INDEX idx_envios_aluno (id_aluno),
    CONSTRAINT fk_envio_atividade
        FOREIGN KEY (id_atividade) REFERENCES atividades_turma(id_atividade)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_envio_aluno
        FOREIGN KEY (id_aluno) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS tentativas_exercicio (
    id_tentativa INT AUTO_INCREMENT PRIMARY KEY,
    id_exercicio INT NOT NULL,
    id_usuario INT NOT NULL,
    resposta_enviada TEXT,
    acertou BOOLEAN NOT NULL,
    nota DECIMAL(5,2),
    data_tentativa DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    feedback_ia TEXT,
    INDEX idx_tentativas_exercicio (id_exercicio),
    INDEX idx_tentativas_usuario (id_usuario, data_tentativa),
    CONSTRAINT fk_tentativa_exercicio
        FOREIGN KEY (id_exercicio) REFERENCES exercicios(id_exercicio)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_tentativa_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS interacoes_ia (
    id_interacao INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    contexto VARCHAR(80) NOT NULL,
    pergunta TEXT NOT NULL,
    resposta TEXT NOT NULL,
    data_interacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_interacoes_usuario (id_usuario, data_interacao),
    CONSTRAINT fk_interacao_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS progresso_aulas (
    id_progresso INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    id_aula INT NOT NULL,
    status_aula ENUM('nao_iniciado', 'em_andamento', 'concluido') NOT NULL DEFAULT 'nao_iniciado',
    progresso_percentual INT NOT NULL DEFAULT 0,
    data_inicio DATETIME NULL,
    data_atualizacao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    data_conclusao DATETIME NULL,
    UNIQUE KEY uq_progresso_aula_usuario (id_usuario, id_aula),
    INDEX idx_progresso_aula (id_aula),
    CONSTRAINT fk_progresso_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT fk_progresso_aula
        FOREIGN KEY (id_aula) REFERENCES aulas(id_aula)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS sessoes_estudo (
    id_sessao INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    pagina VARCHAR(80) NOT NULL,
    inicio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ultimo_ping DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fim DATETIME NULL,
    segundos_estudados INT NOT NULL DEFAULT 0,
    INDEX idx_sessoes_usuario_inicio (id_usuario, inicio),
    CONSTRAINT fk_sessao_usuario
        FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

INSERT IGNORE INTO perfis (nome_perfil) VALUES
('aluno'),
('professor'),
('administrador');

INSERT IGNORE INTO disciplinas (nome, descricao) VALUES
('Matemática', 'Álgebra, funções e raciocínio lógico.'),
('Português', 'Leitura, interpretação e escrita.'),
('História', 'Linha do tempo e análise de contexto histórico.'),
('Ciências', 'Biologia, química e física aplicada.');

INSERT IGNORE INTO modulos (id_disciplina, titulo, descricao, ordem_modulo)
SELECT id_disciplina, 'Fundamentos', 'Módulo inicial da disciplina.', 1
FROM disciplinas;

INSERT IGNORE INTO aulas (id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula)
SELECT id_modulo, 'Aula de introdução', 'texto', NULL, 'Resumo com conceitos básicos e passo a passo.', 1
FROM modulos;

INSERT IGNORE INTO exercicios (id_aula, enunciado, nivel_dificuldade, resposta_correta)
SELECT id_aula, 'Explique em uma frase o conceito principal desta aula.', 'facil', 'resposta livre'
FROM aulas;
