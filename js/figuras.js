/* =========================================================
   Alongamento — figuras.js
   Os desenhos que são do próprio app (não dos exercícios):

     Icones   os ícones dos botões
     Corpo    a figura deitada com os sete segmentos coloridos

   As ilustrações dos exercícios continuam em img/<id>.webp
   (ou img/<id>.svg). Aqui não tem lógica: só desenho.
   ========================================================= */
'use strict';

/* ---------- ícones ----------
   Tudo em 24×24, traço de 2, pontas redondas.
   No HTML: <span data-icone="pausar"></span>. Em código: Icones.svg('pausar'). */

const Icones = {
  desenhos: {
    fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
    ajustes: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    tocar: '<path class="cheio" d="M8.5 5.8v12.4l10.2-6.2z"/>',
    pausar: '<path class="grosso" d="M8.6 6v12M15.4 6v12"/>',
    anterior: '<path d="M6.5 6v12"/><path class="cheio" d="M18 6.4l-8 5.6 8 5.6z"/>',
    proximo: '<path d="M17.5 6v12"/><path class="cheio" d="M6 6.4l8 5.6-8 5.6z"/>',
    ouvir: '<path class="cheio" d="M4.5 9.8h2.7l3.8-3.3v11l-3.8-3.3H4.5z"/><path d="M14.8 9.3a3.9 3.9 0 010 5.4M17.5 6.9a7.4 7.4 0 010 10.2"/>',
    seta: '<path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5"/>',
    avancar: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
    certo: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
    tapete: '<rect x="2.5" y="9" width="19" height="6.5" rx="1.6"/><path d="M6.5 9v6.5"/>',
    toalha: '<rect x="2.5" y="8" width="19" height="8" rx="4"/><path d="M17.4 10.3a1.8 1.8 0 11-1.5 2.7"/>',
    relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.6V12l3 2"/>',
    celular: '<rect x="7" y="3" width="10" height="18" rx="2.6"/><path d="M11 17.6h2"/>',
    baixar: '<path d="M12 4v11M7.2 10.6l4.8 4.8 4.8-4.8M5 20h14"/>'
  },

  svg(nome) {
    const d = this.desenhos[nome];
    if (!d) return '';
    return `<svg class="icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${d}</svg>`;
  },

  // troca cada <span data-icone="..."> pelo desenho
  aplicar(raiz) {
    (raiz || document).querySelectorAll('[data-icone]').forEach((el) => {
      el.innerHTML = this.svg(el.dataset.icone);
    });
  }
};

/* ---------- a figura deitada ----------
   De costas, joelhos dobrados, pés no chão: a posição da rotina.
   Cada segmento é uma fatia do corpo, da cabeça (esquerda) pra pelve (direita),
   com a cor dele. As pernas vão com a pelve, como em Reich.

   Corpo.svg()                      todos os segmentos coloridos
   Corpo.svg({ destaque: 'oral' })  só um aceso, os outros apagados
   Corpo.svg({ destaque: 'todos' }) todos iguais, em cinza

   Pra trocar pelo seu desenho: mantém um <g class="corpo-seg" data-seg="..."> por
   segmento, com as formas dentro usando a classe c-forma (preenchida) ou c-membro
   (traço). A cor vem do CSS (--seg), não do desenho. */

const Corpo = {
  ordem: ['ocular', 'oral', 'cervical', 'toracico', 'diafragmatico', 'abdominal', 'pelvico'],

  formas: {
    // cabeça, em duas metades: a de cima (olhos, testa) e a de baixo (boca, queixo)
    ocular: '<path class="c-forma" d="M29 80v36a18 18 0 010-36z"/>',
    oral: '<path class="c-forma" d="M32 80a18 18 0 010 36z"/>',
    cervical: '<rect class="c-forma" x="52" y="88" width="8" height="21" rx="2.5"/>',
    // peito e, por cima, o braço dobrado com a mão na barriga (braços e mãos são do torácico)
    toracico:
      '<path class="c-forma" d="M62 92q0-18 16-18h26v42H67q-5 0-5-5z"/>',
    diafragmatico: '<path class="c-forma" d="M106 74.4l13 2.2v39.4h-13z"/>',
    abdominal: '<path class="c-forma" d="M121 77l26 3.4v35.6h-26z"/>',
    pelvico:
      '<path class="c-forma" d="M149 80.7h15q16 0 16 17.65t-16 17.65h-15z"/>' +
      '<path class="c-membro c-coxa" d="M168 96L220 47"/>' +
      '<path class="c-membro c-canela" d="M221 46l31 58"/>' +
      '<path class="c-membro c-pe" d="M252 111.5h19"/>'
  },

  // no corpinho da lista, um ponto em cima do segmento aceso (pescoço e diafragma são finos demais)
  marcaX: { ocular: 20, oral: 41, cervical: 56, toracico: 85, diafragmatico: 112, abdominal: 134, pelvico: 164 },

  // desenhado por último, por cima do tronco
  braco: '<path class="c-membro c-braco" d="M81 95l27 14 26-30"/>',

  svg(opcoes) {
    const destaque = (opcoes && opcoes.destaque) || '';
    const partes = this.ordem.map((id, i) => {
      const aceso = !destaque || destaque === id;
      return `<g class="corpo-seg${aceso ? '' : ' apagado'}" data-seg="${id}" style="--propria:var(--cor-${id});--i:${i}">${this.formas[id]}</g>`;
    }).join('');
    const neutro = destaque === 'todos' ? ' corpo-neutro' : '';
    const bracoAceso = !destaque || destaque === 'toracico';
    const braco = `<g class="corpo-seg corpo-braco${bracoAceso ? '' : ' apagado'}" data-seg="toracico" style="--propria:var(--cor-toracico);--i:3">${this.braco}</g>`;
    return `<svg class="corpo${neutro}" viewBox="0 0 286 124" aria-hidden="true" focusable="false">` +
      '<path class="corpo-chao" d="M4 119.5h278"/>' + partes + braco +
      (opcoes && opcoes.marca && this.marcaX[destaque]
        ? `<circle cx="${this.marcaX[destaque]}" cy="52" r="11" fill="var(--cor-${destaque})"/>` : '') +
      '</svg>';
  }
};
