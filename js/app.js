/* =========================================================
   Alongamento — app.js
   Toda a lógica. Os dados ficam em rotina.js.

   Blocos, nesta ordem:
     1. utilidades
     2. ajustes (estado + localStorage)
     3. telas
     4. montagem da rota e durações
     5. início e folha de ajustes
     6. som (Web Audio)
     7. voz (Web Speech)
     8. guia (aura e volta), ilustração e ponto ocular
     9. motor da sessão (relógio, contadores, eventos),
        a coluna, continuar depois e a folha de sair
    10. aterrar
    11. ficar
    12. wake lock, botão de voltar do aparelho e PWA
    13. arranque
   Os desenhos do app (ícones e figura deitada) ficam em figuras.js.
   O boneco 3D fica em boneco.js, movimentos.js e palco3d.js.
   ========================================================= */
'use strict';

const R = window.ROTINA;
const $ = (id) => document.getElementById(id);
const aoIniciar = []; // cada bloco registra aqui o que precisa rodar no arranque

/* ---------- 1. utilidades ---------- */

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const suave = (p) => 0.5 - 0.5 * Math.cos(Math.PI * limitar(p, 0, 1));
const agora = () => performance.now();
const reduzMovimento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function formatarMinutos(segundos) {
  const m = Math.max(1, Math.round(segundos / 60));
  return `~${m} min`;
}

function guardar(chave, valor) {
  try { localStorage.setItem(chave, valor); } catch (e) { /* sem armazenamento: segue sem salvar */ }
}

function ler(chave) {
  try { return localStorage.getItem(chave); } catch (e) { return null; }
}

function apagar(chave) {
  try { localStorage.removeItem(chave); } catch (e) { /* sem armazenamento: nada pra apagar */ }
}

// aviso curto que aparece embaixo e some sozinho
const AvisoFlutuante = {
  id: 0,
  mostrar(texto, ms) {
    const el = $('aviso-flutuante');
    el.textContent = texto;
    el.hidden = false;
    clearTimeout(this.id);
    this.id = setTimeout(() => { el.hidden = true; }, ms || 2200);
  }
};

/* ---------- 2. ajustes ---------- */

const CHAVE_AJUSTES = 'alongamento.ajustes';
const CHAVE_SINAIS = 'alongamento.sinaisVistos';

const MODOS_VOZ = ['gravada', 'aparelho', 'nenhuma'];

const Ajustes = {
  // modoVoz e volumeVoz chegaram com a voz gravada; o resto vem de rotina.js
  dados: Object.assign({ modoVoz: 'gravada', volumeVoz: 1 }, R.ajustesPadrao),
  ouvintes: [],

  carregar() {
    const salvo = ler(CHAVE_AJUSTES);
    if (salvo) {
      try {
        const lido = JSON.parse(salvo);
        // quem tinha desligado a voz antes da voz gravada continua sem voz
        if (lido && !('modoVoz' in lido) && lido.voz === false) lido.modoVoz = 'nenhuma';
        Object.assign(this.dados, lido);
      } catch (e) { /* ignora ajuste corrompido */ }
    }
    this.normalizar();
  },

  salvar() { guardar(CHAVE_AJUSTES, JSON.stringify(this.dados)); },

  normalizar() {
    const d = this.dados;
    d.entra = limitar(Math.round(Number(d.entra) || 4), 2, 10);
    d.sai = limitar(Math.round(Number(d.sai) || 6), 2, 12);
    d.pausa = limitar(Math.round(Number(d.pausa) || 0), 0, 8);
    d.velocidadeVoz = limitar(Number(d.velocidadeVoz) || 0.95, 0.7, 1.3);
    d.volume = limitar(Number(d.volume), 0, 1);
    if (Number.isNaN(d.volume)) d.volume = 0.6;
    if (!MODOS_VOZ.includes(d.modoVoz)) d.modoVoz = 'gravada';
    d.voz = d.modoVoz !== 'nenhuma';
    d.volumeVoz = limitar(Number(d.volumeVoz), 0, 1);
    if (Number.isNaN(d.volumeVoz)) d.volumeVoz = 1;
    d.sons = !!d.sons;
    d.telaLigada = !!d.telaLigada;
    if (!R.pontoOcular[d.velocidadePonto]) d.velocidadePonto = 'medio';
    if (typeof d.vozNome !== 'string') d.vozNome = '';
  },

  definir(chave, valor) {
    this.dados[chave] = valor;
    this.normalizar();
    this.salvar();
    this.ouvintes.forEach((f) => f(chave, this.dados[chave]));
  },

  aoMudar(f) { this.ouvintes.push(f); }
};

/* ---------- 3. telas ---------- */

const Telas = {
  atual: null,
  mostrar(id) {
    if (this.atual === id) return;
    document.querySelectorAll('.tela').forEach((tela) => {
      const ativa = tela.id === id;
      tela.hidden = !ativa;
      tela.classList.toggle('ativa', ativa);
    });
    this.atual = id;
    window.scrollTo(0, 0);
    Voltar.aoTrocarTela(id);
  }
};

/* ---------- 4. rota ---------- */

const Rota = {
  segmentoPorId(id) {
    if (id === 'chegar') return R.chegar;
    if (id === 'ficar') return R.ficar;
    return R.segmentos.find((s) => s.id === id) || null;
  },

  passoExercicio(segmento, exercicio, contagem) {
    return { tipo: 'exercicio', segmento, exercicio, contagem: contagem || exercicio.contagem };
  },

  /* passo só de fala: abertura, intro e fim de segmento.
     falaId: id em falas.json (pode faltar); como: texto da rotina pra tela */
  passoFala(segmento, falaId, titulo, como) {
    return { tipo: 'fala', segmento, falaId: Falas.tem(falaId) ? falaId : null, titulo, como: como || '' };
  },

  // comFalas: intro e fim do segmento, só na Completa e no Um segmento
  passosDoSegmento(segmento, comFalas) {
    const passos = [];
    if (comFalas && (segmento.intro || Falas.tem(`${segmento.id}-intro`))) {
      passos.push(this.passoFala(segmento, `${segmento.id}-intro`, segmento.nome, segmento.intro));
    }
    segmento.exercicios.forEach((ex) => passos.push(this.passoExercicio(segmento, ex)));
    if (comFalas && Falas.tem(`${segmento.id}-fim`)) {
      passos.push(this.passoFala(segmento, `${segmento.id}-fim`, segmento.nome, ''));
    }
    return passos;
  },

  montar(tipo, segmentoId) {
    let passos = [];
    if (tipo === 'completa') {
      // a abertura faz parte do Chegar: mesma cor e mesmo trecho da coluna
      if (Falas.tem('abertura')) passos.push(this.passoFala(R.chegar, 'abertura', 'Abertura', ''));
      passos = passos.concat(this.passosDoSegmento(R.chegar, true));
      R.segmentos.forEach((s) => { passos = passos.concat(this.passosDoSegmento(s, true)); });
      passos = passos.concat(this.passosDoSegmento(R.ficar, false));
    } else if (tipo === 'curta') {
      // começa mandando deitar, como a intro de um segmento
      if (Falas.tem('chegar-intro')) passos.push(this.passoFala(R.chegar, 'chegar-intro', R.chegar.nome, R.chegar.intro));
      R.rotaCurta.forEach((item) => {
        const seg = this.segmentoPorId(item.segmento);
        const ex = seg && seg.exercicios.find((e) => e.id === item.exercicio);
        if (ex) passos.push(this.passoExercicio(seg, ex, item.contagem));
      });
    } else if (tipo === 'segmento') {
      const seg = this.segmentoPorId(segmentoId);
      passos = passos.concat(this.passosDoSegmento(R.chegar, true));
      if (seg.id === 'pelvico') {
        passos = passos.concat(this.passosDoSegmento(this.segmentoPorId('diafragmatico'), true));
      }
      passos = passos.concat(this.passosDoSegmento(seg, true));
      passos = passos.concat(this.passosDoSegmento(R.ficar, false));
    }
    const duracao = passos.reduce((total, p) => total + this.duracaoPasso(p), 0);
    return { tipo, segmentoId: segmentoId || null, passos, duracao, partes: this.agrupar(passos) };
  },

  /* as partes da coluna: passos seguidos do mesmo segmento.
     Cada passo fica sabendo de que parte é (passo.parte) e, se for exercício,
     qual a posição dele (passo.numero de passo.de): dentro do segmento,
     ou na rota inteira quando é a Curta. */
  agrupar(passos) {
    const partes = [];
    passos.forEach((p, i) => {
      let ultima = partes[partes.length - 1];
      if (!ultima || ultima.segmento.id !== p.segmento.id) {
        ultima = { segmento: p.segmento, primeiro: i, ultimo: i, exercicios: 0 };
        partes.push(ultima);
      }
      ultima.ultimo = i;
      p.parte = partes.length - 1;
      if (p.tipo === 'exercicio') p.numero = ++ultima.exercicios;
    });
    const exerciciosDaRota = passos.filter((p) => p.tipo === 'exercicio');
    const umPorParte = partes.every((parte) => parte.exercicios <= 2);
    exerciciosDaRota.forEach((p, i) => {
      if (umPorParte) { p.numero = i + 1; p.de = exerciciosDaRota.length; }
      else p.de = partes[p.parte].exercicios;
    });
    return partes;
  },

  // um nome pro passo que não muda se a rota mudar (pra continuar depois de onde parou)
  chavePasso(passo) {
    return passo.tipo === 'fala'
      ? `fala:${passo.segmento.id}:${passo.falaId || ''}`
      : `ex:${passo.segmento.id}:${passo.exercicio.id}`;
  },

  // fala de um passo de fala: o áudio + 1 s; sem áudio, a duração antiga da intro
  duracaoFala(passo) {
    return passo.falaId ? Falas.duracao(passo.falaId) + 1 : R.duracaoIntro;
  },

  // áudio do exercício, que toca antes do contador (não conta em "sem voz")
  duracaoAudioExercicio(passo) {
    if (Ajustes.dados.modoVoz === 'nenhuma') return 0;
    return Falas.duracao(passo.exercicio.id);
  },

  // só a contagem do exercício, sem o áudio
  duracaoContagem(passo) {
    const c = passo.contagem;
    const a = Ajustes.dados;
    if (c.tipo === 'respiracoes') return c.valor * (a.entra + a.sai + a.pausa);
    if (c.tipo === 'vezes') return c.valor * (c.intervalo || R.intervaloVezPadrao);
    if (c.tipo === 'segundos') return c.valor * (c.cadaLado ? 2 : 1);
    return 0;
  },

  // duração de um passo em segundos, com o ritmo de respiração atual
  duracaoPasso(passo) {
    if (passo.tipo === 'fala') return this.duracaoFala(passo);
    return this.duracaoAudioExercicio(passo) + this.duracaoContagem(passo);
  }
};

