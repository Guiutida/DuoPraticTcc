const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");
const { createNotification, createNotificationsForUsers, getClassStudentIds } = require("../utils/notifications");

const router = express.Router();

function generateClassCode() {
    return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function buildRankingEntry(member, mode, index) {
    const totalTentativas = Number(member[`${mode}_tentativas`] || 0);
    const totalAcertos = Number(member[`${mode}_acertos`] || 0);
    const bonus = Number(member[`${mode}_bonus`] || 0);
    const pontosBase = totalTentativas > 0
        ? (totalAcertos * 120) + ((totalTentativas - totalAcertos) * 40)
        : 0;
    const pontos = pontosBase + bonus;
    const mediaAcertos = totalTentativas > 0 ? Math.round((totalAcertos / totalTentativas) * 100) : 0;
    const sequência = totalTentativas > 0 ? Math.min(totalTentativas, 7) : 0;
    const nivel = Math.max(1, Math.ceil(pontos / 300));

    return {
        id: member.id_usuario,
        nome: member.nome,
        email: member.email,
        bio: member.bio || "",
        fotoPerfil: member.foto_perfil || "",
        totalTentativas,
        totalAcertos,
        pontos,
        bonus,
        mediaAcertos,
        sequência,
        nivel,
        posicao: index + 1
    };
}

async function ensureClassAccess(idTurma, user) {
    if (user.perfil === "professor") {
        const [rows] = await pool.query(
            "SELECT id_turma FROM turmas WHERE id_turma = ? AND id_professor = ? LIMIT 1",
            [idTurma, user.id]
        );
        return rows.length > 0;
    }

    if (user.perfil === "aluno") {
        const [rows] = await pool.query(
            "SELECT id_matricula FROM matriculas WHERE id_turma = ? AND id_aluno = ? LIMIT 1",
            [idTurma, user.id]
        );
        return rows.length > 0;
    }

    return user.perfil === "administrador";
}

async function getActiveChallenge(idTurma, userId) {
    const [rows] = await pool.query(
        `SELECT d.id_desafio, d.id_turma, d.titulo, d.descricao, d.pontos_bonus,
                CASE WHEN c.id_conclusao IS NULL THEN 0 ELSE 1 END AS concluido
         FROM desafios_turma d
         LEFT JOIN conclusoes_desafio_turma c ON c.id_desafio = d.id_desafio AND c.id_aluno = ?
         WHERE d.id_turma = ? AND d.ativo = 1
         ORDER BY d.data_criacao DESC
         LIMIT 1`,
        [userId || 0, idTurma]
    );

    return rows[0] || null;
}

async function findAnnouncement(idTurma, idAviso) {
    const [rows] = await pool.query(
        `SELECT a.id_aviso, a.id_turma, a.id_autor, a.titulo, a.mensagem
         FROM avisos_turma a
         WHERE a.id_turma = ? AND a.id_aviso = ?
         LIMIT 1`,
        [idTurma, idAviso]
    );

    return rows[0] || null;
}

async function findComment(idAviso, idComentario) {
    const [rows] = await pool.query(
        `SELECT c.id_comentario, c.id_aviso, c.id_autor, c.comentario
         FROM comentarios_aviso_turma c
         WHERE c.id_aviso = ? AND c.id_comentario = ?
         LIMIT 1`,
        [idAviso, idComentario]
    );

    return rows[0] || null;
}

async function findChallenge(idTurma, idDesafio) {
    const [rows] = await pool.query(
        `SELECT id_desafio, id_turma, titulo, descricao, pontos_bonus, ativo
         FROM desafios_turma
         WHERE id_turma = ? AND id_desafio = ?
         LIMIT 1`,
        [idTurma, idDesafio]
    );

    return rows[0] || null;
}

router.use(authMiddleware);

router.get("/minhas", async (req, res) => {
    try {
        if (req.user.perfil === "professor") {
            const [rows] = await pool.query(
                `SELECT t.id_turma, t.nome_turma, t.codigo_entrada, t.ano_letivo,
                        COUNT(DISTINCT m.id_aluno) AS total_alunos
                 FROM turmas t
                 LEFT JOIN matriculas m ON m.id_turma = t.id_turma
                 WHERE t.id_professor = ?
                 GROUP BY t.id_turma, t.nome_turma, t.codigo_entrada, t.ano_letivo
                 ORDER BY t.nome_turma ASC`,
                [req.user.id]
            );

            return res.json({ turmas: rows });
        }

        if (req.user.perfil === "aluno") {
            const [rows] = await pool.query(
                `SELECT t.id_turma, t.nome_turma, t.codigo_entrada, t.ano_letivo,
                        u.nome AS professor_nome
                 FROM matriculas m
                 INNER JOIN turmas t ON t.id_turma = m.id_turma
                 INNER JOIN usuarios u ON u.id_usuario = t.id_professor
                 WHERE m.id_aluno = ?
                 ORDER BY t.nome_turma ASC`,
                [req.user.id]
            );

            return res.json({ turmas: rows });
        }

        const [rows] = await pool.query(
            `SELECT t.id_turma, t.nome_turma, t.codigo_entrada, t.ano_letivo, u.nome AS professor_nome
             FROM turmas t
             INNER JOIN usuarios u ON u.id_usuario = t.id_professor
             ORDER BY t.nome_turma ASC`
        );

        return res.json({ turmas: rows });
    } catch (error) {
        console.error("Erro ao listar turmas:", error);
        return res.status(500).json({ message: "Erro interno ao listar turmas." });
    }
});

router.post("/", async (req, res) => {
    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professores podem criar turmas." });
    }

    const { nome_turma, ano_letivo } = req.body;

    if (!nome_turma || !ano_letivo) {
        return res.status(400).json({ message: "Informe o nome da turma e o ano letivo." });
    }

    try {
        let codigo = generateClassCode();

        for (let attempt = 0; attempt < 5; attempt += 1) {
            const [existing] = await pool.query("SELECT id_turma FROM turmas WHERE codigo_entrada = ? LIMIT 1", [codigo]);
            if (existing.length === 0) {
                break;
            }
            codigo = generateClassCode();
        }

        const [result] = await pool.query(
            "INSERT INTO turmas (nome_turma, codigo_entrada, ano_letivo, id_professor) VALUES (?, ?, ?, ?)",
            [nome_turma, codigo, ano_letivo, req.user.id]
        );

        return res.status(201).json({
            message: "Turma criada com sucesso.",
            turma: { id_turma: result.insertId, nome_turma, codigo_entrada: codigo, ano_letivo }
        });
    } catch (error) {
        console.error("Erro ao criar turma:", error);
        return res.status(500).json({ message: "Erro interno ao criar turma." });
    }
});

