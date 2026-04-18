const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");
const adminMiddleware = require("../middleware/admin");

const router = express.Router();

router.use(authMiddleware, adminMiddleware);

async function findDiscipline(idDisciplina) {
    const [rows] = await pool.query(
        "SELECT id_disciplina, nome, descricao FROM disciplinas WHERE id_disciplina = ? LIMIT 1",
        [idDisciplina]
    );

    return rows[0] || null;
}

async function findModule(idModulo) {
    const [rows] = await pool.query(
        "SELECT id_modulo, id_disciplina, titulo, descricao, ordem_modulo FROM modulos WHERE id_modulo = ? LIMIT 1",
        [idModulo]
    );

    return rows[0] || null;
}

async function findLesson(idAula) {
    const [rows] = await pool.query(
        "SELECT id_aula, id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula FROM aulas WHERE id_aula = ? LIMIT 1",
        [idAula]
    );

    return rows[0] || null;
}

async function findExercise(idExercicio) {
    const [rows] = await pool.query(
        "SELECT id_exercicio, id_aula, enunciado, nivel_dificuldade, resposta_correta FROM exercicios WHERE id_exercicio = ? LIMIT 1",
        [idExercicio]
    );

    return rows[0] || null;
}

async function findUser(idUsuario) {
    const [rows] = await pool.query(
        `SELECT u.id_usuario, u.nome, u.email, u.status_usuario, p.id_perfil, p.nome_perfil
         FROM usuarios u
         INNER JOIN perfis p ON p.id_perfil = u.id_perfil
         WHERE u.id_usuario = ?
         LIMIT 1`,
        [idUsuario]
    );

    return rows[0] || null;
}

router.get("/catalogo", async (_req, res) => {
    try {
        const [disciplinas] = await pool.query(
            `SELECT d.id_disciplina, d.nome, d.descricao, COUNT(DISTINCT m.id_modulo) AS total_modulos,
                    COUNT(DISTINCT a.id_aula) AS total_aulas, COUNT(DISTINCT e.id_exercicio) AS total_exercicios
             FROM disciplinas d
             LEFT JOIN modulos m ON m.id_disciplina = d.id_disciplina
             LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
             LEFT JOIN exercicios e ON e.id_aula = a.id_aula
             GROUP BY d.id_disciplina, d.nome, d.descricao
             ORDER BY d.nome ASC`
        );

        const [modulos] = await pool.query(
            `SELECT m.id_modulo, m.titulo, m.descricao, m.ordem_modulo, m.id_disciplina, d.nome AS disciplina
             FROM modulos m
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, m.titulo ASC`
        );

        const [aulas] = await pool.query(
            `SELECT a.id_aula, a.titulo, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula,
                    a.id_modulo, m.titulo AS modulo, d.nome AS disciplina
             FROM aulas a
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, a.ordem_aula ASC`
        );

        const [exercicios] = await pool.query(
            `SELECT e.id_exercicio, e.enunciado, e.nivel_dificuldade, e.resposta_correta,
                    e.id_aula, a.titulo AS aula, m.titulo AS modulo, d.nome AS disciplina
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, a.ordem_aula ASC, e.id_exercicio ASC`
        );

        return res.json({ disciplinas, modulos, aulas, exercicios });
    } catch (error) {
        console.error("Erro ao carregar catalogo administrativo:", error);
        return res.status(500).json({ message: "Erro interno ao carregar catalogo." });
    }
});

router.get("/usuarios", async (_req, res) => {
    try {
        const [usuarios] = await pool.query(
            `SELECT u.id_usuario, u.nome, u.email, u.status_usuario, u.data_criacao,
                    p.id_perfil, p.nome_perfil,
                    COALESCE(tentativas.total_tentativas, 0) AS total_tentativas,
                    COALESCE(ia.total_interacoes, 0) AS total_interacoes_ia
             FROM usuarios u
             INNER JOIN perfis p ON p.id_perfil = u.id_perfil
             LEFT JOIN (
                SELECT id_usuario, COUNT(*) AS total_tentativas
                FROM tentativas_exercicio
                GROUP BY id_usuario
             ) AS tentativas ON tentativas.id_usuario = u.id_usuario
             LEFT JOIN (
                SELECT id_usuario, COUNT(*) AS total_interacoes
                FROM interacoes_ia
                GROUP BY id_usuario
             ) AS ia ON ia.id_usuario = u.id_usuario
             ORDER BY u.data_criacao DESC, u.nome ASC`
        );

        const [perfis] = await pool.query(
            `SELECT id_perfil, nome_perfil
             FROM perfis
             ORDER BY nome_perfil ASC`
        );

        return res.json({ usuarios, perfis });
    } catch (error) {
        console.error("Erro ao listar usuarios administrativos:", error);
        return res.status(500).json({ message: "Erro interno ao listar usuarios." });
    }
});

