// Código usado em todas as páginas:
// - chamadas à API (fetch com token + redirecionamento em sessão expirada)
// - sessão do usuário no localStorage
// - cabeçalho (desktop + mobile completo) e rodapé
// - avisos (toast), modal, lightbox, skeletons, voltar ao topo e utilidades

const API = '/api';

// ---------- Sessão ----------
const sessao = {
  get token() { return localStorage.getItem('anticlt_token'); },
  get usuario() {
    try { return JSON.parse(localStorage.getItem('anticlt_usuario')); } catch { return null; }
  },
  salvar(token, usuario) {
    localStorage.setItem('anticlt_token', token);
    localStorage.setItem('anticlt_usuario', JSON.stringify(usuario));
  },
  atualizarUsuario(usuario) { localStorage.setItem('anticlt_usuario', JSON.stringify(usuario)); },
  limpar() {
    localStorage.removeItem('anticlt_token');
    localStorage.removeItem('anticlt_usuario');
  },
};

let redirecionandoSessao = false;

// ---------- Chamadas à API ----------
async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const opcoes = { method: metodo, headers: {} };
  if (sessao.token) opcoes.headers.Authorization = `Bearer ${sessao.token}`;
  if (corpo !== undefined) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }

  const resposta = await fetch(API + caminho, opcoes);
  const dados = await resposta.json().catch(() => ({}));

  if (resposta.status === 401 && sessao.token) {
    const eraAdmin = sessao.usuario?.tipo === 'admin';
    sessao.limpar();
    const rotaAtual = location.pathname.replace(/\.html$/, '');
    if (!redirecionandoSessao && (rotaAtual === '/painel' || rotaAtual === '/dashboard')) {
      redirecionandoSessao = true;
      avisar('Sessão expirada. Entre novamente.', 'erro');
      setTimeout(() => {
        location.href = eraAdmin
          ? '/admin'
          : `/login?voltar=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
      }, 600);
    }
  }
  if (!resposta.ok) throw new Error(dados.erro || 'Algo deu errado. Tente de novo.');
  return dados;
}

// Registra procura para a dashboard (não atrapalha a página se falhar)
function registrarAcesso(dados) {
  fetch(API + '/acessos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dados),
    keepalive: true,
  }).catch(() => {});
}

// ---------- Utilidades ----------
function esc(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function iniciais(nome) {
  return String(nome || '?').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}
function localizacaoPrestador(bairro, cidade = 'Porto Velho - RO') {
  return [bairro, cidade].filter((v) => v && String(v).trim()).join(', ') || 'Porto Velho - RO';
}
function formatarData(iso, comHora = false) {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '—';
  const opcoes = { day: '2-digit', month: 'short' };
  if (comHora) Object.assign(opcoes, { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('pt-BR', opcoes).replace('.', '');
}
function formatarHora(iso) {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
function rotuloDiaChat(iso) {
  if (!iso) return '';
  const diaStr = String(iso).slice(0, 10);
  const hoje = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (diaStr === fmt(hoje)) return 'Hoje';
  const ontem = new Date(hoje.getTime() - 86400000);
  if (diaStr === fmt(ontem)) return 'Ontem';
  return formatarData(diaStr);
}
function etiquetaDataVaga(iso) {
  if (!iso || iso.length < 10) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  if (!ano || !mes || !dia) return null;
  const alvo = new Date(ano, mes - 1, dia);
  const diff = Math.round((alvo - hoje) / 86400000);
  if (diff < 0) return { texto: 'Data passada', classe: 'etiqueta--aviso' };
  if (diff === 0) return { texto: 'Hoje', classe: 'etiqueta--clara' };
  if (diff === 1) return { texto: 'Amanhã', classe: 'etiqueta--clara' };
  if (diff <= 7) return { texto: `Em ${diff} dias`, classe: '' };
  return null;
}
function formatarTelefone(numero) {
  const d = String(numero || '').replace(/\D/g, '').slice(0, 11);
  if (d.length > 10) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length > 0) return `(${d}`;
  return '';
}
function aplicarMascaraTelefone(input) {
  if (!input || input.dataset.mascaraTel) return;
  input.dataset.mascaraTel = '1';
  input.addEventListener('input', () => {
    input.value = formatarTelefone(input.value);
  });
}
function linkWhatsapp(numero, mensagem = 'Olá! Vi seu perfil no ANTI CLT e gostaria de um orçamento.') {
  const d = String(numero || '').replace(/\D/g, '');
  return `https://wa.me/55${d}?text=${encodeURIComponent(mensagem)}`;
}
function parametro(nome) {
  return new URLSearchParams(location.search).get(nome);
}
async function copiarTexto(texto, mensagem = 'Link copiado!') {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(mensagem);
  } catch {
    const tmp = Object.assign(document.createElement('textarea'), { value: texto });
    tmp.style.position = 'fixed';
    tmp.style.opacity = '0';
    document.body.appendChild(tmp);
    tmp.select();
    try { document.execCommand('copy'); avisar(mensagem); } catch { avisar('Não foi possível copiar.', 'erro'); }
    tmp.remove();
  }
}

// No banco o cliente se chama "contratante"; na tela, sempre "cliente"
const NOME_TIPO = { contratante: 'cliente', prestador: 'prestador', admin: 'admin' };
const nomeTipo = (tipo) => NOME_TIPO[tipo] || tipo;

function seloDisponibilidade(disponivel = true) {
  return disponivel
    ? '<span class="selo-disp selo-disp--ok"><span class="ponto"></span>Disponível</span>'
    : '<span class="selo-disp"><span class="ponto"></span>Agenda sob consulta</span>';
}

// Estrelas de 0 a 5 (meia estrela arredonda para cima a partir de .5)
function estrelas(media, { tamanho = '' } = {}) {
  const cheias = Math.round(Number(media) || 0);
  return `<span class="estrelas ${tamanho}" aria-label="${media ? `${String(media).replace('.', ',')} de 5 estrelas` : 'sem avaliações'}">${
    [1, 2, 3, 4, 5].map((n) => `<span class="${n <= cheias ? 'cheia' : ''}">★</span>`).join('')}</span>`;
}
function resumoNota(media, total) {
  if (!total) return '<span class="nota-resumo texto-fraco">Sem avaliações</span>';
  return `<span class="nota-resumo"><span class="estrela-unica">★</span> ${String(media).replace('.', ',')} <span class="texto-fraco">(${total})</span></span>`;
}

// Skeleton loaders minimalistas
function skeletonPosts(n = 6) {
  return Array.from({ length: n }, () => `
    <div class="post skeleton-cartao" aria-hidden="true">
      <div class="post__cabeca">
        <div class="skeleton" style="width:40px;height:40px;border-radius:50%"></div>
        <div style="flex:1;display:grid;gap:6px"><div class="skeleton" style="height:14px;width:62%"></div><div class="skeleton" style="height:11px;width:40%"></div></div>
      </div>
      <div class="skeleton" style="aspect-ratio:4/5;border-radius:0"></div>
      <div class="post__corpo">
        <div class="skeleton" style="height:16px;width:78%"></div>
        <div class="skeleton" style="height:13px;width:95%"></div>
        <div class="skeleton" style="height:34px;width:100%;border-radius:999px;margin-top:8px"></div>
      </div>
    </div>`).join('');
}
function skeletonVagas(n = 4) {
  return Array.from({ length: n }, () => `
    <div class="cartao vaga skeleton-cartao" aria-hidden="true">
      <div class="skeleton" style="width:56px;height:56px;border-radius:16px"></div>
      <div style="display:grid;gap:10px">
        <div class="skeleton" style="height:18px;width:54%"></div>
        <div class="skeleton" style="height:13px;width:72%"></div>
        <div class="skeleton" style="height:13px;width:90%"></div>
      </div>
      <div class="skeleton" style="width:120px;height:36px;border-radius:999px"></div>
    </div>`).join('');
}

// Baixa um arquivo de uma rota protegida (precisa mandar o token)
async function baixarArquivo(caminho, nomePadrao) {
  const r = await fetch(API + caminho, { headers: { Authorization: `Bearer ${sessao.token}` } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro || 'Não foi possível baixar.');
  const nome = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || nomePadrao;
  const url = URL.createObjectURL(await r.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Avisos (toast) ----------
function avisar(mensagem, tipo = 'ok') {
  let caixa = document.querySelector('.avisos');
  if (!caixa) {
    caixa = document.createElement('div');
    caixa.className = 'avisos';
    caixa.setAttribute('role', 'status');
    document.body.appendChild(caixa);
  }
  const aviso = document.createElement('div');
  aviso.className = `aviso ${tipo === 'erro' ? 'aviso--erro' : ''}`;
  aviso.textContent = mensagem;
  caixa.appendChild(aviso);
  setTimeout(() => aviso.remove(), 3800);
}

// ---------- Lightbox (tela cheia para fotos) ----------
function abrirLightbox(fotos, indiceInicial = 0) {
  if (!fotos || !fotos.length) return;
  fecharLightbox();
  let atual = Math.max(0, Math.min(fotos.length - 1, indiceInicial));
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Visualização de foto');
  el.innerHTML = `
    <button type="button" class="lightbox__fechar" aria-label="Fechar">${icone('x')}</button>
    ${fotos.length > 1 ? `<button type="button" class="lightbox__nav lightbox__nav--esq" aria-label="Anterior">${icone('esquerda')}</button>` : ''}
    <figure class="lightbox__figura">
      <img class="lightbox__img" src="" alt="">
      <figcaption class="lightbox__rodape">
        <span class="lightbox__legenda"></span>
        ${fotos.length > 1 ? '<span class="lightbox__contador"></span>' : ''}
      </figcaption>
    </figure>
    ${fotos.length > 1 ? `<button type="button" class="lightbox__nav lightbox__nav--dir" aria-label="Próxima">${icone('direita')}</button>` : ''}`;

  const img = el.querySelector('.lightbox__img');
  const leg = el.querySelector('.lightbox__legenda');
  const cont = el.querySelector('.lightbox__contador');

  const atualizar = () => {
    const f = fotos[atual];
    img.src = f.caminho;
    img.alt = f.legenda || `Foto ${atual + 1} de ${fotos.length}`;
    leg.textContent = f.legenda || '';
    if (cont) cont.textContent = `${atual + 1} / ${fotos.length}`;
  };
  atualizar();

  const onTecla = (e) => {
    if (e.key === 'Escape') { e.stopImmediatePropagation(); fecharLightbox(); }
    if (e.key === 'ArrowRight' && fotos.length > 1) { atual = (atual + 1) % fotos.length; atualizar(); }
    if (e.key === 'ArrowLeft' && fotos.length > 1) { atual = (atual - 1 + fotos.length) % fotos.length; atualizar(); }
  };
  el._onTecla = onTecla;
  document.addEventListener('keydown', onTecla, true);

  el.addEventListener('click', (e) => { if (e.target === el) fecharLightbox(); });
  el.querySelector('.lightbox__fechar').addEventListener('click', fecharLightbox);
  el.querySelector('.lightbox__nav--esq')?.addEventListener('click', () => { atual = (atual - 1 + fotos.length) % fotos.length; atualizar(); });
  el.querySelector('.lightbox__nav--dir')?.addEventListener('click', () => { atual = (atual + 1) % fotos.length; atualizar(); });
  document.body.appendChild(el);
}
function fecharLightbox() {
  const el = document.querySelector('.lightbox');
  if (!el) return;
  if (el._onTecla) document.removeEventListener('keydown', el._onTecla, true);
  el.remove();
}

// ---------- Modal ----------
let aoFecharModalAtual = null;

function abrirModal(html, { estreita = false, aoFechar = null } = {}) {
  fecharModal({ silencioso: true });
  aoFecharModalAtual = aoFechar;
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.innerHTML = `
    <div class="modal__caixa ${estreita ? 'modal__caixa--estreita' : ''}" role="dialog" aria-modal="true">
      <button type="button" class="modal__fechar" aria-label="Fechar">${icone('x')}</button>
      ${html}
    </div>`;
  modal.addEventListener('click', (e) => { if (e.target === modal) fecharModal(); });
  modal.querySelector('.modal__fechar').addEventListener('click', () => fecharModal());
  document.body.appendChild(modal);
  document.body.style.overflow = 'hidden';
  return modal.querySelector('.modal__caixa');
}
function fecharModal({ silencioso = false } = {}) {
  const existe = document.querySelector('.modal');
  if (existe) existe.remove();
  document.body.style.overflow = '';
  const cb = aoFecharModalAtual;
  aoFecharModalAtual = null;
  if (!silencioso && existe && cb) cb();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (document.querySelector('.lightbox')) fecharLightbox();
    else fecharModal();
  }
});

function confirmar(pergunta, textoBotao = 'Confirmar') {
  return new Promise((resolve) => {
    let respondeu = false;
    const caixa = abrirModal(`
      <h3 style="font-size:22px;font-weight:500;margin-bottom:10px">${esc(pergunta)}</h3>
      <p class="texto-suave">Essa ação não pode ser desfeita.</p>
      <div class="linha-flex" style="justify-content:flex-end;margin-top:26px">
        <button type="button" class="botao" data-r="nao">Cancelar</button>
        <button type="button" class="botao botao--claro" data-r="sim">${esc(textoBotao)}</button>
      </div>`, { estreita: true, aoFechar: () => { if (!respondeu) resolve(false); } });
    caixa.addEventListener('click', (e) => {
      const r = e.target.closest('[data-r]');
      if (r) { respondeu = true; fecharModal({ silencioso: true }); resolve(r.dataset.r === 'sim'); }
    });
  });
}

// ---------- Cabeçalho e rodapé ----------
const PAGINAS = [
  ['/', 'Início'],
  ['/como-funciona', 'Como funciona'],
  ['/portfolio', 'Portfólio'],
  ['/vagas', 'Vagas'],
];

async function executarLogout() {
  try { await api('/auth/logout', { metodo: 'POST' }); } catch { /* sem problema */ }
  const eraAdmin = sessao.usuario?.tipo === 'admin';
  sessao.limpar();
  location.href = eraAdmin ? '/admin' : '/';
}

function montarCabecalho() {
  const alvo = document.getElementById('topo');
  if (!alvo) return;
  const atual = location.pathname.replace(/\.html$/, '').replace(/\/index$/, '/') || '/';
  const u = sessao.usuario;

  const acoes = u
    ? `<span class="topo__usuario">Olá, ${esc(u.nome.split(' ')[0])}</span>
       ${u.tipo !== 'admin' ? `<a class="botao botao--pequeno botao-icone" href="/painel#mensagens" title="Mensagens" aria-label="Mensagens">
         ${icone('chat')}<span class="selo oculto" id="selo-mensagens"></span></a>` : ''}
       <a class="botao botao--pequeno botao--claro" href="${u.tipo === 'admin' ? '/dashboard' : '/painel'}">
         ${u.tipo === 'admin' ? icone('grafico') + ' Dashboard' : 'Meu painel'}</a>
       <button type="button" class="botao botao--pequeno topo__sair" id="botao-sair" title="Sair" aria-label="Sair">${icone('sair')}</button>`
    : `<a class="botao botao--pequeno topo__entrar" href="/login">Entrar</a>
       <a class="botao botao--pequeno botao--claro" href="/cadastro">Cadastre-se</a>`;

  // Ações replicadas dentro do menu mobile (para nenhuma ação sumir em telas pequenas)
  const acoesMobile = u
    ? `<div class="menu__conta">
         <span class="menu__saudacao">Olá, ${esc(u.nome.split(' ')[0])}</span>
         ${u.tipo !== 'admin' ? `<a href="/painel#mensagens">${icone('chat')} Mensagens <span class="selo-inline oculto" id="selo-mensagens-mobile"></span></a>` : ''}
         <a href="${u.tipo === 'admin' ? '/dashboard' : '/painel'}">${u.tipo === 'admin' ? icone('grafico') + ' Dashboard' : icone('usuario') + ' Meu painel'}</a>
         <button type="button" class="menu__sair" data-sair>${icone('sair')} Sair da conta</button>
       </div>`
    : `<div class="menu__conta">
         <a href="/login">${icone('usuario')} Entrar</a>
         <a href="/cadastro">${icone('mais')} Criar conta grátis</a>
       </div>`;

  alvo.innerHTML = `
    <div class="container topo__barra">
      <a class="marca" href="/" aria-label="ANTI CLT, página inicial">
        <img class="marca__simbolo" src="/img/logo-simbolo.svg" alt="">
        <span class="marca__texto">
          <span class="marca__nome">ANTI<b>CLT</b></span>
          <span class="marca__sub">DIÁRIAS &amp; SERVIÇOS</span>
        </span>
      </a>
      <nav class="menu" id="menu" aria-label="Principal">
        ${PAGINAS.map(([href, nome]) => `<a href="${href}" class="${atual === href ? 'ativo' : ''}">${nome}</a>`).join('')}
        ${acoesMobile}
      </nav>
      <div class="topo__acoes">
        ${acoes}
        <button type="button" class="botao-menu" id="botao-menu" aria-label="Abrir menu" aria-expanded="false">${icone('menu')}</button>
      </div>
    </div>`;

  const menuEl = document.getElementById('menu');
  const btnMenu = document.getElementById('botao-menu');
  btnMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    const aberto = menuEl.classList.toggle('aberto');
    btnMenu.setAttribute('aria-expanded', String(aberto));
  });
  document.addEventListener('click', (e) => {
    if (menuEl.classList.contains('aberto') && !menuEl.contains(e.target) && e.target !== btnMenu) {
      menuEl.classList.remove('aberto');
      btnMenu.setAttribute('aria-expanded', 'false');
    }
  });
  document.getElementById('botao-sair')?.addEventListener('click', executarLogout);
  menuEl.querySelector('[data-sair]')?.addEventListener('click', executarLogout);

  // Contador de mensagens não lidas (pausa quando a aba está oculta para economizar chamadas serverless)
  if (u && u.tipo !== 'admin') {
    const atualizarSelo = async () => {
      if (document.hidden) return;
      try {
        const { total } = await api('/conversas/nao-lidas');
        const texto = total > 9 ? '9+' : String(total);
        ['selo-mensagens', 'selo-mensagens-mobile'].forEach((id) => {
          const selo = document.getElementById(id);
          if (!selo) return;
          selo.textContent = texto;
          selo.classList.toggle('oculto', !total);
        });
      } catch { /* sem conexão: tenta de novo depois */ }
    };
    atualizarSelo();
    setInterval(atualizarSelo, 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) atualizarSelo(); });
    window.atualizarSeloMensagens = atualizarSelo;
  }

  const marcarRolagem = () => alvo.classList.toggle('rolou', window.scrollY > 10);
  window.addEventListener('scroll', marcarRolagem, { passive: true });
  marcarRolagem();
}

