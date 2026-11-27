// Vagas de diária: listagem pública com filtros, CRUD do contratante, interesse e seleção

const express = require('express');
const { all, get, run, sqlBuscaSemAcento } = require('../db');
const { exigirLogin, exigirTipo } = require('../auth');
const { rota, texto, idValido, normalizarBusca } = require('./util');
const { registrar } = require('../auditoria');

const router = express.Router();

const SELECT_VAGA = `
  SELECT v.*, c.nome AS categoria_nome, c.slug AS categoria_slug, c.icone AS categoria_icone,
         u.nome AS contratante,
         (SELECT COUNT(*) FROM interesses i WHERE i.vaga_id = v.id) AS total_interessados,
         (SELECT COUNT(*) FROM interesses i WHERE i.vaga_id = v.id AND i.status = 'selecionado') AS selecionados
    FROM vagas v
    JOIN categorias c ON c.id = v.categoria_id
    JOIN usuarios u   ON u.id = v.contratante_id`;

const ORDENS_VAGA = {
  data: 'v.data_servico ASC NULLS LAST, v.criado_em DESC',
  recentes: 'v.criado_em DESC, v.id DESC',
  interessados: 'total_interessados DESC, v.criado_em DESC',
};

function lerVaga(body) {
  return {
    categoria_id: idValido(body.categoria_id),
    titulo: texto(body.titulo, 100),
    descricao: texto(body.descricao, 1000),
    bairro: texto(body.bairro, 80),
    data_servico: /^\d{4}-\d{2}-\d{2}$/.test(body.data_servico || '') ? body.data_servico : null,
    horario: texto(body.horario, 40),
    valor_estimado: texto(body.valor_estimado, 60),
  };
}

// GET /api/vagas?categoria=slug&status=aberta&busca=&bairro=&ordem=&pagina=&limite=
// Sem "pagina" nem "paginado=1": devolve array (compatibilidade); com paginação: { itens, total, pagina, limite, paginas }
router.get('/', rota(async (req, res) => {
  const filtros = ['u.ativo = 1'];
  const params = [];
  filtros.push('v.status = ?');
  params.push(req.query.status === 'encerrada' ? 'encerrada' : 'aberta');
  if (req.query.categoria && req.query.categoria !== 'todos') {
    filtros.push('c.slug = ?');
    params.push(String(req.query.categoria).slice(0, 60));
  }
  if (req.query.bairro) {
    filtros.push('v.bairro = ?');
    params.push(String(req.query.bairro).slice(0, 80));
  }
  const buscaNorm = normalizarBusca(req.query.busca, 60);
  if (buscaNorm) {
    filtros.push(sqlBuscaSemAcento(['v.titulo', 'v.descricao', 'v.bairro', 'u.nome', 'c.nome']));
    params.push(`%${buscaNorm}%`);
  }

  const ordem = ORDENS_VAGA[req.query.ordem] || ORDENS_VAGA.data;
  const onde = filtros.join(' AND ');

  if (req.query.pagina || req.query.paginado === '1') {
    const limite = Math.max(1, Math.min(30, Number(req.query.limite) || 10));
    const pagina = Math.max(1, Number(req.query.pagina) || 1);
    const { total } = await get(
      `SELECT COUNT(*) AS total FROM vagas v
         JOIN categorias c ON c.id = v.categoria_id JOIN usuarios u ON u.id = v.contratante_id
        WHERE ${onde}`, params);
    const itens = await all(`${SELECT_VAGA} WHERE ${onde} ORDER BY ${ordem} LIMIT ? OFFSET ?`,
      [...params, limite, (pagina - 1) * limite]);
    return res.json({ itens, total, pagina, limite, paginas: Math.max(1, Math.ceil(total / limite)) });
  }

  const limiteSolto = req.query.limite ? Math.max(1, Math.min(50, Number(req.query.limite) || 10)) : null;
  const sqlLimite = limiteSolto ? ' LIMIT ?' : '';
  const lista = await all(`${SELECT_VAGA} WHERE ${onde} ORDER BY ${ordem}${sqlLimite}`,
    limiteSolto ? [...params, limiteSolto] : params);
  res.json(lista);
}));

