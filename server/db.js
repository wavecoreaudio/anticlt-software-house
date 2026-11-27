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

const ACENTOS_PG_DE   = 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ';
const ACENTOS_PG_PARA = 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn';
// No SQLite, cada replace() aninhado consome pilha do parser; os 24 acentos do português ficam bem dentro do limite
const ACENTOS_PT_DE   = 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ';
const ACENTOS_PT_PARA = 'aaaaeeioooucaaaaeeiooouc';

// =====================================================================
// Tradução SQLite -> PostgreSQL
// =====================================================================
const AGORA_PG = `to_char(now() at time zone '${FUSO}', 'YYYY-MM-DD HH24:MI:SS')`;

function traduzirParaPostgres(sql) {
  const s = sql
    // datetime('now', 'localtime', ?)  ->  agora + intervalo (ex.: '-7 days')
    .replace(/datetime\(\s*'now'\s*,\s*'localtime'\s*,\s*\?\s*\)/gi,
      `to_char((now() at time zone '${FUSO}') + (?)::interval, 'YYYY-MM-DD HH24:MI:SS')`)
    // date('now', 'localtime', ?)  ->  data de hoje + intervalo
    .replace(/date\(\s*'now'\s*,\s*'localtime'\s*,\s*\?\s*\)/gi,
      `to_char((now() at time zone '${FUSO}') + (?)::interval, 'YYYY-MM-DD')`)
    // datetime('now', 'localtime')  ->  agora
    .replace(/datetime\(\s*'now'\s*,\s*'localtime'\s*\)/gi, AGORA_PG)
    // No SQLite o LIKE já ignora maiúsculas; no Postgres isso é o ILIKE
    .replace(/\sLIKE\s/gi, ' ILIKE ');

  // Marcadores: ? -> $1, $2, $3... (ignora ? dentro de strings entre aspas simples)
  let n = 0;
  let dentroTexto = false;
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'") {
      out += ch;
      if (dentroTexto && s[i + 1] === "'") out += s[++i];
      else dentroTexto = !dentroTexto;
    } else if (ch === '?' && !dentroTexto) {
      out += `$${++n}`;
    } else {
      out += ch;
    }
  }
  return out;
}

// Expressão SQL para busca sem acentos e sem diferenciar maiúsculas/minúsculas.
// Concatena as colunas uma única vez e funciona nos dois bancos sem extensão externa.
function sqlSemAcento(expr) {
  if (USA_POSTGRES) {
    return `translate(lower(COALESCE(${expr}, '')), '${ACENTOS_PG_DE}', '${ACENTOS_PG_PARA}')`;
  }
  let s = `lower(COALESCE(${expr}, ''))`;
  for (let i = 0; i < ACENTOS_PT_DE.length; i++) {
    s = `replace(${s}, '${ACENTOS_PT_DE[i]}', '${ACENTOS_PT_PARA[i]}')`;
  }
  return s;
}

function sqlBuscaSemAcento(colunas) {
  const unidas = colunas.map((c) => `COALESCE(${c}, '')`).join(" || ' ' || ");
  return `${sqlSemAcento(unidas)} LIKE ?`;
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
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECT_TIMEOUT) || 6000,
    idleTimeoutMillis: 10000,
  });
  pool.on?.('error', (err) => console.error('Erro no pool do Postgres:', err.message));

  function adaptar(executor) {
    return {
      async run(sql, params = []) {
        let texto = traduzirParaPostgres(sql);
        // No Postgres o id do registro novo vem pelo RETURNING
        if (/^\s*insert/i.test(texto) && !/returning/i.test(texto)) texto += ' RETURNING *';
        const r = await executor.query(texto, params);
        return { id: r.rows?.[0]?.id, alteracoes: r.rowCount };
      },
      async get(sql, params = []) {
        const r = await executor.query(traduzirParaPostgres(sql), params);
        return r.rows[0];
      },
      async all(sql, params = []) {
        const r = await executor.query(traduzirParaPostgres(sql), params);
        return r.rows;
      },
    };
  }

  const base = adaptar(pool);

  async function exec(sql) {
    await pool.query(sql);
  }
  async function iniciarBanco() {
    await exec(fs.readFileSync(path.join(__dirname, 'schema.pg.sql'), 'utf8'));
  }
  async function transacao(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const resultado = await fn(adaptar(client));
      await client.query('COMMIT');
      return resultado;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
  async function fechar() {
    await pool.end();
  }
  return { ...base, exec, iniciarBanco, transacao, fechar };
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

  // Fila simples para serializar transações na mesma conexão SQLite
  let filaTx = Promise.resolve();
  function transacao(fn) {
    const tarefa = filaTx.then(async () => {
      await exec('BEGIN IMMEDIATE');
      try {
        const resultado = await fn({ run, get, all });
        await exec('COMMIT');
        return resultado;
      } catch (err) {
        await exec('ROLLBACK').catch(() => {});
        throw err;
      }
    });
    filaTx = tarefa.catch(() => {});
    return tarefa;
  }

  // Colunas adicionadas depois da primeira versão.
  // Bancos antigos recebem a coluna sem precisar apagar os dados.
  const MIGRACOES = [
    ['usuarios', 'aceitou_termos_em', 'TEXT'],
    ['fotos', 'dados', 'TEXT'],
    ['prestadores', 'disponivel', 'INTEGER NOT NULL DEFAULT 1'],
    ['vagas', 'valor_estimado', 'TEXT'],
    ['interesses', 'status', "TEXT NOT NULL DEFAULT 'pendente'"],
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
  return { run, get, all, exec, iniciarBanco, transacao, fechar, ARQUIVO_DB };
}

const banco = USA_POSTGRES ? criarPostgres() : criarSqlite();

module.exports = { ...banco, USA_POSTGRES, FUSO, traduzirParaPostgres, sqlSemAcento, sqlBuscaSemAcento };
