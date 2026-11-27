// Página inicial: mosaico do hero, números, categorias, destaques e últimas vagas (dados do banco)

(function montarMosaico() {
  const slugs = ['eletricista', 'encanador', 'pintor', 'pedreiro', 'jardinagem', 'limpeza', 'montador', 'ar-condicionado'];
  const colunas = [];
  for (let c = 0; c < 6; c++) {
    const fotos = [];
    for (let k = 0; k < 4; k++) {
      const slug = slugs[(c * 3 + k) % slugs.length];
      fotos.push(`<img src="/img/portfolio/${slug}-${((c + k) % 4) + 1}.svg" alt="">`);
    }
    // duplica a coluna para a animação de rolagem não "pular"
    colunas.push(`<div>${fotos.join('')}${fotos.join('')}</div>`);
  }
  document.getElementById('mosaico').innerHTML = colunas.join('');
})();

(async function carregarDados() {
  const elCats = document.getElementById('categorias');
  const elDestaques = document.getElementById('destaques');
  const elVagas = document.getElementById('vagas-home');

  if (elDestaques) elDestaques.innerHTML = skeletonPosts(3);
  if (elVagas) elVagas.innerHTML = skeletonVagas(3);

  try {
    const [categorias, destaquesRes, vagas] = await Promise.all([
      api('/categorias'),
      api('/prestadores?ordem=avaliacao&limite=3').catch(() => ({ itens: [] })),
      api('/vagas?ordem=recentes&limite=3').catch(() => []),
    ]);

    const totalPrestadores = categorias.reduce((s, c) => s + c.total_prestadores, 0);
    const totalVagas = categorias.reduce((s, c) => s + c.vagas_abertas, 0);

    document.querySelector('[data-n="prestadores"]').textContent = totalPrestadores;
    document.querySelector('[data-n="categorias"]').textContent = categorias.length;
    document.querySelector('[data-n="vagas"]').textContent = totalVagas;

    elCats.innerHTML = categorias.map((c) => `
      <a class="categoria-bloco" href="/portfolio?categoria=${encodeURIComponent(c.slug)}">
        ${icone(c.icone)}
        <span class="seta-canto">${icone('seta')}</span>
        <div>
          <h3>${esc(c.nome)}</h3>
          <span class="texto-fraco">${c.total_prestadores} prestador${c.total_prestadores === 1 ? '' : 'es'} · ${c.vagas_abertas} vaga${c.vagas_abertas === 1 ? '' : 's'}</span>
        </div>
      </a>`).join('');

    const destaques = destaquesRes.itens || [];
    if (elDestaques) {
      if (!destaques.length) {
        document.getElementById('secao-destaques')?.classList.add('oculto');
      } else {
        elDestaques.innerHTML = destaques.map((p) => {
          const capa = p.fotos?.[0]?.caminho || '/img/sem-foto.svg';
          return `
            <article class="post">
              <header class="post__cabeca">
                <div class="avatar">${esc(iniciais(p.nome))}</div>
                <div style="min-width:0">
                  <div class="post__nome">${esc(p.nome)}</div>
                  <div class="post__local">${icone('pin')} ${esc(p.bairro || 'Porto Velho')}</div>
                </div>
                <span class="etiqueta" style="margin-left:auto">${esc(p.categoria_nome)}</span>
              </header>
              <a href="/portfolio?prestador=${p.id}" style="aspect-ratio:4/5;overflow:hidden;background:var(--fundo-2)">
                <img src="${esc(capa)}" alt="${esc(p.titulo)}" loading="lazy" style="width:100%;height:100%;object-fit:cover">
              </a>
              <div class="post__corpo">
                <div>
                  <div class="post__titulo">${esc(p.titulo)}</div>
                  <div class="linha-flex" style="gap:8px;margin-top:4px">
                    ${resumoNota(p.media_avaliacao, p.total_avaliacoes)}
                    <span class="texto-fraco">·</span>
                    ${seloDisponibilidade(p.disponivel)}
                  </div>
                </div>
                <p class="post__bio">${esc(p.bio || '')}</p>
                <div class="post__acoes">
                  <a class="botao botao--claro botao--pequeno" href="/portfolio?prestador=${p.id}">Ver perfil ${icone('seta')}</a>
                </div>
              </div>
            </article>`;
        }).join('');
      }
    }

    if (elVagas) {
      if (!Array.isArray(vagas) || !vagas.length) {
        document.getElementById('secao-vagas-home')?.classList.add('oculto');
      } else {
        elVagas.innerHTML = vagas.map((v) => {
          const etqData = etiquetaDataVaga(v.data_servico);
          return `
            <article class="cartao vaga">
              <div class="vaga__icone">${icone(v.categoria_icone)}</div>
              <div>
                <div class="linha-flex" style="gap:6px;margin-bottom:8px">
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
              </div>
              <div class="vaga__lado">
                <span class="texto-fraco">${v.total_interessados} interessado${v.total_interessados === 1 ? '' : 's'}</span>
                <a class="botao botao--pequeno" href="/vagas?categoria=${encodeURIComponent(v.categoria_slug)}">Ver vaga ${icone('seta')}</a>
              </div>
            </article>`;
        }).join('');
      }
    }
  } catch {
    elCats.innerHTML = '<p class="vazio">Não foi possível carregar as categorias. O servidor está rodando?</p>';
    if (elDestaques) elDestaques.innerHTML = '';
    if (elVagas) elVagas.innerHTML = '';
  }
})();