/* ---------- 5. início e folha de ajustes ---------- */

const UIInicio = {
  montar() {
    const lista = $('lista-segmentos');
    lista.innerHTML = '';
    R.segmentos.forEach((seg) => {
      const li = document.createElement('li');
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'segmento cor';
      botao.dataset.segmento = seg.id;
      botao.style.setProperty('--seg', seg.cor);

      // o corpinho com só este segmento aceso
      const mini = document.createElement('span');
      mini.className = 'segmento-corpo';
      mini.innerHTML = Corpo.svg({ destaque: seg.id, marca: true });
      // corta o vazio de cima pra o desenho ficar maior
      mini.firstElementChild.setAttribute('viewBox', '0 36 286 88');

      const texto = document.createElement('span');
      const nome = document.createElement('span');
      nome.className = 'segmento-nome';
      nome.textContent = seg.nome;
      const partes = document.createElement('span');
      partes.className = 'segmento-partes';
      partes.textContent = seg.partes;
      texto.append(nome, partes);

      const duracao = document.createElement('span');
      duracao.className = 'segmento-duracao';
      duracao.dataset.duracaoSegmento = seg.id;

      botao.append(mini, texto, duracao);
      botao.addEventListener('click', () => Fluxo.iniciarRota('segmento', seg.id));
      li.appendChild(botao);
      lista.appendChild(li);
    });

    // a figura deitada: os segmentos acendem de cima pra baixo, uma vez, ao abrir
    const figura = $('inicio-figura');
    figura.innerHTML = Corpo.svg();
    figura.firstElementChild.setAttribute('viewBox', '0 36 286 88');
    if (!reduzMovimento) {
      figura.classList.add('entrando');
      setTimeout(() => figura.classList.remove('entrando'), 1400);
    }

    document.querySelectorAll('.rota[data-rota]').forEach((botao) => {
      botao.addEventListener('click', () => Fluxo.iniciarRota(botao.dataset.rota));
    });

    $('btn-retomar').addEventListener('click', () => Fluxo.continuar());
    $('btn-retomar-x').addEventListener('click', () => { Retomar.limpar(); this.mostrarRetomar(); });
    this.mostrarRetomar();

    $('btn-ajustes').addEventListener('click', () => UIAjustes.abrir());
    $('btn-ouvir-sinais').addEventListener('click', () => {
      Som.preparar();
      Voz.preparar();
      Fala.destravar();
      Fala.tocar('sinais-normais', { forcar: true, legenda: false, texto: Falas.texto('sinais-normais') || R.sinaisNormais });
    });
    $('btn-entendi').addEventListener('click', () => {
      Fala.parar();
      guardar(CHAVE_SINAIS, '1');
      Telas.mostrar('tela-inicio');
    });

    this.atualizarDuracoes();
    Ajustes.aoMudar(() => this.atualizarDuracoes());
  },

  // o cartão "Continuar de onde parou", com a cor do segmento em que a pessoa estava
  mostrarRetomar() {
    const guardada = Retomar.ler();
    const caixa = $('retomar');
    caixa.hidden = !guardada;
    if (!guardada) return;
    const seg = Rota.segmentoPorId(guardada.onde.segmentoId);
    caixa.style.setProperty('--seg', seg ? seg.cor : 'var(--cor-neutra)');
    const lugar = guardada.onde.passo && guardada.onde.passo !== guardada.onde.segmento
      ? `${guardada.onde.segmento}, ${guardada.onde.passo}`
      : guardada.onde.segmento;
    $('retomar-onde').textContent = guardada.onde.rota === guardada.onde.segmento
      ? lugar
      : `${guardada.onde.rota}: ${lugar}`;
  },

  atualizarDuracoes() {
    document.querySelector('[data-duracao="completa"]').textContent = formatarMinutos(Rota.montar('completa').duracao);
    document.querySelector('[data-duracao="curta"]').textContent = formatarMinutos(Rota.montar('curta').duracao);
    R.segmentos.forEach((seg) => {
      const el = document.querySelector(`[data-duracao-segmento="${seg.id}"]`);
      if (el) el.textContent = formatarMinutos(Rota.montar('segmento', seg.id).duracao);
    });
  }
};

