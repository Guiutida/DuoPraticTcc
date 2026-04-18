const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();
const PASSWORD_HASH_ROUNDS = 12;

function normalizeEmail(email = "") {
    return String(email || "").trim().toLowerCase();
}

function isValidEmail(email = "") {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validatePasswordStrength(password = "") {
    const value = String(password || "");

    if (value.length < 8) {
        return "A senha precisa ter pelo menos 8 caracteres.";
    }

    if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/\d/.test(value)) {
        return "Use pelo menos 1 letra maiuscula, 1 minuscula e 1 numero na senha.";
    }

    return "";
}

function hashRecoveryToken(token = "") {
    return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function mapUserResponse(user, onboarding = null) {
    return {
        id: user.id_usuario,
        nome: user.nome,
        email: user.email,
        perfil: user.nome_perfil,
        bio: user.bio || "",
        fotoPerfil: user.foto_perfil || "",
        dataCriacao: user.data_criacao || null,
        statusUsuario: user.status_usuario || "ativo",
        onboardingConcluido: Boolean(onboarding?.concluido_em),
        onboarding: onboarding
            ? {
                objetivoEstudo: onboarding.objetivo_estudo || "",
                disciplinaFoco: onboarding.disciplina_foco || "",
                ritmoEstudo: onboarding.ritmo_estudo || "",
                codigoTurma: onboarding.codigo_turma || ""
            }
            : null
    };
}

async function getOnboardingByUserId(userId) {
    const [rows] = await pool.query(
        `SELECT id_usuario, objetivo_estudo, disciplina_foco, ritmo_estudo, codigo_turma, concluido_em
         FROM onboarding_usuario
         WHERE id_usuario = ?
         LIMIT 1`,
        [userId]
    );

    return rows[0] || null;
}

router.post("/register", async (req, res) => {
    const { nome, senha, perfil } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!nome || !email || !senha || !perfil) {
        return res.status(400).json({ message: "Preencha nome, email, senha e perfil." });
    }

    if (String(nome).trim().length < 3) {
        return res.status(400).json({ message: "Informe um nome mais completo para criar a conta." });
    }

    if (!isValidEmail(email)) {
        return res.status(400).json({ message: "Informe um email valido." });
    }

    const passwordError = validatePasswordStrength(senha);
    if (passwordError) {
        return res.status(400).json({ message: passwordError });
    }

    try {
        const [existingUsers] = await pool.query(
            "SELECT id_usuario FROM usuarios WHERE email = ? LIMIT 1",
            [email]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({ message: "já existe um usuario com esse email." });
        }

        const [profiles] = await pool.query(
            "SELECT id_perfil FROM perfis WHERE nome_perfil = ? LIMIT 1",
            [perfil]
        );

        if (profiles.length === 0) {
            return res.status(400).json({ message: "Perfil invalido. Verifique os dados iniciais do banco." });
        }

        const senhaHash = await bcrypt.hash(senha, PASSWORD_HASH_ROUNDS);

        await pool.query(
            `INSERT INTO usuarios (nome, email, senha_hash, id_perfil)
             VALUES (?, ?, ?, ?)`,
            [String(nome).trim(), email, senhaHash, profiles[0].id_perfil]
        );

        return res.status(201).json({ message: "Cadastro realizado com sucesso." });
    } catch (error) {
        console.error("Erro ao cadastrar usuario:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar usuario." });
    }
});

