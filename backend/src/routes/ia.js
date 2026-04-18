const express = require("express");
const authMiddleware = require("../middleware/auth");
const pool = require("../config/database");

const router = express.Router();
let cachedOpenAIClass = null;
let cachedOpenAILoadError = null;

function getOpenAIClass() {
    if (cachedOpenAIClass || cachedOpenAILoadError) {
        return cachedOpenAIClass;
    }

    try {
        const openaiModule = require("openai");
        cachedOpenAIClass = openaiModule?.default || openaiModule;
        return cachedOpenAIClass;
    } catch (error) {
        cachedOpenAILoadError = error;
        return null;
    }
}

function getOpenAIClient() {
    if (!process.env.OPENAI_API_KEY) {
        return {
            client: null,
            reason: "A IA ainda nao foi configurada no backend. Adicione OPENAI_API_KEY no arquivo .env da pasta backend."
        };
    }

    const OpenAIClass = getOpenAIClass();
    if (!OpenAIClass) {
        return {
            client: null,
            reason: "Nao foi possivel carregar o SDK da OpenAI neste ambiente. Verifique a versao do Node e execute npm ci no backend."
        };
    }

    return {
        client: new OpenAIClass({
            apiKey: process.env.OPENAI_API_KEY
        }),
        reason: null
    };
}

function normalizeMode(mode = "") {
    const supportedModes = new Set(["chat", "hint", "strategy", "explain", "modelAnswer"]);
    return supportedModes.has(mode) ? mode : "chat";
}

function cleanText(value = "") {
    return String(value || "").trim();
}

function buildSystemPrompt(user, mode) {
    const baseRules = [
        "você e o assistente educacional do DuoPratic.",
        "Responda sempre em português do Brasil.",
        "Use tom claro, didatico, acolhedor e direto.",
        "não invente dados da plataforma, numeros de desempenho, alunos, turmas ou estatisticas que não estejam no contexto enviado.",
        "Se faltar contexto real da plataforma, diga isso de forma transparente e continue ajudando apenas com orientacao geral.",
        "Evite jargoes desnecessarios e respostas longas demais."
    ];

    const modeRules = {
        chat: [
            "No modo chat, responda a pergunta do usuario com orientacao pratica e objetiva.",
            "Quando fizer sentido, organize em passos curtos."
        ],
        hint: [
            "No modo hint, entregue apenas uma dica curta e acionavel.",
            "não entregue a resposta completa."
        ],
        strategy: [
            "No modo strategy, entregue um plano de resolucao em etapas curtas.",
            "Priorize clareza e ordem de pensamento."
        ],
        explain: [
            "No modo explain, explique o conceito com mais didatica, como um professor explicando passo a passo."
        ],
        modelAnswer: [
            "No modo modelAnswer, entregue uma resposta-modelo orientada e bem estruturada.",
            "Mostre o raciocinio sem ser prolixo."
        ]
    };

    return [
        ...baseRules,
        `Perfil do usuario: ${user?.perfil || "usuario da plataforma"}.`,
        ...(modeRules[mode] || modeRules.chat)
    ].join(" ");
}

function buildUserPrompt({ mensagem, modo, contexto = {}, user }) {
    const sections = [
        `Modo solicitado: ${modo}.`,
        `Perfil: ${user?.perfil || "usuario"}.`,
        `Nome do usuario: ${user?.nome || "usuario"}.`
    ];

    if (contexto.pagina) {
        sections.push(`Pagina atual: ${cleanText(contexto.pagina)}.`);
    }

    if (contexto.disciplina) {
        sections.push(`Disciplina: ${cleanText(contexto.disciplina)}.`);
    }

    if (contexto.aula) {
        sections.push(`Aula: ${cleanText(contexto.aula)}.`);
    }

    if (contexto.dificuldade) {
        sections.push(`Dificuldade: ${cleanText(contexto.dificuldade)}.`);
    }

    if (contexto.enunciado) {
        sections.push(`Enunciado da questao: ${cleanText(contexto.enunciado)}.`);
    }

    if (contexto.respostaAluno) {
        sections.push(`Resposta enviada pelo aluno: ${cleanText(contexto.respostaAluno)}.`);
    }

    if (contexto.feedbackTentativa) {
        sections.push(`Feedback da tentativa anterior: ${cleanText(contexto.feedbackTentativa)}.`);
    }

    if (Array.isArray(contexto.disciplinasVisiveis) && contexto.disciplinasVisiveis.length > 0) {
        sections.push(`Disciplinas visiveis na tela: ${contexto.disciplinasVisiveis.map((item) => cleanText(item)).filter(Boolean).join(", ")}.`);
    }

    if (contexto.resumoTela) {
        sections.push(`Resumo visivel na tela: ${cleanText(contexto.resumoTela)}.`);
    }

    if (contexto.desafioAtual) {
        sections.push(`Desafio em destaque: ${cleanText(contexto.desafioAtual)}.`);
    }

    if (mensagem) {
        sections.push(`Pergunta do usuario: ${cleanText(mensagem)}`);
    } else if (modo === "hint") {
        sections.push("Pedido: forneca uma dica curta para a questao atual.");
    } else if (modo === "strategy") {
        sections.push("Pedido: monte uma estrategia em etapas para resolver a questao atual.");
    } else if (modo === "explain") {
        sections.push("Pedido: explique o conceito central da questao atual de forma guiada.");
    } else if (modo === "modelAnswer") {
        sections.push("Pedido: escreva uma resposta-modelo orientada para a questao atual.");
    }

    return sections.join("\n");
}

router.post("/perguntar", authMiddleware, async (req, res) => {
    const { client, reason } = getOpenAIClient();

    if (!client) {
        if (cachedOpenAILoadError) {
            console.error("Erro ao carregar SDK da OpenAI:", cachedOpenAILoadError);
        }

        return res.status(503).json({ message: reason });
    }

    const { mensagem = "", modo = "chat", contexto = {} } = req.body || {};
    const normalizedMode = normalizeMode(modo);
    const cleanedMessage = cleanText(mensagem);

    if (normalizedMode === "chat" && !cleanedMessage) {
        return res.status(400).json({ message: "Digite uma pergunta para conversar com a IA." });
    }

    try {
        const response = await client.responses.create({
            model: process.env.OPENAI_MODEL || "gpt-5",
            instructions: buildSystemPrompt(req.user, normalizedMode),
            input: buildUserPrompt({
                mensagem: cleanedMessage,
                modo: normalizedMode,
                contexto,
                user: req.user
            }),
            max_output_tokens: normalizedMode === "chat" ? 500 : 320
        });

        const resposta = cleanText(response.output_text);

        if (!resposta) {
            return res.status(502).json({
                message: "A IA não retornou um texto valido agora. Tente novamente em instantes."
            });
        }

        await pool.query(
            `INSERT INTO interacoes_ia (id_usuario, contexto, pergunta, resposta)
             VALUES (?, ?, ?, ?)`,
            [req.user.id, contexto?.pagina || normalizedMode, cleanedMessage || `Assistente ${normalizedMode}`, resposta]
        );

        return res.json({ resposta });
    } catch (error) {
        console.error("Erro ao consultar a OpenAI:", error);
        return res.status(500).json({
            message: "não foi possivel consultar a IA agora. Verifique a chave, o modelo configurado e tente novamente."
        });
    }
});

module.exports = router;