router.put("/usuarios/:id", async (req, res) => {
    const idUsuario = Number(req.params.id);
    const { nome, email, id_perfil, status_usuario } = req.body;

    if (!idUsuario || !nome || !email || !id_perfil || !status_usuario) {
        return res.status(400).json({ message: "Informe os dados do usuario." });
    }

    try {
        const usuario = await findUser(idUsuario);

        if (!usuario) {
            return res.status(404).json({ message: "usuario não encontrado." });
        }

        const [existing] = await pool.query(
            "SELECT id_usuario FROM usuarios WHERE email = ? AND id_usuario <> ? LIMIT 1",
            [email, idUsuario]
        );

        if (existing.length > 0) {
            return res.status(409).json({ message: "já existe outro usuario com esse email." });
        }

        await pool.query(
            `UPDATE usuarios
             SET nome = ?, email = ?, id_perfil = ?, status_usuario = ?
             WHERE id_usuario = ?`,
            [nome, email, Number(id_perfil), status_usuario, idUsuario]
        );

        return res.json({ message: "usuario atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar usuario:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar usuario." });
    }
});

router.delete("/usuarios/:id", async (req, res) => {
    const idUsuario = Number(req.params.id);

    if (!idUsuario) {
        return res.status(400).json({ message: "usuario invalido." });
    }

    try {
        const usuario = await findUser(idUsuario);

        if (!usuario) {
            return res.status(404).json({ message: "usuario não encontrado." });
        }

        await pool.query(
            "UPDATE usuarios SET status_usuario = 'inativo' WHERE id_usuario = ?",
            [idUsuario]
        );

        return res.json({ message: "usuario desativado com sucesso." });
    } catch (error) {
        console.error("Erro ao desativar usuario:", error);
        return res.status(500).json({ message: "Erro interno ao desativar usuario." });
    }
});