router.post("/login", async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const { senha } = req.body;

    if (!email || !senha) {
        return res.status(400).json({ message: "Informe email e senha." });
    }

    try {
        const [users] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.senha_hash, u.bio, u.foto_perfil, u.data_criacao, p.nome_perfil
                    ,u.status_usuario
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             WHERE u.email = ?
             LIMIT 1`,
            [email]
        );

        if (users.length === 0) {
            return res.status(401).json({ message: "Email ou senha invalidos." });
        }

        const user = users[0];

        if (user.status_usuario === "inativo") {
            return res.status(403).json({ message: "Esta conta esta inativa no momento. Fale com o administrador." });
        }

        let passwordMatch = await bcrypt.compare(senha, user.senha_hash);
        const storedHash = String(user.senha_hash || "");
        const looksHashed = storedHash.startsWith("$2a$") || storedHash.startsWith("$2b$") || storedHash.startsWith("$2y$");

        if (!passwordMatch && !looksHashed && storedHash && storedHash === senha) {
            passwordMatch = true;
            const upgradedHash = await bcrypt.hash(senha, PASSWORD_HASH_ROUNDS);
            await pool.query(
                "UPDATE usuarios SET senha_hash = ? WHERE id_usuario = ?",
                [upgradedHash, user.id_usuario]
            );
        }

        if (!passwordMatch) {
            return res.status(401).json({ message: "Email ou senha invalidos." });
        }

        const onboarding = await getOnboardingByUserId(user.id_usuario);
        const usuario = mapUserResponse(user, onboarding);

        const token = jwt.sign({
            id: user.id_usuario,
            nome: user.nome,
            email: user.email,
            perfil: user.nome_perfil
        }, process.env.JWT_SECRET, {
            expiresIn: "8h"
        });

        return res.json({
            message: "Login realizado com sucesso.",
            token,
            usuario
        });
    } catch (error) {
        console.error("Erro ao autenticar usuario:", error);
        return res.status(500).json({ message: "Erro interno ao realizar login." });
    }
});

router.get("/me", authMiddleware, async (req, res) => {
    try {
        const [users] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.bio, u.foto_perfil, u.data_criacao, p.nome_perfil
                    ,u.status_usuario
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             WHERE u.id_usuario = ?
             LIMIT 1`,
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({ message: "usuario não encontrado." });
        }

        const onboarding = await getOnboardingByUserId(req.user.id);
        return res.json({ usuario: mapUserResponse(users[0], onboarding) });
    } catch (error) {
        console.error("Erro ao buscar usuario autenticado:", error);
        return res.status(500).json({ message: "Erro interno ao buscar usuario." });
    }
});

