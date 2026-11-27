// Painel do usuário logado.
// Prestador: perfil (progresso + disponibilidade), fotos (reordenar, capa, legenda), vagas de interesse, chat, avaliações e conta.
// Cliente (contratante): CRUD das vagas (com valor estimado), interessados (ver perfil + selecionar), chat, favoritos e conta.

const eu = exigirSessao('prestador', 'contratante');
const elConteudo = document.getElementById('conteudo');
const elLateral = document.getElementById('lateral');
let categoriasPainel = [];

const SECOES = eu?.tipo === 'prestador'
  ? [['perfil', 'usuario', 'Meu perfil'], ['fotos', 'imagem', 'Fotos'], ['interesses', 'maleta', 'Minhas vagas'],
     ['mensagens', 'chat', 'Mensagens'], ['avaliacoes', 'estrela', 'Avaliações'], ['conta', 'escudo', 'Conta']]
  : [['vagas', 'maleta', 'Minhas vagas'], ['mensagens', 'chat', 'Mensagens'], ['favoritos', 'coracao', 'Favoritos'], ['conta', 'escudo', 'Conta']];
let pararChat = null; // desliga polling + listener do chat ao trocar de seção

function cabecalhoSecao(titulo, subtitulo, acao = '') {
  return `<header><div><h1 class="painel__titulo">${titulo}</h1><p class="texto-suave" style="margin:0">${subtitulo}</p></div>${acao}</header>`;
}

function irPara(secao) {
  if (pararChat) { pararChat(); pararChat = null; }
  elLateral.querySelectorAll('button').forEach((b) => b.classList.toggle('ativo', b.dataset.secao === secao));
  history.replaceState(null, '', `${location.search}#${secao}`);
  const secoes = {
    perfil: secaoPerfil, fotos: secaoFotos, interesses: secaoInteresses, vagas: secaoVagas, conta: secaoConta,
    mensagens: secaoMensagens, favoritos: secaoFavoritos, avaliacoes: secaoAvaliacoes,
  };
  secoes[secao]().catch((erro) => { elConteudo.innerHTML = `<div class="vazio">${esc(erro.message)}</div>`; });
}

// =============== PRESTADOR ===============
function htmlProgressoPerfil(p, campos) {
  const temCampos = campos.length === 0 || campos.every((c) => {
    if (!c.obrigatorio) return true;
    const v = p.dados_especificos?.[c.chave];
    return Array.isArray(v) ? v.length > 0 : !!v;
  });
  const itens = [
    ['Descrição do trabalho', !!(p.bio && p.bio.length >= 20)],
    ['Bairro informado', !!p.bairro],
    ['WhatsApp cadastrado', !!p.whatsapp],
    ['Instagram', !!p.instagram],
    ['3+ fotos no portfólio', (p.fotos?.length || 0) >= 3],
    ['Dados da área', temCampos],
  ];
  const feitos = itens.filter(([, ok]) => ok).length;
  const pct = Math.round((feitos / itens.length) * 100);
  return `
    <div class="cartao progresso-perfil">
      <div class="linha-flex entre">
        <strong style="font-weight:500">Completude do perfil</strong>
        <span class="texto-suave" style="font-variant-numeric:tabular-nums">${pct}% (${feitos}/${itens.length})</span>
      </div>
      <div class="progresso-perfil__trilho"><div class="progresso-perfil__barra" style="width:${pct}%"></div></div>
      <div class="progresso-perfil__itens">
        ${itens.map(([nome, ok]) => `<span class="${ok ? 'ok' : ''}">${ok ? '✓ ' : '+ '}${esc(nome)}</span>`).join('')}
      </div>
    </div>`;
}

