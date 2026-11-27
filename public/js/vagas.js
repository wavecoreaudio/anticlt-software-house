// Página de vagas: busca, bairro, ordenação, filtros na URL, paginação,
// valor estimado, indicador de data e modal de apresentação ao demonstrar interesse.

const POR_PAGINA_VAGAS = 10;
const ORDENS_VAGA = ['data', 'recentes', 'interessados'];

const estadoVagas = {
  categoria: parametro('categoria') || 'todos',
  busca: (parametro('busca') || '').trim().slice(0, 60),
  bairro: parametro('bairro') || '',
  ordem: ORDENS_VAGA.includes(parametro('ordem')) ? parametro('ordem') : 'data',
  pagina: 1,
  paginas: 1,
  total: 0,
  categorias: [],
  vagas: [],
  meusInteresses: new Map(), // vaga_id -> { status_interesse }
};
const usuarioAtual = sessao.usuario;

const elAbas = document.getElementById('abas');
const elLista = document.getElementById('lista');
const elInfo = document.getElementById('info');
const elMais = document.getElementById('mais');
const elProgresso = document.getElementById('progresso-vagas');
const elFiltrosAtivos = document.getElementById('filtros-ativos');
const elLimpar = document.getElementById('limpar-filtros');
const elBusca = document.getElementById('busca');
const elBairro = document.getElementById('bairro');
const elOrdem = document.getElementById('ordem');

// Só cliente (contratante no banco) vê o atalho para publicar
if (!usuarioAtual || usuarioAtual.tipo !== 'contratante') {
  document.getElementById('botao-publicar').classList.add('oculto');
}