function montarRodape() {
  const alvo = document.getElementById('rodape');
  if (!alvo) return;
  alvo.innerHTML = `
    <div class="container">
      <div class="rodape__grade">
        <div>
          <a class="marca" href="/" style="margin-bottom:16px">
            <img class="marca__simbolo" src="/img/logo-simbolo.svg" alt="">
            <span class="marca__texto">
              <span class="marca__nome">ANTI<b>CLT</b></span>
              <span class="marca__sub">DIÁRIAS &amp; SERVIÇOS</span>
            </span>
          </a>
          <p style="max-width:34ch">Portal que aproxima quem precisa de um serviço de quem sabe fazer. Contato direto, sem intermediário.</p>
        </div>
        <div><h4>Plataforma</h4><ul>
          <li><a href="/portfolio">Portfólio</a></li><li><a href="/vagas">Vagas de diária</a></li><li><a href="/como-funciona">Como funciona</a></li></ul></div>
        <div><h4>Conta</h4><ul>
          <li><a href="/cadastro">Criar conta</a></li><li><a href="/login">Entrar</a></li><li><a href="/painel">Meu painel</a></li></ul></div>
        <div><h4>Projeto</h4><ul>
          <li><a href="/privacidade">Termos e privacidade</a></li><li><a href="/docs">Documentação da API</a></li><li>Porto Velho - RO</li></ul></div>
      </div>
      <div class="rodape__base">
        <span>© ${new Date().getFullYear()} ANTI CLT · Projeto acadêmico</span>
        <span>Dados e imagens de exemplo são fictícios. · <a href="/admin">Administração</a></span>
      </div>
    </div>`;
}

