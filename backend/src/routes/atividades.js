const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");
const { createNotification, createNotificationsForUsers, getClassStudentIds } = require("../utils/notifications");

const router = express.Router();

async function ensureActivityAccess(idAtividade, user) {
    const [rows] = await pool.query(
        `SELECT a.id_atividade, a.id_turma, t.id_professor
         FROM atividades_turma a
         INNER JOIN turmas t ON t.id_turma = a.id_turma
         WHERE a.id_atividade = ?
         LIMIT 1`,
        [idAtividade]
    );

    if (rows.length === 0) {
        return null;
    }

    const atividade = rows[0];

    if (user.perfil === "administrador") {
        return atividade;
    }

    if (user.perfil === "professor" && Number(atividade.id_professor) === Number(user.id)) {
        return atividade;
    }

    if (user.perfil === "aluno") {
        const [matriculas] = await pool.query(
            "SELECT id_matricula FROM matriculas WHERE id_turma = ? AND id_aluno = ? LIMIT 1",
            [atividade.id_turma, user.id]
        );

        if (matriculas.length > 0) {
            return atividade;
        }
    }

    return false;
}

router.use(authMiddleware);

router.get("/minhas", async (req, res) => {
    try {
        if (req.user.perfil === "aluno") {
            const [rows] = await pool.query(
                `SELECT a.id_atividade, a.id_turma, a.titulo, a.descricao, a.tipo_atividade, a.data_entrega, a.pontos, a.ativo,
                        t.nome_turma,
                        u.nome AS professor_nome,
                        e.id_envio, e.resposta_texto, e.arquivo_url, e.nota, e.feedback_professor, e.status_envio, e.data_envio, e.data_avaliacao
                 FROM matriculas m
                 INNER JOIN atividades_turma a ON a.id_turma = m.id_turma
                 INNER JOIN turmas t ON t.id_turma = a.id_turma
                 INNER JOIN usuarios u ON u.id_usuario = t.id_professor
                 LEFT JOIN envios_atividade_turma e ON e.id_atividade = a.id_atividade AND e.id_aluno = m.id_aluno
                 WHERE m.id_aluno = ?
                 ORDER BY a.data_entrega ASC, a.data_criacao DESC`,
                [req.user.id]
            );

            return res.json({ atividades: rows });
        }

        if (req.user.perfil === "professor") {
            const [rows] = await pool.query(
                `SELECT a.id_atividade, a.id_turma, a.titulo, a.descricao, a.tipo_atividade, a.data_entrega, a.pontos, a.ativo,
                        t.nome_turma,
                        COUNT(DISTINCT m.id_aluno) AS total_alunos,
                        COUNT(DISTINCT CASE WHEN e.id_envio IS NOT NULL THEN e.id_aluno END) AS total_envios,
                        COUNT(DISTINCT CASE WHEN e.status_envio = 'avaliado' THEN e.id_aluno END) AS total_avaliados,
                        COUNT(DISTINCT CASE WHEN e.status_envio = 'enviado' THEN e.id_aluno END) AS total_pendentes
                 FROM atividades_turma a
                 INNER JOIN turmas t ON t.id_turma = a.id_turma
                 LEFT JOIN matriculas m ON m.id_turma = a.id_turma
                 LEFT JOIN envios_atividade_turma e ON e.id_atividade = a.id_atividade
                 WHERE t.id_professor = ?
                 GROUP BY a.id_atividade, a.id_turma, a.titulo, a.descricao, a.tipo_atividade, a.data_entrega, a.pontos, a.ativo, t.nome_turma
                 ORDER BY a.data_entrega ASC, a.data_criacao DESC`,
                [req.user.id]
            );

            return res.json({ atividades: rows });
        }

        const [rows] = await pool.query(
            `SELECT a.id_atividade, a.id_turma, a.titulo, a.descricao, a.tipo_atividade, a.data_entrega, a.pontos, a.ativo,
                    t.nome_turma, u.nome AS professor_nome
             FROM atividades_turma a
             INNER JOIN turmas t ON t.id_turma = a.id_turma
             INNER JOIN usuarios u ON u.id_usuario = t.id_professor
             ORDER BY a.data_entrega ASC, a.data_criacao DESC`
        );

        return res.json({ atividades: rows });
    } catch (error) {
        console.error("Erro ao listar atividades:", error);
        return res.status(500).json({ message: "Erro interno ao listar atividades." });
    }
});