async function secaoPerfil() {
  elConteudo.innerHTML = '<p class="carregando">Carregando perfil…</p>';
  const p = await api('/prestadores/eu/perfil');
  let campos = await api(`/categorias/${p.categoria_id}/campos`);

  const linkDireto = `${location.origin}/portfolio?prestador=${p.id}`;

  elConteudo.innerHTML = `
    ${cabecalhoSecao('Meu perfil', 'O que aparece para quem visita o portfólio.',
      `<div class="linha-flex">
        <button type="button" class="botao botao--pequeno" id="copiar-meu-link">${icone('link')} Copiar link</button>
        <a class="botao botao--pequeno" href="/portfolio?prestador=${p.id}" target="_blank">${icone('olho')} Ver no portfólio</a>
      </div>`)}
    ${htmlProgressoPerfil(p, campos)}
    <form class="cartao" id="form-perfil" novalidate>
      <label class="toggle-linha">
        <div>
          <strong style="font-weight:500;display:block">Disponível para diárias</strong>
          <span class="texto-fraco">Quando desligado, seu perfil aparece como "Agenda sob consulta".</span>
        </div>
        <input type="checkbox" name="disponivel" ${p.disponivel ? 'checked' : ''}>
      </label>
      <div class="linha-campos">
        <div class="campo"><label for="nome">Nome</label><input class="entrada" id="nome" name="nome" value="${esc(p.nome)}"></div>
        <div class="campo"><label for="categoria">Área</label>
          <select class="entrada" id="categoria" name="categoria">
            ${categoriasPainel.map((c) => `<option value="${c.id}" ${c.id === p.categoria_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
          </select></div>
      </div>
      <div class="campo"><label for="titulo">Título do perfil</label><input class="entrada" id="titulo" name="titulo" value="${esc(p.titulo)}"></div>
      <div class="linha-campos">
        <div class="campo"><label for="bairro">Bairro</label><input class="entrada" id="bairro" name="bairro" value="${esc(p.bairro || '')}"></div>
        <div class="campo"><label for="anos">Anos de experiência</label><input class="entrada" type="number" min="0" max="60" id="anos" name="anos" value="${p.anos_experiencia}"></div>
      </div>
      <div class="linha-campos">
        <div class="campo"><label for="whatsapp">WhatsApp</label><input class="entrada" id="whatsapp" name="whatsapp" value="${esc(formatarTelefone(p.whatsapp))}" inputmode="tel"></div>
        <div class="campo"><label for="instagram">Instagram</label><input class="entrada" id="instagram" name="instagram" value="${p.instagram ? '@' + esc(p.instagram) : ''}"></div>
      </div>
      <div class="campo"><label for="bio">Sobre o seu trabalho</label><textarea class="entrada" id="bio" name="bio">${esc(p.bio || '')}</textarea></div>
      <div class="bloco-form"><h2 id="titulo-especificos">Específico da área</h2><div id="especificos">${htmlCamposCategoria(campos, p.dados_especificos)}</div></div>
      <div class="linha-flex" style="justify-content:flex-end;margin-top:10px"><button class="botao botao--claro" type="submit">Salvar alterações</button></div>
    </form>`;

  document.getElementById('copiar-meu-link').addEventListener('click', () => copiarTexto(linkDireto, 'Link do seu perfil copiado!'));

  const form = document.getElementById('form-perfil');
  aplicarMascaraTelefone(form.whatsapp);

  // Trocou a área? Carrega as perguntas da nova área
  form.categoria.addEventListener('change', async () => {
    campos = await api(`/categorias/${form.categoria.value}/campos`);
    document.getElementById('especificos').innerHTML = htmlCamposCategoria(campos);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Salvando…';
    try {
      const atualizado = await api('/prestadores/eu/perfil', {
        metodo: 'PUT',
        corpo: {
          nome: form.nome.value, categoria_id: Number(form.categoria.value), titulo: form.titulo.value,
          bairro: form.bairro.value, anos_experiencia: form.anos.value, whatsapp: form.whatsapp.value,
          instagram: form.instagram.value, bio: form.bio.value, disponivel: form.disponivel.checked,
          dados_especificos: lerCamposCategoria(form, campos),
        },
      });
      sessao.atualizarUsuario({ ...sessao.usuario, nome: atualizado.nome });
      avisar('Perfil atualizado.');
      secaoPerfil();
    } catch (erro) {
      avisar(erro.message, 'erro');
      btn.disabled = false;
      btn.textContent = 'Salvar alterações';
    }
  });
}

async function secaoFotos() {
  const p = await api('/prestadores/eu/perfil');
  const fotos = p.fotos || [];
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Fotos', `${fotos.length} de 8 fotos. A primeira foto é a capa do seu cartão no portfólio.`)}
    <div class="fotos-grade">
      ${fotos.map((f, idx) => `
        <div class="foto-item" data-foto-id="${f.id}">
          <img src="${esc(f.caminho)}" alt="${esc(f.legenda || '')}">
          ${idx === 0 ? '<span class="foto-item__capa">Capa</span>' : ''}
          <button type="button" data-apagar="${f.id}" aria-label="Apagar foto" title="Apagar foto">${icone('lixo')}</button>
          <div class="foto-item__barra">
            <button type="button" data-mover="${idx}" data-dir="-1" title="Mover para esquerda" aria-label="Mover para esquerda" ${idx === 0 ? 'disabled' : ''}>${icone('esquerda')}</button>
            <button type="button" data-mover="${idx}" data-dir="1" title="Mover para direita" aria-label="Mover para direita" ${idx === fotos.length - 1 ? 'disabled' : ''}>${icone('direita')}</button>
            ${idx > 0 ? `<button type="button" data-capa="${idx}" title="Definir como capa" aria-label="Definir como capa">${icone('estrela')}</button>` : ''}
            <button type="button" data-legenda="${f.id}" title="Editar legenda" aria-label="Editar legenda" style="margin-left:auto">${icone('editar')}</button>
          </div>
        </div>`).join('')}
      ${fotos.length < 8 ? `
        <label class="foto-enviar">
          ${icone('upload')} Adicionar foto<br><span class="dica">PNG, JPG ou WEBP</span>
          <input type="file" id="nova-foto" accept="image/png,image/jpeg,image/webp" hidden>
        </label>` : ''}
    </div>
    <h2 style="font-size:16px;font-weight:500;margin:40px 0 14px">Prévia no portfólio</h2>
    <div style="max-width:340px" class="post">${htmlCarrossel(fotos, p.nome, { mostrarLegenda: true, ampliar: true })}</div>`;
  ativarCarrosseis(elConteudo);

  async function salvarOrdem(novaLista) {
    try {
      await api('/prestadores/eu/fotos/ordem', { metodo: 'PUT', corpo: { ids: novaLista.map((f) => f.id) } });
      avisar('Ordem das fotos atualizada.');
      secaoFotos();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }

  document.getElementById('nova-foto')?.addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    if (!arquivo) return;
    try {
      const imagem = await lerImagem(arquivo);
      await api('/prestadores/eu/fotos', { metodo: 'POST', corpo: { imagem } });
      avisar('Foto adicionada.');
      secaoFotos();
    } catch (erro) { avisar(erro.message, 'erro'); }
  });

  elConteudo.querySelectorAll('[data-mover]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.mover);
    const j = i + Number(b.dataset.dir);
    if (j < 0 || j >= fotos.length) return;
    const copia = [...fotos];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    salvarOrdem(copia);
  }));

  elConteudo.querySelectorAll('[data-capa]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.capa);
    const copia = [...fotos];
    const [escolhida] = copia.splice(i, 1);
    copia.unshift(escolhida);
    salvarOrdem(copia);
  }));

  elConteudo.querySelectorAll('[data-legenda]').forEach((b) => b.addEventListener('click', () => {
    const foto = fotos.find((f) => f.id === Number(b.dataset.legenda));
    if (!foto) return;
    const caixa = abrirModal(`
      <h2 style="font-size:22px;font-weight:500">Legenda da foto</h2>
      <p class="texto-suave">Descreva brevemente o serviço mostrado nessa imagem (aparece no perfil e na tela cheia).</p>
      <form id="form-legenda">
        <div class="campo">
          <label for="f-legenda">Legenda <span class="dica">(até 120 caracteres)</span></label>
          <input class="entrada" id="f-legenda" name="legenda" maxlength="120" value="${esc(foto.legenda || '')}" placeholder="Ex.: Troca completa de quadro de distribuição">
        </div>
        <div class="linha-flex" style="justify-content:flex-end">
          <button type="button" class="botao" id="cancelar-legenda">Cancelar</button>
          <button type="submit" class="botao botao--claro">Salvar legenda</button>
        </div>
      </form>`, { estreita: true });
    caixa.querySelector('#cancelar-legenda').addEventListener('click', () => fecharModal());
    caixa.querySelector('#form-legenda').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/prestadores/eu/fotos/${foto.id}`, { metodo: 'PATCH', corpo: { legenda: e.target.legenda.value } });
        fecharModal();
        avisar('Legenda salva.');
        secaoFotos();
      } catch (erro) { avisar(erro.message, 'erro'); }
    });
  }));

  elConteudo.querySelectorAll('[data-apagar]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Apagar esta foto?', 'Apagar'))) return;
    try {
      await api(`/prestadores/eu/fotos/${b.dataset.apagar}`, { metodo: 'DELETE' });
      avisar('Foto apagada.');
      secaoFotos();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
}

async function secaoInteresses() {
  const lista = await api('/prestadores/eu/interesses');
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Minhas vagas', 'Vagas em que você demonstrou interesse e retorno dos clientes.', '<a class="botao botao--claro botao--pequeno" href="/vagas">Procurar vagas</a>')}
    ${lista.length === 0 ? '<div class="vazio">Você ainda não demonstrou interesse em nenhuma vaga.</div>' : `
    <div class="tabela-caixa"><table class="tabela">
      <thead><tr><th>Vaga</th><th>Cliente</th><th>Data</th><th>Retorno</th><th>Situação</th><th></th></tr></thead>
      <tbody>${lista.map((i) => {
        const etqData = i.status === 'aberta' ? etiquetaDataVaga(i.data_servico) : null;
        return `
        <tr>
          <td>${esc(i.titulo)}<br><span class="texto-fraco">${esc(i.bairro || '')}${i.valor_estimado ? ` · ${esc(i.valor_estimado)}` : ''}</span></td>
          <td>${esc(i.contratante)}</td>
          <td>${formatarData(i.data_servico)} ${i.horario ? `<span class="texto-fraco">· ${esc(i.horario)}</span>` : ''}${etqData ? ` <span class="etiqueta ${etqData.classe}" style="margin-left:4px">${esc(etqData.texto)}</span>` : ''}</td>
          <td>${i.status_interesse === 'selecionado'
            ? `<span class="etiqueta etiqueta--ok">${icone('check')} Selecionado</span>`
            : '<span class="etiqueta">Enviado</span>'}</td>
          <td><span class="etiqueta ${i.status === 'aberta' ? 'etiqueta--ok' : 'etiqueta--off'}">${i.status}</span></td>
          <td class="num"><div class="linha-flex" style="justify-content:flex-end;flex-wrap:nowrap">
            <button type="button" class="botao botao--pequeno" data-conversar-vaga="${i.vaga_id}" title="Mensagem ao cliente">${icone('chat')}</button>
            ${i.status === 'aberta' && i.status_interesse !== 'selecionado' ? `<button type="button" class="botao botao--pequeno" data-desistir="${i.vaga_id}">Retirar</button>` : ''}
          </div></td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`}`;

  elConteudo.querySelectorAll('[data-conversar-vaga]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const { id } = await api('/conversas', { metodo: 'POST', corpo: { vaga_id: Number(b.dataset.conversarVaga) } });
      history.replaceState(null, '', `?conversa=${id}#mensagens`);
      irPara('mensagens');
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));

  elConteudo.querySelectorAll('[data-desistir]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Retirar seu interesse nesta vaga?', 'Retirar'))) return;
    try {
      await api(`/vagas/${b.dataset.desistir}/interesse`, { metodo: 'DELETE' });
      avisar('Interesse retirado.');
      secaoInteresses();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
}

// =============== CONTRATANTE ===============
async function secaoVagas() {
  const vagas = await api('/vagas/minhas');
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Minhas vagas', 'Publique, edite, encerre e escolha entre os prestadores interessados.',
      `<button type="button" class="botao botao--claro" id="nova-vaga">${icone('mais')} Nova vaga</button>`)}
    ${vagas.length === 0 ? '<div class="vazio">Você ainda não publicou vagas.</div>' : `
    <div class="tabela-caixa"><table class="tabela">
      <thead><tr><th>Vaga</th><th>Categoria</th><th>Data</th><th>Valor</th><th>Situação</th><th class="num">Interessados</th><th></th></tr></thead>
      <tbody>${vagas.map((v) => {
        const etqData = v.status === 'aberta' ? etiquetaDataVaga(v.data_servico) : null;
        return `
        <tr>
          <td>${esc(v.titulo)}<br><span class="texto-fraco">${esc(v.bairro || '')}</span></td>
          <td>${esc(v.categoria_nome)}</td>
          <td>${formatarData(v.data_servico)}${etqData ? ` <span class="etiqueta ${etqData.classe}" style="margin-left:4px">${esc(etqData.texto)}</span>` : ''}</td>
          <td class="texto-suave">${esc(v.valor_estimado || '—')}</td>
          <td><span class="etiqueta ${v.status === 'aberta' ? 'etiqueta--ok' : 'etiqueta--off'}">${v.status}</span></td>
          <td class="num"><button type="button" class="botao botao--pequeno" data-ver="${v.id}" ${v.total_interessados ? '' : 'disabled'}>${icone('usuario')} ${v.total_interessados}${v.selecionados ? ' · ★' : ''}</button></td>
          <td class="num">
            <div class="linha-flex" style="justify-content:flex-end;flex-wrap:nowrap">
              <button type="button" class="botao botao--pequeno" data-editar="${v.id}" title="Editar">${icone('editar')}</button>
              <button type="button" class="botao botao--pequeno" data-status="${v.id}">${v.status === 'aberta' ? 'Encerrar' : 'Reabrir'}</button>
              <button type="button" class="botao botao--pequeno botao--perigo" data-excluir="${v.id}" title="Excluir">${icone('lixo')}</button>
            </div>
          </td>
        </tr>`;
      }).join('')}</tbody>
    </table></div>`}`;

  document.getElementById('nova-vaga').addEventListener('click', () => formularioVaga());
  const acharVaga = (id) => vagas.find((v) => v.id === Number(id));

  elConteudo.querySelectorAll('[data-editar]').forEach((b) => b.addEventListener('click', () => formularioVaga(acharVaga(b.dataset.editar))));
  elConteudo.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => verInteressados(acharVaga(b.dataset.ver))));
  elConteudo.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', async () => {
    const v = acharVaga(b.dataset.status);
    try {
      await api(`/vagas/${v.id}`, { metodo: 'PUT', corpo: { status: v.status === 'aberta' ? 'encerrada' : 'aberta' } });
      avisar(v.status === 'aberta' ? 'Vaga encerrada.' : 'Vaga reaberta.');
      secaoVagas();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
  elConteudo.querySelectorAll('[data-excluir]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmar('Excluir esta vaga?', 'Excluir'))) return;
    try {
      await api(`/vagas/${b.dataset.excluir}`, { metodo: 'DELETE' });
      avisar('Vaga excluída.');
      secaoVagas();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
}

function formularioVaga(vaga) {
  const caixa = abrirModal(`
    <h2 style="font-size:24px;font-weight:500">${vaga ? 'Editar vaga' : 'Nova vaga de diária'}</h2>
    <p class="texto-suave">Prestadores da categoria escolhida verão a vaga na página de vagas.</p>
    <div id="msg-vaga"></div>
    <form id="form-vaga" novalidate>
      <div class="campo"><label for="v-titulo">Título</label><input class="entrada" id="v-titulo" name="titulo" value="${esc(vaga?.titulo || '')}" placeholder="Ex.: Troca de fiação da cozinha"></div>
      <div class="linha-campos">
        <div class="campo"><label for="v-cat">Categoria</label>
          <select class="entrada" id="v-cat" name="categoria_id">
            <option value="">Selecione…</option>
            ${categoriasPainel.map((c) => `<option value="${c.id}" ${vaga?.categoria_id === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}
          </select></div>
        <div class="campo"><label for="v-valor">Valor estimado <span class="dica">(opcional)</span></label>
          <input class="entrada" id="v-valor" name="valor_estimado" maxlength="60" value="${esc(vaga?.valor_estimado || '')}" placeholder="Ex.: R$ 180/diária ou A combinar"></div>
      </div>
      <div class="linha-campos">
        <div class="campo"><label for="v-data">Data</label><input class="entrada" type="date" id="v-data" name="data_servico" value="${esc(vaga?.data_servico || '')}"></div>
        <div class="campo"><label for="v-hora">Horário</label><input class="entrada" id="v-hora" name="horario" value="${esc(vaga?.horario || '')}" placeholder="Ex.: 08h às 17h"></div>
      </div>
      <div class="campo"><label for="v-bairro">Bairro</label><input class="entrada" id="v-bairro" name="bairro" value="${esc(vaga?.bairro || '')}"></div>
      <div class="campo"><label for="v-desc">Descrição</label><textarea class="entrada" id="v-desc" name="descricao" placeholder="O que precisa ser feito, materiais, observações.">${esc(vaga?.descricao || '')}</textarea></div>
      <div class="linha-flex" style="justify-content:flex-end"><button class="botao botao--claro" type="submit">${vaga ? 'Salvar' : 'Publicar vaga'}</button></div>
    </form>`, { estreita: true });

  caixa.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('[type="submit"]');
    const textoOriginal = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Salvando…';
    const corpo = {
      titulo: f.titulo.value, categoria_id: Number(f.categoria_id.value), valor_estimado: f.valor_estimado.value,
      data_servico: f.data_servico.value, horario: f.horario.value, bairro: f.bairro.value, descricao: f.descricao.value,
    };
    try {
      await api(vaga ? `/vagas/${vaga.id}` : '/vagas', { metodo: vaga ? 'PUT' : 'POST', corpo });
      fecharModal();
      avisar(vaga ? 'Vaga atualizada.' : 'Vaga publicada.');
      secaoVagas();
    } catch (erro) {
      caixa.querySelector('#msg-vaga').innerHTML = `<div class="alerta alerta--erro">${esc(erro.message)}</div>`;
      btn.disabled = false;
      btn.textContent = textoOriginal;
    }
  });
}

