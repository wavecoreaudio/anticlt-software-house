// Carrossel de fotos estilo Instagram (arrastar, setas, bolinhas, legenda e lightbox).
// Usa scroll-snap do CSS; o JS cuida das setas, pontos, contador e legenda.

function htmlCarrossel(fotos, alt = '', { mostrarLegenda = false, ampliar = false } = {}) {
  const lista = fotos && fotos.length ? fotos : [{ caminho: '/img/sem-foto.svg', legenda: 'Sem fotos' }];
  const primeiraLegenda = lista[0]?.legenda || '';
  return `
    <div class="carrossel" data-carrossel>
      <div class="carrossel__trilho" tabindex="0" aria-label="Fotos de ${esc(alt)}">
        ${lista.map((f, i) => `<img src="${esc(f.caminho)}" data-legenda="${esc(f.legenda || '')}" alt="${esc(f.legenda || alt)} (${i + 1} de ${lista.length})" loading="lazy" draggable="false">`).join('')}
      </div>
      ${lista.length > 1 ? `
        <button type="button" class="carrossel__seta carrossel__seta--esq" aria-label="Foto anterior" disabled>${icone('esquerda')}</button>
        <button type="button" class="carrossel__seta carrossel__seta--dir" aria-label="Próxima foto">${icone('direita')}</button>
        <div class="carrossel__pontos">${lista.map((_, i) => `<span class="${i === 0 ? 'ativo' : ''}"></span>`).join('')}</div>
        <span class="carrossel__contador">1/${lista.length}</span>` : ''}
      ${ampliar ? `<button type="button" class="carrossel__ampliar" data-ampliar aria-label="Ver foto em tela cheia" title="Ampliar foto">${icone('expandir')}</button>` : ''}
      ${mostrarLegenda ? `<div class="carrossel__legenda ${primeiraLegenda ? '' : 'oculto'}">${esc(primeiraLegenda)}</div>` : ''}
    </div>`;
}

// Liga os eventos de todos os carrosséis dentro de "raiz"
function ativarCarrosseis(raiz = document, aoTrocar) {
  raiz.querySelectorAll('[data-carrossel]:not([data-pronto])').forEach((el) => {
    el.dataset.pronto = '1';
    const trilho = el.querySelector('.carrossel__trilho');
    const imagens = [...trilho.querySelectorAll('img')];
    const total = imagens.length;
    const esq = el.querySelector('.carrossel__seta--esq');
    const dir = el.querySelector('.carrossel__seta--dir');
    const pontos = el.querySelectorAll('.carrossel__pontos span');
    const contador = el.querySelector('.carrossel__contador');
    const legenda = el.querySelector('.carrossel__legenda');
    const btnAmpliar = el.querySelector('[data-ampliar]');
    let ultimo = 0;

    const atual = () => (trilho.clientWidth ? Math.round(trilho.scrollLeft / trilho.clientWidth) : 0);
    const irPara = (i) => trilho.scrollTo({ left: Math.max(0, Math.min(total - 1, i)) * trilho.clientWidth });

    const fotosParaLightbox = () => imagens.map((img) => ({
      caminho: img.getAttribute('src'),
      legenda: img.dataset.legenda || '',
    }));

    if (btnAmpliar) {
      btnAmpliar.addEventListener('click', (e) => {
        e.stopPropagation();
        abrirLightbox(fotosParaLightbox(), atual());
      });
      trilho.addEventListener('click', (e) => {
        if (e.target.tagName === 'IMG') abrirLightbox(fotosParaLightbox(), atual());
      });
    }

    if (total < 2) return;

    esq.addEventListener('click', (e) => { e.stopPropagation(); irPara(atual() - 1); });
    dir.addEventListener('click', (e) => { e.stopPropagation(); irPara(atual() + 1); });
    trilho.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') irPara(atual() + 1);
      if (e.key === 'ArrowLeft') irPara(atual() - 1);
    });

    trilho.addEventListener('scroll', () => {
      const i = atual();
      if (i === ultimo || i < 0 || i >= total) return;
      ultimo = i;
      pontos.forEach((p, k) => p.classList.toggle('ativo', k === i));
      contador.textContent = `${i + 1}/${total}`;
      esq.disabled = i === 0;
      dir.disabled = i === total - 1;
      if (legenda) {
        const texto = imagens[i]?.dataset.legenda || '';
        legenda.textContent = texto;
        legenda.classList.toggle('oculto', !texto);
      }
      if (aoTrocar) aoTrocar(el, i);
    }, { passive: true });
  });
}
