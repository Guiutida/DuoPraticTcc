const express = require("express");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");

const router = express.Router();

function formatStudyTime(totalSeconds = 0) {
    const totalMinutes = Math.max(0, Math.floor(Number(totalSeconds || 0) / 60));

    if (totalMinutes < 60) {
        return `${totalMinutes}min`;
    }

    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`;
}

function getDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function getPreviousDateKey(dateKey) {
    const [year, month, day] = dateKey.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    date.setDate(date.getDate() - 1);
    return getDateKey(date);
}

function calculateCurrentStreak(activityDates = []) {
    if (!activityDates.length) {
        return 0;
    }

    const uniqueDates = new Set(activityDates);
    let currentDateKey = getDateKey();
    let streak = 0;

    while (uniqueDates.has(currentDateKey)) {
        streak += 1;
        currentDateKey = getPreviousDateKey(currentDateKey);
    }

    return streak;
}

function getDaysSince(dateValue) {
    if (!dateValue) {
        return null;
    }

    const target = new Date(dateValue);

    if (Number.isNaN(target.getTime())) {
        return null;
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    target.setHours(0, 0, 0, 0);

    return Math.max(0, Math.floor((today.getTime() - target.getTime()) / 86400000));
}

router.get("/resumo", authMiddleware, async (req, res) => {
    try {
        if (req.user.perfil === "professor") {
            const [
                [usuariosRows],
                [disciplinasRows],
                [tentativasRows],
                [desempenhoRows],
                [totalExercisesRows],
                [alunosRows],
                [activitiesRows],
                [teacherIaRows]
            ] = await Promise.all([
                pool.query(
                    `SELECT COUNT(DISTINCT m.id_aluno) AS total_alunos
                     FROM turmas t
                     LEFT JOIN matriculas m ON m.id_turma = t.id_turma
                     WHERE t.id_professor = ?`,
                    [req.user.id]
                ),
                pool.query("SELECT COUNT(*) AS total_disciplinas FROM disciplinas"),
                pool.query(
                    `SELECT COUNT(*) AS total_tentativas,
                            COALESCE(AVG(te.nota), 0) AS media_notas,
                            COALESCE(SUM(CASE WHEN te.acertou = 1 THEN 1 ELSE 0 END), 0) AS total_acertos
                     FROM turmas t
                     INNER JOIN matriculas m ON m.id_turma = t.id_turma
                     INNER JOIN tentativas_exercicio te ON te.id_usuario = m.id_aluno
                     WHERE t.id_professor = ?`,
                    [req.user.id]
                ),
                pool.query(
                    `SELECT d.nome,
                            COUNT(te.id_tentativa) AS total_tentativas,
                            COALESCE(AVG(te.nota), 0) AS media_notas
                     FROM turmas t
                     INNER JOIN matriculas mt ON mt.id_turma = t.id_turma
                     LEFT JOIN tentativas_exercicio te ON te.id_usuario = mt.id_aluno
                     LEFT JOIN exercicios e ON e.id_exercicio = te.id_exercicio
                     LEFT JOIN aulas a ON a.id_aula = e.id_aula
                     LEFT JOIN modulos m ON m.id_modulo = a.id_modulo
                     LEFT JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
                     WHERE t.id_professor = ? AND d.id_disciplina IS NOT NULL
                     GROUP BY d.id_disciplina, d.nome
                     ORDER BY media_notas ASC, total_tentativas DESC
                     LIMIT 3`,
                    [req.user.id]
                ),
                pool.query("SELECT COUNT(*) AS total_exercicios FROM exercicios"),
                pool.query(
                    `SELECT u.id_usuario,
                            u.nome,
                            u.foto_perfil,
                            COALESCE(attempts.total_tentativas, 0) AS total_tentativas,
                            COALESCE(attempts.exercicios_concluidos, 0) AS exercicios_concluidos,
                            COALESCE(attempts.total_acertos, 0) AS total_acertos,
                            COALESCE(attempts.media_notas, 0) AS media_notas,
                            attempts.ultima_tentativa,
                            COALESCE(study.total_segundos, 0) AS total_segundos,
                            study.ultima_sessao,
                            COALESCE(ia.total_interacoes_ia, 0) AS total_interacoes_ia,
                            COALESCE(submissions.atividades_pendentes, 0) AS atividades_pendentes
                     FROM (
                        SELECT m.id_aluno
                        FROM turmas t
                        INNER JOIN matriculas m ON m.id_turma = t.id_turma
                        WHERE t.id_professor = ?
                        GROUP BY m.id_aluno
                     ) AS matriculados
                     INNER JOIN usuarios u ON u.id_usuario = matriculados.id_aluno
                     LEFT JOIN (
                        SELECT id_usuario,
                               COUNT(*) AS total_tentativas,
                               COUNT(DISTINCT id_exercicio) AS exercicios_concluidos,
                               COALESCE(SUM(CASE WHEN acertou = 1 THEN 1 ELSE 0 END), 0) AS total_acertos,
                               COALESCE(AVG(nota), 0) AS media_notas,
                               MAX(data_tentativa) AS ultima_tentativa
                        FROM tentativas_exercicio
                        GROUP BY id_usuario
                     ) AS attempts ON attempts.id_usuario = u.id_usuario
                     LEFT JOIN (
                        SELECT id_usuario,
                               COALESCE(SUM(segundos_estudados), 0) AS total_segundos,
                               MAX(COALESCE(fim, ultimo_ping, inicio)) AS ultima_sessao
                        FROM sessoes_estudo
                        GROUP BY id_usuario
                     ) AS study ON study.id_usuario = u.id_usuario
                     LEFT JOIN (
                        SELECT id_usuario, COUNT(*) AS total_interacoes_ia
                        FROM interacoes_ia
                        GROUP BY id_usuario
                     ) AS ia ON ia.id_usuario = u.id_usuario
                     LEFT JOIN (
                        SELECT e.id_aluno,
                               COUNT(*) AS atividades_pendentes
                        FROM envios_atividade_turma e
                        WHERE e.status_envio IN ('enviado', 'atrasado')
                        GROUP BY e.id_aluno
                     ) AS submissions ON submissions.id_aluno = u.id_usuario
                     ORDER BY COALESCE(attempts.media_notas, 0) ASC, COALESCE(attempts.total_tentativas, 0) DESC, u.nome ASC`,
                    [req.user.id]
                ),
                pool.query(
                    `SELECT COUNT(DISTINCT a.id_atividade) AS total_atividades_abertas,
                            COUNT(DISTINCT CASE WHEN e.status_envio IN ('enviado', 'atrasado') THEN e.id_envio END) AS envios_pendentes
                     FROM turmas t
                     LEFT JOIN atividades_turma a ON a.id_turma = t.id_turma AND a.ativo = 1
                     LEFT JOIN envios_atividade_turma e ON e.id_atividade = a.id_atividade
                     WHERE t.id_professor = ?`,
                    [req.user.id]
                ),
                pool.query(
                    `SELECT COUNT(*) AS total_interacoes_ia
                     FROM interacoes_ia ia
                     WHERE ia.id_usuario IN (
                        SELECT m.id_aluno
                        FROM turmas t
                        INNER JOIN matriculas m ON m.id_turma = t.id_turma
                        WHERE t.id_professor = ?
                     )`,
                    [req.user.id]
                )
            ]);

            const totalTentativas = Number(tentativasRows[0].total_tentativas || 0);
            const totalAcertos = Number(tentativasRows[0].total_acertos || 0);
            const mediaAcertos = totalTentativas > 0 ? Math.round((totalAcertos / totalTentativas) * 100) : 0;
            const totalExercises = Number(totalExercisesRows[0].total_exercicios || 0);

            const alunosResumo = alunosRows.map((aluno) => {
                const totalTentativasAluno = Number(aluno.total_tentativas || 0);
                const totalAcertosAluno = Number(aluno.total_acertos || 0);
                const mediaAcertosAluno = totalTentativasAluno > 0
                    ? Math.round((totalAcertosAluno / totalTentativasAluno) * 100)
                    : 0;
                const exerciciosConcluidos = Number(aluno.exercicios_concluidos || 0);
                const progressoPercentual = totalExercises > 0
                    ? Math.round((exerciciosConcluidos / totalExercises) * 100)
                    : 0;
                const ultimaTentativa = aluno.ultima_tentativa ? new Date(aluno.ultima_tentativa) : null;
                const ultimaSessao = aluno.ultima_sessao ? new Date(aluno.ultima_sessao) : null;
                const ultimaAtividade = ultimaTentativa && ultimaSessao
                    ? (ultimaTentativa > ultimaSessao ? ultimaTentativa : ultimaSessao)
                    : (ultimaTentativa || ultimaSessao);
                const diasSemAtividade = getDaysSince(ultimaAtividade);

                let status = "em_ritmo";
                if (diasSemAtividade === null || totalTentativasAluno === 0) {
                    status = "sem_atividade";
                } else if (diasSemAtividade >= 7) {
                    status = "parado";
                } else if (mediaAcertosAluno < 70) {
                    status = "reforco";
                } else if (mediaAcertosAluno >= 80 && progressoPercentual >= 30) {
                    status = "destaque";
                }

                return {
                    id: Number(aluno.id_usuario),
                    nome: aluno.nome,
                    fotoPerfil: aluno.foto_perfil || "",
                    totalTentativas: totalTentativasAluno,
                    exerciciosConcluidos,
                    mediaAcertos: mediaAcertosAluno,
                    mediaNotas: Number(Number(aluno.media_notas || 0).toFixed(2)),
                    progressoPercentual,
                    tempoEstudado: formatStudyTime(Number(aluno.total_segundos || 0)),
                    totalInteracoesIA: Number(aluno.total_interacoes_ia || 0),
                    atividadesPendentes: Number(aluno.atividades_pendentes || 0),
                    ultimaAtividade: ultimaAtividade ? ultimaAtividade.toISOString() : null,
                    diasSemAtividade,
                    status
                };
            });

            const alunosDestaque = alunosResumo
                .filter((item) => item.status === "destaque")
                .sort((a, b) => b.progressoPercentual - a.progressoPercentual || b.mediaAcertos - a.mediaAcertos)
                .slice(0, 4);
            const alunosReforco = alunosResumo
                .filter((item) => item.status === "reforco" || item.status === "parado" || item.status === "sem_atividade")
                .sort((a, b) => (b.diasSemAtividade || 0) - (a.diasSemAtividade || 0) || a.mediaAcertos - b.mediaAcertos)
                .slice(0, 4);

            return res.json({
                resumo: {
                    totalAlunos: Number(usuariosRows[0].total_alunos || 0),
                    totalDisciplinas: Number(disciplinasRows[0].total_disciplinas || 0),
                    totalTentativas,
                    mediaNotas: Number(Number(tentativasRows[0].media_notas || 0).toFixed(2)),
                    mediaAcertos,
                    totalExercicios: totalExercises,
                    totalAtividadesAbertas: Number(activitiesRows[0].total_atividades_abertas || 0),
                    enviosPendentes: Number(activitiesRows[0].envios_pendentes || 0),
                    totalInteracoesIA: Number(teacherIaRows[0].total_interacoes_ia || 0),
                    pontosAtencao: desempenhoRows.map((item) => ({
                        nome: item.nome,
                        totalTentativas: Number(item.total_tentativas || 0),
                        mediaNotas: Number(Number(item.media_notas || 0).toFixed(2))
                    })),
                    statusTurma: {
                        destaque: alunosResumo.filter((item) => item.status === "destaque").length,
                        reforco: alunosResumo.filter((item) => item.status === "reforco").length,
                        parados: alunosResumo.filter((item) => item.status === "parado" || item.status === "sem_atividade").length,
                        emRitmo: alunosResumo.filter((item) => item.status === "em_ritmo").length
                    },
                    alunosResumo,
                    alunosDestaque,
                    alunosReforco
                }
            });
        }

        if (req.user.perfil === "administrador") {
            const [
                [usuariosRows],
                [disciplinasRows],
                [tentativasRows],
                [perfisRows],
                [iaRows],
                [notificationRows]
            ] = await Promise.all([
                pool.query(
                    `SELECT COUNT(*) AS total_usuarios,
                            SUM(CASE WHEN status_usuario = 'ativo' THEN 1 ELSE 0 END) AS usuarios_ativos
                     FROM usuarios`
                ),
                pool.query("SELECT COUNT(*) AS total_disciplinas FROM disciplinas"),
                pool.query(
                    `SELECT COUNT(*) AS total_tentativas,
                            COALESCE(AVG(nota), 0) AS media_notas
                     FROM tentativas_exercicio`
                ),
                pool.query(
                    `SELECT p.nome_perfil, COUNT(u.id_usuario) AS total
                     FROM perfis p
                     LEFT JOIN usuarios u ON u.id_perfil = p.id_perfil
                     GROUP BY p.id_perfil, p.nome_perfil
                     ORDER BY total DESC`
                ),
                pool.query("SELECT COUNT(*) AS total_interacoes_ia FROM interacoes_ia"),
                pool.query("SELECT COUNT(*) AS total_notificacoes FROM notificacoes")
            ]);

            return res.json({
                resumo: {
                    totalUsuarios: Number(usuariosRows[0].total_usuarios || 0),
                    usuariosAtivos: Number(usuariosRows[0].usuarios_ativos || 0),
                    totalDisciplinas: Number(disciplinasRows[0].total_disciplinas || 0),
                    totalTentativas: Number(tentativasRows[0].total_tentativas || 0),
                    mediaNotas: Number(Number(tentativasRows[0].media_notas || 0).toFixed(2)),
                    totalInteracoesIA: Number(iaRows[0].total_interacoes_ia || 0),
                    totalNotificacoes: Number(notificationRows[0].total_notificacoes || 0),
                    distribuicaoPerfis: perfisRows.map((item) => ({
                        perfil: item.nome_perfil,
                        total: Number(item.total || 0)
                    }))
                }
            });
        }

        const [
            desempenhoResult,
            tempoResult,
            atividadeResult,
            iaCountResult,
            pendingActivitiesResult,
            notificationsResult
        ] = await Promise.all([
            pool.query(
                `SELECT COUNT(*) AS total_tentativas,
                        COALESCE(SUM(CASE WHEN acertou = 1 THEN 1 ELSE 0 END), 0) AS total_acertos,
                        COALESCE(AVG(nota), 0) AS media_notas
                 FROM tentativas_exercicio
                 WHERE id_usuario = ?`,
                [req.user.id]
            ),
            pool.query(
                `SELECT COALESCE(SUM(segundos_estudados), 0) AS total_segundos
                 FROM sessoes_estudo
                 WHERE id_usuario = ?`,
                [req.user.id]
            ),
            pool.query(
                `SELECT atividade_data
                 FROM (
                    SELECT DATE_FORMAT(data_tentativa, '%Y-%m-%d') AS atividade_data
                    FROM tentativas_exercicio
                    WHERE id_usuario = ?
                    UNION
                    SELECT DATE_FORMAT(data_interacao, '%Y-%m-%d') AS atividade_data
                    FROM interacoes_ia
                    WHERE id_usuario = ?
                    UNION
                    SELECT DATE_FORMAT(inicio, '%Y-%m-%d') AS atividade_data
                    FROM sessoes_estudo
                    WHERE id_usuario = ? AND segundos_estudados > 0
                    UNION
                    SELECT DATE_FORMAT(COALESCE(fim, ultimo_ping, inicio), '%Y-%m-%d') AS atividade_data
                    FROM sessoes_estudo
                    WHERE id_usuario = ? AND segundos_estudados > 0
                 ) AS atividades
                 WHERE atividade_data IS NOT NULL
                 ORDER BY atividade_data DESC`,
                [req.user.id, req.user.id, req.user.id, req.user.id]
            ),
            pool.query(
                `SELECT COUNT(*) AS total_interacoes_ia
                 FROM interacoes_ia
                 WHERE id_usuario = ?`,
                [req.user.id]
            ),
            pool.query(
                `SELECT a.id_atividade, a.titulo, a.tipo_atividade, a.data_entrega, t.nome_turma,
                        e.status_envio, e.nota
                 FROM matriculas m
                 INNER JOIN atividades_turma a ON a.id_turma = m.id_turma AND a.ativo = 1
                 INNER JOIN turmas t ON t.id_turma = a.id_turma
                 LEFT JOIN envios_atividade_turma e ON e.id_atividade = a.id_atividade AND e.id_aluno = m.id_aluno
                 WHERE m.id_aluno = ?
                   AND (e.id_envio IS NULL OR e.status_envio IN ('pendente', 'enviado', 'atrasado'))
                 ORDER BY a.data_entrega ASC
                 LIMIT 5`,
                [req.user.id]
            ),
            pool.query(
                `SELECT id_notificacao, titulo, mensagem, tipo_notificacao, link_url, lida, data_criacao
                 FROM notificacoes
                 WHERE id_usuario = ?
                 ORDER BY lida ASC, data_criacao DESC
                 LIMIT 5`,
                [req.user.id]
            )
        ]);

        const desempenho = desempenhoResult[0][0] || {};
        const tempo = tempoResult[0][0] || {};
        const atividade = atividadeResult[0] || [];
        const totalTentativas = Number(desempenho.total_tentativas || 0);
        const totalAcertos = Number(desempenho.total_acertos || 0);
        const totalInteracoesIA = Number(iaCountResult[0][0]?.total_interacoes_ia || 0);
        const mediaNotas = Number(desempenho.media_notas || 0);
        const mediaAcertos = totalTentativas > 0 ? Math.round((totalAcertos / totalTentativas) * 100) : 0;
        const pontos = totalTentativas > 0 ? (totalAcertos * 120) + ((totalTentativas - totalAcertos) * 40) : 0;
        const totalSegundos = Number(tempo.total_segundos || 0);

        return res.json({
            resumo: {
                pontos,
                tempoEstudado: formatStudyTime(totalSegundos),
                segundosEstudados: totalSegundos,
                exerciciosFeitos: totalTentativas,
                mediaAcertos,
                mediaNotas: Number(mediaNotas.toFixed(2)),
                duvidasRespondidas: totalInteracoesIA,
                interacoesIACount: totalInteracoesIA,
                sequência: calculateCurrentStreak(atividade.map((item) => item.atividade_data)),
                atividadesPendentes: pendingActivitiesResult[0] || [],
                notificacoesRecentes: notificationsResult[0] || []
            }
        });
    } catch (error) {
        console.error("Erro ao buscar resumo do dashboard:", error);
        return res.status(500).json({ message: "Erro interno ao carregar resumo." });
    }
});

module.exports = router;