const UIAjustes = {
  aberta: false,

  montar() {
    const folha = $('folha-ajustes');
    const fundo = $('folha-fundo');

    // passos − / +
    folha.querySelectorAll('.passo-btn').forEach((botao) => {
      botao.addEventListener('click', () => {
        const chave = botao.dataset.ajuste;
        const delta = Number(botao.dataset.delta);
        Ajustes.definir(chave, Ajustes.dados[chave] + delta);
        this.refletir();
      });
    });

    folha.querySelectorAll('input[name="modoVoz"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        Ajustes.definir('modoVoz', radio.value);
        this.refletir();
      });
    });
    $('aj-volume-voz').addEventListener('input', (e) => {
      Ajustes.definir('volumeVoz', Number(e.target.value));
      this.refletirValores();
    });
    $('aj-voz-nome').addEventListener('change', (e) => Ajustes.definir('vozNome', e.target.value));
    $('aj-velocidade-voz').addEventListener('input', (e) => {
      Ajustes.definir('velocidadeVoz', Number(e.target.value));
      this.refletirValores();
    });
    $('aj-testar-voz').addEventListener('click', () => {
      Som.preparar();
      Voz.preparar();
      Fala.destravar();
      Fala.tocar('solta-3', { forcar: true, texto: Falas.texto('solta-3') || 'Solta tudo.' });
    });
    $('aj-baixar').addEventListener('click', () => this.baixarAudios());

    $('aj-sons').addEventListener('change', (e) => {
      Ajustes.definir('sons', e.target.checked);
      if (e.target.checked) { Som.preparar(); Som.sino(); }
    });
    $('aj-volume').addEventListener('input', (e) => {
      Ajustes.definir('volume', Number(e.target.value));
      this.refletirValores();
    });
    $('aj-volume').addEventListener('change', () => { Som.preparar(); Som.tique(); });

    $('aj-tela-ligada').addEventListener('change', (e) => Ajustes.definir('telaLigada', e.target.checked));

    folha.querySelectorAll('input[name="velocidadePonto"]').forEach((radio) => {
      radio.addEventListener('change', () => { if (radio.checked) Ajustes.definir('velocidadePonto', radio.value); });
    });

    $('aj-rever-sinais').addEventListener('click', () => {
      this.fechar();
      Telas.mostrar('tela-sinais');
    });
    $('aj-fechar').addEventListener('click', () => this.fechar());
    $('aj-fechar-x').addEventListener('click', () => this.fechar());
    $('btn-ajustes-sessao').addEventListener('click', () => this.abrir());
    // o fundo escuro fecha a folha que estiver aberta
    fundo.addEventListener('click', () => {
      if (Saida.aberta) Saida.continuar();
      else this.fechar();
    });

    this.refletir();
  },

  // no meio da sessão a folha pausa tudo; ao fechar, volta a tocar se estava tocando
  abrir() {
    if (this.aberta) return;
    this.voltaATocar = Sessao.ativa && !Sessao.pausado;
    if (Sessao.ativa) Sessao.pausar();
    $('aj-rever-sinais').hidden = Sessao.ativa;
    this.refletir();
    this.estadoBaixar();
    $('folha-ajustes').scrollTop = 0;
    $('folha-ajustes').classList.add('aberta');
    $('folha-ajustes').setAttribute('aria-hidden', 'false');
    $('folha-fundo').classList.add('aberta');
    this.aberta = true;
    Voltar.entrar();
  },

  fechar() {
    if (!this.aberta) return;
    $('folha-ajustes').classList.remove('aberta');
    $('folha-ajustes').setAttribute('aria-hidden', 'true');
    $('folha-fundo').classList.remove('aberta');
    this.aberta = false;
    if (Sessao.ativa) {
      Sessao.recalcular(); // o ritmo ou a voz podem ter mudado
      if (this.voltaATocar) Sessao.retomar();
    }
    this.voltaATocar = false;
  },

  // escreve os valores atuais nos controles
  refletir() {
    const d = Ajustes.dados;
    $('aj-entra').textContent = `${d.entra} s`;
    $('aj-sai').textContent = `${d.sai} s`;
    $('aj-pausa').textContent = `${d.pausa} s`;
    const modo = document.querySelector(`input[name="modoVoz"][value="${d.modoVoz}"]`);
    if (modo) modo.checked = true;
    $('aj-volume-voz').value = d.volumeVoz;
    $('aj-voz-aparelho').hidden = d.modoVoz !== 'aparelho';
    $('aj-volume-voz-nota').hidden = !Fala.volumeFixo;
    Voz.avisar();
    $('aj-velocidade-voz').value = d.velocidadeVoz;
    $('aj-sons').checked = d.sons;
    $('aj-volume').value = d.volume;
    $('aj-tela-ligada').checked = d.telaLigada;
    const radio = document.querySelector(`input[name="velocidadePonto"][value="${d.velocidadePonto}"]`);
    if (radio) radio.checked = true;
    const seletor = $('aj-voz-nome');
    if (seletor.options.length) seletor.value = d.vozNome;
    this.refletirValores();
  },

  refletirValores() {
    const d = Ajustes.dados;
    $('aj-velocidade-voz-valor').textContent = `${d.velocidadeVoz.toFixed(2).replace('.', ',')}×`;
    $('aj-volume-valor').textContent = `${Math.round(d.volume * 100)}%`;
    $('aj-volume-voz-valor').textContent = `${Math.round(d.volumeVoz * 100)}%`;
    const ciclo = d.entra + d.sai + d.pausa;
    $('aj-ritmo-nota').textContent = `Uma respiração dura ${ciclo} s.`;
  },

  // botão "Baixar todos os áudios": quantos já estão no aparelho e o tamanho
  async estadoBaixar() {
    const linha = $('aj-baixar-linha');
    if (!Baixar.disponivel() || !Falas.carregado) { linha.hidden = true; return; }
    linha.hidden = false;
    if (Baixar.rodando) return;
    const total = Baixar.ids().length;
    const [feitos, tamanho] = await Promise.all([Baixar.guardados(), Baixar.medir()]);
    if (Baixar.rodando) return;
    const tam = tamanho ? ` (${formatarMB(tamanho)})` : '';
    $('aj-baixar-barra').style.width = `${(feitos / total) * 100}%`;
    if (feitos >= total) {
      $('aj-baixar').textContent = 'Áudios baixados';
      $('aj-baixar').disabled = true;
      $('aj-baixar-nota').textContent = `Todos os ${total} áudios estão no aparelho${tam}. Funciona sem internet.`;
    } else {
      $('aj-baixar').textContent = `Baixar todos os áudios${tam}`;
      $('aj-baixar').disabled = false;
      $('aj-baixar-nota').textContent = feitos
        ? `${feitos} de ${total} já estão no aparelho.`
        : 'Pra usar a voz gravada sem internet. Cada áudio também fica guardado na primeira vez que toca.';
    }
  },

  async baixarAudios() {
    $('aj-baixar').disabled = true;
    const ok = await Baixar.tudo((feitos, total) => {
      $('aj-baixar').textContent = `Baixando ${feitos} de ${total}…`;
      $('aj-baixar-barra').style.width = `${(feitos / total) * 100}%`;
    });
    await this.estadoBaixar();
    if (!ok) $('aj-baixar-nota').textContent = 'Alguns áudios não baixaram. Confere a internet e tenta de novo.';
  },

  // chamada pela Voz quando a lista de vozes muda
  preencherVozes(vozes) {
    const seletor = $('aj-voz-nome');
    seletor.innerHTML = '';
    const padrao = document.createElement('option');
    padrao.value = '';
    padrao.textContent = vozes.length ? 'automática' : 'nenhuma voz em português';
    seletor.appendChild(padrao);
    vozes.forEach((v) => {
      const opcao = document.createElement('option');
      opcao.value = v.name;
      opcao.textContent = `${v.name} (${v.lang})`;
      seletor.appendChild(opcao);
    });
    seletor.disabled = vozes.length === 0;
    seletor.value = vozes.some((v) => v.name === Ajustes.dados.vozNome) ? Ajustes.dados.vozNome : '';
  }
};

/* ---------- 6. som (Web Audio, sem arquivos) ---------- */

const Som = {
  ctx: null,
  ganho: null,

  // no iOS o AudioContext só nasce depois de um toque: chamar dentro de um clique
  preparar() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      this.ctx = new AC();
      this.ganho = this.ctx.createGain();
      this.ganho.connect(this.ctx.destination);
      this.ajustarVolume();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  },

  ajustarVolume() {
    if (this.ganho) this.ganho.gain.value = Ajustes.dados.volume;
  },

  pode() {
    return !!this.ctx && Ajustes.dados.sons && Ajustes.dados.volume > 0;
  },

  nota(freq, inicio, duracao, tipo, volume) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = tipo || 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, inicio);
    g.gain.exponentialRampToValueAtTime(volume || 0.3, inicio + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, inicio + duracao);
    o.connect(g);
    g.connect(this.ganho);
    o.start(inicio);
    o.stop(inicio + duracao + 0.05);
  },

  // tique curto: 3 últimos segundos de cada exercício
  tique() {
    if (!this.pode()) return;
    this.nota(1046.5, this.ctx.currentTime, 0.09, 'sine', 0.25);
  },

  // marca de repetição no modo "vezes"
  marca() {
    if (!this.pode()) return;
    this.nota(659.3, this.ctx.currentTime, 0.16, 'triangle', 0.22);
  },

  // sino de duas notas: troca de exercício e troca de lado
  sino() {
    if (!this.pode()) return;
    const t = this.ctx.currentTime;
    this.nota(659.3, t, 1.4, 'triangle', 0.3);
    this.nota(987.8, t + 0.24, 1.8, 'triangle', 0.24);
  },

  // acorde de quatro notas subindo: fim da rota
  acorde() {
    if (!this.pode()) return;
    const t = this.ctx.currentTime;
    [261.6, 329.6, 392.0, 493.9].forEach((f, i) => {
      this.nota(f, t + i * 0.3, 3.2 - i * 0.3, 'sine', 0.26);
    });
  }
};

Ajustes.aoMudar((chave) => { if (chave === 'volume') Som.ajustarVolume(); });

/* ---------- 7. voz (Web Speech, pt-BR) ---------- */

const Voz = {
  voz: null,
  temPt: false,
  pronta: false,
  falaAtual: null, // { tipo: 'texto' | 'deixa', u }

  disponivel() {
    return 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  },

  iniciar() {
    if (!this.disponivel()) {
      UIAjustes.preencherVozes([]);
      this.avisar();
      return;
    }
    this.escolher();
    speechSynthesis.addEventListener('voiceschanged', () => this.escolher());
    // alguns Android só entregam a lista depois de um tempo
    setTimeout(() => this.escolher(), 1500);
  },

  listar() {
    if (!this.disponivel()) return [];
    return speechSynthesis.getVoices().filter((v) => /^pt([-_]|$)/i.test(v.lang));
  },

  escolher() {
    const vozes = this.listar();
    this.temPt = vozes.length > 0;
    const nome = Ajustes.dados.vozNome;
    this.voz = vozes.find((v) => v.name === nome)
      || vozes.find((v) => /br/i.test(v.lang) && /natural|neural|online|google|luciana|francisca/i.test(v.name))
      || vozes.find((v) => /br/i.test(v.lang))
      || vozes[0]
      || null;
    UIAjustes.preencherVozes(vozes);
    this.avisar();
  },

  // aviso quando a voz do aparelho foi escolhida mas não há voz em português
  avisar() {
    const sem = Ajustes.dados.modoVoz === 'aparelho' && !this.temPt;
    $('aviso-voz').hidden = !sem;
    $('aviso-voz-ajustes').hidden = !sem;
  },

  // no iOS a primeira fala precisa nascer dentro de um toque
  preparar() {
    if (!this.disponivel() || this.pronta) return;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
      this.pronta = true;
    } catch (e) { /* segue sem voz */ }
  },

  estaFalando() {
    return this.disponivel() && (speechSynthesis.speaking || speechSynthesis.pending);
  },

  // quem decide se fala é o tocador (falas.js); aqui só lê o texto.
  // devolve false se o aparelho não tem voz em português
  falar(texto, opcoes) {
    opcoes = opcoes || {};
    if (!this.disponivel() || !texto) return false;
    if (!this.temPt) this.escolher();
    if (!this.temPt) return false;

    const u = new SpeechSynthesisUtterance(texto);
    u.lang = (this.voz && this.voz.lang) || 'pt-BR';
    if (this.voz) u.voice = this.voz;
    u.rate = Ajustes.dados.velocidadeVoz;
    u.pitch = 0.95;
    u.volume = Ajustes.dados.volumeVoz;
    const registro = { tipo: opcoes.tipo || 'texto', u };
    u.onend = u.onerror = () => {
      if (this.falaAtual !== registro) return; // foi cortada de propósito
      this.falaAtual = null;
      if (opcoes.aoAcabar) opcoes.aoAcabar();
    };
    this.falaAtual = registro;

    // o Chrome do Android às vezes engole um speak() logo depois de um cancel()
    const estavaFalando = this.estaFalando();
    speechSynthesis.cancel();
    if (estavaFalando) {
      setTimeout(() => { if (this.falaAtual === registro) speechSynthesis.speak(u); }, 60);
    } else {
      speechSynthesis.speak(u);
    }
    return true;
  },

  silenciar() {
    if (!this.disponivel()) return;
    this.falaAtual = null;
    speechSynthesis.cancel();
  }
};