router.get("/public/:id", authMiddleware, async (req, res) => {
    const targetUserId = Number(req.params.id);

    if (!targetUserId) {
        return res.status(400).json({ message: "usuario invalido." });
    }

    try {
        const [users] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.bio, u.foto_perfil, u.data_criacao, p.nome_perfil
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             WHERE u.id_usuario = ?
             LIMIT 1`,
            [targetUserId]
        );

        if (users.length === 0) {
            return res.status(404).json({ message: "Perfil não encontrado." });
        }

        const [attemptStatsRows] = await pool.query(
            `SELECT COUNT(*) AS total_tentativas,
                    COALESCE(SUM(acertou), 0) AS total_acertos
             FROM tentativas_exercicio
             WHERE id_usuario = ?`,
            [targetUserId]
        );

        const [bonusRows] = await pool.query(
            `SELECT COALESCE(SUM(d.pontos_bonus), 0) AS bonus_total
             FROM conclusoes_desafio_turma c
             INNER JOIN desafios_turma d ON d.id_desafio = c.id_desafio
             WHERE c.id_aluno = ?`,
            [targetUserId]
        );

        const [disciplineRows] = await pool.query(
            `SELECT d.nome AS disciplina,
                    COUNT(te.id_tentativa) AS tentativas,
                    COALESCE(SUM(te.acertou), 0) AS acertos
             FROM tentativas_exercicio te
             INNER JOIN exercicios e ON e.id_exercicio = te.id_exercicio
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             WHERE te.id_usuario = ?
             GROUP BY d.id_disciplina, d.nome
             ORDER BY tentativas DESC, d.nome ASC`,
            [targetUserId]
        );

        const [recentActivityRows] = await pool.query(
            `SELECT d.nome AS disciplina,
                    te.nota,
                    te.acertou,
                    te.data_tentativa
             FROM tentativas_exercicio te
             INNER JOIN exercicios e ON e.id_exercicio = te.id_exercicio
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             WHERE te.id_usuario = ?
             ORDER BY te.data_tentativa DESC
             LIMIT 6`,
            [targetUserId]
        );

        const [classesAsStudent] = await pool.query(
            `SELECT t.id_turma, t.nome_turma, t.ano_letivo, u.nome AS professor_nome
             FROM matriculas mt
             INNER JOIN turmas t ON t.id_turma = mt.id_turma
             INNER JOIN usuarios u ON u.id_usuario = t.id_professor
             WHERE mt.id_aluno = ?
             ORDER BY t.nome_turma ASC`,
            [targetUserId]
        );

        const [classesAsTeacher] = await pool.query(
            `SELECT t.id_turma, t.nome_turma, t.ano_letivo
             FROM turmas t
             WHERE t.id_professor = ?
             ORDER BY t.nome_turma ASC`,
            [targetUserId]
        );

        const rankingTurmas = [];

        if (users[0].nome_perfil === "aluno") {
            for (const turma of classesAsStudent) {
                const [members] = await pool.query(
                    `SELECT u.id_usuario,
                            COUNT(t.id_tentativa) AS total_tentativas,
                            COALESCE(SUM(CASE WHEN t.acertou = 1 THEN 1 ELSE 0 END), 0) AS total_acertos,
                            COALESCE(SUM(d.pontos_bonus), 0) AS bonus_total
                     FROM matriculas m
                     INNER JOIN usuarios u ON u.id_usuario = m.id_aluno
                     LEFT JOIN tentativas_exercicio t ON t.id_usuario = u.id_usuario
                     LEFT JOIN conclusoes_desafio_turma c ON c.id_aluno = u.id_usuario
                     LEFT JOIN desafios_turma d ON d.id_desafio = c.id_desafio AND d.id_turma = m.id_turma
                     WHERE m.id_turma = ?
                     GROUP BY u.id_usuario`,
                    [turma.id_turma]
                );

                const ranking = members
                    .map((member) => {
                        const totalTentativasRanking = Number(member.total_tentativas || 0);
                        const totalAcertosRanking = Number(member.total_acertos || 0);
                        const pontosRanking = (totalAcertosRanking * 120)
                            + ((totalTentativasRanking - totalAcertosRanking) * 40)
                            + Number(member.bonus_total || 0);
                        const mediaRanking = totalTentativasRanking > 0
                            ? Math.round((totalAcertosRanking / totalTentativasRanking) * 100)
                            : 0;

                        return {
                            id: Number(member.id_usuario),
                            pontos: pontosRanking,
                            media: mediaRanking
                        };
                    })
                    .sort((a, b) => b.pontos - a.pontos || b.media - a.media || a.id - b.id);

                const position = ranking.findIndex((member) => member.id === targetUserId);

                if (position >= 0) {
                    rankingTurmas.push({
                        idTurma: turma.id_turma,
                        nomeTurma: turma.nome_turma,
                        posicao: position + 1
                    });
                }
            }
        }

        const stats = attemptStatsRows[0] || { total_tentativas: 0, total_acertos: 0 };
        const bonusTotal = Number(bonusRows[0]?.bonus_total || 0);
        const totalTentativas = Number(stats.total_tentativas || 0);
        const totalAcertos = Number(stats.total_acertos || 0);
        const pontos = (totalAcertos * 120) + ((totalTentativas - totalAcertos) * 40) + bonusTotal;
        const mediaAcertos = totalTentativas > 0 ? Math.round((totalAcertos / totalTentativas) * 100) : 0;
        const nivel = Math.max(1, Math.ceil(pontos / 300));
        const sequência = totalTentativas > 0 ? Math.min(totalTentativas, 7) : 0;

        return res.json({
            perfil: {
                ...mapUserResponse(users[0]),
                pontos,
                nivel,
                sequência,
                totalTentativas,
                totalAcertos,
                mediaAcertos,
                bonusTotal,
                rankingTurmas,
                disciplinas: disciplineRows.map((item) => ({
                    disciplina: item.disciplina,
                    tentativas: Number(item.tentativas || 0),
                    acertos: Number(item.acertos || 0),
                    mediaAcertos: Number(item.tentativas || 0) > 0
                        ? Math.round((Number(item.acertos || 0) / Number(item.tentativas || 0)) * 100)
                        : 0
                })),
                atividadesRecentes: recentActivityRows,
                turmas: users[0].nome_perfil === "professor" ? classesAsTeacher : classesAsStudent
            }
        });
    } catch (error) {
        console.error("Erro ao buscar perfil publico:", error);
        return res.status(500).json({ message: "Erro interno ao buscar perfil publico." });
    }
});

router.put("/profile", authMiddleware, async (req, res) => {
    const { nome, bio, fotoPerfil } = req.body;
    const email = normalizeEmail(req.body.email);

    if (!nome || !email) {
        return res.status(400).json({ message: "Informe nome e email para atualizar o perfil." });
    }

    if (!isValidEmail(email)) {
        return res.status(400).json({ message: "Informe um email valido para atualizar o perfil." });
    }

    if (fotoPerfil && fotoPerfil.length > 1500000) {
        return res.status(400).json({ message: "A imagem esta muito grande. Escolha uma foto menor." });
    }

    try {
        const [existingUsers] = await pool.query(
            "SELECT id_usuario FROM usuarios WHERE email = ? AND id_usuario <> ? LIMIT 1",
            [email, req.user.id]
        );

        if (existingUsers.length > 0) {
            return res.status(409).json({ message: "já existe outro usuario com esse email." });
        }

        await pool.query(
            `UPDATE usuarios
             SET nome = ?, email = ?, bio = ?, foto_perfil = ?
             WHERE id_usuario = ?`,
            [nome, email, bio || null, fotoPerfil || null, req.user.id]
        );

        const [users] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.bio, u.foto_perfil, u.data_criacao, u.status_usuario, p.nome_perfil
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             WHERE u.id_usuario = ?
             LIMIT 1`,
            [req.user.id]
        );
        const onboarding = await getOnboardingByUserId(req.user.id);

        return res.json({
            message: "Perfil atualizado com sucesso.",
            usuario: mapUserResponse(users[0], onboarding)
        });
    } catch (error) {
        console.error("Erro ao atualizar perfil:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar perfil." });
    }
});

