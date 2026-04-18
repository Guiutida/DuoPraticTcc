function editorMiddleware(req, res, next) {
    const role = req.user?.perfil;

    if (role !== "administrador" && role !== "professor") {
        return res.status(403).json({ message: "Acesso restrito a professor e administrador." });
    }

    return next();
}

module.exports = editorMiddleware;

