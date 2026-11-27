// CRUD de categorias e campos específicos (leitura pública, escrita só do admin)

const express = require('express');
const { all, get, run } = require('../db');
const { exigirLogin, exigirTipo } = require('../auth');
const { rota, texto, idValido, lerJSON } = require('./util');
const { registrar } = require('../auditoria');
const { ICONES } = require('../../public/js/icones');

const router = express.Router();

const ICONES_CATEGORIA = ['raio', 'gota', 'rolo', 'tijolo', 'folha', 'brilho', 'chave', 'floco', 'ferramenta', 'maleta', 'empresa', 'escudo', 'imagem'];
const iconeValido = (nome) => (nome && ICONES[nome] ? nome : 'ferramenta');

function slugify(nome, sep = '-') {
  return String(nome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`(^${sep}|${sep}$)`, 'g'), '');
}

// GET /api/categorias -> lista com a quantidade de prestadores e vagas abertas
router.get('/', rota(async (req, res) => {
  const categorias = await all(`
    SELECT c.*,
           (SELECT COUNT(*) FROM prestadores p JOIN usuarios u ON u.id = p.usuario_id
             WHERE p.categoria_id = c.id AND u.ativo = 1) AS total_prestadores,
           (SELECT COUNT(*) FROM vagas v WHERE v.categoria_id = c.id AND v.status = 'aberta') AS vagas_abertas
      FROM categorias c
     ORDER BY c.nome`);
  res.json(categorias);
}));

// GET /api/categorias/:id/campos -> perguntas específicas do cadastro
router.get('/:id/campos', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  if (!catId) return res.status(404).json({ erro: 'Categoria não encontrada.' });
  const campos = await all(
    'SELECT id, chave, rotulo, tipo, opcoes, obrigatorio, ordem FROM campos_categoria WHERE categoria_id = ? ORDER BY ordem, id',
    [catId]
  );
  res.json(campos.map((c) => ({ ...c, opcoes: lerJSON(c.opcoes, []), obrigatorio: !!c.obrigatorio })));
}));

// A partir daqui, só admin
router.use(exigirLogin, exigirTipo('admin'));

// POST /api/categorias
router.post('/', rota(async (req, res) => {
  const nome = texto(req.body.nome, 60);
  if (!nome) return res.status(400).json({ erro: 'Informe o nome da categoria.' });
  const slug = slugify(nome);
  if (!slug) return res.status(400).json({ erro: 'Nome de categoria inválido.' });
  if (await get('SELECT id FROM categorias WHERE slug = ?', [slug])) {
    return res.status(409).json({ erro: 'Essa categoria já existe.' });
  }
  const icone = iconeValido(texto(req.body.icone, 30));
  const r = await run('INSERT INTO categorias (slug, nome, descricao, icone) VALUES (?, ?, ?, ?)',
    [slug, nome, texto(req.body.descricao, 200), icone]);
  await registrar(req, 'admin_criou_categoria', nome);
  res.status(201).json(await get('SELECT * FROM categorias WHERE id = ?', [r.id]));
}));

// PUT /api/categorias/:id
router.put('/:id', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  if (!catId) return res.status(404).json({ erro: 'Categoria não encontrada.' });
  const atual = await get('SELECT * FROM categorias WHERE id = ?', [catId]);
  if (!atual) return res.status(404).json({ erro: 'Categoria não encontrada.' });
  const nome = texto(req.body.nome, 60) || atual.nome;
  const descricao = req.body.descricao !== undefined ? texto(req.body.descricao, 200) : atual.descricao;
  const icone = req.body.icone !== undefined ? iconeValido(texto(req.body.icone, 30)) : atual.icone;
  await run('UPDATE categorias SET nome = ?, descricao = ?, icone = ? WHERE id = ?', [nome, descricao, icone, atual.id]);
  await registrar(req, 'admin_editou_categoria', nome);
  res.json(await get('SELECT * FROM categorias WHERE id = ?', [atual.id]));
}));

// DELETE /api/categorias/:id (bloqueia se ainda tiver prestador ou vaga)
router.delete('/:id', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  if (!catId) return res.status(404).json({ erro: 'Categoria não encontrada.' });
  const alvo = await get('SELECT nome FROM categorias WHERE id = ?', [catId]);
  if (!alvo) return res.status(404).json({ erro: 'Categoria não encontrada.' });
  const uso = await get(`
    SELECT (SELECT COUNT(*) FROM prestadores WHERE categoria_id = ?) +
           (SELECT COUNT(*) FROM vagas WHERE categoria_id = ?) AS total`, [catId, catId]);
  if (uso.total > 0) {
    return res.status(409).json({ erro: 'Não dá para excluir: há prestadores ou vagas nessa categoria.' });
  }
  await run('DELETE FROM categorias WHERE id = ?', [catId]);
  await registrar(req, 'admin_excluiu_categoria', alvo.nome);
  res.json({ ok: true });
}));