function atualizarUrlVagas() {
  const url = new URL(location.href);
  const filtros = {
    categoria: estadoVagas.categoria === 'todos' ? '' : estadoVagas.categoria,
    busca: estadoVagas.busca,
    bairro: estadoVagas.bairro,
    ordem: estadoVagas.ordem === 'data' ? '' : estadoVagas.ordem,
  };
  Object.entries(filtros).forEach(([k, v]) => {
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  });
  history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function desenharFiltrosVagas() {
  const nomeCat = estadoVagas.categorias.find((c) => c.slug === estadoVagas.categoria)?.nome;
  const filtros = [];
  if (nomeCat) filtros.push(['categoria', `Categoria: ${nomeCat}`]);
  if (estadoVagas.busca) filtros.push(['busca', `Busca: ${estadoVagas.busca}`]);
  if (estadoVagas.bairro) filtros.push(['bairro', `Bairro: ${estadoVagas.bairro}`]);
  if (estadoVagas.ordem !== 'data') {
    const nomes = { recentes: 'Mais recentes', interessados: 'Mais interessados' };
    filtros.push(['ordem', `Ordem: ${nomes[estadoVagas.ordem]}`]);
  }
  elFiltrosAtivos.innerHTML = filtros.map(([k, txt]) => `
    <button class="chip-filtro" type="button" data-remover-filtro="${k}" aria-label="Remover filtro ${esc(txt)}">
      ${esc(txt)} <span aria-hidden="true">×</span>
    </button>`).join('');
  elLimpar.classList.toggle('oculto', filtros.length === 0);
}

function desenharAbasVagas() {
  const total = estadoVagas.categorias.reduce((s, c) => s + c.vagas_abertas, 0);
  const abas = [{ slug: 'todos', nome: 'Todas', vagas_abertas: total }, ...estadoVagas.categorias];
  elAbas.innerHTML = abas.map((c) => `
    <button type="button" class="aba ${c.slug === estadoVagas.categoria ? 'ativa' : ''}" data-slug="${esc(c.slug)}">
      ${esc(c.nome)} <span class="contagem">${c.vagas_abertas}</span>
    </button>`).join('');
}

function botaoInteresse(v) {
  if (!usuarioAtual) return `<a class="botao botao--pequeno" href="/login?area=prestador&voltar=${encodeURIComponent(location.pathname + location.search)}">Entrar para se candidatar</a>`;
  if (usuarioAtual.tipo !== 'prestador') return '';
  const meu = estadoVagas.meusInteresses.get(v.id);
  if (meu) {
    return meu.status_interesse === 'selecionado'
      ? `<span class="etiqueta etiqueta--ok">${icone('check')} Você foi selecionado</span>`
      : `<button type="button" class="botao botao--pequeno" data-desistir="${v.id}">${icone('check')} Interesse enviado</button>`;
  }
  return `<button type="button" class="botao botao--pequeno botao--claro" data-interesse="${v.id}">Tenho interesse</button>`;
}

function cartaoVaga(v) {
  const cat = estadoVagas.categorias.find((c) => c.id === v.categoria_id);
  const etqData = etiquetaDataVaga(v.data_servico);
  return `
    <article class="cartao vaga" data-vaga-id="${v.id}">
      <div class="vaga__icone">${icone(cat?.icone || v.categoria_icone)}</div>
      <div>
        <div class="linha-flex" style="gap:6px;margin-bottom:10px">
          <span class="etiqueta">${esc(v.categoria_nome)}</span>
          ${v.valor_estimado ? `<span class="etiqueta">${icone('tag')} ${esc(v.valor_estimado)}</span>` : ''}
          ${etqData ? `<span class="etiqueta ${etqData.classe}">${esc(etqData.texto)}</span>` : ''}
        </div>
        <h3>${esc(v.titulo)}</h3>
        <div class="vaga__meta">
          <span>${icone('empresa')} ${esc(v.contratante)}</span>
          <span>${icone('pin')} ${esc(v.bairro || 'Porto Velho')}</span>
          <span>${icone('calendario')} ${formatarData(v.data_servico)}</span>
          ${v.horario ? `<span>${icone('relogio')} ${esc(v.horario)}</span>` : ''}
        </div>
        ${v.descricao ? `<p class="vaga__desc">${esc(v.descricao)}</p>` : ''}
      </div>
      <div class="vaga__lado">
        <span class="texto-fraco">${v.total_interessados} interessado${v.total_interessados === 1 ? '' : 's'}</span>
        ${botaoInteresse(v)}
      </div>
    </article>`;
}

function desenharVagas(acrescentar = false, novosItens = estadoVagas.vagas) {
  const categoria = estadoVagas.categorias.find((c) => c.slug === estadoVagas.categoria);
  elInfo.textContent = `${estadoVagas.total} vaga${estadoVagas.total === 1 ? '' : 's'} aberta${estadoVagas.total === 1 ? '' : 's'}${categoria ? ` em ${categoria.nome}` : ''}${estadoVagas.bairro ? ` no bairro ${estadoVagas.bairro}` : ''}${estadoVagas.busca ? ` para "${estadoVagas.busca}"` : ''}`;
  desenharFiltrosVagas();

  elMais.classList.toggle('oculto', estadoVagas.pagina >= estadoVagas.paginas);
  elProgresso.classList.toggle('oculto', estadoVagas.total === 0);
  if (estadoVagas.total > 0) {
    elProgresso.textContent = `Mostrando ${estadoVagas.vagas.length} de ${estadoVagas.total} vaga${estadoVagas.total === 1 ? '' : 's'}`;
  }

  if (!estadoVagas.vagas.length) {
    elLista.innerHTML = '<div class="vazio">Nenhuma vaga aberta com esses filtros agora.</div>';
    return;
  }
  const html = novosItens.map(cartaoVaga).join('');
  if (acrescentar) elLista.insertAdjacentHTML('beforeend', html);
  else elLista.innerHTML = html;
}

async function carregarVagas(pagina = 1) {
  const params = new URLSearchParams({
    paginado: '1',
    categoria: estadoVagas.categoria,
    ordem: estadoVagas.ordem,
    pagina,
    limite: POR_PAGINA_VAGAS,
  });
  if (estadoVagas.busca) params.set('busca', estadoVagas.busca);
  if (estadoVagas.bairro) params.set('bairro', estadoVagas.bairro);

  elMais.disabled = true;
  if (pagina === 1) elLista.innerHTML = skeletonVagas(4);
  try {
    const r = await api(`/vagas?${params}`);
    estadoVagas.pagina = r.pagina;
    estadoVagas.paginas = r.paginas;
    estadoVagas.total = r.total;
    estadoVagas.vagas = pagina === 1 ? r.itens : estadoVagas.vagas.concat(r.itens);
    desenharVagas(pagina > 1, r.itens);
  } catch (erro) {
    elLista.innerHTML = `<div class="vazio">${esc(erro.message)}</div>`;
  } finally {
    elMais.disabled = false;
  }
}

// Modal opcional de mensagem ao demonstrar interesse na vaga
function abrirModalInteresse(vaga) {
  const caixa = abrirModal(`
    <h2 style="font-size:24px;font-weight:500;margin-bottom:6px">Demonstrar interesse</h2>
    <p class="texto-suave" style="margin-bottom:20px">${esc(vaga.titulo)} · ${esc(vaga.contratante)}</p>
    <form id="form-interesse">
      <div class="campo">
        <label for="msg-interesse">Mensagem para o cliente <span class="dica">(opcional, até 300 caracteres)</span></label>
        <textarea class="entrada" id="msg-interesse" name="mensagem" maxlength="300" placeholder="Ex.: Tenho disponibilidade nesse horário, levo ferramentas próprias e já atendi nessa região."></textarea>
      </div>
      <div class="linha-flex" style="justify-content:flex-end">
        <button type="button" class="botao" id="cancelar-interesse">Cancelar</button>
        <button type="submit" class="botao botao--claro">Enviar interesse</button>
      </div>
    </form>`, { estreita: true });

  caixa.querySelector('#cancelar-interesse').addEventListener('click', () => fecharModal());
  caixa.querySelector('#form-interesse').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Enviando…';
    try {
      await api(`/vagas/${vaga.id}/interesse`, { metodo: 'POST', corpo: { mensagem: e.target.mensagem.value } });
      estadoVagas.meusInteresses.set(vaga.id, { status_interesse: 'pendente' });
      fecharModal();
      avisar('Interesse enviado! O cliente verá seu perfil e sua mensagem.');
      carregarVagas(1);
    } catch (erro) {
      avisar(erro.message, 'erro');
      btn.disabled = false;
      btn.textContent = 'Enviar interesse';
    }
  });
}

