async function createNotification(pool, idUsuario, { titulo, mensagem, tipo = "geral", linkUrl = null }) {
    if (!idUsuario || !titulo || !mensagem) {
        return;
    }

    await pool.query(
        `INSERT INTO notificacoes (id_usuario, titulo, mensagem, tipo_notificacao, link_url)
         VALUES (?, ?, ?, ?, ?)`,
        [idUsuario, titulo, mensagem, tipo, linkUrl]
    );
}

async function createNotificationsForUsers(pool, userIds = [], notification) {
    const uniqueIds = [...new Set((userIds || []).map(Number).filter(Boolean))];

    for (const idUsuario of uniqueIds) {
        await createNotification(pool, idUsuario, notification);
    }
}

async function getClassStudentIds(pool, idTurma) {
    const [rows] = await pool.query(
        "SELECT id_aluno FROM matriculas WHERE id_turma = ?",
        [idTurma]
    );

    return rows.map((row) => Number(row.id_aluno));
}

module.exports = {
    createNotification,
    createNotificationsForUsers,
    getClassStudentIds
};


