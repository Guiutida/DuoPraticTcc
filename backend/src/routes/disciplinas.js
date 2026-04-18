const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

router.get("/", authMiddleware, async (req, res) => {
    try {
        if (req.user.perfil === "professor") {
            const [[studentCountRow], [disciplineRows], [progressRows]] = await Promise.all([
                pool.query(
                    `SELECT COUNT(DISTINCT m.id_aluno) AS total_alunos
                     FROM turmas t
                     LEFT JOIN matriculas m ON m.id_turma = t.id_turma
                     WHERE t.id_professor = ?`,
                    [req.user.id]
                ),
                pool.query(
                    `SELECT d.id_disciplina,
                            d.nome,
                            d.descricao,
                            COUNT(DISTINCT m.id_modulo) AS total_modulos,
                            COUNT(DISTINCT e.id_exercicio) AS total_exercicios
                     FROM disciplinas d
                     LEFT JOIN modulos m ON m.id_disciplina = d.id_disciplina
                     LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
                     LEFT JOIN exercicios e ON e.id_aula = a.id_aula
                     GROUP BY d.id_disciplina, d.nome, d.descricao
                     ORDER BY d.nome ASC`
                ),
                pool.query(
                    `SELECT d.id_disciplina,
                            te.id_usuario AS id_aluno,
                            COUNT(DISTINCT te.id_exercicio) AS exercicios_concluidos
                     FROM turmas t
                     INNER JOIN matriculas mt ON mt.id_turma = t.id_turma
                     INNER JOIN tentativas_exercicio te ON te.id_usuario = mt.id_aluno
                     INNER JOIN exercicios e ON e.id_exercicio = te.id_exercicio
                     INNER JOIN aulas a ON a.id_aula = e.id_aula
                     INNER JOIN modulos m ON m.id_modulo = a.id_modulo
                     INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
                     WHERE t.id_professor = ?
                     GROUP BY d.id_disciplina, te.id_usuario`,
                    [req.user.id]
                )
            ]);

            const totalAlunos = Number(studentCountRow.total_alunos || 0);
            const disciplinas = disciplineRows.map((disciplina) => {
                const totalExercicios = Number(disciplina.total_exercicios || 0);
                const progressByDiscipline = progressRows.filter((item) => Number(item.id_disciplina) === Number(disciplina.id_disciplina));
                const alunosAtivos = progressByDiscipline.length;
                const alunosConcluiram = totalExercicios > 0
                    ? progressByDiscipline.filter((item) => Number(item.exercicios_concluidos || 0) >= totalExercicios).length
                    : 0;
                const progressoPercentual = totalAlunos > 0
                    ? Math.round((alunosConcluiram / totalAlunos) * 100)
                    : 0;

                return {
                    ...disciplina,
                    total_modulos: Number(disciplina.total_modulos || 0),
                    total_exercicios: totalExercicios,
                    total_alunos: totalAlunos,
                    alunos_ativos: alunosAtivos,
                    alunos_concluiram: alunosConcluiram,
                    progresso_percentual: progressoPercentual
                };
            });

            return res.json({ disciplinas });
        }

        if (req.user.perfil === "administrador") {
            const [rows] = await pool.query(
                `SELECT d.id_disciplina,
                        d.nome,
                        d.descricao,
                        COUNT(DISTINCT m.id_modulo) AS total_modulos,
                        COUNT(DISTINCT e.id_exercicio) AS total_exercicios,
                        COUNT(DISTINCT te.id_usuario) AS usuarios_engajados
                 FROM disciplinas d
                 LEFT JOIN modulos m ON m.id_disciplina = d.id_disciplina
                 LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
                 LEFT JOIN exercicios e ON e.id_aula = a.id_aula
                 LEFT JOIN tentativas_exercicio te ON te.id_exercicio = e.id_exercicio
                 GROUP BY d.id_disciplina, d.nome, d.descricao
                 ORDER BY d.nome ASC`
            );

            const disciplinas = rows.map((disciplina) => ({
                ...disciplina,
                total_modulos: Number(disciplina.total_modulos || 0),
                total_exercicios: Number(disciplina.total_exercicios || 0),
                usuarios_engajados: Number(disciplina.usuarios_engajados || 0),
                progresso_percentual: Number(disciplina.total_exercicios || 0) > 0
                    ? Math.min(Number(disciplina.usuarios_engajados || 0) * 10, 100)
                    : 0
            }));

            return res.json({ disciplinas });
        }

        const [rows] = await pool.query(
            `SELECT d.id_disciplina,
                    d.nome,
                    d.descricao,
                    COUNT(DISTINCT m.id_modulo) AS total_modulos,
                    COUNT(DISTINCT e.id_exercicio) AS total_exercicios,
                    COUNT(DISTINCT CASE WHEN t.id_tentativa IS NOT NULL THEN e.id_exercicio END) AS exercicios_concluidos
             FROM disciplinas d
             LEFT JOIN modulos m ON m.id_disciplina = d.id_disciplina
             LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
             LEFT JOIN exercicios e ON e.id_aula = a.id_aula
             LEFT JOIN tentativas_exercicio t ON t.id_exercicio = e.id_exercicio AND t.id_usuario = ?
             GROUP BY d.id_disciplina, d.nome, d.descricao
             ORDER BY d.nome ASC`,
            [req.user.id]
        );

        const disciplinas = rows.map((disciplina) => {
            const totalExercicios = Number(disciplina.total_exercicios || 0);
            const exerciciosConcluidos = Number(disciplina.exercicios_concluidos || 0);
            const progressoPercentual = totalExercicios > 0
                ? Math.round((exerciciosConcluidos / totalExercicios) * 100)
                : 0;

            return {
                ...disciplina,
                total_modulos: Number(disciplina.total_modulos || 0),
                total_exercicios: totalExercicios,
                exercicios_concluidos: exerciciosConcluidos,
                progresso_percentual: progressoPercentual
            };
        });

        return res.json({ disciplinas });
    } catch (error) {
        console.error("Erro ao listar disciplinas:", error);
        return res.status(500).json({ message: "Erro interno ao listar disciplinas." });
    }
});