// ---------- Eventos ----------
elAbas.addEventListener('click', (e) => {
  const aba = e.target.closest('.aba');
  if (!aba || aba.dataset.slug === estadoVagas.categoria) return;
  estadoVagas.categoria = aba.dataset.slug;
  atualizarUrlVagas();
  if (estadoVagas.categoria !== 'todos') registrarAcesso({ tipo: 'busca', categoria: estadoVagas.categoria });
  desenharAbasVagas();
  carregarVagas(1);
});

let atrasoBusca;
elBusca.value = estadoVagas.busca;
elOrdem.value = estadoVagas.ordem;

elBusca.addEventListener('input', (e) => {
  clearTimeout(atrasoBusca);
  atrasoBusca = setTimeout(() => {
    estadoVagas.busca = e.target.value.trim();
    atualizarUrlVagas();
    carregarVagas(1);
  }, 300);
});
elBairro.addEventListener('change', (e) => {
  estadoVagas.bairro = e.target.value;
  atualizarUrlVagas();
  carregarVagas(1);
});
elOrdem.addEventListener('change', (e) => {
  estadoVagas.ordem = e.target.value;
  atualizarUrlVagas();
  carregarVagas(1);
});
elMais.addEventListener('click', () => carregarVagas(estadoVagas.pagina + 1));

elFiltrosAtivos.addEventListener('click', (e) => {
  const b = e.target.closest('[data-remover-filtro]');
  if (!b) return;
  const k = b.dataset.removerFiltro;
  if (k === 'categoria') { estadoVagas.categoria = 'todos'; desenharAbasVagas(); }
  if (k === 'busca') { estadoVagas.busca = ''; elBusca.value = ''; clearTimeout(atrasoBusca); }
  if (k === 'bairro') { estadoVagas.bairro = ''; elBairro.value = ''; }
  if (k === 'ordem') { estadoVagas.ordem = 'data'; elOrdem.value = 'data'; }
  atualizarUrlVagas();
  carregarVagas(1);
});
elLimpar.addEventListener('click', () => {
  estadoVagas.categoria = 'todos';
  estadoVagas.busca = '';
  estadoVagas.bairro = '';
  estadoVagas.ordem = 'data';
  elBusca.value = '';
  elBairro.value = '';
  elOrdem.value = 'data';
  clearTimeout(atrasoBusca);
  atualizarUrlVagas();
  desenharAbasVagas();
  carregarVagas(1);
});
document.getElementById('compartilhar-busca').addEventListener('click', () => {
  copiarTexto(location.href, 'Link das vagas copiado!');
});

elLista.addEventListener('click', async (e) => {
  const quer = e.target.closest('[data-interesse]');
  const desiste = e.target.closest('[data-desistir]');
  if (quer) {
    const vaga = estadoVagas.vagas.find((v) => v.id === Number(quer.dataset.interesse));
    if (vaga) abrirModalInteresse(vaga);
    return;
  }
  if (desiste && await confirmar('Retirar seu interesse nesta vaga?', 'Retirar')) {
    try {
      await api(`/vagas/${desiste.dataset.desistir}/interesse`, { metodo: 'DELETE' });
      estadoVagas.meusInteresses.delete(Number(desiste.dataset.desistir));
      avisar('Interesse retirado.');
      carregarVagas(1);
    } catch (erro) { avisar(erro.message, 'erro'); }
  }
});

// ---------- Início ----------
(async () => {
  try {
    const [categorias, bairros] = await Promise.all([api('/categorias'), api('/vagas/bairros')]);
    estadoVagas.categorias = categorias;
    elBairro.insertAdjacentHTML('beforeend',
      bairros.map((b) => `<option value="${esc(b.bairro)}">${esc(b.bairro)} (${b.total})</option>`).join(''));
    if (estadoVagas.categoria !== 'todos' && !categorias.some((c) => c.slug === estadoVagas.categoria)) estadoVagas.categoria = 'todos';
    if (!bairros.some((b) => b.bairro === estadoVagas.bairro)) estadoVagas.bairro = '';
    elBairro.value = estadoVagas.bairro;
    atualizarUrlVagas();
    if (usuarioAtual?.tipo === 'prestador') {
      const meus = await api('/prestadores/eu/interesses').catch(() => []);
      estadoVagas.meusInteresses = new Map(meus.map((i) => [i.vaga_id, i]));
    }
  } catch { /* segue sem abas */ }
  desenharAbasVagas();
  carregarVagas(1);
})();
