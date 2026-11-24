// Ponto de entrada na Vercel: a API inteira roda como uma função serverless.
// As páginas (pasta public) são servidas direto pela CDN da Vercel; só o que
// começa com /api chega aqui (ver vercel.json).
// O banco é o Postgres do Supabase, definido na variável DATABASE_URL.

const { criarApp } = require('../server/app');

module.exports = criarApp({ log: false });
