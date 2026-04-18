const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

router.get("/", authMiddleware, async (_req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT e.id_exercicio, e.enunciado, e.nivel_dificuldade,
                    a.id_aula, a.titulo AS aula, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula,
                    m.id_modulo, m.titulo AS modulo,
                    d.id_disciplina, d.nome AS disciplina
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, a.ordem_aula ASC, e.id_exercicio ASC`
        );

        return res.json({ exercicios: rows });
    } catch (error) {
        console.error("Erro ao listar exercicios:", error);
        return res.status(500).json({ message: "Erro interno ao listar exercicios." });
    }
});

router.get("/proximo", authMiddleware, async (_req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT e.id_exercicio, e.enunciado, e.nivel_dificuldade,
                    a.id_aula, a.titulo AS aula, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula,
                    m.id_modulo, m.titulo AS modulo,
                    d.id_disciplina, d.nome AS disciplina
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY e.id_exercicio ASC
             LIMIT 1`
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "Nenhum exercicio cadastrado." });
        }

        return res.json({ exercicio: rows[0] });
    } catch (error) {
        console.error("Erro ao buscar exercicio:", error);
        return res.status(500).json({ message: "Erro interno ao buscar exercicio." });
    }
});

router.get("/tentativas/minhas", authMiddleware, async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT t.id_tentativa, t.id_exercicio, t.resposta_enviada, t.acertou, t.nota, t.feedback_ia, t.data_tentativa,
                    e.enunciado, d.nome AS disciplina
             FROM tentativas_exercicio t
             INNER JOIN exercicios e ON e.id_exercicio = t.id_exercicio
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             WHERE t.id_usuario = ?
             ORDER BY t.data_tentativa DESC
             LIMIT 100`,
            [req.user.id]
        );

        return res.json({ tentativas: rows });
    } catch (error) {
        console.error("Erro ao listar tentativas:", error);
        return res.status(500).json({ message: "Erro interno ao listar tentativas." });
    }
});

router.get("/:id", authMiddleware, async (req, res) => {
    const idExercicio = Number(req.params.id);

    try {
        const [rows] = await pool.query(
            `SELECT e.id_exercicio, e.enunciado, e.nivel_dificuldade,
                    a.id_aula, a.titulo AS aula, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula,
                    m.id_modulo, m.titulo AS modulo,
                    d.id_disciplina, d.nome AS disciplina
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             WHERE e.id_exercicio = ?
             LIMIT 1`,
            [idExercicio]
        );

        if (rows.length === 0) {
            return res.status(404).json({ message: "exercicio não encontrado." });
        }

        return res.json({ exercicio: rows[0] });
    } catch (error) {
        console.error("Erro ao buscar exercicio por id:", error);
        return res.status(500).json({ message: "Erro interno ao buscar exercicio." });
    }
});

router.post("/:id/tentativa", authMiddleware, async (req, res) => {
    const idExercicio = Number(req.params.id);
    const { resposta } = req.body;

    if (!idExercicio || !resposta) {
        return res.status(400).json({ message: "Informe o exercicio e a resposta." });
    }

    try {
        const [exercicios] = await pool.query(
            "SELECT id_exercicio, id_aula, resposta_correta FROM exercicios WHERE id_exercicio = ? LIMIT 1",
            [idExercicio]
        );

        if (exercicios.length === 0) {
            return res.status(404).json({ message: "exercicio não encontrado." });
        }

        const exercicio = exercicios[0];
        const respostaNormalizada = resposta.trim().toLowerCase();
        const corretaNormalizada = (exercicio.resposta_correta || "").trim().toLowerCase();
        const acertou = respostaNormalizada === corretaNormalizada;
        const nota = acertou ? 10 : 6;
        const feedback = acertou
            ? "Muito bem. Sua resposta corresponde ao resultado esperado."
            : "Resposta registrada. Revise o raciocinio e tente comparar seu resultado com as raizes corretas.";

        await pool.query(
            `INSERT INTO tentativas_exercicio (id_exercicio, id_usuario, resposta_enviada, acertou, nota, feedback_ia)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [idExercicio, req.user.id, resposta, acertou, nota, feedback]
        );

        const [lessonProgressRows] = await pool.query(
            `SELECT COUNT(DISTINCT e.id_exercicio) AS total_exercicios,
                    COUNT(DISTINCT CASE WHEN te.id_tentativa IS NOT NULL THEN e.id_exercicio END) AS exercicios_concluidos
             FROM exercicios e
             LEFT JOIN tentativas_exercicio te ON te.id_exercicio = e.id_exercicio AND te.id_usuario = ?
             WHERE e.id_aula = ?`,
            [req.user.id, exercicio.id_aula]
        );

        const totalExerciciosAula = Number(lessonProgressRows[0]?.total_exercicios || 0);
        const exerciciosConcluidosAula = Number(lessonProgressRows[0]?.exercicios_concluidos || 0);
        const progressPercent = totalExerciciosAula > 0
            ? Math.round((exerciciosConcluidosAula / totalExerciciosAula) * 100)
            : (acertou ? 100 : 35);
        const lessonStatus = progressPercent >= 100 ? "concluido" : "em_andamento";

        await pool.query(
            `INSERT INTO progresso_aulas (id_usuario, id_aula, status_aula, progresso_percentual, data_inicio, data_atualizacao, data_conclusao)
             VALUES (?, ?, ?, ?, NOW(), NOW(), ?)
             ON DUPLICATE KEY UPDATE
                status_aula = VALUES(status_aula),
                progresso_percentual = GREATEST(progresso_percentual, VALUES(progresso_percentual)),
                data_inicio = COALESCE(data_inicio, NOW()),
                data_atualizacao = NOW(),
                data_conclusao = CASE WHEN VALUES(status_aula) = 'concluido' THEN VALUES(data_conclusao) ELSE data_conclusao END`,
            [
                req.user.id,
                exercicio.id_aula,
                lessonStatus,
                progressPercent,
                lessonStatus === "concluido" ? new Date() : null
            ]
        );

        return res.status(201).json({
            message: "Tentativa registrada com sucesso.",
            tentativa: {
                acertou,
                nota,
                feedback,
                id_aula: Number(exercicio.id_aula),
                progressoAulaPercentual: progressPercent
            }
        });
    } catch (error) {
        console.error("Erro ao registrar tentativa:", error);
        return res.status(500).json({ message: "Erro interno ao registrar tentativa." });
    }
});

module.exports = router;