aoIniciar.push(() => Voz.iniciar());
Ajustes.aoMudar((chave) => { if (chave === 'modoVoz' || chave === 'vozNome') Voz.escolher(); });

/* ---------- 8. guia, ilustração e ponto ocular ---------- */

const DEIXAS = { entra: 'entra', sai: 'solta', pausa: 'espera' };

/* a aura em volta da prancha: cresce no "entra", encolhe no "solta", para na "espera".
   s vem do Motor, de 0,62 (vazio) a 1 (cheio).
   a volta: a linha que contorna a prancha conforme o exercício avança (0 a 1) */
const Guia = {
  ultimaEscala: -1,
  ultimaVolta: -1,
  contorno: 0,       // comprimento da volta, em px
  vazio: 1.035,      // tamanho da aura sem ar
  crescimento: 0.14, // quanto ela cresce até o fim do "entra"

  escala(s) {
    if (Math.abs(s - this.ultimaEscala) < 0.0005) return;
    this.ultimaEscala = s;
    const aura = this.vazio + this.crescimento * limitar((s - 0.62) / 0.38, 0, 1);
    $('aura').style.transform = `scale(${aura.toFixed(4)})`;
  },

  volta(p) {
    p = limitar(p || 0, 0, 1);
    if (Math.abs(p - this.ultimaVolta) < 0.0008) return;
    this.ultimaVolta = p;
    const linha = $('volta');
    // sem a medida do contorno (prancha escondida ou navegador antigo) a linha não aparece
    if (!this.contorno || p <= 0) { linha.style.opacity = '0'; return; }
    linha.style.strokeDashoffset = (this.contorno * (1 - p)).toFixed(2);
    linha.style.opacity = '1';
  },

  // o contorno acompanha o tamanho da prancha
  medir() {
    const prancha = $('card');
    const lado = prancha.clientWidth;
    if (!lado) return;
    const raio = parseFloat(getComputedStyle(prancha).borderTopLeftRadius) || 28;
    const linha = $('volta');
    linha.setAttribute('x', '1.5');
    linha.setAttribute('y', '1.5');
    linha.setAttribute('width', String(Math.max(0, lado - 3)));
    linha.setAttribute('height', String(Math.max(0, lado - 3)));
    linha.setAttribute('rx', String(Math.max(0, raio - 1.5)));
    try {
      this.contorno = linha.getTotalLength();
      linha.style.strokeDasharray = String(this.contorno);
    } catch (e) { this.contorno = 0; }
    const p = this.ultimaVolta;
    this.ultimaVolta = -1;
    this.volta(p);
  },

  zerar() {
    this.ultimaEscala = -1;
    this.ultimaVolta = -1;
  }
};

aoIniciar.push(() => {
  if ('ResizeObserver' in window) new ResizeObserver(() => Guia.medir()).observe($('card'));
  else window.addEventListener('resize', () => Guia.medir());
});

/* o que vai na prancha de um exercício, nesta ordem:
   o boneco 3D, se o exercício tem movimento (movimentos.js) e o aparelho abre 3D;
   img/<id>.webp se existir; se não, o img/<id>.svg de antes (com a cor do segmento) */
const Ilustracao = {
  svgs: new Map(),   // id -> texto do svg
  webps: new Map(),  // id -> Promise<bool>: o .webp existe?
  pedido: 0,
  ESPERA_3D: 1500,   // ms: se o 3D demorar mais que isso pra chegar, a imagem entra no lugar

  // carregar a imagem já testa se ela existe e deixa ela pronta pra aparecer
  temWebp(id) {
    if (!this.webps.has(id)) {
      this.webps.set(id, new Promise((resolver) => {
        const img = new Image();
        img.onload = () => resolver(img.naturalWidth > 0);
        // sem internet pode ser só falha de rede: tenta de novo na próxima vez.
        // com internet, o arquivo não existe: não pede de novo até recarregar o app
        img.onerror = () => { if (navigator.onLine === false) this.webps.delete(id); resolver(false); };
        img.src = `img/${encodeURIComponent(id)}.webp`;
      }));
    }
    return this.webps.get(id);
  },

  async svg(id) {
    if (!this.svgs.has(id)) {
      let texto = '';
      try {
        const resposta = await fetch(`img/${encodeURIComponent(id)}.svg`);
        texto = resposta.ok ? await resposta.text() : '';
      } catch (e) { texto = ''; }
      this.svgs.set(id, texto);
    }
    return this.svgs.get(id);
  },

  async mostrar(id, segmentoId) {
    const el = $('ilustracao');
    const meuPedido = ++this.pedido;
    el.hidden = false;

    if (Palco3D.tem(id)) {
      // quase sempre o 3D já chegou (a sessão pede no começo); se demorar, a imagem entra e ele troca depois
      const chegada = Palco3D.carregar();
      const ok = await Promise.race([chegada, new Promise((resolver) => setTimeout(() => resolver(null), this.ESPERA_3D))]);
      if (meuPedido !== this.pedido) return; // já trocou de exercício
      if (ok && Palco3D.mostrar(id, segmentoId)) return;
      if (ok === null) {
        chegada.then((chegou) => { if (chegou && meuPedido === this.pedido) Palco3D.mostrar(id, segmentoId); });
      }
    }
    Palco3D.esconder();

    const webp = await this.temWebp(id);
    if (meuPedido !== this.pedido) return; // já trocou de exercício
    if (Palco3D.visivel) return;           // o 3D chegou enquanto a imagem carregava
    if (webp) {
      el.className = 'ilustracao foto';
      el.innerHTML = `<img src="img/${encodeURIComponent(id)}.webp" alt="" decoding="async">`;
      return;
    }
    const svg = await this.svg(id);
    if (meuPedido !== this.pedido || Palco3D.visivel) return;
    el.className = 'ilustracao traco';
    el.innerHTML = svg;
    this.enquadrar(el.querySelector('svg'));
  },

  // os desenhos de traço nem sempre ocupam a área toda: aproxima o que der, sem exagerar
  enquadrar(svg) {
    if (!svg || !svg.getBBox) return;
    try {
      const caixa = svg.getBBox();
      if (!(caixa.width > 0 && caixa.height > 0)) return;
      const lado = Math.max(caixa.width, caixa.height, 120) + 24;
      if (lado >= 196) return;
      const x = caixa.x + caixa.width / 2 - lado / 2;
      const y = caixa.y + caixa.height / 2 - lado / 2;
      svg.setAttribute('viewBox', `${x.toFixed(1)} ${y.toFixed(1)} ${lado.toFixed(1)} ${lado.toFixed(1)}`);
    } catch (e) { /* sem medida: fica como está */ }
  },

  preparar(id) {
    if (Palco3D.tem(id)) {
      Palco3D.carregar();
      if (Palco3D.pronto()) return; // o boneco já está à mão: não precisa da imagem de reserva
    }
    this.temWebp(id).then((webp) => { if (!webp) this.svg(id); });
  },

  esconder() {
    this.pedido++;
    TelaCheia.fechar();
    Palco3D.esconder();
    const el = $('ilustracao');
    el.hidden = true;
    el.innerHTML = '';
  }
};

const TelaCheia = {
  aberta: false,

  abrir() {
    const origem = $('ilustracao');
    if (origem.hidden || !origem.innerHTML) return;
    const destino = $('tela-cheia-img');
    $('tela-cheia').style.setProperty('--seg', getComputedStyle($('tela-sessao')).getPropertyValue('--seg'));
    $('tela-cheia').hidden = false;
    if (Palco3D.visivel) {
      // o boneco 3D é um só: sai da prancha e vem pra cá, e continua mexendo com a contagem
      destino.className = 'tela-cheia-img tresd';
      Palco3D.telaCheia(true);
    } else {
      destino.className = `tela-cheia-img ${origem.classList.contains('traco') ? 'traco' : 'foto'}`;
      destino.innerHTML = origem.innerHTML;
    }
    this.aberta = true;
  },

  fechar() {
    if (Palco3D.naTelaCheia) Palco3D.telaCheia(false); // o boneco volta pra prancha
    $('tela-cheia').hidden = true;
    $('tela-cheia-img').innerHTML = '';
    this.aberta = false;
  }
};

aoIniciar.push(() => {
  Palco3D.iniciar();
  // girar o boneco arrastando não conta como toque
  $('card').addEventListener('click', () => { if (!Palco3D.engoleClique()) TelaCheia.abrir(); });
  $('tela-cheia').addEventListener('click', () => { if (!Palco3D.engoleClique()) TelaCheia.fechar(); });
});

