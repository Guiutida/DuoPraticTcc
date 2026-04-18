const express = require("express");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const pool = require("../config/database");
const authMiddleware = require("../middleware/auth");
const editorMiddleware = require("../middleware/editor");

const router = express.Router();

router.use(authMiddleware, editorMiddleware);

const LESSON_TYPES = new Set(["video", "texto", "quiz", "pdf"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".webm", ".ogg", ".mov", ".m4v", ".avi", ".mkv"]);
const VIDEO_MIME_TYPES = new Set([
    "video/mp4",
    "video/webm",
    "video/ogg",
    "video/quicktime",
    "video/x-msvideo",
    "video/x-matroska"
]);
const PROJECT_ROOT = path.resolve(__dirname, "..", "..", "..");
const VIDEO_UPLOAD_DIR = path.join(PROJECT_ROOT, "assets", "videos", "uploads");
const VIDEO_PUBLIC_PREFIX = "/assets/videos/uploads";
const configuredUploadLimit = Number(process.env.VIDEO_UPLOAD_MAX_MB);
const MAX_VIDEO_UPLOAD_MB = Number.isFinite(configuredUploadLimit) && configuredUploadLimit > 0
    ? configuredUploadLimit
    : 150;

fs.mkdirSync(VIDEO_UPLOAD_DIR, { recursive: true });

function sanitizeVideoBaseName(fileName = "") {
    const normalizedName = String(fileName || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

    const cleanName = normalizedName
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^[-._]+|[-._]+$/g, "");

    return cleanName || "video";
}

function isAllowedVideo(file = {}) {
    const extension = path.extname(String(file.originalname || "")).toLowerCase();
    const mimeType = String(file.mimetype || "").toLowerCase();
    const extensionAllowed = VIDEO_EXTENSIONS.has(extension);
    const mimeAllowed = !mimeType || VIDEO_MIME_TYPES.has(mimeType);
    return extensionAllowed && mimeAllowed;
}

const videoStorage = multer.diskStorage({
    destination: (_req, _file, callback) => {
        callback(null, VIDEO_UPLOAD_DIR);
    },
    filename: (_req, file, callback) => {
        const extension = path.extname(String(file.originalname || "")).toLowerCase() || ".mp4";
        const originalBase = path.basename(String(file.originalname || "video"), extension);
        const safeBase = sanitizeVideoBaseName(originalBase);
        const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        callback(null, `${safeBase}-${uniqueSuffix}${extension}`);
    }
});

const uploadVideo = multer({
    storage: videoStorage,
    limits: {
        fileSize: MAX_VIDEO_UPLOAD_MB * 1024 * 1024
    },
    fileFilter: (_req, file, callback) => {
        if (!isAllowedVideo(file)) {
            callback(new Error("Arquivo invalido. Envie video mp4, webm, ogg, mov, m4v, avi ou mkv."));
            return;
        }
        callback(null, true);
    }
});

async function findLesson(idAula) {
    const [rows] = await pool.query(
        `SELECT a.id_aula,
                a.id_modulo,
                a.titulo,
                a.tipo_conteudo,
                a.conteudo_url,
                a.conteudo_texto,
                a.ordem_aula,
                m.titulo AS modulo,
                d.nome AS disciplina
         FROM aulas a
         INNER JOIN modulos m ON m.id_modulo = a.id_modulo
         INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
         WHERE a.id_aula = ?
         LIMIT 1`,
        [idAula]
    );

    return rows[0] || null;
}

router.post("/upload-video", (req, res) => {
    uploadVideo.single("video")(req, res, (error) => {
        if (error) {
            if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
                return res.status(400).json({
                    message: `Arquivo muito grande. Limite atual: ${MAX_VIDEO_UPLOAD_MB} MB.`
                });
            }
            return res.status(400).json({ message: error.message || "Falha ao enviar video." });
        }

        if (!req.file) {
            return res.status(400).json({ message: "Selecione um arquivo de video para enviar." });
        }

        const publicUrl = `${VIDEO_PUBLIC_PREFIX}/${req.file.filename}`;

        return res.status(201).json({
            message: "Video enviado com sucesso.",
            url: publicUrl,
            arquivo: {
                nome: req.file.filename,
                tamanho: req.file.size
            }
        });
    });
});