router.get("/onboarding", authMiddleware, async (req, res) => {
    if (req.user.perfil !== "aluno") {
        return res.json({
            onboarding: {
                objetivoEstudo: "",
                disciplinaFoco: "",
                ritmoEstudo: "",
                codigoTurma: "",
                concluido: true
            }
        });
    }

    try {
        const onboarding = await getOnboardingByUserId(req.user.id);

        return res.json({
            onboarding: {
                objetivoEstudo: onboarding?.objetivo_estudo || "",
                disciplinaFoco: onboarding?.disciplina_foco || "",
                ritmoEstudo: onboarding?.ritmo_estudo || "",
                codigoTurma: onboarding?.codigo_turma || "",
                concluido: Boolean(onboarding?.concluido_em)
            }
        });
    } catch (error) {
        console.error("Erro ao carregar onboarding:", error);
        return res.status(500).json({ message: "Erro interno ao carregar o onboarding." });
    }
});

router.put("/onboarding", authMiddleware, async (req, res) => {
    if (req.user.perfil !== "aluno") {
        return res.status(403).json({ message: "Somente alunos precisam concluir essa etapa." });
    }

    const objetivoEstudo = String(req.body.objetivo_estudo || "").trim();
    const disciplinaFoco = String(req.body.disciplina_foco || "").trim();
    const ritmoEstudo = String(req.body.ritmo_estudo || "").trim();
    const codigoTurma = String(req.body.codigo_turma || "").trim().toUpperCase();

    if (!objetivoEstudo || !disciplinaFoco || !ritmoEstudo) {
        return res.status(400).json({ message: "Escolha objetivo, disciplina foco e ritmo de estudo para continuar." });
    }

    try {
        let turmaVinculada = null;

        if (codigoTurma) {
            const [classRows] = await pool.query(
                `SELECT id_turma, nome_turma
                 FROM turmas
                 WHERE codigo_entrada = ?
                 LIMIT 1`,
                [codigoTurma]
            );

            if (classRows.length === 0) {
                return res.status(404).json({ message: "não encontramos uma turma com esse codigo." });
            }

            turmaVinculada = classRows[0];

            await pool.query(
                `INSERT INTO matriculas (id_turma, id_aluno)
                 VALUES (?, ?)
                 ON DUPLICATE KEY UPDATE data_matricula = data_matricula`,
                [turmaVinculada.id_turma, req.user.id]
            );
        }

        await pool.query(
            `INSERT INTO onboarding_usuario (id_usuario, objetivo_estudo, disciplina_foco, ritmo_estudo, codigo_turma, concluido_em)
             VALUES (?, ?, ?, ?, ?, NOW())
             ON DUPLICATE KEY UPDATE
                objetivo_estudo = VALUES(objetivo_estudo),
                disciplina_foco = VALUES(disciplina_foco),
                ritmo_estudo = VALUES(ritmo_estudo),
                codigo_turma = VALUES(codigo_turma),
                concluido_em = NOW()`,
            [req.user.id, objetivoEstudo, disciplinaFoco, ritmoEstudo, codigoTurma || null]
        );

        const [users] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.bio, u.foto_perfil, u.data_criacao, u.status_usuario, p.nome_perfil
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             WHERE u.id_usuario = ?
             LIMIT 1`,
            [req.user.id]
        );
        const onboarding = await getOnboardingByUserId(req.user.id);

        return res.json({
            message: turmaVinculada
                ? `Onboarding concluido e turma ${turmaVinculada.nome_turma} vinculada com sucesso.`
                : "Onboarding concluido com sucesso.",
            usuario: mapUserResponse(users[0], onboarding)
        });
    } catch (error) {
        console.error("Erro ao salvar onboarding:", error);
        return res.status(500).json({ message: "Erro interno ao concluir o onboarding." });
    }
});

router.put("/password", authMiddleware, async (req, res) => {
    const { senhaAtual, novaSenha } = req.body;

    if (!senhaAtual || !novaSenha) {
        return res.status(400).json({ message: "Informe a senha atual e a nova senha para continuar." });
    }

    const passwordError = validatePasswordStrength(novaSenha);
    if (passwordError) {
        return res.status(400).json({ message: passwordError });
    }

    try {
        const [rows] = await pool.query(
            "SELECT id_usuario, senha_hash FROM usuarios WHERE id_usuario = ? LIMIT 1",
            [req.user.id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "usuario não encontrado." });
        }

        const passwordMatch = await bcrypt.compare(senhaAtual, rows[0].senha_hash);

        if (!passwordMatch) {
            return res.status(401).json({ message: "A senha atual não confere." });
        }

        const senhaHash = await bcrypt.hash(novaSenha, PASSWORD_HASH_ROUNDS);
        await pool.query(
            "UPDATE usuarios SET senha_hash = ? WHERE id_usuario = ?",
            [senhaHash, req.user.id]
        );

        return res.json({ message: "Senha atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar senha:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar senha." });
    }
});

router.post("/password/forgot", async (req, res) => {
    const email = normalizeEmail(req.body.email);

    if (!email) {
        return res.status(400).json({ message: "Informe o email para recuperar a senha." });
    }

    if (!isValidEmail(email)) {
        return res.status(400).json({ message: "Informe um email valido para recuperar a senha." });
    }

    try {
        const [rows] = await pool.query(
            "SELECT id_usuario, nome FROM usuarios WHERE email = ? LIMIT 1",
            [email]
        );

        if (rows.length === 0) {
            return res.json({
                message: "Se existir uma conta com esse email, as instrucoes de recuperacao foram preparadas."
            });
        }

        const user = rows[0];
        const tokenRecuperacao = crypto.randomBytes(24).toString("hex");
        const tokenHash = hashRecoveryToken(tokenRecuperacao);
        const expiracao = new Date(Date.now() + 60 * 60 * 1000);

        await pool.query(
            "UPDATE recuperacoes_senha SET usado = 1 WHERE id_usuario = ? AND usado = 0",
            [user.id_usuario]
        );

        await pool.query(
            `INSERT INTO recuperacoes_senha (id_usuario, token_recuperacao, data_expiracao)
             VALUES (?, ?, ?)`,
            [user.id_usuario, tokenHash, expiracao]
        );

        return res.json({
            message: "Recuperacao criada em modo demonstracao. Use o token para redefinir a senha.",
            tokenRecuperacao
        });
    } catch (error) {
        console.error("Erro ao iniciar recuperacao de senha:", error);
        return res.status(500).json({ message: "Erro interno ao iniciar recuperacao." });
    }
});

router.post("/password/reset", async (req, res) => {
    const { tokenRecuperacao, novaSenha } = req.body;

    if (!tokenRecuperacao || !novaSenha) {
        return res.status(400).json({ message: "Informe o token e a nova senha para continuar." });
    }

    const passwordError = validatePasswordStrength(novaSenha);
    if (passwordError) {
        return res.status(400).json({ message: passwordError });
    }

    try {
        const tokenHash = hashRecoveryToken(tokenRecuperacao);
        const [rows] = await pool.query(
            `SELECT id_recuperacao, id_usuario, data_expiracao, usado
             FROM recuperacoes_senha
             WHERE token_recuperacao = ?
             LIMIT 1`,
            [tokenHash]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "Token de recuperacao não encontrado." });
        }

        const recovery = rows[0];

        if (Number(recovery.usado) === 1) {
            return res.status(409).json({ message: "Esse token já foi usado." });
        }

        if (new Date(recovery.data_expiracao).getTime() < Date.now()) {
            return res.status(410).json({ message: "Esse token expirou. Gere uma nova recuperacao." });
        }

        const senhaHash = await bcrypt.hash(novaSenha, PASSWORD_HASH_ROUNDS);

        await pool.query(
            "UPDATE usuarios SET senha_hash = ? WHERE id_usuario = ?",
            [senhaHash, recovery.id_usuario]
        );
        await pool.query(
            "UPDATE recuperacoes_senha SET usado = 1 WHERE id_recuperacao = ?",
            [recovery.id_recuperacao]
        );

        return res.json({ message: "Senha redefinida com sucesso. Agora você já pode entrar com a nova senha." });
    } catch (error) {
        console.error("Erro ao redefinir senha:", error);
        return res.status(500).json({ message: "Erro interno ao redefinir senha." });
    }
});

module.exports = router;