const Ponto = {
  // posição relativa ao tamanho do guia: metade do tempo em círculos,
  // metade de um lado pro outro
  posicao(t, total) {
    const periodo = R.pontoOcular[Ajustes.dados.velocidadePonto] || R.pontoOcular.medio;
    const raio = 0.40;
    const metade = total / 2;
    const noCirculo = (tt) => {
      const ang = (2 * Math.PI * tt) / periodo - Math.PI / 2;
      return { x: raio * Math.cos(ang), y: raio * Math.sin(ang) };
    };
    if (t < metade) return noCirculo(t);
    const t2 = t - metade;
    const lado = { x: raio * Math.sin((2 * Math.PI * t2) / periodo), y: 0 };
    // nos primeiros 1,5 s desliza do fim do círculo pro vaivém, sem pulo
    const mistura = suave(t2 / 1.5);
    const fim = noCirculo(metade);
    return { x: fim.x + (lado.x - fim.x) * mistura, y: fim.y + (lado.y - fim.y) * mistura };
  },

  aplicar(pos) {
    const tam = $('card').clientWidth;
    $('ponto-ocular').style.transform = `translate(${(pos.x * tam).toFixed(1)}px, ${(pos.y * tam).toFixed(1)}px)`;
  },

  // com o ponto andando, a imagem fica apagadinha atrás
  mostrar(sim) {
    $('ponto-ocular').hidden = !sim;
    $('guia').classList.toggle('com-ponto', sim);
  }
};

/* ---------- 9. motor da sessão ---------- */

// cálculo puro: o que mostrar no instante t (em s) de um passo
const Motor = {
  calcular(passo, t) {
    if (passo.tipo === 'fala') {
      const d = Rota.duracaoFala(passo);
      return { escala: 0.62, anel: t / d, numero: '', rotulo: '', deixa: '', restante: d - t, fim: t >= d };
    }
    const c = passo.contagem;
    const a = Ajustes.dados;

    if (c.tipo === 'respiracoes') {
      const ciclo = a.entra + a.sai + a.pausa;
      const total = c.valor * ciclo;
      const n = Math.floor(t / ciclo);
      const tc = t - n * ciclo;
      let fase;
      let p;
      if (tc < a.entra) { fase = 'entra'; p = tc / a.entra; }
      else if (tc < a.entra + a.sai) { fase = 'sai'; p = (tc - a.entra) / a.sai; }
      else { fase = 'pausa'; p = a.pausa ? (tc - a.entra - a.sai) / a.pausa : 1; }
      const escala = fase === 'entra' ? 0.62 + 0.38 * suave(p)
        : fase === 'sai' ? 1 - 0.38 * suave(p)
        : 0.62;
      const faltam = Math.max(0, c.valor - n);
      // p: quanto da fase já passou, de 0 a 1 (é o que move o boneco 3D)
      return {
        escala, anel: t / total, numero: faltam, rotulo: faltam === 1 ? 'respiração' : 'respirações',
        deixa: DEIXAS[fase], fase, p, ciclo: n, restante: total - t, fim: t >= total
      };
    }

    if (c.tipo === 'vezes') {
      const intervalo = c.intervalo || R.intervaloVezPadrao;
      const total = c.valor * intervalo;
      const n = Math.floor(t / intervalo);
      const p = (t - n * intervalo) / intervalo;
      // cresce em 70% do intervalo (segura) e solta nos 30% finais
      const escala = p < 0.7 ? 0.62 + 0.38 * (p / 0.7) : 1 - 0.38 * suave((p - 0.7) / 0.3);
      const faltam = Math.max(0, c.valor - n);
      return {
        escala, anel: t / total, numero: faltam, rotulo: faltam === 1 ? 'vez' : 'vezes',
        deixa: '', vez: n, p, restante: total - t, fim: t >= total
      };
    }

    // segundos, com ou sem "cada lado"
    const lados = c.cadaLado ? 2 : 1;
    const total = c.valor * lados;
    const lado = c.cadaLado && t >= c.valor ? 2 : 1;
    const tLado = t - (lado - 1) * c.valor;
    const faltam = Math.max(0, Math.ceil(c.valor - tLado));
    const estado = {
      escala: 0.62, anel: tLado / c.valor, numero: faltam, rotulo: faltam === 1 ? 'segundo' : 'segundos',
      deixa: c.cadaLado ? (lado === 1 ? 'primeiro lado' : 'outro lado') : '',
      lado, restante: total - t, fim: t >= total
    };
    if (passo.exercicio.ponto) estado.ponto = Ponto.posicao(t, total);
    return estado;
  }
};

const Render = {
  ultimo: { numero: null, rotulo: null, deixa: null },
  ultimaFalta: null,

  montarPasso(passo) {
    const seg = passo.segmento;
    $('tela-sessao').style.setProperty('--seg', seg.cor);
    $('sessao-segmento').textContent = seg.nome;
    this.ultimo = { numero: null, rotulo: null, deixa: null };
    Guia.zerar();
    Guia.volta(0);
    $('tela-sessao').classList.toggle('passo-fala', passo.tipo === 'fala');

    if (passo.tipo === 'fala') {
      // sem texto da rotina (abertura, fim de segmento): o texto da fala vai no lugar
      $('sessao-exercicio').textContent = passo.titulo;
      $('sessao-partes').textContent = passo.titulo === seg.nome ? (seg.partes || '') : '';
      $('sessao-passo').textContent = '';
      $('sessao-como').textContent = passo.como || Falas.texto(passo.falaId);
      $('sessao-respiracao').textContent = '';
      $('contador').hidden = true;
      // a figura deitada: num segmento, só ele aceso; na abertura e no Chegar, inteira
      $('figura-seg').innerHTML = Corpo.svg(Corpo.ordem.includes(seg.id) ? { destaque: seg.id } : null);
      Ilustracao.esconder();
      Ponto.mostrar(false);
    } else {
      const ex = passo.exercicio;
      $('sessao-exercicio').textContent = ex.nome;
      $('sessao-partes').textContent = '';
      $('sessao-passo').textContent = passo.de > 1 ? `${passo.numero} de ${passo.de}` : '';
      $('sessao-como').textContent = ex.como;
      $('sessao-respiracao').textContent = ex.respiracao === 'livre' ? 'respiração livre' : (ex.respiracao || '');
      $('contador').hidden = false;
      $('figura-seg').innerHTML = '';
      Ponto.mostrar(false);
      Ilustracao.mostrar(ex.id, seg.id);
    }
    this.botaoTocar();
  },

  aplicar(estado) {
    Guia.escala(estado.escala);
    Guia.volta(estado.anel);
    const numero = String(estado.numero);
    if (numero !== this.ultimo.numero) {
      this.ultimo.numero = numero;
      $('contador-numero').textContent = numero;
    }
    if (estado.rotulo !== this.ultimo.rotulo) {
      this.ultimo.rotulo = estado.rotulo;
      $('contador-rotulo').textContent = estado.rotulo;
    }
    if (estado.deixa !== this.ultimo.deixa) {
      this.ultimo.deixa = estado.deixa;
      $('deixa').textContent = estado.deixa;
    }
    // o ponto ocular só aparece quando a contagem começa
    Ponto.mostrar(!!estado.ponto);
    if (estado.ponto) Ponto.aplicar(estado.ponto);
  },

  // quanto falta pra rota acabar, em minutos
  falta(segundos) {
    const minutos = Math.ceil(Math.max(0, segundos) / 60);
    if (minutos === this.ultimaFalta) return;
    this.ultimaFalta = minutos;
    $('sessao-falta').textContent = minutos <= 0 ? '' : (minutos === 1 ? 'falta 1 min' : `faltam ${minutos} min`);
  },

  botaoTocar() {
    $('tela-sessao').classList.toggle('pausada', Sessao.pausado);
    $('btn-tocar').setAttribute('aria-label', Sessao.pausado ? 'Tocar' : 'Pausar');
  }
};

/* a coluna da esquerda: uma parte por segmento da rota, na cor dele.
   Enche de cima pra baixo conforme a sessão anda: é o caminho pelo corpo. */
const Coluna = {
  partes: [], // { cheia, parte, inicio, duracao }
  atual: -1,

  montar(rota) {
    const caixa = $('coluna');
    caixa.innerHTML = '';
    this.partes = rota.partes.map((parte) => {
      const el = document.createElement('div');
      el.className = 'parte cor';
      el.style.setProperty('--seg', parte.segmento.cor);
      const cheia = document.createElement('div');
      cheia.className = 'parte-cheia';
      el.appendChild(cheia);
      caixa.appendChild(el);
      return { el, cheia, parte, inicio: 0, duracao: 0 };
    });
    this.atual = -1;
    this.medir(rota);
  },

  // a altura de cada parte acompanha o tempo dela
  medir(rota) {
    let soma = 0;
    this.partes.forEach((p) => {
      p.inicio = soma;
      p.duracao = rota.passos.slice(p.parte.primeiro, p.parte.ultimo + 1)
        .reduce((total, passo) => total + Rota.duracaoPasso(passo), 0);
      soma += p.duracao;
      p.el.style.flexGrow = String(Math.max(1, Math.round(p.duracao)));
    });
  },

  // decorrido: segundos desde o começo da rota
  avancar(indice, decorrido) {
    if (indice !== this.atual) {
      this.atual = indice;
      this.partes.forEach((p, i) => { p.cheia.style.transform = `scaleY(${i < indice ? 1 : 0})`; });
    }
    const p = this.partes[indice];
    if (!p) return;
    const feito = p.duracao > 0 ? limitar((decorrido - p.inicio) / p.duracao, 0, 1) : 1;
    p.cheia.style.transform = `scaleY(${feito.toFixed(4)})`;
  }
};

