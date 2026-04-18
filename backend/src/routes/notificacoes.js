const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

router.use(authMiddleware);

router.get("/", async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT id_notificacao, titulo, mensagem, tipo_notificacao, link_url, lida, data_criacao
             FROM notificacoes
             WHERE id_usuario = ?
             ORDER BY lida ASC, data_criacao DESC
             LIMIT 30`,
            [req.user.id]
        );

        const [countRows] = await pool.query(
            `SELECT COUNT(*) AS nao_lidas
             FROM notificacoes
             WHERE id_usuario = ? AND lida = 0`,
            [req.user.id]
        );

        return res.json({
            notificacoes: rows,
            naoLidas: Number(countRows[0]?.nao_lidas || 0)
        });
    } catch (error) {
        console.error("Erro ao listar notificacoes:", error);
        return res.status(500).json({ message: "Erro interno ao listar notificacoes." });
    }
});

router.put("/:id/lida", async (req, res) => {
    const idNotificacao = Number(req.params.id);

    if (!idNotificacao) {
        return res.status(400).json({ message: "Notificacao invalida." });
    }

    try {
        await pool.query(
            "UPDATE notificacoes SET lida = 1 WHERE id_notificacao = ? AND id_usuario = ?",
            [idNotificacao, req.user.id]
        );

        return res.json({ message: "Notificacao atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao marcar notificacao como lida:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar notificacao." });
    }
});

router.put("/marcar-todas/lida", async (req, res) => {
    try {
        await pool.query(
            "UPDATE notificacoes SET lida = 1 WHERE id_usuario = ? AND lida = 0",
            [req.user.id]
        );

        return res.json({ message: "Todas as notificacoes foram marcadas como lidas." });
    } catch (error) {
        console.error("Erro ao marcar todas as notificacoes:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar notificacoes." });
    }
});

module.exports = router;