// ---------------- Campos específicos da categoria (admin) ----------------
function lerCampoBody(body) {
  const rotulo = texto(body.rotulo, 120);
  const tipo = ['texto', 'select', 'multipla'].includes(body.tipo) ? body.tipo : null;
  let opcoes = [];
  if (tipo === 'select' || tipo === 'multipla') {
    const bruto = Array.isArray(body.opcoes)
      ? body.opcoes
      : String(body.opcoes || '').split(/[\n,;]+/);
    opcoes = [...new Set(bruto.map((o) => texto(o, 80)).filter(Boolean))].slice(0, 20);
  }
  return {
    rotulo,
    tipo,
    opcoes,
    obrigatorio: body.obrigatorio ? 1 : 0,
    ordem: Math.max(0, Math.min(99, Number(body.ordem) || 0)),
  };
}

// POST /api/categorias/:id/campos
router.post('/:id/campos', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  const cat = catId ? await get('SELECT id, nome FROM categorias WHERE id = ?', [catId]) : null;
  if (!cat) return res.status(404).json({ erro: 'Categoria não encontrada.' });

  const c = lerCampoBody(req.body);
  if (!c.rotulo) return res.status(400).json({ erro: 'Informe a pergunta (rótulo) do campo.' });
  if (!c.tipo) return res.status(400).json({ erro: 'Tipo inválido (use texto, select ou multipla).' });
  if ((c.tipo === 'select' || c.tipo === 'multipla') && c.opcoes.length === 0) {
    return res.status(400).json({ erro: 'Informe ao menos uma opção para este campo.' });
  }

  let chave = slugify(texto(req.body.chave, 50) || c.rotulo, '_').slice(0, 40) || 'campo';
  const existentes = await all('SELECT chave FROM campos_categoria WHERE categoria_id = ?', [cat.id]);
  if (existentes.some((e) => e.chave === chave)) chave = `${chave}_${existentes.length + 1}`;

  const ordem = req.body.ordem !== undefined ? c.ordem : existentes.length;
  const r = await run(
    'INSERT INTO campos_categoria (categoria_id, chave, rotulo, tipo, opcoes, obrigatorio, ordem) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [cat.id, chave, c.rotulo, c.tipo, c.opcoes.length ? JSON.stringify(c.opcoes) : null, c.obrigatorio, ordem]
  );
  await registrar(req, 'admin_criou_campo', `${cat.nome}: ${c.rotulo}`);
  const salvo = await get('SELECT id, chave, rotulo, tipo, opcoes, obrigatorio, ordem FROM campos_categoria WHERE id = ?', [r.id]);
  res.status(201).json({ ...salvo, opcoes: lerJSON(salvo.opcoes, []), obrigatorio: !!salvo.obrigatorio });
}));

// PUT /api/categorias/:id/campos/:campoId
router.put('/:id/campos/:campoId', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  const campoId = idValido(req.params.campoId);
  if (!catId || !campoId) return res.status(404).json({ erro: 'Campo não encontrado.' });
  const atual = await get('SELECT * FROM campos_categoria WHERE id = ? AND categoria_id = ?', [campoId, catId]);
  if (!atual) return res.status(404).json({ erro: 'Campo não encontrado.' });

  const c = lerCampoBody({ ...atual, opcoes: req.body.opcoes ?? lerJSON(atual.opcoes, []), ...req.body });
  if (!c.rotulo) return res.status(400).json({ erro: 'Informe a pergunta (rótulo) do campo.' });
  if (!c.tipo) return res.status(400).json({ erro: 'Tipo inválido.' });
  if ((c.tipo === 'select' || c.tipo === 'multipla') && c.opcoes.length === 0) {
    return res.status(400).json({ erro: 'Informe ao menos uma opção para este campo.' });
  }

  await run(
    'UPDATE campos_categoria SET rotulo = ?, tipo = ?, opcoes = ?, obrigatorio = ?, ordem = ? WHERE id = ?',
    [c.rotulo, c.tipo, c.opcoes.length ? JSON.stringify(c.opcoes) : null, c.obrigatorio, c.ordem, atual.id]
  );
  await registrar(req, 'admin_editou_campo', c.rotulo);
  const salvo = await get('SELECT id, chave, rotulo, tipo, opcoes, obrigatorio, ordem FROM campos_categoria WHERE id = ?', [atual.id]);
  res.json({ ...salvo, opcoes: lerJSON(salvo.opcoes, []), obrigatorio: !!salvo.obrigatorio });
}));

// DELETE /api/categorias/:id/campos/:campoId
router.delete('/:id/campos/:campoId', rota(async (req, res) => {
  const catId = idValido(req.params.id);
  const campoId = idValido(req.params.campoId);
  if (!catId || !campoId) return res.status(404).json({ erro: 'Campo não encontrado.' });
  const atual = await get('SELECT id, rotulo FROM campos_categoria WHERE id = ? AND categoria_id = ?', [campoId, catId]);
  if (!atual) return res.status(404).json({ erro: 'Campo não encontrado.' });
  await run('DELETE FROM campos_categoria WHERE id = ?', [atual.id]);
  await registrar(req, 'admin_excluiu_campo', atual.rotulo);
  res.json({ ok: true });
}));

router.ICONES_CATEGORIA = ICONES_CATEGORIA;
module.exports = router;