/* continuar depois: a cada passo o app guarda onde a pessoa está.
   Se a sessão for interrompida (ligação, app fechado, bateria), o início
   oferece "Continuar de onde parou" por 12 horas. */
const CHAVE_SESSAO = 'alongamento.sessao';
const VALIDADE_SESSAO = 12 * 60 * 60 * 1000;

const Retomar = {
  guardar(sessao) {
    // no primeiro passo ainda não tem o que continuar
    if (!sessao.rota || sessao.indice <= 0) { this.limpar(); return; }
    const passo = sessao.passo;
    const rota = sessao.rota;
    guardar(CHAVE_SESSAO, JSON.stringify({
      tipo: rota.tipo,
      segmentoId: rota.segmentoId,
      chave: Rota.chavePasso(passo),
      quando: Date.now(),
      registro: Fluxo.registro,
      onde: {
        rota: nomeDaRota(rota.tipo, rota.segmentoId),
        segmento: passo.segmento.nome,
        segmentoId: passo.segmento.id,
        passo: passo.tipo === 'exercicio' ? passo.exercicio.nome : ''
      }
    }));
  },

  ler() {
    try {
      const g = JSON.parse(ler(CHAVE_SESSAO) || 'null');
      if (!g || !g.tipo || !g.chave || !g.onde) return null;
      if (Date.now() - Number(g.quando) > VALIDADE_SESSAO) { this.limpar(); return null; }
      if (g.tipo === 'segmento' && !Rota.segmentoPorId(g.segmentoId)) return null;
      return g;
    } catch (e) { return null; }
  },

  limpar() { apagar(CHAVE_SESSAO); }
};

/* a folha de sair: o X da sessão e o botão de voltar do aparelho passam por aqui,
   pra ninguém perder uma sessão de 50 minutos num toque sem querer */
const Saida = {
  aberta: false,
  voltaATocar: false,

  abrir() {
    if (!Sessao.ativa || this.aberta) return;
    this.voltaATocar = !Sessao.pausado;
    Sessao.pausar();
    $('saida-texto').textContent = Sessao.indice > 0
      ? 'Dá pra continuar depois, de onde você parou.'
      : 'A sessão acabou de começar.';
    $('folha-saida').classList.add('aberta');
    $('folha-saida').setAttribute('aria-hidden', 'false');
    $('folha-fundo').classList.add('aberta');
    this.aberta = true;
    try { $('btn-saida-continuar').focus({ preventScroll: true }); } catch (e) { /* sem foco: segue */ }
    Voltar.entrar();
  },

  fechar() {
    $('folha-saida').classList.remove('aberta');
    $('folha-saida').setAttribute('aria-hidden', 'true');
    $('folha-fundo').classList.remove('aberta');
    this.aberta = false;
  },

  // volta pra sessão do jeito que estava
  continuar() {
    if (!this.aberta) return;
    this.fechar();
    if (this.voltaATocar) Sessao.retomar();
  },

  parar() {
    this.fechar();
    Sessao.encerrar();
  }
};

aoIniciar.push(() => {
  $('btn-sair').addEventListener('click', () => Saida.abrir());
  $('btn-saida-continuar').addEventListener('click', () => Saida.continuar());
  $('btn-saida-encerrar').addEventListener('click', () => Saida.parar());
});

// ids das deixas gravadas, pela fase do guia
const DEIXAS_FALA = { entra: 'entra', sai: 'solta', pausa: 'espera' };