router.post("/entrar", async (req, res) => {
    if (req.user.perfil !== "aluno") {
        return res.status(403).json({ message: "Apenas alunos podem entrar em turmas por codigo." });
    }

    const { codigo } = req.body;

    if (!codigo) {
        return res.status(400).json({ message: "Informe o codigo da turma." });
    }

    try {
        const [turmas] = await pool.query(
            "SELECT id_turma, nome_turma FROM turmas WHERE codigo_entrada = ? LIMIT 1",
            [String(codigo).trim().toUpperCase()]
        );

        if (turmas.length === 0) {
            return res.status(404).json({ message: "Codigo de turma não encontrado." });
        }

        const turma = turmas[0];
        const [existing] = await pool.query(
            "SELECT id_matricula FROM matriculas WHERE id_turma = ? AND id_aluno = ? LIMIT 1",
            [turma.id_turma, req.user.id]
        );

        if (existing.length > 0) {
            return res.status(409).json({ message: "você já faz parte dessa turma." });
        }

        await pool.query("INSERT INTO matriculas (id_turma, id_aluno) VALUES (?, ?)", [turma.id_turma, req.user.id]);

        const [classOwnerRows] = await pool.query(
            "SELECT id_professor FROM turmas WHERE id_turma = ? LIMIT 1",
            [turma.id_turma]
        );

        if (classOwnerRows.length > 0) {
            await createNotification(pool, classOwnerRows[0].id_professor, {
                titulo: "Novo aluno na turma",
                mensagem: `${req.user.nome} entrou na turma ${turma.nome_turma}.`,
                tipo: "matricula",
                linkUrl: "turmas-professor.html"
            });
        }

        return res.status(201).json({ message: `Entrada confirmada na turma ${turma.nome_turma}.`, turma });
    } catch (error) {
        console.error("Erro ao entrar na turma:", error);
        return res.status(500).json({ message: "Erro interno ao entrar na turma." });
    }
});