// GET /api/vagas/bairros -> bairros com vagas abertas
router.get('/bairros', rota(async (req, res) => {
  res.json(await all(`
    SELECT v.bairro, COUNT(*) AS total FROM vagas v JOIN usuarios u ON u.id = v.contratante_id
     WHERE u.ativo = 1 AND v.status = 'aberta' AND v.bairro IS NOT NULL AND v.bairro <> ''
     GROUP BY v.bairro ORDER BY v.bairro`));
}));

// GET /api/vagas/minhas -> vagas do contratante logado
router.get('/minhas', exigirLogin, exigirTipo('contratante'), rota(async (req, res) => {
  res.json(await all(`${SELECT_VAGA} WHERE v.contratante_id = ? ORDER BY v.criado_em DESC`, [req.usuario.id]));
}));

// POST /api/vagas -> publicar
router.post('/', exigirLogin, exigirTipo('contratante'), rota(async (req, res) => {
  const vaga = lerVaga(req.body);
  if (!vaga.titulo) return res.status(400).json({ erro: 'Informe o título da vaga.' });
  if (!vaga.categoria_id || !(await get('SELECT id FROM categorias WHERE id = ?', [vaga.categoria_id]))) {
    return res.status(400).json({ erro: 'Escolha a categoria do serviço.' });
  }
  const r = await run(
    `INSERT INTO vagas (contratante_id, categoria_id, titulo, descricao, bairro, data_servico, horario, valor_estimado)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [req.usuario.id, vaga.categoria_id, vaga.titulo, vaga.descricao, vaga.bairro, vaga.data_servico, vaga.horario, vaga.valor_estimado]
  );
  await registrar(req, 'publicou_vaga', vaga.titulo);
  res.status(201).json(await get(`${SELECT_VAGA} WHERE v.id = ?`, [r.id]));
}));

// Confere se a vaga pertence ao contratante logado (admin pode tudo)
async function vagaDoUsuario(req, res) {
  const vagaId = idValido(req.params.id);
  const vaga = vagaId ? await get('SELECT * FROM vagas WHERE id = ?', [vagaId]) : null;
  if (!vaga) { res.status(404).json({ erro: 'Vaga não encontrada.' }); return null; }
  if (vaga.contratante_id !== req.usuario.id && req.usuario.tipo !== 'admin') {
    res.status(403).json({ erro: 'Essa vaga não é sua.' });
    return null;
  }
  return vaga;
}

// PUT /api/vagas/:id -> editar ou encerrar/reabrir
router.put('/:id', exigirLogin, exigirTipo('contratante', 'admin'), rota(async (req, res) => {
  const atual = await vagaDoUsuario(req, res);
  if (!atual) return;
  const nova = lerVaga({ ...atual, ...req.body });
  if (!nova.categoria_id || !(await get('SELECT id FROM categorias WHERE id = ?', [nova.categoria_id]))) {
    return res.status(400).json({ erro: 'Categoria inválida.' });
  }
  const status = ['aberta', 'encerrada'].includes(req.body.status) ? req.body.status : atual.status;
  await run(
    `UPDATE vagas SET categoria_id = ?, titulo = ?, descricao = ?, bairro = ?, data_servico = ?,
            horario = ?, valor_estimado = ?, status = ? WHERE id = ?`,
    [nova.categoria_id, nova.titulo || atual.titulo, nova.descricao, nova.bairro,
     nova.data_servico, nova.horario, nova.valor_estimado, status, atual.id]
  );
  if (req.usuario.tipo === 'admin') {
    await registrar(req, 'admin_editou_vaga', `${nova.titulo || atual.titulo} (${status})`);
  }
  res.json(await get(`${SELECT_VAGA} WHERE v.id = ?`, [atual.id]));
}));

// DELETE /api/vagas/:id
router.delete('/:id', exigirLogin, exigirTipo('contratante', 'admin'), rota(async (req, res) => {
  const atual = await vagaDoUsuario(req, res);
  if (!atual) return;
  await run('DELETE FROM vagas WHERE id = ?', [atual.id]);
  await registrar(req, req.usuario.tipo === 'admin' ? 'admin_excluiu_vaga' : 'excluiu_vaga', atual.titulo);
  res.json({ ok: true });
}));

// GET /api/vagas/:id/interessados -> só o dono da vaga (ou admin) vê
router.get('/:id/interessados', exigirLogin, exigirTipo('contratante', 'admin'), rota(async (req, res) => {
  const vaga = await vagaDoUsuario(req, res);
  if (!vaga) return;
  res.json(await all(
    `SELECT i.id, i.mensagem, i.status, i.criado_em,
            p.id AS prestador_id, p.titulo, p.whatsapp, p.instagram, p.bairro, p.anos_experiencia,
            u.nome,
            (SELECT ROUND(AVG(a.nota), 1) FROM avaliacoes a WHERE a.prestador_id = p.id) AS media_avaliacao,
            (SELECT COUNT(*) FROM avaliacoes a WHERE a.prestador_id = p.id)             AS total_avaliacoes
       FROM interesses i
       JOIN prestadores p ON p.id = i.prestador_id
       JOIN usuarios u    ON u.id = p.usuario_id
      WHERE i.vaga_id = ?
      ORDER BY CASE WHEN i.status = 'selecionado' THEN 0 ELSE 1 END, i.criado_em DESC`,
    [vaga.id]
  ));
}));

// PATCH /api/vagas/:id/interessados/:interesseId -> dono da vaga marca prestador como selecionado
router.patch('/:id/interessados/:interesseId', exigirLogin, exigirTipo('contratante', 'admin'), rota(async (req, res) => {
  const vaga = await vagaDoUsuario(req, res);
  if (!vaga) return;
  const interesseId = idValido(req.params.interesseId);
  if (!interesseId) return res.status(404).json({ erro: 'Interesse não encontrado.' });

  const status = req.body.status;
  if (!['pendente', 'selecionado'].includes(status)) {
    return res.status(400).json({ erro: 'Status inválido (use pendente ou selecionado).' });
  }

  const r = await run('UPDATE interesses SET status = ? WHERE id = ? AND vaga_id = ?', [status, interesseId, vaga.id]);
  if (!r.alteracoes) return res.status(404).json({ erro: 'Interesse não encontrado.' });
  if (status === 'selecionado') await registrar(req, 'selecionou_prestador', `Vaga "${vaga.titulo}" (interesse #${interesseId})`);
  res.json({ ok: true, status });
}));

// POST /api/vagas/:id/interesse -> prestador demonstra interesse
router.post('/:id/interesse', exigirLogin, exigirTipo('prestador'), rota(async (req, res) => {
  const vagaId = idValido(req.params.id);
  const vaga = vagaId ? await get('SELECT id, status FROM vagas WHERE id = ?', [vagaId]) : null;
  if (!vaga) return res.status(404).json({ erro: 'Vaga não encontrada.' });
  if (vaga.status !== 'aberta') return res.status(400).json({ erro: 'Essa vaga já foi encerrada.' });

  const prestador = await get('SELECT id FROM prestadores WHERE usuario_id = ?', [req.usuario.id]);
  if (!prestador) return res.status(400).json({ erro: 'Complete seu perfil de prestador primeiro.' });

  const ja = await get('SELECT id FROM interesses WHERE vaga_id = ? AND prestador_id = ?', [vaga.id, prestador.id]);
  if (ja) return res.status(409).json({ erro: 'Você já demonstrou interesse nessa vaga.' });

  await run('INSERT INTO interesses (vaga_id, prestador_id, mensagem) VALUES (?, ?, ?)',
    [vaga.id, prestador.id, texto(req.body.mensagem, 300)]);
  res.status(201).json({ ok: true });
}));

// DELETE /api/vagas/:id/interesse -> prestador desiste
router.delete('/:id/interesse', exigirLogin, exigirTipo('prestador'), rota(async (req, res) => {
  const vagaId = idValido(req.params.id);
  if (!vagaId) return res.status(404).json({ erro: 'Interesse não encontrado.' });
  const r = await run(
    `DELETE FROM interesses WHERE vaga_id = ?
        AND prestador_id = (SELECT id FROM prestadores WHERE usuario_id = ?)`,
    [vagaId, req.usuario.id]
  );
  if (!r.alteracoes) return res.status(404).json({ erro: 'Interesse não encontrado.' });
  res.json({ ok: true });
}));

module.exports = router;
