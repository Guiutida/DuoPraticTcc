const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

function normalizePageName(pageName = "") {
    return String(pageName).trim().slice(0, 80) || "estudo";
}

router.post("/iniciar", authMiddleware, async (req, res) => {
    try {
        const pagina = normalizePageName(req.body.pagina);

        const [result] = await pool.query(
            `INSERT INTO sessoes_estudo (id_usuario, pagina, inicio, ultimo_ping, segundos_estudados)
             VALUES (?, ?, NOW(), NOW(), 0)`,
            [req.user.id, pagina]
        );

        return res.status(201).json({
            message: "Sessao de estudo iniciada.",
            sessao: {
                id_sessao: result.insertId,
                pagina
            }
        });
    } catch (error) {
        console.error("Erro ao iniciar sessao de estudo:", error);
        return res.status(500).json({ message: "Erro interno ao iniciar sessao de estudo." });
    }
});

router.post("/ping", authMiddleware, async (req, res) => {
    try {
        const idSessao = Number(req.body.id_sessao);

        if (!idSessao) {
            return res.status(400).json({ message: "Sessao de estudo não informada." });
        }

        const [result] = await pool.query(
            `UPDATE sessoes_estudo
             SET segundos_estudados = segundos_estudados + LEAST(GREATEST(TIMESTAMPDIFF(SECOND, ultimo_ping, NOW()), 0), 60),
                 ultimo_ping = NOW()
             WHERE id_sessao = ? AND id_usuario = ? AND fim IS NULL`,
            [idSessao, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "Sessao de estudo não encontrada ou já encerrada." });
        }

        const [[sessao]] = await pool.query(
            `SELECT id_sessao, pagina, segundos_estudados
             FROM sessoes_estudo
             WHERE id_sessao = ? AND id_usuario = ?
             LIMIT 1`,
            [idSessao, req.user.id]
        );

        return res.json({
            message: "Sessao de estudo atualizada.",
            sessao
        });
    } catch (error) {
        console.error("Erro ao atualizar sessao de estudo:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar sessao de estudo." });
    }
});

router.post("/finalizar", authMiddleware, async (req, res) => {
    try {
        const idSessao = Number(req.body.id_sessao);

        if (!idSessao) {
            return res.status(400).json({ message: "Sessao de estudo não informada." });
        }

        const [result] = await pool.query(
            `UPDATE sessoes_estudo
             SET segundos_estudados = segundos_estudados + LEAST(GREATEST(TIMESTAMPDIFF(SECOND, ultimo_ping, NOW()), 0), 60),
                 ultimo_ping = NOW(),
                 fim = NOW()
             WHERE id_sessao = ? AND id_usuario = ? AND fim IS NULL`,
            [idSessao, req.user.id]
        );

        if (result.affectedRows === 0) {
            return res.json({ message: "Sessao de estudo já estava encerrada." });
        }

        return res.json({ message: "Sessao de estudo finalizada." });
    } catch (error) {
        console.error("Erro ao finalizar sessao de estudo:", error);
        return res.status(500).json({ message: "Erro interno ao finalizar sessao de estudo." });
    }
});

module.exports = router;

