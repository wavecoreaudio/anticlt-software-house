// Camada de acesso ao banco.
//
// O sistema funciona com DOIS bancos, escolhidos automaticamente:
//   • SQLite3 (padrão)      -> arquivo local data/anticlt.db, para rodar no PC
//   • PostgreSQL (Supabase) -> quando existe a variável DATABASE_URL (site online na Vercel)
//
// As rotas escrevem SQL uma vez só, no "dialeto" do SQLite. Quando o banco é o
// Postgres, a função traduzirParaPostgres() ajusta as poucas diferenças
// (marcadores ?, funções de data, LIKE). Assim o mesmo código serve aos dois.

const fs = require('fs');
const path = require('path');

const USA_POSTGRES = !!process.env.DATABASE_URL;
const FUSO = 'America/Porto_Velho'; // horário de Rondônia (UTC-4)

// =====================================================================
// Tradução SQLite -> PostgreSQL
// =====================================================================
const AGORA_PG = `to_char(now() at time zone '${FUSO}', 'YYYY-MM-DD HH24:MI:SS')`;

function traduzirParaPostgres(sql) {
  let s = sql
    // datetime('now', 'localtime', ?)  ->  agora + intervalo (ex.: '-7 days')
    .replace(/datetime\('now', 'localtime', \?\)/g,
      `to_char((now() at time zone '${FUSO}') + (?)::interval, 'YYYY-MM-DD HH24:MI:SS')`)
    // date('now', 'localtime', ?)  ->  data de hoje + intervalo
    .replace(/date\('now', 'localtime', \?\)/g,
      `to_char((now() at time zone '${FUSO}') + (?)::interval, 'YYYY-MM-DD')`)
    // datetime('now', 'localtime')  ->  agora
    .replace(/datetime\('now', 'localtime'\)/g, AGORA_PG)
    // No SQLite o LIKE já ignora maiúsculas; no Postgres isso é o ILIKE
    .replace(/ LIKE /g, ' ILIKE ');

  // Marcadores: ? -> $1, $2, $3...
  let n = 0;
  s = s.replace(/\?/g, () => `$${++n}`);
  return s;
}

// =====================================================================
// Implementação PostgreSQL (Supabase)
// =====================================================================
function criarPostgres() {
  const pg = require('pg');
  // COUNT(*) e SUM vêm como texto no driver; aqui viram número de verdade
  pg.types.setTypeParser(20, (v) => parseInt(v, 10));   // bigint
  pg.types.setTypeParser(1700, (v) => parseFloat(v));   // numeric (ex.: ROUND(AVG(...)))

  const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    max: Number(process.env.DATABASE_POOL_MAX) || 3, // poucas conexões: cada função da Vercel abre as suas
  });
  pool.on?.('error', (err) => console.error('Erro no pool do Postgres:', err.message));

  async function run(sql, params = []) {
    let texto = traduzirParaPostgres(sql);
    // No Postgres o id do registro novo vem pelo RETURNING
    if (/^\s*insert/i.test(texto) && !/returning/i.test(texto)) texto += ' RETURNING *';
    const r = await pool.query(texto, params);
    return { id: r.rows?.[0]?.id, alteracoes: r.rowCount };
  }
  async function get(sql, params = []) {
    const r = await pool.query(traduzirParaPostgres(sql), params);
    return r.rows[0];
  }
  async function all(sql, params = []) {
    const r = await pool.query(traduzirParaPostgres(sql), params);
    return r.rows;
  }
  async function exec(sql) {
    await pool.query(sql);
  }
  async function iniciarBanco() {
    await exec(fs.readFileSync(path.join(__dirname, 'schema.pg.sql'), 'utf8'));
  }
  async function fechar() {
    await pool.end();
  }
  return { run, get, all, exec, iniciarBanco, fechar };
}

// =====================================================================
// Implementação SQLite3 (local)
// =====================================================================
function criarSqlite() {
  let sqlite3;
  try {
    sqlite3 = require('sqlite3');
  } catch {
    throw new Error('O pacote sqlite3 não está instalado. Rode "npm install" ou use o banco do Supabase com "npm run start:supabase".');
  }
  const ARQUIVO_DB = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'anticlt.db');
  fs.mkdirSync(path.dirname(ARQUIVO_DB), { recursive: true });
  const db = new sqlite3.Database(ARQUIVO_DB);

  // INSERT / UPDATE / DELETE -> devolve { id, alteracoes }
  function run(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function (err) {
        if (err) return reject(err);
        resolve({ id: this.lastID, alteracoes: this.changes });
      });
    });
  }
  // SELECT que devolve uma linha só (ou undefined)
  function get(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, linha) => (err ? reject(err) : resolve(linha)));
    });
  }
  // SELECT que devolve uma lista
  function all(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, linhas) => (err ? reject(err) : resolve(linhas)));
    });
  }
  // Executa vários comandos de uma vez (usado para criar as tabelas)
  function exec(sql) {
    return new Promise((resolve, reject) => {
      db.exec(sql, (err) => (err ? reject(err) : resolve()));
    });
  }

  // Colunas adicionadas depois da primeira versão.
  // Bancos antigos recebem a coluna sem precisar apagar os dados.
  const MIGRACOES = [
    ['usuarios', 'aceitou_termos_em', 'TEXT'],
    ['fotos', 'dados', 'TEXT'],
  ];

  // Cria as tabelas se ainda não existirem e aplica as migrações
  async function iniciarBanco() {
    await exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
    for (const [tabela, coluna, tipo] of MIGRACOES) {
      const colunas = await all(`PRAGMA table_info(${tabela})`);
      if (!colunas.some((c) => c.name === coluna)) {
        await exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${tipo}`);
        console.log(`Migração: coluna ${tabela}.${coluna} criada.`);
      }
    }
    await exec('PRAGMA foreign_keys = ON;');
  }
  function fechar() {
    return new Promise((resolve) => db.close(() => resolve()));
  }
  return { run, get, all, exec, iniciarBanco, fechar, ARQUIVO_DB };
}

const banco = USA_POSTGRES ? criarPostgres() : criarSqlite();

module.exports = { ...banco, USA_POSTGRES, FUSO, traduzirParaPostgres };