router.post("/aulas/:id/progresso", authMiddleware, async (req, res) => {
    const idAula = Number(req.params.id);
    const { status_aula, progresso_percentual } = req.body;

    if (req.user.perfil !== "aluno") {
        return res.status(403).json({ message: "Somente alunos podem atualizar o progresso das aulas." });
    }

    if (!idAula) {
        return res.status(400).json({ message: "Aula invalida." });
    }

    const normalizedStatus = ["nao_iniciado", "em_andamento", "concluido"].includes(status_aula)
        ? status_aula
        : "em_andamento";
    const normalizedProgress = Math.max(0, Math.min(100, Number(progresso_percentual ?? (normalizedStatus === "concluido" ? 100 : 35))));

    try {
        const [lessonRows] = await pool.query(
            "SELECT id_aula FROM aulas WHERE id_aula = ? LIMIT 1",
            [idAula]
        );

        if (lessonRows.length === 0) {
            return res.status(404).json({ message: "Aula não encontrada." });
        }

        await pool.query(
            `INSERT INTO progresso_aulas (id_usuario, id_aula, status_aula, progresso_percentual, data_inicio, data_atualizacao, data_conclusao)
             VALUES (?, ?, ?, ?, NOW(), NOW(), ?)
             ON DUPLICATE KEY UPDATE
                status_aula = VALUES(status_aula),
                progresso_percentual = VALUES(progresso_percentual),
                data_inicio = COALESCE(data_inicio, NOW()),
                data_atualizacao = NOW(),
                data_conclusao = VALUES(data_conclusao)`,
            [
                req.user.id,
                idAula,
                normalizedStatus,
                normalizedProgress,
                normalizedStatus === "concluido" ? new Date() : null
            ]
        );

        return res.json({ message: "Progresso da aula atualizado com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar progresso da aula:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar o progresso da aula." });
    }
});

