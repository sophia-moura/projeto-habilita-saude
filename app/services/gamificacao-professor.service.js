async function registrarXpProfessor(
    executor,
    idProfessor,
    quantidade,
    motivo,
    chaveEvento
) {
    const [resultado] = await executor.execute(`
        INSERT IGNORE INTO historico_xp_professor (
            id_professor,
            quantidade,
            motivo,
            chave_evento
        )
        VALUES (?, ?, ?, ?)
    `, [
        idProfessor,
        quantidade,
        motivo,
        chaveEvento
    ]);

    if (resultado.affectedRows > 0) {
        await executor.execute(`
            INSERT INTO gamificacao_professor (
                id_professor,
                xp
            )
            VALUES (?, ?)
            ON DUPLICATE KEY UPDATE
                xp = xp + VALUES(xp)
        `, [
            idProfessor,
            quantidade
        ]);

        return true;
    }

    return false;
}

module.exports = {
    registrarXpProfessor
};