// Botão discreto "Voltar ao topo" em páginas longas
function montarVoltarTopo() {
  if (document.body.classList.contains('pagina-admin')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'voltar-topo oculto';
  btn.setAttribute('aria-label', 'Voltar ao topo');
  btn.title = 'Voltar ao topo';
  btn.innerHTML = icone('subir');
  btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  document.body.appendChild(btn);
  const atualizar = () => btn.classList.toggle('oculto', window.scrollY < 520);
  window.addEventListener('scroll', atualizar, { passive: true });
  atualizar();
}

// Bloqueia a página para quem não está logado (ou não é do tipo certo)
function exigirSessao(...tipos) {
  const u = sessao.usuario;
  if (!u || !sessao.token) {
    // A dashboard tem login próprio (/admin); o resto usa o login público
    location.href = tipos.length === 1 && tipos[0] === 'admin'
      ? '/admin'
      : `/login?voltar=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
    return null;
  }
  if (tipos.length && !tipos.includes(u.tipo)) {
    location.href = u.tipo === 'admin' ? '/dashboard' : '/painel';
    return null;
  }
  return u;
}

// Troca <i data-icone="nome"></i> pelo SVG do ícone (usado no HTML estático)
function desenharIcones(raiz = document) {
  raiz.querySelectorAll('i[data-icone]').forEach((el) => {
    el.outerHTML = icone(el.dataset.icone);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  montarCabecalho();
  montarRodape();
  montarVoltarTopo();
  desenharIcones();
});