router.post("/disciplinas", async (req, res) => {
    const { nome, descricao } = req.body;

    if (!nome) {
        return res.status(400).json({ message: "Informe o nome da disciplina." });
    }

    try {
        const [existing] = await pool.query(
            "SELECT id_disciplina FROM disciplinas WHERE nome = ? LIMIT 1",
            [nome]
        );

        if (existing.length > 0) {
            return res.status(409).json({ message: "já existe uma disciplina com esse nome." });
        }

        const [result] = await pool.query(
            "INSERT INTO disciplinas (nome, descricao) VALUES (?, ?)",
            [nome, descricao || null]
        );

        return res.status(201).json({
            message: "Disciplina cadastrada com sucesso.",
            disciplina: {
                id_disciplina: result.insertId,
                nome,
                descricao: descricao || null
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar disciplina:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar disciplina." });
    }
});

router.put("/disciplinas/:id", async (req, res) => {
    const idDisciplina = Number(req.params.id);
    const { nome, descricao } = req.body;

    if (!idDisciplina || !nome) {
        return res.status(400).json({ message: "Informe os dados da disciplina." });
    }

    try {
        const disciplina = await findDiscipline(idDisciplina);

        if (!disciplina) {
            return res.status(404).json({ message: "Disciplina não encontrada." });
        }

        await pool.query(
            "UPDATE disciplinas SET nome = ?, descricao = ? WHERE id_disciplina = ?",
            [nome, descricao || null, idDisciplina]
        );

        return res.json({ message: "Disciplina atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar disciplina:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar disciplina." });
    }
});

router.delete("/disciplinas/:id", async (req, res) => {
    const idDisciplina = Number(req.params.id);

    if (!idDisciplina) {
        return res.status(400).json({ message: "Disciplina invalida." });
    }

    try {
        const disciplina = await findDiscipline(idDisciplina);

        if (!disciplina) {
            return res.status(404).json({ message: "Disciplina não encontrada." });
        }

        await pool.query(
            `DELETE te
             FROM tentativas_exercicio te
             INNER JOIN exercicios e ON e.id_exercicio = te.id_exercicio
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             WHERE m.id_disciplina = ?`,
            [idDisciplina]
        );
        await pool.query(
            `DELETE e
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             WHERE m.id_disciplina = ?`,
            [idDisciplina]
        );
        await pool.query(
            `DELETE a
             FROM aulas a
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             WHERE m.id_disciplina = ?`,
            [idDisciplina]
        );
        await pool.query("DELETE FROM modulos WHERE id_disciplina = ?", [idDisciplina]);
        await pool.query("DELETE FROM disciplinas WHERE id_disciplina = ?", [idDisciplina]);

        return res.json({ message: "Disciplina apagada com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar disciplina:", error);
        return res.status(500).json({ message: "Erro interno ao apagar disciplina." });
    }
});

router.post("/modulos", async (req, res) => {
    const { id_disciplina, titulo, descricao, ordem_modulo } = req.body;

    if (!id_disciplina || !titulo || !ordem_modulo) {
        return res.status(400).json({ message: "Informe disciplina, titulo e ordem do modulo." });
    }

    try {
        const [result] = await pool.query(
            `INSERT INTO modulos (id_disciplina, titulo, descricao, ordem_modulo)
             VALUES (?, ?, ?, ?)`,
            [id_disciplina, titulo, descricao || null, ordem_modulo]
        );

        return res.status(201).json({
            message: "modulo cadastrado com sucesso.",
            modulo: {
                id_modulo: result.insertId,
                id_disciplina,
                titulo
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar modulo:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar modulo." });
    }
});

router.put("/modulos/:id", async (req, res) => {
    const idModulo = Number(req.params.id);
    const { titulo, descricao, ordem_modulo } = req.body;

    if (!idModulo || !titulo || !ordem_modulo) {
        return res.status(400).json({ message: "Informe os dados do modulo." });
    }

    try {
        const modulo = await findModule(idModulo);

        if (!modulo) {
            return res.status(404).json({ message: "modulo não encontrado." });
        }

        await pool.query(
            "UPDATE modulos SET titulo = ?, descricao = ?, ordem_modulo = ? WHERE id_modulo = ?",
            [titulo, descricao || null, Number(ordem_modulo), idModulo]
        );

        return res.json({ message: "modulo atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar modulo:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar modulo." });
    }
});

router.delete("/modulos/:id", async (req, res) => {
    const idModulo = Number(req.params.id);

    if (!idModulo) {
        return res.status(400).json({ message: "modulo invalido." });
    }

    try {
        const modulo = await findModule(idModulo);

        if (!modulo) {
            return res.status(404).json({ message: "modulo não encontrado." });
        }

        await pool.query(
            `DELETE te
             FROM tentativas_exercicio te
             INNER JOIN exercicios e ON e.id_exercicio = te.id_exercicio
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             WHERE a.id_modulo = ?`,
            [idModulo]
        );
        await pool.query(
            `DELETE e
             FROM exercicios e
             INNER JOIN aulas a ON a.id_aula = e.id_aula
             WHERE a.id_modulo = ?`,
            [idModulo]
        );
        await pool.query("DELETE FROM aulas WHERE id_modulo = ?", [idModulo]);
        await pool.query("DELETE FROM modulos WHERE id_modulo = ?", [idModulo]);

        return res.json({ message: "modulo apagado com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar modulo:", error);
        return res.status(500).json({ message: "Erro interno ao apagar modulo." });
    }
});

router.post("/aulas", async (req, res) => {
    const { id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula } = req.body;
    const lessonType = String(tipo_conteudo || "").toLowerCase();
    const lessonUrl = String(conteudo_url || "").trim();
    const lessonText = String(conteudo_texto || "").trim();

    if (!id_modulo || !titulo || !lessonType || !ordem_aula) {
        return res.status(400).json({ message: "Informe modulo, titulo, tipo de conteúdo e ordem da aula." });
    }

    if (lessonType === "video" && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de video precisam de URL." });
    }

    if (lessonType === "texto" && !lessonText && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de texto precisam de conteudo escrito ou URL." });
    }

    try {
        const [result] = await pool.query(
            `INSERT INTO aulas (id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [id_modulo, titulo, lessonType, lessonUrl || null, lessonText || null, ordem_aula]
        );

        return res.status(201).json({
            message: "Aula cadastrada com sucesso.",
            aula: {
                id_aula: result.insertId,
                id_modulo,
                titulo
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar aula:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar aula." });
    }
});

router.put("/aulas/:id", async (req, res) => {
    const idAula = Number(req.params.id);
    const { titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula } = req.body;
    const lessonType = String(tipo_conteudo || "").toLowerCase();
    const lessonUrl = String(conteudo_url || "").trim();
    const lessonText = String(conteudo_texto || "").trim();

    if (!idAula || !titulo || !lessonType || !ordem_aula) {
        return res.status(400).json({ message: "Informe os dados da aula." });
    }

    if (lessonType === "video" && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de video precisam de URL." });
    }

    if (lessonType === "texto" && !lessonText && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de texto precisam de conteudo escrito ou URL." });
    }

    try {
        const aula = await findLesson(idAula);

        if (!aula) {
            return res.status(404).json({ message: "Aula não encontrada." });
        }

        await pool.query(
            `UPDATE aulas
             SET titulo = ?, tipo_conteudo = ?, conteudo_url = ?, conteudo_texto = ?, ordem_aula = ?
             WHERE id_aula = ?`,
            [titulo, lessonType, lessonUrl || null, lessonText || null, Number(ordem_aula), idAula]
        );

        return res.json({ message: "Aula atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar aula:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar aula." });
    }
});

router.delete("/aulas/:id", async (req, res) => {
    const idAula = Number(req.params.id);

    if (!idAula) {
        return res.status(400).json({ message: "Aula invalida." });
    }

    try {
        const aula = await findLesson(idAula);

        if (!aula) {
            return res.status(404).json({ message: "Aula não encontrada." });
        }

        await pool.query("DELETE FROM tentativas_exercicio WHERE id_exercicio IN (SELECT id_exercicio FROM exercicios WHERE id_aula = ?)", [idAula]);
        await pool.query("DELETE FROM exercicios WHERE id_aula = ?", [idAula]);
        await pool.query("DELETE FROM aulas WHERE id_aula = ?", [idAula]);

        return res.json({ message: "Aula apagada com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar aula:", error);
        return res.status(500).json({ message: "Erro interno ao apagar aula." });
    }
});

router.post("/exercicios", async (req, res) => {
    const { id_aula, enunciado, nivel_dificuldade, resposta_correta } = req.body;

    if (!id_aula || !enunciado || !nivel_dificuldade) {
        return res.status(400).json({ message: "Informe aula, enunciado e nivel de dificuldade." });
    }

    try {
        const [result] = await pool.query(
            `INSERT INTO exercicios (id_aula, enunciado, nivel_dificuldade, resposta_correta)
             VALUES (?, ?, ?, ?)`,
            [id_aula, enunciado, nivel_dificuldade, resposta_correta || null]
        );

        return res.status(201).json({
            message: "exercicio cadastrado com sucesso.",
            exercicio: {
                id_exercicio: result.insertId,
                id_aula
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar exercicio:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar exercicio." });
    }
});

router.put("/exercicios/:id", async (req, res) => {
    const idExercicio = Number(req.params.id);
    const { enunciado, nivel_dificuldade, resposta_correta } = req.body;

    if (!idExercicio || !enunciado || !nivel_dificuldade) {
        return res.status(400).json({ message: "Informe os dados do exercicio." });
    }

    try {
        const exercicio = await findExercise(idExercicio);

        if (!exercicio) {
            return res.status(404).json({ message: "exercicio não encontrado." });
        }

        await pool.query(
            `UPDATE exercicios
             SET enunciado = ?, nivel_dificuldade = ?, resposta_correta = ?
             WHERE id_exercicio = ?`,
            [enunciado, nivel_dificuldade, resposta_correta || null, idExercicio]
        );

        return res.json({ message: "exercicio atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar exercicio:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar exercicio." });
    }
});

router.delete("/exercicios/:id", async (req, res) => {
    const idExercicio = Number(req.params.id);

    if (!idExercicio) {
        return res.status(400).json({ message: "exercicio invalido." });
    }

    try {
        const exercicio = await findExercise(idExercicio);

        if (!exercicio) {
            return res.status(404).json({ message: "exercicio não encontrado." });
        }

        await pool.query("DELETE FROM tentativas_exercicio WHERE id_exercicio = ?", [idExercicio]);
        await pool.query("DELETE FROM exercicios WHERE id_exercicio = ?", [idExercicio]);

        return res.json({ message: "exercicio apagado com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar exercicio:", error);
        return res.status(500).json({ message: "Erro interno ao apagar exercicio." });
    }
});

module.exports = router;


