function adminMiddleware(req, res, next) {
    if (!req.user || req.user.perfil !== "administrador") {
        return res.status(403).json({ message: "Acesso restrito ao administrador." });
    }

    return next();
}

module.exports = adminMiddleware;