router.get("/:id", authMiddleware, async (req, res) => {
    const idDisciplina = Number(req.params.id);

    if (!idDisciplina) {
        return res.status(400).json({ message: "Disciplina invalida." });
    }

    try {
        const alunoId = req.user.perfil === "aluno" ? req.user.id : null;

        const [disciplineRows] = await pool.query(
            `SELECT d.id_disciplina,
                    d.nome,
                    d.descricao,
                    COUNT(DISTINCT m.id_modulo) AS total_modulos,
                    COUNT(DISTINCT a.id_aula) AS total_aulas,
                    COUNT(DISTINCT e.id_exercicio) AS total_exercicios,
                    COUNT(DISTINCT CASE WHEN te.id_tentativa IS NOT NULL THEN e.id_exercicio END) AS exercicios_concluidos
             FROM disciplinas d
             LEFT JOIN modulos m ON m.id_disciplina = d.id_disciplina
             LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
             LEFT JOIN exercicios e ON e.id_aula = a.id_aula
             LEFT JOIN tentativas_exercicio te ON te.id_exercicio = e.id_exercicio AND te.id_usuario = ?
             WHERE d.id_disciplina = ?
             GROUP BY d.id_disciplina, d.nome, d.descricao
             LIMIT 1`,
            [alunoId, idDisciplina]
        );

        if (disciplineRows.length === 0) {
            return res.status(404).json({ message: "Disciplina não encontrada." });
        }

        const [lessonRows] = await pool.query(
            `SELECT m.id_modulo,
                    m.titulo AS modulo_titulo,
                    m.descricao AS modulo_descricao,
                    m.ordem_modulo,
                    a.id_aula,
                    a.titulo AS aula_titulo,
                    a.tipo_conteudo,
                    a.conteudo_url,
                    a.conteudo_texto,
                    a.ordem_aula,
                    pa.status_aula,
                    pa.progresso_percentual AS aula_progresso_percentual,
                    COUNT(DISTINCT e.id_exercicio) AS total_exercicios,
                    MIN(e.id_exercicio) AS primeiro_exercicio,
                    COUNT(DISTINCT CASE WHEN te.id_tentativa IS NOT NULL THEN e.id_exercicio END) AS exercicios_concluidos
             FROM modulos m
             LEFT JOIN aulas a ON a.id_modulo = m.id_modulo
             LEFT JOIN exercicios e ON e.id_aula = a.id_aula
             LEFT JOIN tentativas_exercicio te ON te.id_exercicio = e.id_exercicio AND te.id_usuario = ?
             LEFT JOIN progresso_aulas pa ON pa.id_aula = a.id_aula AND pa.id_usuario = ?
             WHERE m.id_disciplina = ?
              GROUP BY m.id_modulo, m.titulo, m.descricao, m.ordem_modulo,
                       a.id_aula, a.titulo, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula, pa.status_aula, pa.progresso_percentual
              ORDER BY m.ordem_modulo ASC, a.ordem_aula ASC, a.id_aula ASC`,
            [alunoId, alunoId, idDisciplina]
        );

        const discipline = disciplineRows[0];
        const modulesMap = new Map();

        lessonRows.forEach((row) => {
            if (!modulesMap.has(row.id_modulo)) {
                modulesMap.set(row.id_modulo, {
                    id_modulo: Number(row.id_modulo),
                    titulo: row.modulo_titulo,
                    descricao: row.modulo_descricao || "",
                    ordem_modulo: Number(row.ordem_modulo || 0),
                    total_exercicios: 0,
                    exercicios_concluidos: 0,
                    total_aulas: 0,
                    aulas_concluidas: 0,
                    progresso_percentual: 0,
                    aulas: []
                });
            }

            const moduleEntry = modulesMap.get(row.id_modulo);
            const totalExerciciosAula = Number(row.total_exercicios || 0);
            const exerciciosConcluidosAula = Number(row.exercicios_concluidos || 0);
            const lessonStatus = row.status_aula || "nao_iniciado";
            const lessonCompleted = lessonStatus === "concluido" || (totalExerciciosAula > 0 && exerciciosConcluidosAula >= totalExerciciosAula);

            if (row.id_aula) {
                moduleEntry.total_aulas += 1;
                if (lessonCompleted) {
                    moduleEntry.aulas_concluidas += 1;
                }

                moduleEntry.aulas.push({
                    id_aula: Number(row.id_aula),
                    titulo: row.aula_titulo,
                    tipo_conteudo: row.tipo_conteudo,
                    conteudo_url: row.conteudo_url || "",
                    conteudo_texto: row.conteudo_texto || "",
                    ordem_aula: Number(row.ordem_aula || 0),
                    total_exercicios: totalExerciciosAula,
                    exercicios_concluidos: exerciciosConcluidosAula,
                    primeiro_exercicio: row.primeiro_exercicio ? Number(row.primeiro_exercicio) : null,
                    status_aula: lessonStatus,
                    progresso_aula_percentual: Number(row.aula_progresso_percentual || (lessonCompleted ? 100 : 0)),
                    concluida: lessonCompleted
                });
            }

            moduleEntry.total_exercicios += totalExerciciosAula;
            moduleEntry.exercicios_concluidos += exerciciosConcluidosAula;
        });

        const modulos = Array.from(modulesMap.values()).map((modulo) => ({
            ...modulo,
            progresso_percentual: modulo.total_exercicios > 0
                ? Math.round((modulo.exercicios_concluidos / modulo.total_exercicios) * 100)
                : modulo.total_aulas > 0
                    ? Math.round((modulo.aulas_concluidas / modulo.total_aulas) * 100)
                    : 0
        }));

        const totalExercicios = Number(discipline.total_exercicios || 0);
        const exerciciosConcluidos = Number(discipline.exercicios_concluidos || 0);
        const progressoPercentual = totalExercicios > 0
            ? Math.round((exerciciosConcluidos / totalExercicios) * 100)
            : 0;

        return res.json({
            disciplina: {
                id_disciplina: Number(discipline.id_disciplina),
                nome: discipline.nome,
                descricao: discipline.descricao || "",
                total_modulos: Number(discipline.total_modulos || 0),
                total_aulas: Number(discipline.total_aulas || 0),
                total_exercicios: totalExercicios,
                exercicios_concluidos: exerciciosConcluidos,
                progresso_percentual: progressoPercentual,
                modulos
            }
        });
    } catch (error) {
        console.error("Erro ao carregar disciplina:", error);
        return res.status(500).json({ message: "Erro interno ao carregar disciplina." });
    }
});

module.exports = router;