router.post("/", async (req, res) => {
    const { id_turma, titulo, descricao, tipo_atividade, data_entrega, pontos } = req.body;

    if (req.user.perfil !== "professor" && req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Somente professor ou administrador podem criar atividades." });
    }

    if (!id_turma || !titulo || !descricao || !data_entrega) {
        return res.status(400).json({ message: "Informe turma, titulo, descricao e data de entrega." });
    }

    try {
        const [classRows] = await pool.query(
            `SELECT id_turma, nome_turma, id_professor
             FROM turmas
             WHERE id_turma = ?
             LIMIT 1`,
            [id_turma]
        );

        if (classRows.length === 0) {
            return res.status(404).json({ message: "Turma não encontrada." });
        }

        const turma = classRows[0];

        if (req.user.perfil === "professor" && Number(turma.id_professor) !== Number(req.user.id)) {
            return res.status(403).json({ message: "você não pode criar atividade nessa turma." });
        }

        const [result] = await pool.query(
            `INSERT INTO atividades_turma (id_turma, id_autor, titulo, descricao, tipo_atividade, data_entrega, pontos, ativo)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
            [id_turma, req.user.id, titulo, descricao, tipo_atividade || "atividade", data_entrega, Number(pontos || 100)]
        );

        const studentIds = await getClassStudentIds(pool, id_turma);
        await createNotificationsForUsers(pool, studentIds, {
            titulo: `Nova ${tipo_atividade || "atividade"} em ${turma.nome_turma}`,
            mensagem: `${titulo} foi publicada com prazo em ${new Date(data_entrega).toLocaleDateString("pt-BR")}.`,
            tipo: "atividade",
            linkUrl: "turmas-aluno.html"
        });

        return res.status(201).json({
            message: "Atividade publicada com sucesso.",
            atividade: {
                id_atividade: result.insertId,
                id_turma: Number(id_turma),
                titulo
            }
        });
    } catch (error) {
        console.error("Erro ao criar atividade:", error);
        return res.status(500).json({ message: "Erro interno ao criar atividade." });
    }
});

router.put("/:id", async (req, res) => {
    const idAtividade = Number(req.params.id);
    const { titulo, descricao, tipo_atividade, data_entrega, pontos, ativo } = req.body;

    if (!idAtividade || !titulo || !descricao || !data_entrega) {
        return res.status(400).json({ message: "Informe os dados da atividade." });
    }

    try {
        const atividade = await ensureActivityAccess(idAtividade, req.user);

        if (!atividade) {
            return res.status(404).json({ message: "Atividade não encontrada." });
        }

        if (atividade === false || req.user.perfil === "aluno") {
            return res.status(403).json({ message: "você não pode editar essa atividade." });
        }

        await pool.query(
            `UPDATE atividades_turma
             SET titulo = ?, descricao = ?, tipo_atividade = ?, data_entrega = ?, pontos = ?, ativo = ?
             WHERE id_atividade = ?`,
            [titulo, descricao, tipo_atividade || "atividade", data_entrega, Number(pontos || 100), ativo === false ? 0 : 1, idAtividade]
        );

        return res.json({ message: "Atividade atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao editar atividade:", error);
        return res.status(500).json({ message: "Erro interno ao editar atividade." });
    }
});

router.delete("/:id", async (req, res) => {
    const idAtividade = Number(req.params.id);

    try {
        const atividade = await ensureActivityAccess(idAtividade, req.user);

        if (!atividade) {
            return res.status(404).json({ message: "Atividade não encontrada." });
        }

        if (atividade === false || req.user.perfil === "aluno") {
            return res.status(403).json({ message: "você não pode apagar essa atividade." });
        }

        await pool.query("DELETE FROM envios_atividade_turma WHERE id_atividade = ?", [idAtividade]);
        await pool.query("DELETE FROM atividades_turma WHERE id_atividade = ?", [idAtividade]);

        return res.json({ message: "Atividade apagada com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar atividade:", error);
        return res.status(500).json({ message: "Erro interno ao apagar atividade." });
    }
});

router.post("/:id/enviar", async (req, res) => {
    const idAtividade = Number(req.params.id);
    const { resposta_texto, arquivo_url } = req.body;

    if (req.user.perfil !== "aluno") {
        return res.status(403).json({ message: "Somente alunos podem enviar atividades." });
    }

    if (!idAtividade || (!resposta_texto && !arquivo_url)) {
        return res.status(400).json({ message: "Envie uma resposta em texto ou um link de arquivo." });
    }

    try {
        const atividade = await ensureActivityAccess(idAtividade, req.user);

        if (!atividade) {
            return res.status(404).json({ message: "Atividade não encontrada." });
        }

        if (atividade === false) {
            return res.status(403).json({ message: "você não pode enviar essa atividade." });
        }

        const agora = new Date();
        const [existingRows] = await pool.query(
            "SELECT id_envio FROM envios_atividade_turma WHERE id_atividade = ? AND id_aluno = ? LIMIT 1",
            [idAtividade, req.user.id]
        );

        const statusEnvio = agora > new Date((await pool.query("SELECT data_entrega FROM atividades_turma WHERE id_atividade = ? LIMIT 1", [idAtividade]))[0][0].data_entrega)
            ? "atrasado"
            : "enviado";

        if (existingRows.length > 0) {
            await pool.query(
                `UPDATE envios_atividade_turma
                 SET resposta_texto = ?, arquivo_url = ?, status_envio = ?, data_envio = NOW()
                 WHERE id_envio = ?`,
                [resposta_texto || null, arquivo_url || null, statusEnvio, existingRows[0].id_envio]
            );
        } else {
            await pool.query(
                `INSERT INTO envios_atividade_turma (id_atividade, id_aluno, resposta_texto, arquivo_url, status_envio, data_envio)
                 VALUES (?, ?, ?, ?, ?, NOW())`,
                [idAtividade, req.user.id, resposta_texto || null, arquivo_url || null, statusEnvio]
            );
        }

        const [activityRows] = await pool.query(
            `SELECT a.titulo, t.id_professor
             FROM atividades_turma a
             INNER JOIN turmas t ON t.id_turma = a.id_turma
             WHERE a.id_atividade = ?
             LIMIT 1`,
            [idAtividade]
        );

        if (activityRows.length > 0) {
            await createNotification(pool, activityRows[0].id_professor, {
                titulo: "Novo envio de atividade",
                mensagem: `${req.user.nome} enviou a atividade "${activityRows[0].titulo}".`,
                tipo: "envio_atividade",
                linkUrl: "turmas-professor.html"
            });
        }

        return res.status(201).json({ message: "Atividade enviada com sucesso." });
    } catch (error) {
        console.error("Erro ao enviar atividade:", error);
        return res.status(500).json({ message: "Erro interno ao enviar atividade." });
    }
});

router.get("/:id/envios", async (req, res) => {
    const idAtividade = Number(req.params.id);

    try {
        const atividade = await ensureActivityAccess(idAtividade, req.user);

        if (!atividade) {
            return res.status(404).json({ message: "Atividade não encontrada." });
        }

        if (atividade === false || req.user.perfil === "aluno") {
            return res.status(403).json({ message: "você não pode ver os envios dessa atividade." });
        }

        const [rows] = await pool.query(
            `SELECT e.id_envio, e.id_aluno, e.resposta_texto, e.arquivo_url, e.nota, e.feedback_professor, e.status_envio, e.data_envio, e.data_avaliacao,
                    u.nome AS aluno_nome, u.foto_perfil
             FROM envios_atividade_turma e
             INNER JOIN usuarios u ON u.id_usuario = e.id_aluno
             WHERE e.id_atividade = ?
             ORDER BY e.data_envio DESC, u.nome ASC`,
            [idAtividade]
        );

        return res.json({ envios: rows });
    } catch (error) {
        console.error("Erro ao listar envios da atividade:", error);
        return res.status(500).json({ message: "Erro interno ao listar envios." });
    }
});

router.put("/:id/envios/:envioId/avaliar", async (req, res) => {
    const idAtividade = Number(req.params.id);
    const idEnvio = Number(req.params.envioId);
    const { nota, feedback_professor } = req.body;

    try {
        const atividade = await ensureActivityAccess(idAtividade, req.user);

        if (!atividade) {
            return res.status(404).json({ message: "Atividade não encontrada." });
        }

        if (atividade === false || req.user.perfil === "aluno") {
            return res.status(403).json({ message: "você não pode avaliar essa atividade." });
        }

        const [submissionRows] = await pool.query(
            `SELECT e.id_envio, e.id_aluno, a.titulo
             FROM envios_atividade_turma e
             INNER JOIN atividades_turma a ON a.id_atividade = e.id_atividade
             WHERE e.id_envio = ? AND e.id_atividade = ?
             LIMIT 1`,
            [idEnvio, idAtividade]
        );

        if (submissionRows.length === 0) {
            return res.status(404).json({ message: "Envio não encontrado." });
        }

        await pool.query(
            `UPDATE envios_atividade_turma
             SET nota = ?, feedback_professor = ?, status_envio = 'avaliado', data_avaliacao = NOW()
             WHERE id_envio = ?`,
            [nota != null ? Number(nota) : null, feedback_professor || null, idEnvio]
        );

        const envio = submissionRows[0];
        await createNotification(pool, envio.id_aluno, {
            titulo: "Atividade avaliada",
            mensagem: `Sua entrega em "${envio.titulo}" recebeu um novo retorno do professor.`,
            tipo: "atividade_avaliada",
            linkUrl: "turmas-aluno.html"
        });

        return res.json({ message: "Atividade avaliada com sucesso." });
    } catch (error) {
        console.error("Erro ao avaliar atividade:", error);
        return res.status(500).json({ message: "Erro interno ao avaliar atividade." });
    }
});

module.exports = router;