// Abre prévia completa do perfil de um prestador interessado sem sair do painel
async function verPerfilRapido(prestadorId, vagaRetorno) {
  const p = await api(`/prestadores/${prestadorId}`);
  const campos = await api(`/categorias/${p.categoria_id}/campos`).catch(() => []);
  const detalhes = campos.map((c) => {
    const valor = p.dados_especificos?.[c.chave];
    if (!valor || (Array.isArray(valor) && !valor.length)) return '';
    return `<div><dt>${esc(c.rotulo)}</dt><dd>${Array.isArray(valor)
      ? `<div class="chips">${valor.map((v) => `<span class="chip">${esc(v)}</span>`).join('')}</div>`
      : esc(valor)}</dd></div>`;
  }).join('');

  const caixa = abrirModal(`
    <div class="perfil-modal">
      ${htmlCarrossel(p.fotos, p.nome, { mostrarLegenda: true, ampliar: true })}
      <div class="perfil-modal__info">
        <button type="button" class="voltar" id="voltar-interessados" style="margin-bottom:4px">${icone('esquerda')} Voltar aos interessados</button>
        <div class="linha-flex">
          <div class="avatar avatar--grande">${esc(iniciais(p.nome))}</div>
          <div style="flex:1;min-width:0">
            <span class="etiqueta">${esc(p.categoria_nome)}</span>
            <h2 style="font-size:24px;font-weight:500;margin:8px 0 0">${esc(p.nome)}</h2>
          </div>
        </div>
        <div>
          <div class="post__titulo">${esc(p.titulo)} · ${resumoNota(p.media_avaliacao, p.total_avaliacoes)}</div>
          <div class="post__local">${icone('pin')} ${esc(localizacaoPrestador(p.bairro, p.cidade))} · ${p.anos_experiencia} ano${p.anos_experiencia === 1 ? '' : 's'} de experiência</div>
        </div>
        ${p.bio ? `<p class="texto-suave" style="margin:0">${esc(p.bio)}</p>` : ''}
        <dl>${detalhes}</dl>
        <div class="linha-flex" style="margin-top:auto">
          <a class="botao botao--pequeno" href="/portfolio?prestador=${p.id}" target="_blank">${icone('olho')} Abrir no portfólio</a>
          ${p.whatsapp ? `<a class="botao botao--claro botao--pequeno" href="${linkWhatsapp(p.whatsapp)}" target="_blank" rel="noopener">${icone('whatsapp')} WhatsApp</a>` : ''}
        </div>
      </div>
    </div>`);
  ativarCarrosseis(caixa);
  caixa.querySelector('#voltar-interessados').addEventListener('click', () => verInteressados(vagaRetorno));
}

