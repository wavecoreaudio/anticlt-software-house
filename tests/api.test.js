// Testes automatizados da API e do tradutor SQL (node:test — sem biblioteca extra).
// Rodar:  npm test   ou   node --test tests/api.test.js
// Cada execução usa um banco temporário próprio; o banco local e o Supabase não são tocados.

const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');

// Banco temporário: precisa ser definido ANTES de carregar o db.js.
// Por padrão os testes usam um SQLite descartável. Para testar no Postgres,
// passe um banco SÓ DE TESTE em TEST_DATABASE_URL — ele é apagado a cada execução.
const pastaTemp = fs.mkdtempSync(path.join(os.tmpdir(), 'anticlt-teste-'));
process.env.DB_FILE = path.join(pastaTemp, 'teste.db');
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
else delete process.env.DATABASE_URL;

const { iniciarBanco, fechar, exec, USA_POSTGRES, traduzirParaPostgres } = require('../server/db');
const { semear } = require('../server/seed');
const { criarApp } = require('../server/app');

// PNG 1x1 transparente válido (em base64) para testar upload e entrega de fotos
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

let servidor;
let BASE;

// Faz uma requisição à API e devolve { status, corpo, headers }
async function chamar(metodo, caminho, { corpo, token } = {}) {
  const headers = {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ct = r.headers.get('content-type') || '';
  if (ct.startsWith('image/')) {
    return { status: r.status, corpo: Buffer.from(await r.arrayBuffer()), headers: r.headers };
  }
  const texto = await r.text();
  let dados;
  try { dados = JSON.parse(texto); } catch { dados = texto; }
  return { status: r.status, corpo: dados, headers: r.headers };
}

async function entrar(email, senha, area) {
  const r = await chamar('POST', '/api/auth/login', { corpo: { email, senha, area } });
  assert.equal(r.status, 200, `login de ${email} falhou: ${JSON.stringify(r.corpo)}`);
  return r.corpo.token;
}

before(async () => {
  if (USA_POSTGRES) {
    await exec(`DROP TABLE IF EXISTS auditoria, mensagens, conversas, favoritos, avaliacoes, acessos, interesses,
      vagas, fotos, prestadores, campos_categoria, categorias, sessoes, usuarios CASCADE;`);
  }
  await iniciarBanco();
  await semear();
  await new Promise((resolve) => {
    servidor = criarApp({ log: false }).listen(0, () => {
      BASE = `http://127.0.0.1:${servidor.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => servidor.close(resolve));
  await fechar();
  fs.rmSync(pastaTemp, { recursive: true, force: true });
});

describe('Autenticação', () => {
  test('cliente entra pela área de cliente', async () => {
    const token = await entrar('contato@mercadinho.exemplo', '123456', 'cliente');
    assert.ok(token.length >= 32);
  });

  test('prestador não entra pela área de cliente', async () => {
    const r = await chamar('POST', '/api/auth/login', { corpo: { email: 'renato.siqueira@email.exemplo', senha: '123456', area: 'cliente' } });
    assert.equal(r.status, 403);
    assert.match(r.corpo.erro, /Prestador/);
  });

  test('admin não é revelado nas áreas públicas', async () => {
    const r = await chamar('POST', '/api/auth/login', { corpo: { email: 'admin@anticlt.local', senha: 'admin123', area: 'prestador' } });
    assert.equal(r.status, 401);
  });

  test('senha errada devolve 401 e 5 erros bloqueiam o login', async () => {
    const corpo = { email: 'luana.ferreira@email.exemplo', senha: 'errada', area: 'prestador' };
    for (let i = 0; i < 5; i++) assert.equal((await chamar('POST', '/api/auth/login', { corpo })).status, 401);
    const bloqueado = await chamar('POST', '/api/auth/login', { corpo: { ...corpo, senha: '123456' } });
    assert.equal(bloqueado.status, 429);
  });

  test('cadastro exige aceitar os termos', async () => {
    const r = await chamar('POST', '/api/auth/cadastro', { corpo: { nome: 'Teste', email: 'teste1@exemplo.com', senha: '123456', tipo: 'contratante' } });
    assert.equal(r.status, 400);
    assert.match(r.corpo.erro, /Termos/);
  });

  test('cadastro de prestador valida os campos específicos da categoria', async () => {
    const base = { nome: 'Novo Eletricista', email: 'novo.eletricista@exemplo.com', senha: '123456', tipo: 'prestador', aceitou_termos: true };
    const semNr10 = await chamar('POST', '/api/auth/cadastro', {
      corpo: { ...base, prestador: { categoria_id: 1, titulo: 'Eletricista', dados_especificos: { area_atuacao: 'Residencial', servicos: ['Iluminação'] } } },
    });
    assert.equal(semNr10.status, 400);

    const ok = await chamar('POST', '/api/auth/cadastro', {
      corpo: { ...base, prestador: { categoria_id: 1, titulo: 'Eletricista', dados_especificos: { area_atuacao: 'Residencial', nr10: 'Sim', servicos: ['Iluminação', 'opção inventada'] } } },
    });
    assert.equal(ok.status, 201);
    const perfil = await chamar('GET', '/api/prestadores/eu/perfil', { token: ok.corpo.token });
    assert.deepEqual(perfil.corpo.dados_especificos.servicos, ['Iluminação']); // opção inválida descartada
    assert.equal(perfil.corpo.disponivel, true);
  });

  test('e-mail repetido é recusado', async () => {
    const r = await chamar('POST', '/api/auth/cadastro', { corpo: { nome: 'X', email: 'contato@mercadinho.exemplo', senha: '123456', tipo: 'contratante', aceitou_termos: true } });
    assert.equal(r.status, 409);
  });

  test('rota protegida sem token devolve 401', async () => {
    assert.equal((await chamar('GET', '/api/vagas/minhas')).status, 401);
  });
});

describe('Portfólio, busca e fotos', () => {
  test('lista é paginada no banco', async () => {
    const r = await chamar('GET', '/api/prestadores?limite=5&pagina=2');
    assert.equal(r.status, 200);
    assert.equal(r.corpo.itens.length, 5);
    assert.equal(r.corpo.pagina, 2);
    assert.ok(r.corpo.paginas >= 4);
  });

  test('filtro por categoria só traz aquela categoria', async () => {
    const r = await chamar('GET', '/api/prestadores?categoria=encanador');
    assert.ok(r.corpo.itens.length > 0);
    assert.ok(r.corpo.itens.every((p) => p.categoria_slug === 'encanador'));
  });

  test('busca tolerante a acentos encontra nomes e serviços acentuados', async () => {
    const r = await chamar('GET', '/api/prestadores?busca=jessica');
    assert.equal(r.status, 200);
    assert.ok(r.corpo.itens.some((p) => p.nome.includes('Jéssica')));

    const r2 = await chamar('GET', '/api/prestadores?busca=refrigeracao');
    assert.ok(r2.corpo.itens.some((p) => p.categoria_slug === 'ar-condicionado'));
  });

  test('filtros por nota mínima e disponibilidade funcionam', async () => {
    const rNota = await chamar('GET', '/api/prestadores?nota_min=4&limite=30');
    assert.equal(rNota.status, 200);
    assert.ok(rNota.corpo.itens.every((p) => p.media_avaliacao >= 4));

    const rDisp = await chamar('GET', '/api/prestadores?disponivel=1&limite=30');
    assert.equal(rDisp.status, 200);
    assert.ok(rDisp.corpo.itens.every((p) => p.disponivel === true));
    assert.ok(rDisp.corpo.total < 17); // seed inclui prestadores com disponivel = 0
  });

  test('ordenar por avaliação deixa a maior média primeiro', async () => {
    const { corpo } = await chamar('GET', '/api/prestadores?ordem=avaliacao&limite=30');
    const medias = corpo.itens.map((p) => p.media_avaliacao ?? 0);
    assert.deepEqual(medias, [...medias].sort((a, b) => b - a));
  });

  test('prestador edita disponibilidade, ignora nome só com espaços e gerencia fotos (upload, legenda, ordem e entrega)', async () => {
    const token = await entrar('renato.siqueira@email.exemplo', '123456', 'prestador');

    // Nome só com espaços não pode quebrar com 500
    const upd = await chamar('PUT', '/api/prestadores/eu/perfil', {
      token, corpo: { nome: '   ', disponivel: false },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.corpo.nome, 'Renato Siqueira');
    assert.equal(upd.corpo.disponivel, false);

    // Volta para disponível
    await chamar('PUT', '/api/prestadores/eu/perfil', { token, corpo: { disponivel: true } });

    // Upload de foto + servir via /api/fotos/:id + editar legenda + reordenar + apagar
    const criada = await chamar('POST', '/api/prestadores/eu/fotos', { token, corpo: { imagem: PNG_1X1, legenda: 'Quadro novo' } });
    assert.equal(criada.status, 201);
    assert.match(criada.corpo.caminho, /^\/api\/fotos\/\d+$/);

    const img = await chamar('GET', criada.corpo.caminho);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.ok(img.corpo.length > 20);

    const leg = await chamar('PATCH', `/api/prestadores/eu/fotos/${criada.corpo.id}`, { token, corpo: { legenda: 'Instalação residencial' } });
    assert.equal(leg.status, 200);
    assert.equal(leg.corpo.legenda, 'Instalação residencial');

    const perfil = await chamar('GET', '/api/prestadores/eu/perfil', { token });
    const idsInvertidos = [...perfil.corpo.fotos.map((f) => f.id)].reverse();
    const ord = await chamar('PUT', '/api/prestadores/eu/fotos/ordem', { token, corpo: { ids: idsInvertidos } });
    assert.equal(ord.status, 200);
    assert.equal(ord.corpo[0].id, idsInvertidos[0]);

    const del = await chamar('DELETE', `/api/prestadores/eu/fotos/${criada.corpo.id}`, { token });
    assert.equal(del.status, 200);
  });

  test('IDs não numéricos devolvem 404 (e nunca 500)', async () => {
    assert.equal((await chamar('GET', '/api/prestadores/nao-existe')).status, 404);
    assert.equal((await chamar('GET', '/api/prestadores/abc/avaliacoes')).status, 404);
    assert.equal((await chamar('GET', '/api/categorias/abc/campos')).status, 404);
    assert.equal((await chamar('GET', '/api/fotos/abc')).status, 404);
  });
});

describe('Vagas (CRUD, filtros, seleção e permissões)', () => {
  let tokenCliente;
  let tokenPrestador;
  let vagaId;

  before(async () => {
    tokenCliente = await entrar('contato@mercadinho.exemplo', '123456', 'cliente');
    tokenPrestador = await entrar('renato.siqueira@email.exemplo', '123456', 'prestador');
  });

  test('cliente publica vaga com valor estimado e listagem paginada funciona', async () => {
    const r = await chamar('POST', '/api/vagas', {
      token: tokenCliente,
      corpo: { titulo: 'Instalação de tomadas extras', categoria_id: 1, data_servico: '2026-12-20', valor_estimado: 'R$ 200/dia', bairro: 'Centro' },
    });
    assert.equal(r.status, 201);
    assert.equal(r.corpo.valor_estimado, 'R$ 200/dia');
    vagaId = r.corpo.id;

    // Busca sem acento + paginação
    const pag = await chamar('GET', '/api/vagas?paginado=1&busca=instalacao&limite=5');
    assert.equal(pag.status, 200);
    assert.ok(pag.corpo.itens.some((v) => v.id === vagaId));

    const bairros = await chamar('GET', '/api/vagas/bairros');
    assert.equal(bairros.status, 200);
    assert.ok(bairros.corpo.length > 0);
  });

  test('editar vaga valida categoria_id e bloqueia prestador de outra conta', async () => {
    const inv = await chamar('PUT', `/api/vagas/${vagaId}`, { token: tokenCliente, corpo: { categoria_id: 9999 } });
    assert.equal(inv.status, 400);

    const r = await chamar('PUT', `/api/vagas/${vagaId}`, { token: tokenPrestador, corpo: { titulo: 'invadido' } });
    assert.equal(r.status, 403);
  });

  test('prestador demonstra interesse com mensagem e cliente pode selecioná-lo', async () => {
    const i1 = await chamar('POST', `/api/vagas/${vagaId}/interesse`, {
      token: tokenPrestador, corpo: { mensagem: 'Posso ir às 8h com ferramentas.' },
    });
    assert.equal(i1.status, 201);
    assert.equal((await chamar('POST', `/api/vagas/${vagaId}/interesse`, { token: tokenPrestador, corpo: {} })).status, 409);

    const inter = await chamar('GET', `/api/vagas/${vagaId}/interessados`, { token: tokenCliente });
    assert.equal(inter.status, 200);
    assert.equal(inter.corpo[0].mensagem, 'Posso ir às 8h com ferramentas.');

    const sel = await chamar('PATCH', `/api/vagas/${vagaId}/interessados/${inter.corpo[0].id}`, {
      token: tokenCliente, corpo: { status: 'selecionado' },
    });
    assert.equal(sel.status, 200);

    const meus = await chamar('GET', '/api/prestadores/eu/interesses', { token: tokenPrestador });
    const achou = meus.corpo.find((x) => x.vaga_id === vagaId);
    assert.equal(achou.status_interesse, 'selecionado');
  });

  test('cliente encerra e exclui a vaga', async () => {
    const encerrada = await chamar('PUT', `/api/vagas/${vagaId}`, { token: tokenCliente, corpo: { status: 'encerrada' } });
    assert.equal(encerrada.corpo.status, 'encerrada');
    assert.equal((await chamar('DELETE', `/api/vagas/${vagaId}`, { token: tokenCliente })).status, 200);
  });
});

describe('Avaliações, favoritos e chat', () => {
  let tokenCliente;
  let tokenPrestador;

  before(async () => {
    tokenCliente = await entrar('sindico@condominioipe.exemplo', '123456', 'cliente');
    tokenPrestador = await entrar('renato.siqueira@email.exemplo', '123456', 'prestador');
  });

  test('cliente avalia e a segunda avaliação substitui a primeira', async () => {
    await chamar('POST', '/api/prestadores/5/avaliacoes', { token: tokenCliente, corpo: { nota: 3 } });
    await chamar('POST', '/api/prestadores/5/avaliacoes', { token: tokenCliente, corpo: { nota: 5, comentario: 'Mudei de ideia' } });
    const r = await chamar('GET', '/api/prestadores/5/avaliacoes', { token: tokenCliente });
    assert.equal(r.corpo.minha.nota, 5);
  });

  test('nota fora de 1 a 5 é recusada e prestador não avalia', async () => {
    assert.equal((await chamar('POST', '/api/prestadores/5/avaliacoes', { token: tokenCliente, corpo: { nota: 9 } })).status, 400);
    assert.equal((await chamar('POST', '/api/prestadores/5/avaliacoes', { token: tokenPrestador, corpo: { nota: 5 } })).status, 403);
  });

  test('favoritar aparece na lista e no portfólio', async () => {
    await chamar('POST', '/api/favoritos/4', { token: tokenCliente });
    const favs = await chamar('GET', '/api/favoritos', { token: tokenCliente });
    assert.ok(favs.corpo.some((p) => p.id === 4));
    await chamar('DELETE', '/api/favoritos/4', { token: tokenCliente });
    const depois = await chamar('GET', '/api/favoritos', { token: tokenCliente });
    assert.ok(!depois.corpo.some((p) => p.id === 4));
  });

  test('chat: cliente abre conversa, prestador recebe, lê e recibo de leitura atualiza', async () => {
    const conversa = await chamar('POST', '/api/conversas', { token: tokenCliente, corpo: { prestador_id: 1 } });
    const enviada = await chamar('POST', `/api/conversas/${conversa.corpo.id}/mensagens`, { token: tokenCliente, corpo: { texto: 'Olá, tudo bem?' } });

    const antes = await chamar('GET', '/api/conversas/nao-lidas', { token: tokenPrestador });
    assert.ok(antes.corpo.total >= 1);

    const msgs = await chamar('GET', `/api/conversas/${conversa.corpo.id}/mensagens`, { token: tokenPrestador });
    assert.equal(msgs.corpo.at(-1).texto, 'Olá, tudo bem?');

    // Cliente consulta com_lidas=1 e vê que a mensagem foi lida
    const recibo = await chamar('GET', `/api/conversas/${conversa.corpo.id}/mensagens?depois=${enviada.corpo.id}&com_lidas=1`, { token: tokenCliente });
    assert.equal(recibo.status, 200);
    assert.ok(recibo.corpo.ultima_lida_minha >= enviada.corpo.id);

    const conversaDeOutro = await chamar('GET', '/api/conversas/1/mensagens', { token: tokenCliente });
    assert.equal(conversaDeOutro.status, 404); // conversa do seed é de outro cliente
  });
});

describe('Conta e LGPD', () => {
  test('exportar dados, trocar senha derruba outras sessões e excluir própria conta funciona', async () => {
    const cad = await chamar('POST', '/api/auth/cadastro', {
      corpo: { nome: '=TesteFormula', email: 'lgpd.teste@exemplo.com', senha: '123456', tipo: 'contratante', aceitou_termos: true },
    });
    assert.equal(cad.status, 201);
    const token1 = cad.corpo.token;
    const token2 = await entrar('lgpd.teste@exemplo.com', '123456', 'cliente');

    const dados = await chamar('GET', '/api/conta/dados', { token: token1 });
    assert.equal(dados.status, 200);
    assert.equal(dados.corpo.usuario.email, 'lgpd.teste@exemplo.com');

    // Troca de senha na sessão 1 derruba a sessão 2
    const troca = await chamar('PUT', '/api/conta', { token: token1, corpo: { senha_atual: '123456', nova_senha: 'abcdef' } });
    assert.equal(troca.status, 200);
    assert.equal((await chamar('GET', '/api/auth/eu', { token: token2 })).status, 401);
    assert.equal((await chamar('GET', '/api/auth/eu', { token: token1 })).status, 200);

    // Excluir própria conta
    const del = await chamar('DELETE', '/api/conta', { token: token1 });
    assert.equal(del.status, 200);
    assert.equal((await chamar('GET', '/api/auth/eu', { token: token1 })).status, 401);
  });
});

describe('Administração e moderação', () => {
  let tokenAdmin;
  before(async () => { tokenAdmin = await entrar('admin@anticlt.local', 'admin123', 'admin'); });

  test('dashboard traz totais, comparativos e taxa de contato', async () => {
    const r = await chamar('GET', '/api/dashboard?dias=30', { token: tokenAdmin });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.cadastros_por_dia.length, 30);
    assert.ok(r.corpo.totais.prestadores >= 16);
    assert.ok('taxa_contato' in r.corpo.totais);
    assert.ok('novos_anterior' in r.corpo.totais);
  });

  test('cliente não acessa a dashboard', async () => {
    const tokenCliente = await entrar('contato@mercadinho.exemplo', '123456', 'cliente');
    assert.equal((await chamar('GET', '/api/dashboard', { token: tokenCliente })).status, 403);
  });

  test('exportação CSV protege contra Formula Injection e aceita período + novos relatórios', async () => {
    // Cria um usuário com nome começando por "=" para testar proteção CSV
    await chamar('POST', '/api/auth/cadastro', {
      corpo: { nome: '=SUM(A1:A2)', email: 'csv.formula@exemplo.com', senha: '123456', tipo: 'contratante', aceitou_termos: true },
    });
    const r = await chamar('GET', '/api/dashboard/exportar/usuarios', { token: tokenAdmin });
    assert.equal(r.status, 200);
    assert.match(r.corpo, /ID;Nome;E-mail;Tipo/);
    assert.match(r.corpo, /'=SUM\(A1:A2\)/);

    const procura30 = await chamar('GET', '/api/dashboard/exportar/procura?dias=30', { token: tokenAdmin });
    assert.equal(procura30.status, 200);
    assert.match(procura30.corpo, /Categoria;Buscas;Visualizações;Contatos;Total/);

    const avs = await chamar('GET', '/api/dashboard/exportar/avaliacoes', { token: tokenAdmin });
    assert.equal(avs.status, 200);
    assert.match(avs.corpo, /ID;Prestador;Categoria;Cliente;Nota/);

    const aud = await chamar('GET', '/api/dashboard/exportar/auditoria', { token: tokenAdmin });
    assert.equal(aud.status, 200);
    assert.match(aud.corpo, /ID;Quando;Quem;Ação/);
  });

  test('admin gerencia categoria com ícone e campos específicos (CRUD)', async () => {
    const cat = await chamar('POST', '/api/categorias', {
      token: tokenAdmin, corpo: { nome: 'Serralheiro', descricao: 'Portões e grades', icone: 'escudo' },
    });
    assert.equal(cat.status, 201);
    assert.equal(cat.corpo.icone, 'escudo');

    const campo = await chamar('POST', `/api/categorias/${cat.corpo.id}/campos`, {
      token: tokenAdmin, corpo: { rotulo: 'Faz solda MIG?', tipo: 'select', opcoes: ['Sim', 'Não'], obrigatorio: true },
    });
    assert.equal(campo.status, 201);
    assert.deepEqual(campo.corpo.opcoes, ['Sim', 'Não']);

    const delCampo = await chamar('DELETE', `/api/categorias/${cat.corpo.id}/campos/${campo.corpo.id}`, { token: tokenAdmin });
    assert.equal(delCampo.status, 200);

    const delCat = await chamar('DELETE', `/api/categorias/${cat.corpo.id}`, { token: tokenAdmin });
    assert.equal(delCat.status, 200);
  });

  test('admin modera vagas e avaliações', async () => {
    const vagas = await chamar('GET', '/api/dashboard/vagas', { token: tokenAdmin });
    assert.equal(vagas.status, 200);
    assert.ok(vagas.corpo.length > 0);

    const avs = await chamar('GET', '/api/dashboard/avaliacoes', { token: tokenAdmin });
    assert.equal(avs.status, 200);
    assert.ok(avs.corpo.length > 0);

    const del = await chamar('DELETE', `/api/dashboard/avaliacoes/${avs.corpo[0].id}`, { token: tokenAdmin });
    assert.equal(del.status, 200);
    assert.equal((await chamar('DELETE', '/api/dashboard/avaliacoes/abc', { token: tokenAdmin })).status, 404);
  });

  test('ações do admin ficam na auditoria', async () => {
    const r = await chamar('GET', '/api/dashboard/auditoria?acao=exportar_csv', { token: tokenAdmin });
    assert.ok(r.corpo.total >= 1);
  });

  test('categoria em uso não pode ser excluída', async () => {
    assert.equal((await chamar('DELETE', '/api/categorias/1', { token: tokenAdmin })).status, 409);
  });
});

describe('Tradutor SQLite -> PostgreSQL', () => {
  test('converte marcadores, funções de data e LIKE preservando ? dentro de texto', () => {
    const sql = "SELECT * FROM usuarios WHERE nome LIKE ? AND bio <> 'Como assim?' AND criado_em >= datetime('now', 'localtime', ?)";
    const pgSql = traduzirParaPostgres(sql);
    assert.match(pgSql, /ILIKE \$1/);
    assert.match(pgSql, /'Como assim\?'/);
    assert.match(pgSql, /\(\$2\)::interval/);
  });

  test('traduz datetime sem intervalo e date com intervalo', () => {
    const pg1 = traduzirParaPostgres("UPDATE usuarios SET aceitou_termos_em = datetime('now','localtime') WHERE id = ?");
    assert.match(pg1, /to_char\(now\(\) at time zone 'America\/Porto_Velho'/);
    assert.match(pg1, /WHERE id = \$1/);

    const pg2 = traduzirParaPostgres("SELECT * FROM acessos WHERE substr(criado_em, 1, 10) >= date('now', 'localtime', ?)");
    assert.match(pg2, /'YYYY-MM-DD'/);
    assert.match(pg2, /\(\$1\)::interval/);
  });
});
