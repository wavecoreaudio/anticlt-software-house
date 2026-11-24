// Entrega as fotos enviadas pelos prestadores, que ficam guardadas no banco.
// GET /api/fotos/:id  ->  a imagem em si (PNG, JPG ou WEBP)

const express = require('express');
const { get } = require('../db');
const { rota } = require('./util');

const router = express.Router();

router.get('/:id', rota(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(404).end();
  const foto = await get('SELECT dados FROM fotos WHERE id = ?', [Number(req.params.id)]);
  const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(foto?.dados || '');
  if (!match) return res.status(404).end();

  res.setHeader('Content-Type', match[1]);
  // A foto nunca muda (apagar gera outro id), então o navegador pode guardar por 1 dia
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.end(Buffer.from(match[2], 'base64'));
}));

module.exports = router;