async function verInteressados(vaga) {
  const lista = await api(`/vagas/${vaga.id}/interessados`);
  const caixa = abrirModal(`
    <h2 style="font-size:24px;font-weight:500">Interessados</h2>
    <p class="texto-suave">${esc(vaga.titulo)} · clique em "Selecionar" para sinalizar o profissional escolhido.</p>
    <div style="display:grid;gap:10px;margin-top:18px">
      ${lista.map((i) => `
        <div class="cartao" style="padding:16px;display:grid;gap:12px">
          <div style="display:flex;align-items:center;gap:14px">
            <div class="avatar">${esc(iniciais(i.nome))}</div>
            <div style="flex:1;min-width:0">
              <div class="linha-flex" style="gap:8px">
                <strong style="font-weight:500">${esc(i.nome)}</strong>
                ${i.status === 'selecionado' ? `<span class="etiqueta etiqueta--ok">${icone('check')} Selecionado</span>` : ''}
              </div>
              <span class="texto-fraco">${esc(i.titulo)} · ${esc(i.bairro || 'Porto Velho')} · ${resumoNota(i.media_avaliacao, i.total_avaliacoes)}</span>
            </div>
          </div>
          ${i.mensagem ? `<div class="texto-suave" style="font-size:14px">"${esc(i.mensagem)}"</div>` : ''}
          <div class="linha-flex" style="justify-content:flex-end">
            <button type="button" class="botao botao--pequeno" data-ver-perfil="${i.prestador_id}">${icone('olho')} Ver perfil</button>
            <button type="button" class="botao botao--pequeno ${i.status === 'selecionado' ? '' : 'botao--claro'}" data-selecionar="${i.id}" data-status-atual="${i.status}">
              ${i.status === 'selecionado' ? 'Remover seleção' : icone('check') + ' Selecionar'}
            </button>
            <button type="button" class="botao botao--pequeno" data-conversar="${i.prestador_id}" title="Mensagem pelo site">${icone('chat')}</button>
            ${i.whatsapp ? `<a class="botao botao--pequeno" href="${linkWhatsapp(i.whatsapp, `Olá ${i.nome.split(' ')[0]}! Vi seu interesse na vaga "${vaga.titulo}" no ANTI CLT.`)}" target="_blank" rel="noopener">${icone('whatsapp')} WhatsApp</a>` : ''}
          </div>
        </div>`).join('')}
    </div>`, { estreita: true });

  caixa.querySelectorAll('[data-ver-perfil]').forEach((b) => b.addEventListener('click', () => {
    verPerfilRapido(Number(b.dataset.verPerfil), vaga).catch((erro) => avisar(erro.message, 'erro'));
  }));
  caixa.querySelectorAll('[data-selecionar]').forEach((b) => b.addEventListener('click', async () => {
    const proximo = b.dataset.statusAtual === 'selecionado' ? 'pendente' : 'selecionado';
    try {
      await api(`/vagas/${vaga.id}/interessados/${b.dataset.selecionar}`, { metodo: 'PATCH', corpo: { status: proximo } });
      avisar(proximo === 'selecionado' ? 'Prestador marcado como selecionado!' : 'Seleção removida.');
      verInteressados(vaga);
      secaoVagas();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
  caixa.querySelectorAll('[data-conversar]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const { id } = await api('/conversas', { metodo: 'POST', corpo: { prestador_id: Number(b.dataset.conversar) } });
      fecharModal();
      history.replaceState(null, '', `?conversa=${id}#mensagens`);
      irPara('mensagens');
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
}

// =============== CONTA (os dois tipos) ===============
async function secaoConta() {
  const { usuario } = await api('/auth/eu');
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Conta', 'Seus dados de acesso.')}
    <form class="cartao" id="form-conta" novalidate>
      <div class="linha-campos">
        <div class="campo"><label>Nome</label><input class="entrada" name="nome" value="${esc(usuario.nome)}"></div>
        <div class="campo"><label>Telefone</label><input class="entrada" name="telefone" value="${esc(formatarTelefone(usuario.telefone))}" inputmode="tel"></div>
      </div>
      <div class="campo"><label>E-mail</label><input class="entrada" value="${esc(usuario.email)}" disabled></div>
      <div class="bloco-form"><h2>Trocar senha</h2>
        <div class="linha-campos">
          <div class="campo"><label>Senha atual</label><input class="entrada" type="password" name="senha_atual" autocomplete="current-password"></div>
          <div class="campo"><label>Nova senha</label><input class="entrada" type="password" name="nova_senha" autocomplete="new-password"></div>
        </div>
      </div>
      <div class="linha-flex" style="justify-content:flex-end"><button class="botao botao--claro" type="submit">Salvar</button></div>
    </form>
    <div class="cartao" style="margin-top:20px;display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap">
      <div><h3 style="font-size:17px;font-weight:500;margin:0">Meus dados (LGPD)</h3><p class="texto-fraco" style="margin:0">Baixe uma cópia de tudo o que o ANTI CLT guarda sobre você. <a href="/privacidade" style="text-decoration:underline">Política de privacidade</a></p></div>
      <button type="button" class="botao" id="baixar-dados">${icone('baixar')} Baixar meus dados</button>
    </div>
    <div class="cartao" style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap">
      <div><h3 style="font-size:17px;font-weight:500;margin:0">Excluir conta</h3><p class="texto-fraco" style="margin:0">Apaga a conta, o perfil, as fotos e as vagas ligadas a ela.</p></div>
      <button type="button" class="botao botao--perigo" id="excluir-conta">${icone('lixo')} Excluir minha conta</button>
    </div>`;

  const formConta = document.getElementById('form-conta');
  aplicarMascaraTelefone(formConta.telefone);

  formConta.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Salvando…';
    try {
      const r = await api('/conta', { metodo: 'PUT', corpo: {
        nome: f.nome.value, telefone: f.telefone.value, senha_atual: f.senha_atual.value, nova_senha: f.nova_senha.value,
      } });
      sessao.atualizarUsuario({ ...sessao.usuario, nome: r.usuario.nome });
      f.senha_atual.value = f.nova_senha.value = '';
      avisar('Dados salvos.');
    } catch (erro) { avisar(erro.message, 'erro'); }
    finally { btn.disabled = false; btn.textContent = 'Salvar'; }
  });

  document.getElementById('baixar-dados').addEventListener('click', async () => {
    try { await baixarArquivo('/conta/dados', 'meus-dados-anticlt.json'); } catch (erro) { avisar(erro.message, 'erro'); }
  });

  document.getElementById('excluir-conta').addEventListener('click', async () => {
    if (!(await confirmar('Excluir sua conta definitivamente?', 'Excluir conta'))) return;
    try {
      await api('/conta', { metodo: 'DELETE' });
      sessao.limpar();
      location.href = '/';
    } catch (erro) { avisar(erro.message, 'erro'); }
  });
}

// =============== MENSAGENS (os dois tipos) ===============
async function secaoMensagens() {
  const lista = await api('/conversas');
  const escolhida = Number(parametro('conversa')) || lista[0]?.id;

  elConteudo.innerHTML = `
    ${cabecalhoSecao('Mensagens', eu.tipo === 'prestador' ? 'Conversas com clientes.' : 'Conversas com prestadores. Abra uma pelo botão "Enviar mensagem" no portfólio.',
      `<button type="button" class="botao botao--pequeno" id="atualizar-conversas" title="Atualizar lista de conversas">${icone('atualizar')} Atualizar</button>`)}
    ${lista.length === 0 ? `<div class="vazio">Nenhuma conversa ainda.${eu.tipo === 'contratante' ? ' <a href="/portfolio" style="text-decoration:underline">Ir ao portfólio</a>' : ''}</div>` : `
    <div class="chat">
      <div class="chat__lista" id="chat-lista">
        ${lista.map((c) => `
          <button type="button" class="chat__item ${c.id === escolhida ? 'ativo' : ''}" data-conversa="${c.id}">
            <div class="avatar">${esc(iniciais(c.com_quem))}</div>
            <div class="chat__item-texto"><strong>${esc(c.com_quem)}</strong><span>${esc(c.ultima || 'Sem mensagens ainda')}</span></div>
            ${c.nao_lidas && c.id !== escolhida ? `<span class="selo">${c.nao_lidas}</span>` : ''}
          </button>`).join('')}
      </div>
      <div class="chat__conversa" id="chat-conversa"></div>
    </div>`}`;

  document.getElementById('atualizar-conversas').addEventListener('click', () => secaoMensagens());
  if (!lista.length) return;

  document.getElementById('chat-lista').addEventListener('click', (e) => {
    const b = e.target.closest('[data-conversa]');
    if (!b) return;
    document.querySelectorAll('.chat__item').forEach((x) => x.classList.toggle('ativo', x === b));
    b.querySelector('.selo')?.remove();
    abrirChat(lista.find((c) => c.id === Number(b.dataset.conversa)));
  });
  abrirChat(lista.find((c) => c.id === escolhida) || lista[0]);
}

function abrirChat(conversa) {
  if (pararChat) pararChat();
  history.replaceState(null, '', `?conversa=${conversa.id}#mensagens`);
  const el = document.getElementById('chat-conversa');
  const linkPerfil = eu.tipo === 'contratante' && conversa.prestador_id
    ? `<a class="botao botao--pequeno" href="/portfolio?prestador=${conversa.prestador_id}" target="_blank" style="margin-left:auto">${icone('olho')} Ver perfil</a>`
    : '';

  el.innerHTML = `
    <div class="chat__cabeca">
      <div class="avatar">${esc(iniciais(conversa.com_quem))}</div>
      <div style="min-width:0"><strong style="font-weight:500">${esc(conversa.com_quem)}</strong><div class="texto-fraco">${esc(conversa.detalhe || '')}</div></div>
      ${linkPerfil}
    </div>
    <div class="chat__mensagens" id="chat-mensagens" aria-live="polite"></div>
    <form class="chat__enviar" id="chat-form">
      <label class="sr-only" for="chat-texto">Mensagem</label>
      <input class="entrada" id="chat-texto" autocomplete="off" maxlength="1000" placeholder="Escreva uma mensagem…">
      <button class="botao botao--claro" type="submit" aria-label="Enviar">${icone('enviar')}</button>
    </form>`;

  const caixa = document.getElementById('chat-mensagens');
  const idsExibidos = new Set();
  let ultimoId = 0;
  let ultimoDia = '';
  let buscando = false;

  const atualizarStatusLidas = (ultimaLida) => {
    if (!ultimaLida) return;
    caixa.querySelectorAll('.msg--minha[data-msg-id]').forEach((bolha) => {
      if (Number(bolha.dataset.msgId) <= ultimaLida) {
        const ic = bolha.querySelector('.msg__lida');
        if (ic && !ic.classList.contains('msg__lida--ok')) {
          ic.classList.add('msg__lida--ok');
          ic.title = 'Lida';
          ic.innerHTML = icone('checkDuplo');
        }
      }
    });
  };

  const desenhar = (msgs, ultimaLida = 0) => {
    const novas = msgs.filter((m) => !idsExibidos.has(m.id));
    if (!novas.length) {
      if (!ultimoId) caixa.innerHTML = '<div class="chat__vazio">Diga olá! As mensagens aparecem aqui.</div>';
      atualizarStatusLidas(ultimaLida);
      return;
    }
    if (!ultimoId) caixa.innerHTML = '';
    const perto = caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 80;
    let html = '';
    for (const m of novas) {
      idsExibidos.add(m.id);
      const dia = String(m.criado_em || '').slice(0, 10);
      if (dia && dia !== ultimoDia) {
        ultimoDia = dia;
        html += `<div class="chat__dia">${esc(rotuloDiaChat(dia))}</div>`;
      }
      const lida = m.lida || (ultimaLida && m.id <= ultimaLida);
      const selo = m.minha
        ? `<span class="msg__lida ${lida ? 'msg__lida--ok' : ''}" title="${lida ? 'Lida' : 'Enviada'}">${icone(lida ? 'checkDuplo' : 'check')}</span>`
        : '';
      html += `
        <div class="msg ${m.minha ? 'msg--minha' : ''}" data-msg-id="${m.id}">
          ${esc(m.texto)}
          <div class="msg__meta"><time>${formatarHora(m.criado_em) || formatarData(m.criado_em, true)}</time>${selo}</div>
        </div>`;
      ultimoId = Math.max(ultimoId, m.id);
    }
    caixa.insertAdjacentHTML('beforeend', html);
    atualizarStatusLidas(ultimaLida);
    if (perto || novas.some((m) => m.minha)) caixa.scrollTop = caixa.scrollHeight;
  };

  // Trava contra chamadas concorrentes (evita duplicação) + pausa em aba oculta (economiza Vercel)
  const buscar = async ({ forcar = false } = {}) => {
    if (buscando || (!forcar && document.hidden)) return;
    buscando = true;
    try {
      const r = await api(`/conversas/${conversa.id}/mensagens?depois=${ultimoId}&com_lidas=1`);
      desenhar(r.mensagens || [], r.ultima_lida_minha || 0);
      window.atualizarSeloMensagens?.();
    } catch { /* tenta de novo no próximo ciclo */ }
    finally { buscando = false; }
  };

  const aoVisibilidade = () => { if (!document.hidden) buscar({ forcar: true }); };
  document.addEventListener('visibilitychange', aoVisibilidade);
  buscar({ forcar: true }).then(() => { caixa.scrollTop = caixa.scrollHeight; });
  const intervalo = setInterval(() => buscar(), 4000);
  pararChat = () => {
    clearInterval(intervalo);
    document.removeEventListener('visibilitychange', aoVisibilidade);
  };

  document.getElementById('chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const campo = document.getElementById('chat-texto');
    const textoMsg = campo.value.trim();
    if (!textoMsg) return;
    campo.value = '';
    try {
      await api(`/conversas/${conversa.id}/mensagens`, { metodo: 'POST', corpo: { texto: textoMsg } });
      await buscar({ forcar: true });
      const item = document.querySelector(`[data-conversa="${conversa.id}"] .chat__item-texto span`);
      if (item) item.textContent = textoMsg;
    } catch (erro) {
      campo.value = textoMsg;
      avisar(erro.message, 'erro');
    }
  });
  document.getElementById('chat-texto').focus();
}

// =============== FAVORITOS (cliente) ===============
async function secaoFavoritos() {
  const lista = await api('/favoritos');
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Favoritos', 'Prestadores que você salvou no portfólio.', '<a class="botao botao--pequeno" href="/portfolio">Ir ao portfólio</a>')}
    ${lista.length === 0 ? '<div class="vazio">Você ainda não salvou ninguém. Use o coração nos cartões do portfólio.</div>' : `
    <div class="fav-grade">
      ${lista.map((p) => `
        <div class="cartao fav">
          <a href="/portfolio?prestador=${p.id}"><img src="${esc(p.capa || '/img/sem-foto.svg')}" alt=""></a>
          <div style="flex:1;min-width:0">
            <a href="/portfolio?prestador=${p.id}" style="font-weight:500;display:block">${esc(p.nome)}</a>
            <span class="texto-fraco">${esc(p.categoria_nome)} · ${esc(p.bairro || 'Porto Velho')}</span><br>
            <div class="linha-flex" style="gap:8px;margin-top:2px">${resumoNota(p.media_avaliacao, p.total_avaliacoes)} ${seloDisponibilidade(p.disponivel)}</div>
            <div class="linha-flex" style="margin-top:10px;gap:6px">
              <button type="button" class="botao botao--pequeno botao--claro" data-conversar="${p.id}">${icone('chat')} Mensagem</button>
              <button type="button" class="botao botao--pequeno" data-remover="${p.id}" title="Remover">${icone('lixo')}</button>
            </div>
          </div>
        </div>`).join('')}
    </div>`}`;

  elConteudo.querySelectorAll('[data-remover]').forEach((b) => b.addEventListener('click', async () => {
    try {
      await api(`/favoritos/${b.dataset.remover}`, { metodo: 'DELETE' });
      avisar('Removido dos favoritos.');
      secaoFavoritos();
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
  elConteudo.querySelectorAll('[data-conversar]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const { id } = await api('/conversas', { metodo: 'POST', corpo: { prestador_id: Number(b.dataset.conversar) } });
      history.replaceState(null, '', `?conversa=${id}#mensagens`);
      irPara('mensagens');
    } catch (erro) { avisar(erro.message, 'erro'); }
  }));
}