const Sessao = {
  rota: null,
  indice: -1,
  passo: null,
  ativa: false,
  pausado: true,
  falando: false,  // exercício: o áudio dele ainda está tocando e o contador espera
  falaItem: null,
  chegouAoFim: false,
  inicio: 0,
  acumulado: 0,
  duracaoPasso: 0,
  antesDoPasso: 0,
  marcas: null,
  rafId: 0,
  intervaloId: 0,
  fimId: 0,

  // chaveInicial: pra continuar de onde parou (o nome do passo, de Rota.chavePasso)
  iniciar(tipo, segmentoId, chaveInicial) {
    Som.preparar();
    Voz.preparar();
    Fala.destravar();
    this.rota = Rota.montar(tipo, segmentoId);
    if (!this.rota.passos.length) return;
    this.ativa = true;
    this.chegouAoFim = false;
    WakeLock.pedir();
    Coluna.montar(this.rota);
    Render.ultimaFalta = null;
    // deixas e aterrar ficam na memória a sessão inteira
    Fala.preparar(Falas.idsDeixas().concat(['pausa-aterrar', 'pausa-aterrar-meio', 'pausa-aterrar-fim']), true);
    // se a rota tem exercício com boneco 3D, já pede o 3D: quando chegar a vez dele, está pronto
    if (this.rota.passos.some((passo) => passo.tipo === 'exercicio' && Palco3D.tem(passo.exercicio.id))) Palco3D.carregar();
    const achado = chaveInicial ? this.rota.passos.findIndex((passo) => Rota.chavePasso(passo) === chaveInicial) : 0;
    this.irPara(Math.max(0, achado));
    this.ligarRelogio();
  },

  // o ritmo ou a voz mudaram nos Ajustes no meio da sessão: refaz as contas de tempo
  recalcular() {
    if (!this.ativa || !this.passo) return;
    const soma = (passos) => passos.reduce((total, passo) => total + Rota.duracaoPasso(passo), 0);
    this.rota.duracao = soma(this.rota.passos);
    this.duracaoPasso = Rota.duracaoPasso(this.passo);
    this.antesDoPasso = soma(this.rota.passos.slice(0, this.indice));
    Coluna.medir(this.rota);
    Render.ultimaFalta = null;
    this.atualizar();
  },

  // segundos decorridos na contagem do passo atual, descontando pausas.
  // enquanto o áudio do exercício toca, fica em 0
  tempo() {
    if (this.falando) return 0;
    const ms = this.pausado ? this.acumulado : this.acumulado + (agora() - this.inicio);
    return ms / 1000;
  },

  irPara(i) {
    if (i < 0 || i >= this.rota.passos.length) return;
    clearTimeout(this.fimId);
    this.indice = i;
    this.passo = this.rota.passos[i];
    this.acumulado = 0;
    this.inicio = agora();
    this.pausado = false;
    this.falando = false;
    this.falaItem = null;
    this.duracaoPasso = Rota.duracaoPasso(this.passo);
    this.antesDoPasso = this.rota.passos.slice(0, i).reduce((soma, p) => soma + Rota.duracaoPasso(p), 0);
    this.marcas = { fase: null, vez: -1, lado: 1, tiques: {}, meio: false, lados: false, som: false, ultima: false, ficarFim: false };
    Fala.parar();
    Retomar.guardar(this);
    // a tela cheia mostrava o passo anterior: fecha
    if (TelaCheia.aberta) TelaCheia.fechar();

    const ex = this.passo.exercicio;
    if (ex && ex.escurecer) {
      Ilustracao.esconder(); // o Ficar não tem prancha: o boneco 3D descansa
      Ficar.iniciar(this.passo);
    } else {
      Ficar.parar();
      Render.montarPasso(this.passo);
      Telas.mostrar('tela-sessao');
    }

    this.tocarFalaDoPasso();
    this.prepararProximo();
    this.atualizar();
  },

  // passo de fala: o áudio toca junto com o tempo da tela.
  // exercício: o áudio toca primeiro, com o guia parado; o contador começa no fim dele
  tocarFalaDoPasso() {
    const passo = this.passo;
    if (passo.tipo === 'fala') {
      if (passo.falaId) this.falaItem = Fala.tocar(passo.falaId, { legenda: !!passo.como });
      return;
    }
    const id = passo.exercicio.id;
    if (Ajustes.dados.modoVoz === 'nenhuma' || !Falas.tem(id)) return;
    this.falando = true;
    this.falaItem = Fala.tocar(id, {
      aoAcabar: () => { if (this.passo === passo && this.falando) this.comecarContagem(); }
    });
    if (!this.falaItem && this.falando) this.comecarContagem();
  },

  comecarContagem() {
    this.falando = false;
    this.falaItem = null;
    this.acumulado = 0;
    this.inicio = agora();
  },

  // o próximo áudio e a próxima imagem já ficam carregados
  prepararProximo() {
    const ids = [];
    const passo = this.passo;
    if (passo.tipo === 'exercicio') {
      const id = passo.exercicio.id;
      ids.push(`${id}-meio`, 'ultima', 'outro-lado-1', 'outro-lado-2');
      if (id === 'soltar-o-ar') ids.push('soltar-o-ar-som');
      if (passo.exercicio.ponto) ids.push('seguir-o-ponto-lados');
      if (passo.exercicio.escurecer) ids.push('ficar-fim', 'fim');
    }
    const prox = this.rota.passos[this.indice + 1];
    if (prox) {
      if (prox.tipo === 'fala') ids.unshift(prox.falaId);
      else {
        ids.unshift(prox.exercicio.id);
        Ilustracao.preparar(prox.exercicio.id);
      }
    }
    Fala.preparar(ids.filter(Boolean));
  },

  proximo() {
    if (!this.ativa) return;
    if (this.indice + 1 < this.rota.passos.length) this.irPara(this.indice + 1);
    else this.terminar();
  },

  // segundos já andados no passo atual: a fala do exercício conta, as pausas não
  andado() {
    if (!this.passo) return 0;
    const audio = this.passo.tipo === 'exercicio' ? Rota.duracaoAudioExercicio(this.passo) : 0;
    return this.falando ? Math.min(Fala.decorrido(), audio) : audio + this.tempo();
  },

  /* como num tocador: nos 3 primeiros segundos do passo, vai pro passo anterior;
     depois disso, volta ao começo do passo. Dois toques seguidos sempre voltam um passo.
     A fala do exercício conta nesses 3 segundos: antes, com a voz ligada, o botão só
     recomeçava a fala e nunca voltava de exercício. */
  anterior() {
    if (!this.ativa) return;
    if (this.indice > 0 && this.andado() <= 3) this.irPara(this.indice - 1);
    else this.irPara(this.indice);
  },

  pausar() {
    if (this.pausado || !this.ativa) return;
    if (!this.falando) this.acumulado += agora() - this.inicio;
    this.pausado = true;
    Fala.pausar();
    Render.botaoTocar();
  },

  retomar() {
    if (!this.pausado || !this.ativa) return;
    Som.preparar();
    Fala.destravar();
    this.inicio = agora();
    this.pausado = false;
    Render.botaoTocar();
    // se a fala do passo foi cortada (pelo aterrar), começa o passo de novo
    const cortada = this.falaItem && this.falaItem.interrompida;
    if (cortada && (this.falando || this.passo.tipo === 'fala')) {
      this.irPara(this.indice);
      return;
    }
    Fala.retomar();
  },

  alternar() {
    if (this.pausado) this.retomar();
    else this.pausar();
  },

  // sai da sessão; o check-in final decide se aparece
  encerrar() {
    const chegou = this.chegouAoFim;
    this.ativa = false;
    this.pausado = true;
    this.falando = false;
    clearTimeout(this.fimId);
    this.desligarRelogio();
    Fala.parar();
    WakeLock.soltar();
    Ficar.parar();
    Ilustracao.esconder();
    if (Saida.aberta) Saida.fechar();
    if (UIAjustes.aberta) UIAjustes.fechar();
    Fluxo.depoisDaSessao(chegou);
  },

  // fim da rota: acorde, tela de fim dentro do Ficar e a fala "fim"
  terminar() {
    this.pausado = true;
    this.chegouAoFim = true;
    this.desligarRelogio();
    Retomar.limpar();
    Fala.parar();
    Som.acorde();
    Ficar.mostrarFim();
    this.fimId = setTimeout(() => { if (this.ativa) Fala.tocar('fim'); }, 1500);
  },

  ligarRelogio() {
    this.desligarRelogio();
    const laco = () => {
      this.atualizar();
      this.rafId = requestAnimationFrame(laco);
    };
    this.rafId = requestAnimationFrame(laco);
    // reserva pra quando o rAF congela (aba em segundo plano)
    this.intervaloId = setInterval(() => this.atualizar(), 500);
  },

  desligarRelogio() {
    cancelAnimationFrame(this.rafId);
    clearInterval(this.intervaloId);
    this.rafId = 0;
    this.intervaloId = 0;
  },

  atualizar() {
    if (!this.ativa || !this.passo) return;
    const t = this.tempo();
    const estado = Motor.calcular(this.passo, t);
    if (this.falando) {
      // guia parado e sem palavra de fase enquanto o áudio do exercício toca
      estado.escala = 0.62;
      estado.deixa = '';
      delete estado.ponto;
      estado.fim = false;
    }
    if (!this.pausado && !this.falando) this.eventos(estado, t);
    if (!(this.passo.exercicio && this.passo.exercicio.escurecer)) {
      Render.aplicar(estado);
      Palco3D.quadro(this.passo, estado, t);
      // a fala do exercício também conta como tempo andado
      const decorrido = this.antesDoPasso + Math.min(this.andado(), this.duracaoPasso);
      Coluna.avancar(this.passo.parte, decorrido);
      Render.falta(this.rota.duracao - decorrido);
    }
    if (estado.fim && !this.pausado) this.concluirPasso();
  },

  deixa(base) {
    const id = Falas.sortear(base);
    if (id) Fala.tocar(id, { tipo: 'deixa' });
  },

  /* sons e falas nas viradas de fase, repetição e lado, e nos 3 últimos segundos.
     Deixas (entra/solta/espera) só nas 2 primeiras respirações; depois, só o guia. */
  eventos(estado, t) {
    const m = this.marcas;
    const passo = this.passo;
    if (passo.tipo === 'exercicio') {
      const c = passo.contagem;
      const ex = passo.exercicio;
      const total = Rota.duracaoContagem(passo);

      if (c.tipo === 'respiracoes' && estado.fase !== m.fase) {
        m.fase = estado.fase;
        const pausaZerada = estado.fase === 'pausa' && Ajustes.dados.pausa === 0;
        if (!estado.fim) {
          const ultima = estado.fase === 'entra' && estado.ciclo === c.valor - 1 && !m.ultima;
          if (ultima) {
            m.ultima = true;
            Fala.tocar('ultima', { tipo: 'extra' });
          } else if (estado.ciclo < 2 && !pausaZerada) {
            this.deixa(DEIXAS_FALA[estado.fase]);
          }
          // "Soltar o ar": o suspiro com som nas 3 últimas respirações
          if (ex.id === 'soltar-o-ar' && !m.som && estado.fase === 'entra' && estado.ciclo === Math.max(0, c.valor - 3)) {
            m.som = true;
            Fala.tocar('soltar-o-ar-som', { tipo: 'extra' });
          }
        }
      }
      if (c.tipo === 'vezes' && estado.vez !== m.vez) {
        m.vez = estado.vez;
        if (!estado.fim) {
          Som.marca();
          if (estado.vez === c.valor - 1 && !m.ultima) {
            m.ultima = true;
            Fala.tocar('ultima', { tipo: 'extra' });
          }
        }
      }
      if (c.tipo === 'segundos' && c.cadaLado && estado.lado !== m.lado) {
        m.lado = estado.lado;
        if (estado.lado === 2) {
          Som.sino();
          const id = Falas.sortear('outro-lado');
          if (id) Fala.tocar(id, { tipo: 'extra' });
        }
      }
      // na metade: <id>-meio, e o ponto ocular que passa pro lado a lado
      if (!m.meio && t >= total / 2 && !estado.fim) {
        m.meio = true;
        if (Falas.tem(`${ex.id}-meio`)) Fala.tocar(`${ex.id}-meio`, { tipo: 'extra' });
        if (ex.ponto && Falas.tem('seguir-o-ponto-lados')) Fala.tocar('seguir-o-ponto-lados', { tipo: 'extra' });
      }
      if (ex.escurecer) {
        if (!m.ficarFim && estado.restante <= 20 && total > 20) {
          m.ficarFim = true;
          Fala.tocar('ficar-fim', { tipo: 'extra' });
        }
        return; // o Ficar termina em silêncio
      }
    }
    const r = Math.ceil(estado.restante);
    if (r >= 1 && r <= 3 && !m.tiques[r]) {
      m.tiques[r] = true;
      Som.tique();
    }
  },

  concluirPasso() {
    // a fala do passo termina antes de seguir (até 8 s a mais)
    if (this.passo.tipo === 'fala' && Fala.ocupado() && this.tempo() < this.duracaoPasso + 8) return;
    const ultimo = this.indice === this.rota.passos.length - 1;
    if (ultimo) {
      this.terminar();
      return;
    }
    Som.sino();
    this.irPara(this.indice + 1);
  }
};

aoIniciar.push(() => {
  $('btn-tocar').addEventListener('click', () => Sessao.alternar());
  $('btn-anterior').addEventListener('click', () => Sessao.anterior());
  $('btn-proximo').addEventListener('click', () => Sessao.proximo());
  $('btn-forte').addEventListener('click', () => Aterrar.abrir());
});

/* ---------- 12. wake lock ---------- */

const WakeLock = {
  lock: null,
  suportado: 'wakeLock' in navigator,

  async pedir() {
    if (!this.suportado || !Ajustes.dados.telaLigada || this.lock) return;
    try {
      this.lock = await navigator.wakeLock.request('screen');
      this.lock.addEventListener('release', () => { this.lock = null; });
    } catch (e) {
      this.lock = null;
    }
  },

  async soltar() {
    if (!this.lock) return;
    try { await this.lock.release(); } catch (e) { /* já estava solto */ }
    this.lock = null;
  }
};

aoIniciar.push(() => {
  $('aj-tela-nota').hidden = WakeLock.suportado;
  // o sistema solta o lock quando a tela apaga ou o app vai pro fundo; pede de novo ao voltar
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Sessao.ativa) WakeLock.pedir();
  });
});