router.get("/catalogo", async (_req, res) => {
    try {
        const [disciplinas] = await pool.query(
            `SELECT d.id_disciplina, d.nome, d.descricao
             FROM disciplinas d
             ORDER BY d.nome ASC`
        );

        const [modulos] = await pool.query(
            `SELECT m.id_modulo, m.titulo, m.descricao, m.ordem_modulo,
                    m.id_disciplina, d.nome AS disciplina
             FROM modulos m
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, m.titulo ASC`
        );

        const [aulas] = await pool.query(
            `SELECT a.id_aula, a.id_modulo, a.titulo, a.tipo_conteudo, a.conteudo_url, a.conteudo_texto, a.ordem_aula,
                    m.titulo AS modulo, d.nome AS disciplina
             FROM aulas a
             INNER JOIN modulos m ON m.id_modulo = a.id_modulo
             INNER JOIN disciplinas d ON d.id_disciplina = m.id_disciplina
             ORDER BY d.nome ASC, m.ordem_modulo ASC, a.ordem_aula ASC, a.id_aula ASC`
        );

        return res.json({ disciplinas, modulos, aulas });
    } catch (error) {
        console.error("Erro ao carregar catalogo de conteudo:", error);
        return res.status(500).json({ message: "Erro interno ao carregar catalogo de conteudo." });
    }
});

router.post("/disciplinas", async (req, res) => {
    const nome = String(req.body?.nome || "").trim();
    const descricao = String(req.body?.descricao || "").trim();

    if (!nome) {
        return res.status(400).json({ message: "Informe o nome da disciplina." });
    }

    try {
        const [existing] = await pool.query(
            "SELECT id_disciplina FROM disciplinas WHERE LOWER(nome) = LOWER(?) LIMIT 1",
            [nome]
        );

        if (existing.length > 0) {
            return res.status(409).json({ message: "Ja existe uma disciplina com esse nome." });
        }

        const [result] = await pool.query(
            "INSERT INTO disciplinas (nome, descricao) VALUES (?, ?)",
            [nome, descricao || null]
        );

        return res.status(201).json({
            message: "Disciplina criada com sucesso.",
            disciplina: {
                id_disciplina: Number(result.insertId),
                nome,
                descricao: descricao || ""
            }
        });
    } catch (error) {
        console.error("Erro ao criar disciplina no editor:", error);
        return res.status(500).json({ message: "Erro interno ao criar disciplina." });
    }
});

router.post("/modulos", async (req, res) => {
    const idDisciplina = Number(req.body?.id_disciplina);
    const titulo = String(req.body?.titulo || "").trim();
    const descricao = String(req.body?.descricao || "").trim();
    const ordemModulo = Number(req.body?.ordem_modulo || 0);

    if (!idDisciplina || !titulo || !ordemModulo) {
        return res.status(400).json({ message: "Informe disciplina, titulo e ordem do modulo." });
    }

    try {
        const [disciplineRows] = await pool.query(
            "SELECT id_disciplina FROM disciplinas WHERE id_disciplina = ? LIMIT 1",
            [idDisciplina]
        );

        if (disciplineRows.length === 0) {
            return res.status(404).json({ message: "Disciplina nao encontrada." });
        }

        const [result] = await pool.query(
            `INSERT INTO modulos (id_disciplina, titulo, descricao, ordem_modulo)
             VALUES (?, ?, ?, ?)`,
            [idDisciplina, titulo, descricao || null, ordemModulo]
        );

        return res.status(201).json({
            message: "Modulo criado com sucesso.",
            modulo: {
                id_modulo: Number(result.insertId),
                id_disciplina: idDisciplina,
                titulo,
                descricao: descricao || "",
                ordem_modulo: ordemModulo
            }
        });
    } catch (error) {
        console.error("Erro ao criar modulo no editor:", error);
        return res.status(500).json({ message: "Erro interno ao criar modulo." });
    }
});