// =============== AVALIAÇÕES RECEBIDAS (prestador) ===============
async function secaoAvaliacoes() {
  const lista = await api('/prestadores/eu/avaliacoes');
  const media = lista.length ? Math.round((lista.reduce((s, a) => s + a.nota, 0) / lista.length) * 10) / 10 : null;
  elConteudo.innerHTML = `
    ${cabecalhoSecao('Avaliações', 'O que os clientes disseram sobre o seu trabalho.')}
    ${lista.length === 0 ? '<div class="vazio">Você ainda não recebeu avaliações.</div>' : `
    <div class="cartao" style="display:flex;align-items:center;gap:24px;margin-bottom:20px">
      <div class="avaliacoes__media">${String(media).replace('.', ',')}</div>
      <div>${estrelas(media, { tamanho: 'grande' })}<div class="texto-fraco">${lista.length} ${lista.length > 1 ? 'avaliações' : 'avaliação'}</div></div>
    </div>
    <div class="cartao" style="padding:6px 28px">
      ${lista.map((a) => `
        <div class="avaliacao">
          <div class="linha-flex entre"><strong style="font-weight:500">${esc(a.cliente)}</strong><span class="texto-fraco">${formatarData(a.criado_em)}</span></div>
          ${estrelas(a.nota)}
          ${a.comentario ? `<p>${esc(a.comentario)}</p>` : ''}
        </div>`).join('')}
    </div>`}`;
}

// =============== Início ===============
(async () => {
  if (!eu) return;
  elLateral.innerHTML = SECOES.map(([id, ic, nome]) => `<button type="button" data-secao="${id}">${icone(ic)} ${nome}</button>`).join('');
  elLateral.addEventListener('click', (e) => {
    const b = e.target.closest('[data-secao]');
    if (b) irPara(b.dataset.secao);
  });
  categoriasPainel = await api('/categorias').catch(() => []);
  if (parametro('bemvindo')) avisar('Conta criada! Bem-vindo ao ANTI CLT.');
  const inicial = location.hash.slice(1);
  irPara(SECOES.some(([id]) => id === inicial) ? inicial : SECOES[0][0]);
})().catch((erro) => {
  elConteudo.innerHTML = `<div class="vazio">${esc(erro.message)}</div>`;
});