router.get("/:id/avisos", async (req, res) => {
    const idTurma = Number(req.params.id);

    if (!idTurma) {
        return res.status(400).json({ message: "Turma invalida." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const [avisos] = await pool.query(
            `SELECT a.id_aviso, a.id_autor, a.titulo, a.mensagem, a.data_criacao, u.nome AS autor_nome
             FROM avisos_turma a
             INNER JOIN usuarios u ON u.id_usuario = a.id_autor
             WHERE a.id_turma = ?
             ORDER BY a.data_criacao DESC
             LIMIT 20`,
            [idTurma]
        );

        const [comentarios] = await pool.query(
            `SELECT c.id_comentario, c.id_aviso, c.id_autor, c.comentario, c.data_criacao, u.nome AS autor_nome
             FROM comentarios_aviso_turma c
             INNER JOIN avisos_turma a ON a.id_aviso = c.id_aviso
             INNER JOIN usuarios u ON u.id_usuario = c.id_autor
             WHERE a.id_turma = ?
             ORDER BY c.data_criacao ASC`,
            [idTurma]
        );

        const avisosComComentarios = avisos.map((aviso) => ({
            ...aviso,
            pode_editar: req.user.perfil === "administrador" || req.user.perfil === "professor",
            comentarios: comentarios
                .filter((comentario) => comentario.id_aviso === aviso.id_aviso)
                .map((comentario) => ({
                    ...comentario,
                    pode_editar: req.user.perfil === "administrador" || Number(comentario.id_autor) === Number(req.user.id),
                    pode_apagar: req.user.perfil === "administrador" || req.user.perfil === "professor" || Number(comentario.id_autor) === Number(req.user.id)
                }))
        }));

        return res.json({ avisos: avisosComComentarios });
    } catch (error) {
        console.error("Erro ao listar avisos da turma:", error);
        return res.status(500).json({ message: "Erro interno ao listar avisos." });
    }
});

router.post("/:id/avisos", async (req, res) => {
    const idTurma = Number(req.params.id);
    const { titulo, mensagem } = req.body;

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professores podem publicar avisos." });
    }

    if (!idTurma || !titulo || !mensagem) {
        return res.status(400).json({ message: "Informe turma, titulo e mensagem do aviso." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const [result] = await pool.query(
            "INSERT INTO avisos_turma (id_turma, id_autor, titulo, mensagem) VALUES (?, ?, ?, ?)",
            [idTurma, req.user.id, titulo, mensagem]
        );

        const studentIds = await getClassStudentIds(pool, idTurma);
        await createNotificationsForUsers(pool, studentIds, {
            titulo: `Novo aviso: ${titulo}`,
            mensagem,
            tipo: "aviso_turma",
            linkUrl: "turmas-aluno.html"
        });

        return res.status(201).json({
            message: "Aviso publicado com sucesso.",
            aviso: { id_aviso: result.insertId, id_turma: idTurma, titulo, mensagem }
        });
    } catch (error) {
        console.error("Erro ao publicar aviso:", error);
        return res.status(500).json({ message: "Erro interno ao publicar aviso." });
    }
});

router.put("/:id/avisos/:avisoId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idAviso = Number(req.params.avisoId);
    const { titulo, mensagem } = req.body;

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professor ou administrador podem editar avisos." });
    }

    if (!idTurma || !idAviso || !titulo || !mensagem) {
        return res.status(400).json({ message: "Informe os dados do aviso." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const aviso = await findAnnouncement(idTurma, idAviso);

        if (!aviso) {
            return res.status(404).json({ message: "Aviso não encontrado." });
        }

        await pool.query(
            "UPDATE avisos_turma SET titulo = ?, mensagem = ? WHERE id_aviso = ?",
            [titulo, mensagem, idAviso]
        );

        return res.json({ message: "Aviso atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao editar aviso:", error);
        return res.status(500).json({ message: "Erro interno ao editar aviso." });
    }
});

router.delete("/:id/avisos/:avisoId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idAviso = Number(req.params.avisoId);

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professor ou administrador podem apagar avisos." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const aviso = await findAnnouncement(idTurma, idAviso);

        if (!aviso) {
            return res.status(404).json({ message: "Aviso não encontrado." });
        }

        await pool.query("DELETE FROM comentarios_aviso_turma WHERE id_aviso = ?", [idAviso]);
        await pool.query("DELETE FROM avisos_turma WHERE id_aviso = ?", [idAviso]);

        return res.json({ message: "Aviso apagado com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar aviso:", error);
        return res.status(500).json({ message: "Erro interno ao apagar aviso." });
    }
});

router.post("/:id/avisos/:avisoId/comentarios", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idAviso = Number(req.params.avisoId);
    const { comentario } = req.body;

    if (!idTurma || !idAviso || !comentario) {
        return res.status(400).json({ message: "Informe aviso e comentario." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        await pool.query(
            "INSERT INTO comentarios_aviso_turma (id_aviso, id_autor, comentario) VALUES (?, ?, ?)",
            [idAviso, req.user.id, comentario]
        );

        return res.status(201).json({ message: "Comentario enviado com sucesso." });
    } catch (error) {
        console.error("Erro ao enviar comentario:", error);
        return res.status(500).json({ message: "Erro interno ao enviar comentario." });
    }
});

router.put("/:id/avisos/:avisoId/comentarios/:comentarioId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idAviso = Number(req.params.avisoId);
    const idComentario = Number(req.params.comentarioId);
    const { comentario } = req.body;

    if (!idTurma || !idAviso || !idComentario || !comentario) {
        return res.status(400).json({ message: "Informe o comentario atualizado." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const comment = await findComment(idAviso, idComentario);

        if (!comment) {
            return res.status(404).json({ message: "Comentario não encontrado." });
        }

        if (req.user.perfil !== "administrador" && Number(comment.id_autor) !== Number(req.user.id)) {
            return res.status(403).json({ message: "você so pode editar comentarios criados por você." });
        }

        await pool.query(
            "UPDATE comentarios_aviso_turma SET comentario = ? WHERE id_comentario = ?",
            [comentario, idComentario]
        );

        return res.json({ message: "Comentario atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao editar comentario:", error);
        return res.status(500).json({ message: "Erro interno ao editar comentario." });
    }
});

router.delete("/:id/avisos/:avisoId/comentarios/:comentarioId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idAviso = Number(req.params.avisoId);
    const idComentario = Number(req.params.comentarioId);

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const comment = await findComment(idAviso, idComentario);

        if (!comment) {
            return res.status(404).json({ message: "Comentario não encontrado." });
        }

        const canDelete = req.user.perfil === "administrador"
            || req.user.perfil === "professor"
            || Number(comment.id_autor) === Number(req.user.id);

        if (!canDelete) {
            return res.status(403).json({ message: "você não pode apagar este comentario." });
        }

        await pool.query("DELETE FROM comentarios_aviso_turma WHERE id_comentario = ?", [idComentario]);
        return res.json({ message: "Comentario apagado com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar comentario:", error);
        return res.status(500).json({ message: "Erro interno ao apagar comentario." });
    }
});

router.post("/:id/desafio", async (req, res) => {
    const idTurma = Number(req.params.id);
    const { titulo, descricao, pontos_bonus } = req.body;

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professores podem criar desafios." });
    }

    if (!idTurma || !titulo || !descricao) {
        return res.status(400).json({ message: "Informe turma, titulo e descricao do desafio." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        await pool.query("UPDATE desafios_turma SET ativo = 0 WHERE id_turma = ?", [idTurma]);
        const [result] = await pool.query(
            "INSERT INTO desafios_turma (id_turma, titulo, descricao, pontos_bonus, ativo) VALUES (?, ?, ?, ?, 1)",
            [idTurma, titulo, descricao, Number(pontos_bonus || 50)]
        );

        const studentIds = await getClassStudentIds(pool, idTurma);
        await createNotificationsForUsers(pool, studentIds, {
            titulo: `Novo desafio: ${titulo}`,
            mensagem: `${descricao} Vale ${Number(pontos_bonus || 50)} pontos bonus.`,
            tipo: "desafio_turma",
            linkUrl: "turmas-aluno.html"
        });

        return res.status(201).json({
            message: "Desafio da turma publicado com sucesso.",
            desafio: { id_desafio: result.insertId, titulo, descricao, pontos_bonus: Number(pontos_bonus || 50) }
        });
    } catch (error) {
        console.error("Erro ao publicar desafio:", error);
        return res.status(500).json({ message: "Erro interno ao publicar desafio." });
    }
});

router.put("/:id/desafio/:desafioId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idDesafio = Number(req.params.desafioId);
    const { titulo, descricao, pontos_bonus } = req.body;

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professores podem editar desafios." });
    }

    if (!idTurma || !idDesafio || !titulo || !descricao) {
        return res.status(400).json({ message: "Informe os dados do desafio." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const desafio = await findChallenge(idTurma, idDesafio);

        if (!desafio) {
            return res.status(404).json({ message: "Desafio não encontrado." });
        }

        await pool.query(
            `UPDATE desafios_turma
             SET titulo = ?, descricao = ?, pontos_bonus = ?
             WHERE id_desafio = ?`,
            [titulo, descricao, Number(pontos_bonus || 50), idDesafio]
        );

        return res.json({ message: "Desafio atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao editar desafio:", error);
        return res.status(500).json({ message: "Erro interno ao editar desafio." });
    }
});

router.delete("/:id/desafio/:desafioId", async (req, res) => {
    const idTurma = Number(req.params.id);
    const idDesafio = Number(req.params.desafioId);

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professores podem apagar desafios." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const desafio = await findChallenge(idTurma, idDesafio);

        if (!desafio) {
            return res.status(404).json({ message: "Desafio não encontrado." });
        }

        await pool.query("DELETE FROM conclusoes_desafio_turma WHERE id_desafio = ?", [idDesafio]);
        await pool.query("DELETE FROM desafios_turma WHERE id_desafio = ?", [idDesafio]);

        return res.json({ message: "Desafio apagado com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar desafio:", error);
        return res.status(500).json({ message: "Erro interno ao apagar desafio." });
    }
});

router.post("/:id/desafio/concluir", async (req, res) => {
    const idTurma = Number(req.params.id);

    if (req.user.perfil !== "aluno") {
        return res.status(403).json({ message: "Somente alunos podem concluir desafios." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const desafio = await getActiveChallenge(idTurma, req.user.id);

        if (!desafio) {
            return res.status(404).json({ message: "não ha desafio ativo nesta turma." });
        }

        if (Number(desafio.concluido) === 1) {
            return res.status(409).json({ message: "você já concluiu esse desafio." });
        }

        await pool.query(
            "INSERT INTO conclusoes_desafio_turma (id_desafio, id_aluno) VALUES (?, ?)",
            [desafio.id_desafio, req.user.id]
        );

        const [classOwnerRows] = await pool.query(
            "SELECT id_professor FROM turmas WHERE id_turma = ? LIMIT 1",
            [idTurma]
        );

        if (classOwnerRows.length > 0) {
            await createNotification(pool, classOwnerRows[0].id_professor, {
                titulo: "Desafio concluido",
                mensagem: `${req.user.nome} concluiu o desafio "${desafio.titulo}".`,
                tipo: "desafio_concluido",
                linkUrl: "turmas-professor.html"
            });
        }

        return res.status(201).json({ message: "Desafio concluido. Pontos extras adicionados ao ranking." });
    } catch (error) {
        console.error("Erro ao concluir desafio:", error);
        return res.status(500).json({ message: "Erro interno ao concluir desafio." });
    }
});

router.get("/:id/comunidade", async (req, res) => {
    const idTurma = Number(req.params.id);

    if (!idTurma) {
        return res.status(400).json({ message: "Turma invalida." });
    }

    try {
        if (!(await ensureClassAccess(idTurma, req.user))) {
            return res.status(403).json({ message: "você não tem acesso a essa turma." });
        }

        const [turmaRows] = await pool.query(
            `SELECT t.id_turma, t.nome_turma, t.codigo_entrada, t.ano_letivo, u.nome AS professor_nome
             FROM turmas t
             INNER JOIN usuarios u ON u.id_usuario = t.id_professor
             WHERE t.id_turma = ?
             LIMIT 1`,
            [idTurma]
        );

        if (turmaRows.length === 0) {
            return res.status(404).json({ message: "Turma não encontrada." });
        }

        const [membros] = await pool.query(
            `SELECT u.id_usuario,
                    u.nome,
                    u.email,
                    u.bio,
                    u.foto_perfil,
                    COUNT(t.id_tentativa) AS geral_tentativas,
                    COALESCE(SUM(CASE WHEN t.acertou = 1 THEN 1 ELSE 0 END), 0) AS geral_acertos,
                    COALESCE(SUM(CASE WHEN t.data_tentativa >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 1 ELSE 0 END), 0) AS semanal_tentativas,
                    COALESCE(SUM(CASE WHEN t.data_tentativa >= DATE_SUB(NOW(), INTERVAL 7 DAY) AND t.acertou = 1 THEN 1 ELSE 0 END), 0) AS semanal_acertos,
                    COALESCE(SUM(d.pontos_bonus), 0) AS geral_bonus,
                    COALESCE(SUM(CASE WHEN c.data_conclusao >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN d.pontos_bonus ELSE 0 END), 0) AS semanal_bonus
             FROM matriculas m
             INNER JOIN usuarios u ON u.id_usuario = m.id_aluno
             LEFT JOIN tentativas_exercicio t ON t.id_usuario = u.id_usuario
             LEFT JOIN conclusoes_desafio_turma c ON c.id_aluno = u.id_usuario
             LEFT JOIN desafios_turma d ON d.id_desafio = c.id_desafio AND d.id_turma = m.id_turma
             WHERE m.id_turma = ?
             GROUP BY u.id_usuario, u.nome, u.email, u.bio, u.foto_perfil
             ORDER BY u.nome ASC`,
            [idTurma]
        );

        const rankingGeral = membros
            .map((member) => buildRankingEntry(member, "geral", 0))
            .sort((a, b) => b.pontos - a.pontos || b.mediaAcertos - a.mediaAcertos || a.nome.localeCompare(b.nome))
            .map((item, index) => ({ ...item, posicao: index + 1 }));

        const rankingSemanal = membros
            .map((member) => buildRankingEntry(member, "semanal", 0))
            .sort((a, b) => b.pontos - a.pontos || b.mediaAcertos - a.mediaAcertos || a.nome.localeCompare(b.nome))
            .map((item, index) => ({ ...item, posicao: index + 1 }));

        const desafioAtivo = await getActiveChallenge(idTurma, req.user.id);

        return res.json({
            turma: turmaRows[0],
            rankingGeral,
            rankingSemanal,
            colegas: rankingGeral,
            desafioAtivo
        });
    } catch (error) {
        console.error("Erro ao carregar comunidade da turma:", error);
        return res.status(500).json({ message: "Erro interno ao carregar a comunidade da turma." });
    }
});

module.exports = router;