Ajustes.aoMudar((chave, valor) => {
  if (chave !== 'telaLigada') return;
  if (valor && Sessao.ativa) WakeLock.pedir();
  else if (!valor) WakeLock.soltar();
});

/* ---------- 10. aterrar ---------- */

const Aterrar = {
  ativo: false,
  inicio: 0,
  rafId: 0,
  ultimaFase: null,
  liberado: false,

  // pausa tudo e abre o guia só de expiração por 1 min
  abrir() {
    if (!Sessao.ativa) return;
    Sessao.pausar();
    this.ativo = true;
    this.inicio = agora();
    this.ultimaFase = null;
    this.liberado = false;
    this.meio = false;
    $('btn-aterrar-voltar').hidden = true;
    $('aterrar-deixa').textContent = '';
    $('aterrar-forma').style.transform = 'scale(1)';
    Telas.mostrar('tela-aterrar');
    Fala.tocar('pausa-aterrar', { texto: Falas.texto('pausa-aterrar') || R.textoAterrar });
    cancelAnimationFrame(this.rafId);
    const laco = () => {
      if (!this.ativo) return;
      this.atualizar();
      this.rafId = requestAnimationFrame(laco);
    };
    this.rafId = requestAnimationFrame(laco);
  },

  // 6 s soltando com deixa, 3 s deixando o ar entrar em silêncio
  atualizar() {
    const t = (agora() - this.inicio) / 1000;
    const ciclo = 9;
    const tc = t - Math.floor(t / ciclo) * ciclo;
    let fase;
    let escala;
    if (tc < 6) {
      fase = 'solta';
      escala = 1 - 0.38 * suave(tc / 6);
    } else {
      fase = 'entra';
      escala = 0.62 + 0.38 * suave((tc - 6) / 3);
    }
    $('aterrar-forma').style.transform = `scale(${escala.toFixed(4)})`;
    if (fase !== this.ultimaFase) {
      this.ultimaFase = fase;
      $('aterrar-deixa').textContent = fase === 'solta' ? 'solta o ar devagar' : 'deixa o ar entrar';
    }
    if (!this.meio && t >= R.duracaoAterrar / 2) {
      this.meio = true;
      Fala.tocar('pausa-aterrar-meio', { tipo: 'extra' });
    }
    if (!this.liberado && t >= R.duracaoAterrar) {
      this.liberado = true;
      $('btn-aterrar-voltar').hidden = false;
      Fala.tocar('pausa-aterrar-fim', { tipo: 'extra' });
    }
  },

  fechar() {
    this.ativo = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    Fala.parar();
  },

  // volta pra sessão, ainda pausada: a pessoa toca quando quiser
  voltar() {
    this.fechar();
    Telas.mostrar('tela-sessao');
    Render.botaoTocar();
  },

  encerrar() {
    this.fechar();
    Sessao.encerrar();
  }
};

aoIniciar.push(() => {
  $('btn-aterrar-voltar').addEventListener('click', () => Aterrar.voltar());
  $('btn-aterrar-encerrar').addEventListener('click', () => Aterrar.encerrar());
});

/* ---------- 11. ficar ---------- */

const Ficar = {
  ativo: false,
  aceso: false,
  terminado: false,
  nivel: 0, // opacidade atual do escuro, 0 a 0,97
  ultimoQuadro: 0,
  rafId: 0,

  iniciar(passo) {
    this.ativo = true;
    this.aceso = false;
    this.terminado = false;
    this.nivel = 0;
    this.ultimoQuadro = agora();
    $('ficar-titulo').textContent = passo.exercicio.nome;
    $('ficar-texto').textContent = passo.exercicio.como;
    $('ficar-acoes').hidden = true;
    $('btn-ficar-continuar').hidden = false;
    $('btn-ficar-encerrar').textContent = 'encerrar';
    $('ficar-escuro').style.opacity = '0';
    $('ficar-miolo').style.opacity = '1';
    $('tela-ficar').classList.remove('escurecida');
    Telas.mostrar('tela-ficar');
    cancelAnimationFrame(this.rafId);
    const laco = () => {
      if (!this.ativo) return;
      this.animar();
      this.rafId = requestAnimationFrame(laco);
    };
    this.rafId = requestAnimationFrame(laco);
  },

  // escurece aos poucos; um toque acende um pouco; o texto some junto com a luz
  animar() {
    const t = agora();
    const dt = Math.min(0.1, (t - this.ultimoQuadro) / 1000);
    this.ultimoQuadro = t;
    const alvo = this.aceso ? 0.55 : 0.97;
    const rampa = reduzMovimento ? 8 : 40; // segundos até escurecer de vez
    let velocidade;
    if (alvo > this.nivel) velocidade = 0.97 / rampa; // escurecendo, devagar
    else velocidade = 1.2;                             // acendendo, rápido
    if (alvo > this.nivel) this.nivel = Math.min(alvo, this.nivel + velocidade * dt);
    else this.nivel = Math.max(alvo, this.nivel - velocidade * dt);

    $('ficar-escuro').style.opacity = this.nivel.toFixed(3);
    // a letra troca de escura pra clara no meio do caminho: é onde as duas se leem igual
    $('tela-ficar').classList.toggle('escurecida', this.nivel > 0.5);
    const textoVisivel = this.aceso || this.terminado ? 1 : limitar(1 - (this.nivel - 0.5) / 0.45, 0, 1);
    $('ficar-miolo').style.opacity = textoVisivel.toFixed(3);
  },

  tocar() {
    if (!this.ativo || this.terminado) return;
    this.aceso = true;
    $('ficar-acoes').hidden = false;
  },

  continuar() {
    this.aceso = false;
    $('ficar-acoes').hidden = true;
  },

  // fim da rota: acende um pouco e mostra só "encerrar"
  mostrarFim() {
    if (!this.ativo) this.iniciar({ exercicio: { nome: 'Pronto.', como: '' } });
    this.terminado = true;
    this.aceso = true;
    $('ficar-titulo').textContent = 'Pronto.';
    $('ficar-texto').textContent = 'Fica mais um pouco se quiser. Quando levantar, levanta devagar.';
    $('btn-ficar-continuar').hidden = true;
    $('btn-ficar-encerrar').textContent = 'terminar';
    $('ficar-acoes').hidden = false;
  },

  parar() {
    this.ativo = false;
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    $('tela-ficar').classList.remove('escurecida');
  }
};

aoIniciar.push(() => {
  $('tela-ficar').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    Ficar.tocar();
  });
  $('btn-ficar-continuar').addEventListener('click', () => Ficar.continuar());
  $('btn-ficar-encerrar').addEventListener('click', () => Sessao.encerrar());
});

/* ---------- 12. botão de voltar do aparelho ----------
   Fora do início, o app deixa uma entrada no histórico. Assim o "voltar" do
   Android (ou o gesto de arrastar da borda) não fecha o app no meio da sessão:
   fecha a folha aberta, pergunta se é pra parar, ou volta pro início.
   O app nunca chama history.back(): no início, depois de uma sessão, o primeiro
   "voltar" só avisa e o segundo sai. */

const Voltar = {
  empilhado: false,

  entrar() {
    if (this.empilhado) return;
    try {
      history.pushState({ alongamento: true }, '');
      this.empilhado = true;
    } catch (e) { /* sem histórico: segue sem */ }
  },

  noInicio() { return Telas.atual === 'tela-inicio' || Telas.atual === 'tela-sinais'; },

  aoTrocarTela(id) {
    if (id !== 'tela-inicio' && id !== 'tela-sinais') this.entrar();
  },

  aoVoltar() {
    const estavaEmpilhado = this.empilhado;
    this.empilhado = false;
    if (TelaCheia.aberta) { TelaCheia.fechar(); this.entrar(); return; }
    if (Saida.aberta) { Saida.continuar(); this.entrar(); return; }
    if (UIAjustes.aberta) {
      UIAjustes.fechar();
      if (!this.noInicio()) this.entrar();
      return;
    }
    if (Sessao.ativa) {
      if (Sessao.chegouAoFim) Sessao.encerrar();
      else Saida.abrir();
      this.entrar();
      return;
    }
    if (!this.noInicio()) { Fluxo.voltarAoInicio(); return; }
    if (estavaEmpilhado) AvisoFlutuante.mostrar('Volta de novo pra sair');
  }
};

aoIniciar.push(() => {
  window.addEventListener('popstate', () => Voltar.aoVoltar());
});

/* ---------- 12. PWA ---------- */

aoIniciar.push(() => {
  if (!('serviceWorker' in navigator)) return;
  const registrar = () => navigator.serviceWorker.register('sw.js').catch(() => { /* sem PWA, o app segue igual */ });
  if (document.readyState === 'complete') registrar();
  else window.addEventListener('load', registrar);
});
/* ---------- 13. arranque ---------- */

// chamado por js/inicio.js, depois que todos os arquivos carregaram
function iniciarApp() {
  Icones.aplicar();
  Ajustes.carregar();
  $('texto-sinais').textContent = R.sinaisNormais;
  UIAjustes.montar();
  UIInicio.montar();
  aoIniciar.forEach((f) => f());
  Telas.mostrar(ler(CHAVE_SINAIS) === '1' ? 'tela-inicio' : 'tela-sinais');
}
