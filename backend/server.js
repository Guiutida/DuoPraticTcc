require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const authRoutes = require("./src/routes/auth");
const adminRoutes = require("./src/routes/admin");
const dashboardRoutes = require("./src/routes/dashboard");
const disciplinasRoutes = require("./src/routes/disciplinas");
const exerciciosRoutes = require("./src/routes/exercicios");
const estudoRoutes = require("./src/routes/estudo");
const turmasRoutes = require("./src/routes/turmas");
const iaRoutes = require("./src/routes/ia");
const atividadesRoutes = require("./src/routes/atividades");
const notificacoesRoutes = require("./src/routes/notificacoes");
const editorRoutes = require("./src/routes/editor");
const { ensureOptionalTables } = require("./src/utils/bootstrap");

const app = express();
const port = process.env.PORT || 3000;
const frontendRoot = path.resolve(__dirname, "..");

app.use(cors());
app.use(express.json());
app.use(
    express.static(frontendRoot, {
        setHeaders: (res, filePath) => {
            if (filePath.endsWith(".html")) {
                res.setHeader("Content-Type", "text/html; charset=UTF-8");
            } else if (filePath.endsWith(".css")) {
                res.setHeader("Content-Type", "text/css; charset=UTF-8");
            } else if (filePath.endsWith(".js")) {
                res.setHeader("Content-Type", "application/javascript; charset=UTF-8");
            }
        }
    })
);

app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", message: "API DuoPratic em execucao." });
});

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/disciplinas", disciplinasRoutes);
app.use("/api/exercicios", exerciciosRoutes);
app.use("/api/estudo", estudoRoutes);
app.use("/api/turmas", turmasRoutes);
app.use("/api/ia", iaRoutes);
app.use("/api/atividades", atividadesRoutes);
app.use("/api/notificacoes", notificacoesRoutes);
app.use("/api/editor", editorRoutes);

app.get("/", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=UTF-8");
    res.sendFile(path.join(frontendRoot, "index.html"));
});

ensureOptionalTables()
    .then(() => {
        app.listen(port, () => {
            console.log(`Servidor DuoPratic em execucao na porta ${port}`);
        });
    })
    .catch((error) => {
        console.error("Erro ao preparar a estrutura inicial do banco:", error);
        process.exit(1);
    });


