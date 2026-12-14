/* =========================================================
   Alongamento — palco3d.js

   Liga a pessoa em 3D (boneco.js) na prancha da sessão.

   - O three.js (js/three.module.min.js, uns 650 KB) só é carregado quando
     a sessão tem um exercício com movimento (movimentos.js).
   - O boneco segue o relógio da sessão: mexe com a contagem, para na pausa
     e fica parado enquanto a voz explica o exercício.
   - Arrastar pro lado gira o boneco; um toque abre em tela cheia.
   - Se o aparelho não abrir 3D, ou o arquivo não chegar, o app mostra a
     imagem de sempre (img/<id>.webp ou img/<id>.svg).
   ========================================================= */
'use strict';

const Palco3D = (() => {
  const CHAVE_GIROU = 'alongamento.girou';
  const QUADRO_MS = 30;          // desenha umas 30 vezes por segundo: o movimento é lento e a bateria agradece
  const INICIO = { fase: 'entra', p: 0, ciclo: 0, vez: 0, t: 0 };   // o instante zero de qualquer contagem

  let carga = null;              // Promise<boolean>: o three.js chegou?
  let semWebGL = false;          // o aparelho não abriu 3D: não tenta de novo
  let boneco = null;
  let canvas = null;
  let atual = null;              // o movimento que está na prancha
  let idAtual = '';
  let visivel = false;
  let naTelaCheia = false;
  let sujo = true;               // precisa desenhar mesmo com o corpo parado
  let ultimoDesenho = 0;
  let ultimoInstante = '';
  let puxando = null;            // o dedo que está girando
  let foiArrasto = false;        // o último toque girou: não é pra abrir a tela cheia

  const el = (id) => document.getElementById(id);

  function tem(id) {
    return !semWebGL && typeof Movimentos !== 'undefined' && Movimentos.tem(id);
  }

  // busca o three.js uma vez só; se falhar (sem internet e sem cache), tenta de novo na próxima
  function carregar() {
    if (semWebGL) return Promise.resolve(false);
    if (window.THREE) return Promise.resolve(true);
    if (!carga) {
      const endereco = new URL('js/three.module.min.js', document.baseURI).href;
      carga = import(endereco)
        .then((modulo) => { window.THREE = modulo; return true; })
        .catch(() => { carga = null; return false; });
    }
    return carga;
  }

  const pronto = () => !!window.THREE && !semWebGL;

  function criar() {
    if (boneco || semWebGL) return !!boneco;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    try { boneco = Boneco.criar(canvas); } catch (erro) { boneco = null; }
    if (!boneco) { semWebGL = true; canvas = null; return false; }
    if ('ResizeObserver' in window) new ResizeObserver(() => { sujo = true; }).observe(canvas);
    else window.addEventListener('resize', () => { sujo = true; });
    // o aparelho pode tomar o 3D de volta (app em segundo plano): ao devolver, desenha de novo
    canvas.addEventListener('webglcontextrestored', () => { sujo = true; });
    return true;
  }

  /* põe o boneco na prancha, no exercício id. segmentoId acende o segmento.
     Devolve false se não deu (aí quem chamou mostra a imagem de sempre). */
  function mostrar(id, segmentoId) {
    const movimento = Movimentos.de(id);
    if (!movimento || !pronto() || !criar()) return false;
    const prancha = el('ilustracao');
    if (naTelaCheia) telaCheia(false);
    if (canvas.parentNode !== prancha) {
      prancha.innerHTML = '';
      prancha.appendChild(canvas);
    }
    prancha.className = 'ilustracao tresd';
    el('card').classList.add('com-3d');
    const mudou = id !== idAtual || !visivel;
    atual = movimento;
    idAtual = id;
    visivel = true;
    if (mudou) {
      boneco.destacar(Boneco.ORDEM.includes(segmentoId) ? segmentoId : 'todos', true);
      boneco.vista(movimento.vista, false);
      dica();
    }
    ultimoInstante = '';
    sujo = true;
    // já desenha o começo do exercício, pra prancha não mostrar por um instante o boneco do exercício anterior
    if (mudou && boneco.ajustar()) desenhar(INICIO);
    return true;
  }

  function esconder() {
    if (naTelaCheia) telaCheia(false);
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    const cartao = el('card');
    if (cartao) cartao.classList.remove('com-3d');
    const aviso = el('dica-girar');
    if (aviso) aviso.hidden = true;
    visivel = false;
    atual = null;
    idAtual = '';
    puxando = null;
  }

  // a dica de girar aparece no começo de cada exercício (o CSS tira ela da frente
  // depois de uns segundos), até a pessoa girar uma vez
  function dica() {
    const aviso = el('dica-girar');
    if (!aviso) return;
    let jaGirou = false;
    try { jaGirou = localStorage.getItem(CHAVE_GIROU) === '1'; } catch (erro) { /* sem armazenamento: mostra */ }
    aviso.hidden = true;
    if (jaGirou) return;
    void aviso.offsetWidth;   // recomeça a animação de sumir
    aviso.hidden = false;
  }

  function girou() {
    const aviso = el('dica-girar');
    if (aviso && !aviso.hidden) {
      aviso.hidden = true;
      try { localStorage.setItem(CHAVE_GIROU, '1'); } catch (erro) { /* tudo bem */ }
    }
  }

  // põe o boneco no instante f do movimento e desenha
  function desenhar(f) {
    const q = atual.quadro(f);
    boneco.pose(q.pose);
    boneco.cena(q.cena);
    sujo = boneco.desenhar();
  }

  /* um quadro: chamado pelo relógio da sessão a cada volta.
     estado é o que o Motor calculou pro instante t (em s) do passo. */
  function quadro(passo, estado, t) {
    if (!visivel || !boneco || !atual || !passo || passo.tipo !== 'exercicio' || document.hidden) return;
    const agora = performance.now();
    if (!puxando && agora - ultimoDesenho < QUADRO_MS) return;

    const c = passo.contagem;
    let f;
    if (c.tipo === 'respiracoes') f = { fase: estado.fase || 'entra', p: estado.p || 0, ciclo: estado.ciclo || 0, t };
    else if (c.tipo === 'vezes') f = { fase: 'vez', p: estado.p || 0, vez: estado.vez || 0, t };
    else f = { fase: 'tempo', p: estado.anel || 0, t };

    // corpo parado (pausa, voz explicando) e câmera quieta: não gasta desenho
    const instante = `${f.fase}|${f.p.toFixed(4)}|${t.toFixed(2)}`;
    if (!sujo && instante === ultimoInstante) return;
    ultimoInstante = instante;
    ultimoDesenho = agora;

    if (!boneco.ajustar()) return;   // a prancha ainda não tem tamanho
    desenhar(f);
  }

  /* tela cheia: o mesmo boneco muda de lugar, pra não desenhar dois */
  function telaCheia(abrir) {
    if (!canvas) return;
    const destino = abrir ? el('tela-cheia-img') : el('ilustracao');
    if (abrir) destino.innerHTML = '';
    destino.appendChild(canvas);
    naTelaCheia = abrir;
    sujo = true;
  }

  /* girar: arrastar pro lado na prancha ou na tela cheia */
  function ligarArrasto(caixa) {
    if (!caixa) return;
    caixa.addEventListener('pointerdown', (e) => {
      foiArrasto = false;
      if (!visivel || !canvas || !caixa.contains(canvas)) return;
      puxando = { id: e.pointerId, x: e.clientX, andou: 0 };
      try { caixa.setPointerCapture(e.pointerId); } catch (erro) { /* tudo bem */ }
    });
    caixa.addEventListener('pointermove', (e) => {
      if (!puxando || e.pointerId !== puxando.id || !boneco) return;
      const dx = e.clientX - puxando.x;
      puxando.x = e.clientX;
      puxando.andou += Math.abs(dx);
      if (!dx) return;
      boneco.girar(-dx * 0.0105);
      sujo = true;
      if (puxando.andou > 8) { foiArrasto = true; girou(); }
    });
    const soltar = (e) => { if (puxando && e.pointerId === puxando.id) puxando = null; };
    caixa.addEventListener('pointerup', soltar);
    caixa.addEventListener('pointercancel', soltar);
    caixa.addEventListener('keydown', (e) => {
      if (!visivel || !boneco || !canvas || !caixa.contains(canvas)) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      boneco.girar(e.key === 'ArrowLeft' ? 0.16 : -0.16);
      sujo = true;
      girou();
      e.preventDefault();
    });
  }

  // o toque que girou o boneco não abre nem fecha a tela cheia
  function engoleClique() {
    const era = foiArrasto;
    foiArrasto = false;
    return era;
  }

  function iniciar() {
    ligarArrasto(el('card'));
    ligarArrasto(el('tela-cheia'));
  }

  return {
    tem, carregar, pronto, mostrar, esconder, quadro, telaCheia, engoleClique, iniciar,
    get visivel() { return visivel; },
    get naTelaCheia() { return naTelaCheia; }
  };
})();