router.post("/aulas", async (req, res) => {
    const { id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula } = req.body;
    const normalizedType = String(tipo_conteudo || "").toLowerCase();
    const lessonUrl = String(conteudo_url || "").trim();
    const lessonText = String(conteudo_texto || "").trim();

    if (!id_modulo || !titulo || !normalizedType || !ordem_aula) {
        return res.status(400).json({ message: "Informe modulo, titulo, tipo de conteudo e ordem da aula." });
    }

    if (!LESSON_TYPES.has(normalizedType)) {
        return res.status(400).json({ message: "Tipo de conteudo invalido." });
    }

    if (normalizedType === "video" && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de video precisam de URL ou upload de arquivo." });
    }

    if (normalizedType === "texto" && !lessonText && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de texto precisam de conteudo escrito ou URL." });
    }

    try {
        const [moduleRows] = await pool.query(
            "SELECT id_modulo FROM modulos WHERE id_modulo = ? LIMIT 1",
            [Number(id_modulo)]
        );

        if (moduleRows.length === 0) {
            return res.status(404).json({ message: "Modulo nao encontrado." });
        }

        const [result] = await pool.query(
            `INSERT INTO aulas (id_modulo, titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [Number(id_modulo), titulo, normalizedType, lessonUrl || null, lessonText || null, Number(ordem_aula)]
        );

        return res.status(201).json({
            message: "Aula cadastrada com sucesso.",
            aula: {
                id_aula: result.insertId,
                id_modulo: Number(id_modulo),
                titulo,
                tipo_conteudo: normalizedType,
                conteudo_url: lessonUrl || null,
                conteudo_texto: lessonText || null,
                ordem_aula: Number(ordem_aula)
            }
        });
    } catch (error) {
        console.error("Erro ao cadastrar aula no editor:", error);
        return res.status(500).json({ message: "Erro interno ao cadastrar aula." });
    }
});

router.put("/aulas/:id", async (req, res) => {
    const idAula = Number(req.params.id);
    const { titulo, tipo_conteudo, conteudo_url, conteudo_texto, ordem_aula } = req.body;
    const normalizedType = String(tipo_conteudo || "").toLowerCase();
    const lessonUrl = String(conteudo_url || "").trim();
    const lessonText = String(conteudo_texto || "").trim();

    if (!idAula || !titulo || !normalizedType || !ordem_aula) {
        return res.status(400).json({ message: "Informe os dados da aula." });
    }

    if (!LESSON_TYPES.has(normalizedType)) {
        return res.status(400).json({ message: "Tipo de conteudo invalido." });
    }

    if (normalizedType === "video" && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de video precisam de URL ou upload de arquivo." });
    }

    if (normalizedType === "texto" && !lessonText && !lessonUrl) {
        return res.status(400).json({ message: "Aulas de texto precisam de conteudo escrito ou URL." });
    }

    try {
        const lesson = await findLesson(idAula);

        if (!lesson) {
            return res.status(404).json({ message: "Aula nao encontrada." });
        }

        await pool.query(
            `UPDATE aulas
             SET titulo = ?, tipo_conteudo = ?, conteudo_url = ?, conteudo_texto = ?, ordem_aula = ?
             WHERE id_aula = ?`,
            [titulo, normalizedType, lessonUrl || null, lessonText || null, Number(ordem_aula), idAula]
        );

        return res.json({ message: "Aula atualizada com sucesso." });
    } catch (error) {
        console.error("Erro ao atualizar aula no editor:", error);
        return res.status(500).json({ message: "Erro interno ao atualizar aula." });
    }
});

router.delete("/aulas/:id", async (req, res) => {
    const idAula = Number(req.params.id);

    if (!idAula) {
        return res.status(400).json({ message: "Aula invalida." });
    }

    try {
        const lesson = await findLesson(idAula);

        if (!lesson) {
            return res.status(404).json({ message: "Aula nao encontrada." });
        }

        await pool.query(
            "DELETE FROM tentativas_exercicio WHERE id_exercicio IN (SELECT id_exercicio FROM exercicios WHERE id_aula = ?)",
            [idAula]
        );
        await pool.query("DELETE FROM exercicios WHERE id_aula = ?", [idAula]);
        await pool.query("DELETE FROM aulas WHERE id_aula = ?", [idAula]);

        return res.json({ message: "Aula apagada com sucesso." });
    } catch (error) {
        console.error("Erro ao apagar aula no editor:", error);
        return res.status(500).json({ message: "Erro interno ao apagar aula." });
    }
});

router.post("/exercicios", async (req, res) => {
    const idAula = Number(req.body?.id_aula);
    const enunciado = String(req.body?.enunciado || "").trim();
    const nivelDificuldade = String(req.body?.nivel_dificuldade || "").toLowerCase();
    const respostaCorreta = String(req.body?.resposta_correta || "").trim();

    if (!idAula || !enunciado || !nivelDificuldade) {
        return res.status(400).json({ message: "Informe aula, enunciado e nivel de dificuldade." });
    }

    if (!["facil", "medio", "dificil"].includes(nivelDificuldade)) {
        return res.status(400).json({ message: "Nivel de dificuldade invalido." });
    }

    try {
        const [lessonRows] = await pool.query(
            "SELECT id_aula FROM aulas WHERE id_aula = ? LIMIT 1",
            [idAula]
        );

        if (lessonRows.length === 0) {
            return res.status(404).json({ message: "Aula nao encontrada." });
        }

        const [result] = await pool.query(
            `INSERT INTO exercicios (id_aula, enunciado, nivel_dificuldade, resposta_correta)
             VALUES (?, ?, ?, ?)`,
            [idAula, enunciado, nivelDificuldade, respostaCorreta || null]
        );

        return res.status(201).json({
            message: "Exercicio criado com sucesso.",
            exercicio: {
                id_exercicio: Number(result.insertId),
                id_aula: idAula
            }
        });
    } catch (error) {
        console.error("Erro ao criar exercicio no editor:", error);
        return res.status(500).json({ message: "Erro interno ao criar exercicio." });
    }
});

module.exports = router;
