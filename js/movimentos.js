/* =========================================================
   Alongamento — movimentos.js

   O que a pessoa em 3D (boneco.js) faz em cada exercício. SÓ MOVIMENTO:
   os textos, os tempos e a contagem continuam em rotina.js, e o relógio
   é o da sessão (app.js). Exercício que não está aqui mostra a imagem
   de sempre (img/<id>.webp ou img/<id>.svg).

   Cada exercício:
     vista        de onde a câmera olha: { az, el, dist, alvo: [x, y, z] }
     quadro(f)    devolve { pose, cena } pro instante f da contagem

   O instante f vem do palco3d.js:
     respirações  { fase: 'entra' | 'sai' | 'pausa', p, ciclo, t }
     vezes        { fase: 'vez', p, vez, t }     p vai de 0 a 1 dentro de cada vez
     segundos     { fase: 'tempo', p, t }
   p vai de 0 a 1 dentro da fase; t são os segundos desde o começo da contagem.
   Enquanto a voz explica o exercício, o boneco fica parado no instante zero.

   O movimento é um pouco maior que o real, pra dar pra ver na tela pequena.
   ========================================================= */
'use strict';

const Movimentos = (() => {
  const { montar, mistura } = Boneco;
  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  const suave = (t) => { t = limitar(t, 0, 1); return t * t * (3 - 2 * t); };

  // o nível do ar (0 a 1) em cada fase, como a aura do app
  const ar = (f) => (f.fase === 'entra' ? suave(f.p) : f.fase === 'sai' ? 1 - suave(f.p) : 0);

  /* ---------- de onde olhar ----------
     Cada vista mostra só o pedaço do corpo que importa no exercício, o maior que couber.
     modo 'retrato': de cima, com o rosto de frente (ver boneco.js). */
  const VISTAS = {
    corpoInclinado: { az: -0.42, el: 0.36, dist: 3.9, alvo: [0.5, 0.2, 0] },
    cabecaAosJoelhos: { az: -0.36, el: 0.36, dist: 3.15, alvo: [0.25, 0.17, 0] },
    quadrilDeLado: { az: -0.14, el: 0.12, dist: 3.0, alvo: [0.64, 0.2, 0] },
    peitoECabeca: { az: -0.30, el: 0.30, dist: 2.3, alvo: [0.10, 0.15, 0] },
    rostoDeFrente: { modo: 'retrato', az: 0.30, el: 0.22, dist: 1.26, alvo: [-0.18, 0.13, 0.045] },
    rostoETeto: { az: 0.06, el: 0.05, dist: 2.6, alvo: [-0.15, 0.41, 0] }
  };

  /* ---------- Barriga primeiro ---------- */
  const MAOS_BARRIGA_E_PEITO = {
    maoD: { em: 'barriga', p: [0.045, 0.108, 0.038], polo: [0.2, -0.6, 1] },
    maoE: { em: 'peito', p: [0.17, 0.124, -0.03], polo: [0.1, -0.6, -1] }
  };

  /* ---------- Báscula ---------- */
  const NEUTRO = montar({ lombar: { flex: 0.085 }, pelve: { flex: -0.16 }, ar: { barriga: 0.5, peito: 0.2 } });
  const ROLOU = montar({ lombar: { flex: -0.01 }, pelve: { flex: 0.27 } });

  /* ---------- Longe e perto ---------- */
  const LAMPADA = [-0.53, 0.75, 0];
  // o braço de trás sobe, o antebraço volta pro rosto e a palma fica uns 20 cm acima dos olhos
  const MAO_NO_ALTO = { maoE: { em: 'solta', p: [-0.15, 0.4, -0.03], polo: [1, 0.4, -0.5] } };

  const EXERCICIOS = {
    // a barriga sobe antes do peito e cai primeiro
    'barriga-primeiro': {
      vista: VISTAS.cabecaAosJoelhos,
      quadro(f) {
        let b = 0, pt = 0;
        if (f.fase === 'entra') { b = suave(f.p / 0.62); pt = suave((f.p - 0.38) / 0.62); }
        else if (f.fase === 'sai') { b = 1 - suave(f.p / 0.6); pt = 1 - suave((f.p - 0.25) / 0.75); }
        return { pose: montar(Object.assign({ ar: { barriga: b, peito: 1.8 * pt } }, MAOS_BARRIGA_E_PEITO)) };
      }
    },

    // ao soltar o ar a lombar encosta e a pelve rola; ao entrar, volta ao neutro
    'bascula': {
      vista: VISTAS.quadrilDeLado,
      quadro(f) {
        let rolou = 1;
        if (f.fase === 'entra') rolou = f.ciclo === 0 ? 0 : 1 - suave(f.p);
        else if (f.fase === 'sai') rolou = suave(f.p);
        return { pose: mistura(NEUTRO, ROLOU, rolou) };
      }
    },

    // sobe começando pela pelve, soltando o ar; desce começando pelo peito, vértebra por vértebra
    'ponte': {
      vista: VISTAS.corpoInclinado,
      quadro(f) {
        let pt = 1, lo = 1, pe = 1;
        if (f.fase === 'sai') { pe = suave(f.p / 0.5); lo = suave((f.p - 0.15) / 0.6); pt = suave((f.p - 0.3) / 0.7); }
        else if (f.fase === 'entra') {
          if (f.ciclo === 0) { pt = lo = pe = 0; }   // começa deitado: a primeira subida é na primeira saída de ar
          else { pt = 1 - suave(f.p / 0.7); lo = 1 - suave((f.p - 0.15) / 0.7); pe = 1 - suave((f.p - 0.4) / 0.6); }
        }
        return {
          pose: montar({
            raiz: { rz: 0.36 * pt, y: 0.102 + 0.012 * pt },
            pescoco: { flex: 0.2 * pt }, cabeca: { flex: 0.16 * pt },
            lombar: { flex: 0.1 * lo }, pelve: { flex: 0.1 * pe + 0.1 * pe * (1 - pt) },
            ar: { barriga: 0.5 * ar(f), peito: 0.2 * ar(f) }
          })
        };
      }
    },

    // boca entreaberta; a cada saída de ar o queixo cai um pouco mais
    'mandibula-pesada': {
      vista: VISTAS.rostoDeFrente,
      quadro(f) {
        let cai = 1;
        if (f.fase === 'entra') cai = f.ciclo === 0 ? 0 : 1 - suave(f.p);
        else if (f.fase === 'sai') cai = suave(f.p);
        return { pose: montar({ rosto: { mandibula: 0.25 + 0.55 * cai, olhos: 0.42 }, ar: { barriga: 0.6 * ar(f), peito: 0.25 * ar(f) } }) };
      }
    },

    // solta o ar com um suspiro e o peito afunda; espera lá embaixo; o ar entra sozinho
    'soltar-o-ar-todo': {
      vista: VISTAS.peitoECabeca,
      quadro(f) {
        const FUNDO = -1.5, CHEIO = 2.6;   // o peito, de afundado a cheio
        let peito = FUNDO, suspiro = 0;
        if (f.fase === 'entra') peito = mistura(f.ciclo === 0 ? 0 : FUNDO, CHEIO, suave(f.p));
        else if (f.fase === 'sai') { peito = mistura(CHEIO, FUNDO, suave(f.p / 0.85)); suspiro = Math.sin(Math.PI * limitar(f.p / 0.9, 0, 1)); }
        const cheio = limitar((peito - FUNDO) / (CHEIO - FUNDO), 0, 1);
        return {
          pose: montar({
            ar: { peito, barriga: 0.45 * cheio },
            ombros: 0.3 * cheio,
            rosto: { mandibula: 0.08 + 0.5 * suspiro, olhos: 0.5 - 0.22 * suspiro }
          }),
          cena: { sopro: suspiro, t: f.t }
        };
      }
    },

    // olha a lâmpada do teto e depois a palma da mão; no "perto" o peito esvazia junto com a aura
    'longe-e-perto': {
      vista: VISTAS.rostoETeto,
      quadro(f) {
        // segura no longe 70% de cada vez, como a aura; o perto fica com o resto
        const p = f.fase === 'vez' ? f.p : 0;
        const perto = suave((p - 0.66) / 0.07) * (1 - suave((p - 0.95) / 0.05));
        const longe = 1 - perto;
        const nivel = p < 0.7 ? suave(p / 0.7) : 1 - suave((p - 0.7) / 0.3);
        return {
          pose: montar(Object.assign({
            rosto: { olhos: 0.62, olhar: perto - longe, mandibula: 0.05 + 0.17 * perto },
            ar: { barriga: 0.5 * nivel, peito: 1.2 * nivel }
          }, MAO_NO_ALTO)),
          cena: {
            lampada: LAMPADA,
            olhares: [{ ate: 'lampada', forca: longe }, { ate: 'maoE', forca: perto, folga: 0.05 }],
            aros: [{ em: 'lampada', raio: 0.115, forca: longe }, { em: 'maoE', raio: 0.105, forca: perto }],
            t: f.t
          }
        };
      }
    }
  };

  return {
    tem: (id) => Object.prototype.hasOwnProperty.call(EXERCICIOS, id),
    de: (id) => (Object.prototype.hasOwnProperty.call(EXERCICIOS, id) ? EXERCICIOS[id] : null),
    ids: () => Object.keys(EXERCICIOS)
  };
})();
