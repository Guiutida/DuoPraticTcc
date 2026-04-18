const pool = require("../config/database");

async function ensureLessonTextColumn() {
    try {
        const [existingColumns] = await pool.query("SHOW COLUMNS FROM aulas LIKE 'conteudo_texto'");
        if (existingColumns.length === 0) {
            await pool.query("ALTER TABLE aulas ADD COLUMN conteudo_texto LONGTEXT NULL AFTER conteudo_url");
        }
    } catch (error) {
        if (error && (error.code === "ER_NO_SUCH_TABLE" || error.code === "ER_BAD_TABLE_ERROR")) {
            return;
        }
        throw error;
    }
}

async function ensureOptionalTables() {
    await pool.query(`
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
        )
    `);

    await ensureLessonTextColumn();
}

module.exports = {
    ensureOptionalTables
};
