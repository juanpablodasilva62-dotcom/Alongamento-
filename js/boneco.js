/* =========================================================
   Alongamento — boneco.js

   A pessoa dos exercícios, em 3D: a mesma das ilustrações do app
   (pele, cabelo escuro, camiseta azul-acinzentada, tapete cinza),
   pintada chapada e com contorno, como um desenho, só que mexendo.
   Aqui é só o desenho: o que ela faz em cada exercício fica em
   movimentos.js, e quem liga ela na prancha da sessão é o palco3d.js.

   Boneco.criar(canvas) devolve:
     pose(p)            põe o corpo numa pose (ver Boneco.BASE)
     cena(c)            o que aparece em volta: lâmpada, linha do olhar, aro, sopro
     destacar(seg)      as marcas de movimento ficam na cor desse segmento
     vista(v, animar)   muda a câmera: { az, el, dist, alvo:[x,y,z], modo }
     girar(d)           gira a câmera em volta do corpo
     desenhar()         desenha um quadro
     ajustar()          acerta o tamanho quando a tela muda

   Eixos: X vai da cabeça (esquerda) pros pés (direita), Y pra cima,
   Z pra quem olha. O tapete fica em y = 0. Medidas em metros.
   Precisa do three.js (window.THREE) carregado antes de criar().
   ========================================================= */
'use strict';

const Boneco = (() => {
  // as mesmas cores de css/estilo.css (--cor-<segmento>); criar() lê as do CSS se der
  const CORES = {
    ocular: '#8B7BB8', oral: '#C27B6F', cervical: '#6E8CA0', toracico: '#C96F2E',
    diafragmatico: '#7D9B78', abdominal: '#B99232', pelvico: '#A9473A'
  };
  const ORDEM = Object.keys(CORES);
  const TINTA = '#2B2D3E';

  // a pessoa: cada cor com o tom de sombra dela (tiradas das ilustrações do app)
  const PESSOA = {
    pele: ['#C78872', '#B17560'],
    camiseta: ['#A6B7C5', '#8FA2B2'],
    calca: ['#5A6A7B', '#4A5868'],
    cabelo: ['#373848', '#2C2D3B'],
    olho: ['#FFFFFF', '#E4E5EC'],
    boca: ['#5B2F37', '#4B252C'],
    tapete: ['#C9CDD6', '#B2B7C3']
  };

  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
  const suave = (t) => { t = limitar(t, 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- medidas ---------- */
  const M = {
    // onde ficam as dobras do tronco, a partir da linha dos ombros
    diaf: 0.312, barriga: 0.399, pelve: 0.576,
    costas: 0.100,                 // do meio do corpo até o chão, deitado
    braco: 0.270, antebraco: 0.245,
    coxa: 0.420, canela: 0.400,
    cabeca: 1.04                   // a cabeça é um pouco maior que a real, pra dar pra ler o rosto
  };

  // o tronco, anel por anel: [onde, meia-largura, meia-altura na frente, meia-altura nas costas]
  const TRONCO = [
    [-0.045, 0.052, 0.050, 0.050],
    [-0.025, 0.112, 0.062, 0.064],
    [0.000, 0.166, 0.082, 0.086],
    [0.030, 0.186, 0.095, 0.097],
    [0.075, 0.190, 0.101, 0.100],
    [0.150, 0.187, 0.104, 0.100],
    [0.240, 0.176, 0.101, 0.100],
    [0.330, 0.164, 0.096, 0.100],
    [0.420, 0.160, 0.094, 0.100],
    [0.500, 0.164, 0.094, 0.100],
    [0.580, 0.176, 0.096, 0.100],
    [0.660, 0.184, 0.097, 0.100],
    [0.730, 0.170, 0.092, 0.096],
    [0.790, 0.125, 0.078, 0.080],
    [0.830, 0.060, 0.045, 0.045]
  ];
  const BARRA_DA_CAMISETA = 0.612;   // até onde a camiseta desce
  const CINTURA_DA_CALCA = 0.555;

  /* ---------- a pose de descanso: de costas, joelhos dobrados ---------- */
  const BASE = {
    raiz: { x: 0, y: 0.102, z: 0, rx: 0, ry: 0, rz: 0 },   // o peito, na linha dos ombros
    pescoco: { flex: 0, lado: 0, giro: 0 },
    cabeca: { flex: 0, lado: 0, giro: 0 },
    lombar: { flex: 0, lado: 0, giro: 0 },                  // a dobra entre o peito e a barriga
    pelve: { flex: 0, lado: 0, giro: 0 },                   // flex > 0: a pelve rola pra frente
    ar: { barriga: 0, peito: 0 },                           // 0 = sem ar, 1 = cheio
    // olhos: 0 fechado, 0.5 normal, 1 arregalado. olhar: -1 pro alto da cabeça, 1 pros pés
    rosto: { mandibula: 0.05, olhos: 0.5, sobrancelha: 0, olhar: 0 },
    ombros: 0,                                              // 1 = encolhidos até a orelha
    // mãos e pés: onde ficam (p), em que parte se apoiam (em) e pra onde o cotovelo ou o joelho aponta (polo)
    maoD: { em: 'mundo', p: [0.545, 0.046, 0.30], polo: [0, -0.2, 1] },
    maoE: { em: 'mundo', p: [0.545, 0.046, -0.30], polo: [0, -0.2, -1] },
    peD: { p: [1.10, 0.068, 0.105], polo: [0, 1, 0.08], dir: [1, 0, 0] },
    peE: { p: [1.10, 0.068, -0.105], polo: [0, 1, -0.08], dir: [1, 0, 0] }
  };

  // junta uma pose parcial com a de descanso
  function montar(parcial, sobre) {
    const base = sobre || BASE;
    const saida = Array.isArray(base) ? base.slice() : {};
    if (Array.isArray(base)) return Array.isArray(parcial) ? parcial.slice() : saida;
    for (const k of Object.keys(base)) {
      const b = base[k];
      const p = parcial ? parcial[k] : undefined;
      if (p === undefined) saida[k] = (b && typeof b === 'object') ? montar(null, b) : b;
      else if (b && typeof b === 'object') saida[k] = montar(p, b);
      else saida[k] = p;
    }
    return saida;
  }

  // o meio do caminho entre duas poses: t = 0 é a, t = 1 é b
  function mistura(a, b, t) {
    if (typeof a === 'number') return a + (b - a) * t;
    if (typeof a === 'string') return t < 0.5 ? a : b;
    if (Array.isArray(a)) return a.map((v, i) => v + (b[i] - v) * t);
    const saida = {};
    for (const k of Object.keys(a)) saida[k] = mistura(a[k], b[k], t);
    return saida;
  }

  // uma curva suave que passa pelos pontos [onde, v1, v2, ...]; devolve f(onde) -> [v1, v2, ...]
  function curva(pontos) {
    const n = pontos.length;
    const tang = pontos.map((p, i) => {
      const a = pontos[Math.max(0, i - 1)], b = pontos[Math.min(n - 1, i + 1)];
      return p.slice(1).map((_, k) => (b[k + 1] - a[k + 1]) / (b[0] - a[0]));
    });
    return (s) => {
      if (s <= pontos[0][0]) return pontos[0].slice(1);
      if (s >= pontos[n - 1][0]) return pontos[n - 1].slice(1);
      let i = 0;
      while (s > pontos[i + 1][0]) i++;
      const p0 = pontos[i], p1 = pontos[i + 1], h = p1[0] - p0[0], t = (s - p0[0]) / h;
      const t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      return p0.slice(1).map((v, k) => h00 * v + h10 * h * tang[i][k] + h01 * p1[k + 1] + h11 * h * tang[i + 1][k]);
    };
  }

  function criar(canvas) {
    const THREE = window.THREE;
    if (!THREE) return null;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch (erro) {
      return null;
    }
    renderer.setClearColor(0xffffff, 0);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // as cores dos segmentos vêm do CSS, pra tela e marcas nunca discordarem
    const cores = Object.assign({}, CORES);
    try {
      const estilo = getComputedStyle(document.documentElement);
      for (const id of ORDEM) {
        const v = estilo.getPropertyValue(`--cor-${id}`).trim();
        if (/^#[0-9a-f]{6}$/i.test(v)) cores[id] = v;
      }
    } catch (erro) { /* fica com as daqui */ }

    const cena3d = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 40);
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    /* ---------- tinta: cor chapada com um tom de sombra, e o contorno ----------
       A luz vem de cima, um pouco do lado de quem olha. O que não pega luz fica no
       tom de sombra. Não usa as luzes do three.js: a cor na tela é a cor escolhida. */
    const LUZ = V(0.26, 0.84, 0.48).normalize();
    const VERT_TINTA = `
      varying vec3 vNormal;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`;
    const FRAG_TINTA = `
      uniform vec3 cor;
      uniform vec3 sombra;
      uniform vec3 luz;
      uniform float limiar;
      varying vec3 vNormal;
      void main() {
        vec3 l = normalize((viewMatrix * vec4(luz, 0.0)).xyz);
        float claro = smoothstep(limiar - 0.03, limiar + 0.03, dot(normalize(vNormal), l));
        gl_FragColor = vec4(mix(sombra, cor, claro), 1.0);
        #include <colorspace_fragment>
      }`;
    function tinta(par, limiar) {
      return new THREE.ShaderMaterial({
        uniforms: {
          cor: { value: new THREE.Color(par[0]) }, sombra: { value: new THREE.Color(par[1]) },
          luz: { value: LUZ }, limiar: { value: limiar === undefined ? -0.12 : limiar }
        },
        vertexShader: VERT_TINTA, fragmentShader: FRAG_TINTA
      });
    }

    // o contorno: a mesma forma, um pouco maior, vista por dentro. A grossura acompanha
    // a distância, então a linha tem sempre a mesma largura na tela.
    const VERT_LINHA = `
      uniform float grossura;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        mv.xyz += normalize(normalMatrix * normal) * grossura * -mv.z;
        gl_Position = projectionMatrix * mv;
      }`;
    const FRAG_LINHA = `
      uniform vec3 cor;
      void main() {
        gl_FragColor = vec4(cor, 1.0);
        #include <colorspace_fragment>
      }`;
    const GROSSURA = 0.0025;   // fração da distância: uns 1,5 px numa prancha de 260 px
    const linha = (fator) => new THREE.ShaderMaterial({
      uniforms: { cor: { value: new THREE.Color(TINTA) }, grossura: { value: GROSSURA * fator } },
      vertexShader: VERT_LINHA, fragmentShader: FRAG_LINHA, side: THREE.BackSide
    });
    const matLinha = linha(1);
    const matLinhaFina = linha(0.55);
    const matLinhaDedo = linha(0.32);   // os dedos são finos: com linha grossa viram um borrão

    const mat = {};
    for (const nome of Object.keys(PESSOA)) mat[nome] = tinta(PESSOA[nome]);
    mat.escuro = new THREE.MeshBasicMaterial({ color: TINTA });   // pupila, sobrancelha, linha da boca

    /* ---------- formas ---------- */
    const P = (x, y) => new THREE.Vector2(x, y);
    const geoBola = new THREE.SphereGeometry(1, 30, 20);

    // um osso com volume: do raio r0 (em baixo) ao raio r1 (em cima), pontas redondas, centro no meio
    function geoMembro(r0, r1, comp) {
      const pts = [];
      const N = 8;
      for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / N); pts.push(P(r0 * Math.cos(a), -comp / 2 + r0 * Math.sin(a))); }
      for (let i = 0; i <= N; i++) { const a = (Math.PI / 2) * (i / N); pts.push(P(r1 * Math.cos(a), comp / 2 + r1 * Math.sin(a))); }
      return new THREE.LatheGeometry(pts, 20);
    }

    // junta várias formas numa peça só, que dá menos trabalho pro aparelho:
    // [{ geo, lugar: [x, y, z], raios: [x, y, z], giro: [x, y, z] }]
    const geoBolinha = new THREE.SphereGeometry(1, 16, 12);
    function juntar(partes) {
      const pos = [], nor = [], ind = [];
      const m = new THREE.Matrix4(), n3 = new THREE.Matrix3(), q = new THREE.Quaternion(), e = new THREE.Euler();
      const lugar = V(), raios = V(), v = V();
      for (const parte of partes) {
        const g = parte.geo, base = pos.length / 3;
        e.fromArray(parte.giro || [0, 0, 0]);
        m.compose(lugar.fromArray(parte.lugar || [0, 0, 0]), q.setFromEuler(e), raios.fromArray(parte.raios || [1, 1, 1]));
        n3.getNormalMatrix(m);
        const p = g.attributes.position, n = g.attributes.normal;
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(m);
          pos.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize();
          nor.push(v.x, v.y, v.z);
        }
        const idx = g.index.array;
        for (let i = 0; i < idx.length; i++) ind.push(idx[i] + base);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setIndex(ind);
      return geo;
    }

    const corpo = new THREE.Group();
    cena3d.add(corpo);

    // uma peça com o contorno dela. traco: 1 normal, 0.5 fino, 0.3 de dedo, 0 sem
    function peca(geo, material, pai, traco) {
      const m = new THREE.Mesh(geo, material);
      m.castShadow = true;
      (pai || corpo).add(m);
      if (traco !== 0) m.add(new THREE.Mesh(geo, traco === 0.3 ? matLinhaDedo : traco === 0.5 ? matLinhaFina : matLinha));
      return m;
    }
    function bola(material, pai, raios, lugar, traco) {
      const m = peca(geoBola, material, pai, traco);
      m.scale.set(raios[0], raios[1], raios[2]);
      m.position.set(lugar[0], lugar[1], lugar[2]);
      return m;
    }
    const junta = (pai, x, y) => {
      const j = new THREE.Group();
      j.position.set(x || 0, y || 0, 0);
      pai.add(j);
      return j;
    };

    /* ---------- luz e sombra no tapete ---------- */
    const sol = new THREE.DirectionalLight(0xffffff, 1);
    sol.position.copy(LUZ).multiplyScalar(5).add(V(0.5, 0, 0));
    sol.target.position.set(0.5, 0, 0);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    const sc = sol.shadow.camera;
    sc.left = -1.5; sc.right = 1.5; sc.top = 1.3; sc.bottom = -1.3; sc.near = 0.5; sc.far = 12;
    sol.shadow.bias = -0.0004;
    cena3d.add(sol, sol.target);

    (function tapete() {
      const w = 1.92, h = 0.74, r = 0.07;
      const f = new THREE.Shape();
      f.moveTo(-w / 2 + r, -h / 2);
      f.lineTo(w / 2 - r, -h / 2); f.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      f.lineTo(w / 2, h / 2 - r); f.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      f.lineTo(-w / 2 + r, h / 2); f.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      f.lineTo(-w / 2, -h / 2 + r); f.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      const geo = new THREE.ExtrudeGeometry(f, { depth: 0.016, bevelEnabled: false, curveSegments: 12 });
      geo.rotateX(Math.PI / 2);            // deita: a face de cima fica em y = 0
      const m = new THREE.Mesh(geo, mat.tapete);
      m.position.set(0.53, 0, 0);
      cena3d.add(m);
      // a sombra do corpo cai numa folha transparente em cima do tapete
      const folha = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShadowMaterial({ color: TINTA, opacity: 0.17 }));
      folha.rotation.x = -Math.PI / 2;
      folha.position.set(0.53, 0.0006, 0);
      folha.receiveShadow = true;
      cena3d.add(folha);
    })();

    /* ---------- as dobras do corpo ---------- */
    const torax = junta(corpo);
    const jDiaf = junta(torax, M.diaf);
    const jBarriga = junta(jDiaf, M.barriga - M.diaf);
    const jPelve = junta(jBarriga, M.pelve - M.barriga);
    const jPescoco = junta(torax);
    const jCabeca = junta(jPescoco, -0.050, 0.014);

    // onde as mãos se apoiam: sobem e descem com a respiração, junto com a camiseta
    const anc = {
      peito: new THREE.Object3D(), diaf: new THREE.Object3D(),
      barriga: new THREE.Object3D(), pelve: new THREE.Object3D(), cabeca: new THREE.Object3D()
    };
    torax.add(anc.peito); jDiaf.add(anc.diaf); jBarriga.add(anc.barriga); jPelve.add(anc.pelve); jCabeca.add(anc.cabeca);
    anc.pelve.scale.z = 1.897;
    anc.cabeca.position.x = -0.111;
    const LARGURA = { peito: 1.92, diaf: 1.835, barriga: 1.828 };

    /* ---------- tronco: uma peça só, que dobra e respira ----------
       Cada anel segue as dobras do corpo (peito, diafragma, barriga, pelve) e
       enche pra frente com o ar; as costas ficam no chão. */
    const perfil = curva(TRONCO);
    const plato = (s, a, b, c, d) => suave((s - a) / (b - a)) * (1 - suave((s - c) / (d - c)));
    const ORIGENS = [0, M.diaf, M.barriga, M.pelve];
    const QUADROS = [torax, jDiaf, jBarriga, jPelve];

    function criarTronco(sIni, sFim, material, folga, tampaIni, tampaFim) {
      const VOLTA = 30;
      const passos = Math.max(4, Math.round((sFim - sIni) / 0.013));
      const aneis = [];
      for (let i = 0; i <= passos; i++) {
        const s = sIni + (sFim - sIni) * (i / passos);
        const [rz, ryF, ryC] = perfil(s);
        let a = 0, b = 0, w = 0;   // de que dobras o anel depende
        if (s < 0.285) { a = b = 0; }
        else if (s < 0.340) { a = 0; b = 1; w = suave((s - 0.285) / 0.055); }
        else if (s < 0.375) { a = b = 1; }
        else if (s < 0.425) { a = 1; b = 2; w = suave((s - 0.375) / 0.05); }
        else if (s < 0.540) { a = b = 2; }
        else if (s < 0.615) { a = 2; b = 3; w = suave((s - 0.540) / 0.075); }
        else { a = b = 3; }
        aneis.push({
          s, rz: rz + folga, ryF: ryF + folga, ryC: ryC + folga * 0.3, a, b, w,
          peito: plato(s, -0.02, 0.05, 0.22, 0.33), diaf: plato(s, 0.26, 0.33, 0.37, 0.44), barriga: plato(s, 0.37, 0.44, 0.54, 0.63)
        });
      }
      // a volta de cada anel: quase uma elipse, um pouco mais quadrada
      const cy = [], cz = [];
      for (let j = 0; j < VOLTA; j++) {
        const t = (2 * Math.PI * j) / VOLTA, c = Math.cos(t), sn = Math.sin(t);
        cy.push(Math.sign(c) * Math.pow(Math.abs(c), 0.86));
        cz.push(Math.sign(sn) * Math.pow(Math.abs(sn), 0.86));
      }
      const nAneis = aneis.length;
      const extras = (tampaIni ? 1 : 0) + (tampaFim ? 1 : 0);
      const pos = new Float32Array((nAneis * VOLTA + extras) * 3);
      const ind = [];
      for (let i = 0; i < nAneis - 1; i++) {
        for (let j = 0; j < VOLTA; j++) {
          const a = i * VOLTA + j, b = i * VOLTA + ((j + 1) % VOLTA), c = (i + 1) * VOLTA + j, d = (i + 1) * VOLTA + ((j + 1) % VOLTA);
          ind.push(a, b, c, b, d, c);
        }
      }
      let iIni = -1, iFim = -1, proximo = nAneis * VOLTA;
      if (tampaIni) { iIni = proximo++; for (let j = 0; j < VOLTA; j++) ind.push(iIni, (j + 1) % VOLTA, j); }
      if (tampaFim) {
        iFim = proximo++;
        const base = (nAneis - 1) * VOLTA;
        for (let j = 0; j < VOLTA; j++) ind.push(iFim, base + j, base + ((j + 1) % VOLTA));
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
      geo.setIndex(ind);
      const malha = peca(geo, material, corpo, 1);
      malha.frustumCulled = false;
      malha.children[0].frustumCulled = false;

      const pa = [0, 0, 0], pb = [0, 0, 0];
      const levar = (m, x, y, z, saida) => {
        const e = m.elements;
        saida[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
        saida[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        saida[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      };
      const ponto = (anel, x, y, z, k) => {
        levar(QUADROS[anel.a].matrixWorld, x - ORIGENS[anel.a], y, z, pa);
        if (anel.w > 0) {
          levar(QUADROS[anel.b].matrixWorld, x - ORIGENS[anel.b], y, z, pb);
          pa[0] += (pb[0] - pa[0]) * anel.w; pa[1] += (pb[1] - pa[1]) * anel.w; pa[2] += (pb[2] - pa[2]) * anel.w;
        }
        pos[k] = pa[0]; pos[k + 1] = pa[1]; pos[k + 2] = pa[2];
      };

      // chamar depois de corpo.updateMatrixWorld(): escreve os pontos no lugar
      function atualizar(ar) {
        for (let i = 0; i < nAneis; i++) {
          const anel = aneis[i];
          const sy = 1 + 0.085 * ar.peito * anel.peito + (0.15 * ar.barriga + 0.06 * ar.peito) * anel.diaf + 0.26 * ar.barriga * anel.barriga;
          const sz = 1 + 0.03 * ar.peito * anel.peito + 0.04 * ar.barriga * anel.diaf + 0.05 * ar.barriga * anel.barriga;
          for (let j = 0; j < VOLTA; j++) {
            const y0 = cy[j] >= 0 ? anel.ryF * cy[j] : anel.ryC * cy[j];
            const y = -anel.ryC + (y0 + anel.ryC) * sy;       // enche a partir das costas
            ponto(anel, anel.s, y, anel.rz * cz[j] * sz, (i * VOLTA + j) * 3);
          }
        }
        if (tampaIni) { const a0 = aneis[0]; ponto(a0, a0.s - 0.004, (a0.ryF - a0.ryC) / 2, 0, iIni * 3); }
        if (tampaFim) { const a1 = aneis[nAneis - 1]; ponto(a1, a1.s + 0.012, (a1.ryF - a1.ryC) / 2, 0, iFim * 3); }
        geo.attributes.position.needsUpdate = true;
        geo.computeVertexNormals();
      }
      return { atualizar };
    }

    const calcaQuadril = criarTronco(CINTURA_DA_CALCA, 0.830, mat.calca, 0, false, true);
    const camiseta = criarTronco(-0.045, BARRA_DA_CAMISETA, mat.camiseta, 0.005, true, false);

    /* ---------- pescoço e cabeça ---------- */
    const geoPescoco = new THREE.CapsuleGeometry(0.046, 0.11, 8, 20);
    geoPescoco.rotateZ(Math.PI / 2);
    const pescoco = peca(geoPescoco, mat.pele, jPescoco, 1);
    pescoco.position.set(-0.05, -0.006, 0);

    /* a cabeça é desenhada em pé e depois deitada junto com o corpo:
       aqui dentro, Y é o alto da cabeça, Z é a frente do rosto e X é o lado. */
    const cab = new THREE.Group();
    cab.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(-1, 0, 0), V(0, 1, 0)));
    cab.position.set(-0.128, 0.006, 0);
    cab.scale.setScalar(M.cabeca);
    jCabeca.add(cab);

    const CR = [0.090, 0.116, 0.102];                       // o crânio
    bola(mat.pele, cab, CR, [0, 0, 0], 1);
    // onde fica a pele do rosto no ponto (x, y), e pra onde ela olha
    const naPele = (x, y) => CR[2] * Math.sqrt(Math.max(0, 1 - (x * x) / (CR[0] * CR[0]) - (y * y) / (CR[1] * CR[1])));
    const viradoPraFora = (obj, x, y) => {
      const z = naPele(x, y);
      obj.position.set(x, y, z);
      const n = V(x / (CR[0] * CR[0]), y / (CR[1] * CR[1]), z / (CR[2] * CR[2])).normalize();
      obj.quaternion.setFromUnitVectors(V(0, 0, 1), n);
    };

    // a mandíbula gira perto da orelha; por dentro, o escuro da boca aparece quando ela abre
    bola(mat.boca, cab, [0.036, 0.030, 0.038], [0, -0.070, 0.040], 0);
    const jMand = new THREE.Group();
    jMand.position.set(0, -0.028, -0.020);
    cab.add(jMand);
    bola(mat.pele, jMand, [0.057, 0.060, 0.072], [0, -0.051, 0.043], 1);

    // orelhas e nariz, numa peça só
    peca(juntar([
      { geo: geoBolinha, raios: [0.011, 0.027, 0.017], lugar: [0.089, -0.004, -0.006] },
      { geo: geoBolinha, raios: [0.011, 0.027, 0.017], lugar: [-0.089, -0.004, -0.006] },
      { geo: geoBolinha, raios: [0.014, 0.022, 0.024], lugar: [0, -0.024, 0.097] }
    ]), mat.pele, cab, 0.5);
    // o risco embaixo do nariz, pra ele aparecer também de frente
    const geoNarina = new THREE.TorusGeometry(0.0085, 0.0015, 6, 12, Math.PI * 0.8);
    geoNarina.rotateZ(Math.PI + Math.PI * 0.1);
    const narina = new THREE.Mesh(geoNarina, mat.escuro);
    narina.position.set(0, -0.0335, 0.1135);
    narina.rotation.x = 0.5;
    cab.add(narina);

    // boca: fechada é uma linha; aberta, um oval escuro que cresce com a mandíbula
    const BOCA = -0.066;   // a altura da boca
    const geoLinhaBoca = new THREE.CapsuleGeometry(0.0024, 0.032, 4, 10);
    geoLinhaBoca.rotateZ(Math.PI / 2);
    const bocaFechada = new THREE.Mesh(geoLinhaBoca, mat.escuro);
    bocaFechada.position.set(0, BOCA, 0.0945);
    cab.add(bocaFechada);
    const bocaAberta = new THREE.Mesh(geoBolinha, mat.boca);
    cab.add(bocaAberta);

    // olhos e sobrancelhas
    const geoArco = new THREE.TorusGeometry(0.0115, 0.0021, 6, 14, Math.PI * 0.72);
    geoArco.rotateZ(Math.PI + Math.PI * 0.14);              // o arco fica virado pra baixo, como olho fechado
    const geoSobr = new THREE.CapsuleGeometry(0.0050, 0.027, 4, 10);
    geoSobr.rotateZ(Math.PI / 2);
    const olhos = [];
    for (const lado of [1, -1]) {
      const g = new THREE.Group();
      cab.add(g);
      viradoPraFora(g, lado * 0.034, 0.012);
      const borda = new THREE.Mesh(geoBolinha, mat.escuro);
      const branco = new THREE.Mesh(geoBolinha, mat.olho);
      const pupila = new THREE.Mesh(geoBolinha, mat.escuro);
      const fechado = new THREE.Mesh(geoArco, mat.escuro);
      fechado.position.set(0, -0.004, 0.0015);
      g.add(borda, branco, pupila, fechado);
      const sobr = new THREE.Mesh(geoSobr, mat.cabelo);
      cab.add(sobr);
      olhos.push({ lado, borda, branco, pupila, fechado, sobr });
    }

    // cabelo: um casquete e os cachos em volta, que dão o contorno cheio de curvas
    const CASQUETE = { c: [0, 0.030, -0.018], r: [0.097, 0.106, 0.108] };
    const CACHOS = [
      [0, 0.86, 0.50, 0.040], [0.42, 0.80, 0.42, 0.036], [-0.42, 0.80, 0.42, 0.036], [0, 1, 0.05, 0.042],
      [0.55, 0.80, -0.10, 0.038], [-0.55, 0.80, -0.10, 0.038], [0.80, 0.52, 0.12, 0.032], [-0.80, 0.52, 0.12, 0.032],
      [0.88, 0.25, -0.25, 0.034], [-0.88, 0.25, -0.25, 0.034], [0, 0.75, -0.62, 0.042],
      [0.55, 0.45, -0.68, 0.040], [-0.55, 0.45, -0.68, 0.040], [0, 0.20, -0.98, 0.044],
      [0.60, -0.10, -0.78, 0.036], [-0.60, -0.10, -0.78, 0.036], [0, -0.40, -0.90, 0.036]
    ];
    peca(juntar([{ geo: geoBola, raios: CASQUETE.r, lugar: CASQUETE.c }].concat(CACHOS.map(([dx, dy, dz, r]) => {
      const n = Math.hypot(dx, dy, dz);
      return {
        geo: geoBolinha, raios: [r, r, r],
        lugar: [0, 1, 2].map((k) => CASQUETE.c[k] + ([dx, dy, dz][k] / n) * CASQUETE.r[k] * 0.93)
      };
    }))), mat.cabelo, cab, 1);

    // de onde sai o olhar (entre os olhos) e de onde sai o ar (a boca)
    const pontoOlhar = new THREE.Object3D();
    pontoOlhar.position.set(0, 0.012, 0.116);
    cab.add(pontoOlhar);
    const pontoBoca = new THREE.Object3D();
    pontoBoca.position.set(0, -0.068, 0.112);
    cab.add(pontoBoca);

    /* ---------- braços e pernas ---------- */
    const membros = {};
    const ancoras = {};
    const geoDedo = (r, comp) => { const g = new THREE.CapsuleGeometry(r, comp, 4, 10); g.rotateZ(-Math.PI / 2); g.translate(comp / 2, 0, 0); return g; };
    // a manga curta: uma cúpula no ombro e um tubo até a barra
    function geoManga() {
      const pts = [];
      const y0 = -M.braco / 2, R = 0.053;
      for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * (i / 8); pts.push(P(R * Math.cos(a), y0 + R * Math.sin(a))); }
      pts.push(P(R - 0.001, y0 + 0.06), P(R - 0.003, y0 + 0.118), P(0.046, y0 + 0.125));
      return new THREE.LatheGeometry(pts, 20);
    }
    for (const lado of ['D', 'E']) {
      const s = lado === 'D' ? 1 : -1;
      ancoras['ombro' + lado] = new THREE.Object3D();
      ancoras['ombro' + lado].position.set(0.052, 0, s * 0.214);
      torax.add(ancoras['ombro' + lado]);
      ancoras['quadril' + lado] = new THREE.Object3D();
      ancoras['quadril' + lado].position.set(0.125, 0.002, s * 0.094);
      jPelve.add(ancoras['quadril' + lado]);

      const braco = peca(geoMembro(0.043, 0.038, M.braco), mat.pele, corpo, 1);
      peca(geoManga(), mat.camiseta, braco, 1);
      const antebraco = peca(geoMembro(0.037, 0.028, M.antebraco), mat.pele, corpo, 1);

      // a mão: palma, quatro dedos e o polegar. X vai pros dedos, Y é o dorso, Z é o lado
      const mao = new THREE.Group();
      corpo.add(mao);
      bola(mat.pele, mao, [0.044, 0.014, 0.037], [0, 0, 0], 0.5);
      const DEDOS = [[-0.0255, 0.044, -0.13], [-0.0085, 0.054, -0.04], [0.0085, 0.050, 0.05], [0.0255, 0.038, 0.16]];
      peca(juntar(DEDOS.map(([z, comp, abre]) => ({ geo: geoDedo(0.0085, comp), lugar: [0.030, 0, z * -s], giro: [0, abre * s, 0] }))
        .concat([{ geo: geoDedo(0.0098, 0.034), lugar: [-0.014, 0, -s * 0.030], giro: [0, s * 0.95, 0] }])), mat.pele, mao, 0.3);

      // o pé: mais largo que alto, com os dedos na ponta (o dedão fica do lado de dentro)
      const pe = peca(geoMembro(0.036, 0.030, 0.150), mat.pele, corpo, 1);
      pe.scale.set(0.74, 1, 1.12);
      const DEDOS_DO_PE = [[-0.024, 0.0150], [-0.008, 0.0125], [0.005, 0.0115], [0.016, 0.0105], [0.026, 0.0095]];
      peca(juntar(DEDOS_DO_PE.map(([z, r]) => ({
        geo: geoBolinha, raios: [r / 0.74, r * 1.25, r / 1.12], lugar: [-0.006, 0.086 + r * 0.5, z * s]
      }))), mat.pele, pe, 0.3);

      membros[lado] = {
        braco, antebraco, mao, pe,
        coxa: peca(geoMembro(0.080, 0.060, M.coxa), mat.calca, corpo, 1),
        canela: peca(geoMembro(0.057, 0.041, M.canela), mat.calca, corpo, 1)
      };
    }

    const PARTES = anc;

    /* ---------- contas ---------- */
    const EIXO_Y = V(0, 1, 0);
    const S = V(), T = V(), meio = V(), fim = V(), polo = V(), d = V(), perp = V(), dir = V(), nor = V(), lat = V(), aux = V();
    const m4 = new THREE.Matrix4();

    // dois ossos de tamanho fixo entre S e T, dobrando pro lado do polo
    function doisOssos(a, b) {
      d.copy(T).sub(S);
      let dist = d.length();
      if (dist < 1e-5) { d.set(1, 0, 0); dist = 1e-5; } else d.multiplyScalar(1 / dist);
      const alcance = limitar(dist, Math.abs(a - b) + 0.002, a + b - 0.002);
      const x = (a * a - b * b + alcance * alcance) / (2 * alcance);
      const h = Math.sqrt(Math.max(a * a - x * x, 0));
      perp.copy(polo).addScaledVector(d, -polo.dot(d));
      if (perp.lengthSq() < 1e-8) perp.set(0, 1, 0).addScaledVector(d, -d.y);
      perp.normalize();
      meio.copy(S).addScaledVector(d, x).addScaledVector(perp, h);
      fim.copy(S).addScaledVector(d, alcance);
    }

    function ligar(osso, a, b) {
      osso.position.copy(a).add(b).multiplyScalar(0.5);
      aux.copy(b).sub(a).normalize();
      osso.quaternion.setFromUnitVectors(EIXO_Y, aux);
    }

    function onde(alvo, saida) {
      saida.set(alvo.p[0], alvo.p[1], alvo.p[2]);
      const parte = PARTES[alvo.em];
      if (parte) parte.localToWorld(saida);
      return saida;
    }

    /* ---------- pose ---------- */
    function pose(p) {
      torax.position.set(p.raiz.x, p.raiz.y, p.raiz.z);
      torax.rotation.set(p.raiz.rx, p.raiz.ry, p.raiz.rz);

      // a cadeia de cima cresce pro lado da cabeça (-X): flexão é levar o queixo pro peito
      jPescoco.rotation.set(p.pescoco.giro, p.pescoco.lado, -p.pescoco.flex);
      jCabeca.rotation.set(p.cabeca.giro, p.cabeca.lado, -p.cabeca.flex);

      jDiaf.rotation.set(p.lombar.giro * 0.4, p.lombar.lado * 0.4, p.lombar.flex * 0.4);
      jBarriga.rotation.set(p.lombar.giro * 0.6, p.lombar.lado * 0.6, p.lombar.flex * 0.6);
      jPelve.rotation.set(p.pelve.giro, p.pelve.lado, p.pelve.flex);

      // respiração: os apoios das mãos sobem junto com a camiseta; as costas ficam no lugar
      const encher = (apoio, quanto, largura, base) => {
        apoio.scale.set(1, 1 + quanto, base * (1 + largura));
        apoio.position.y = M.costas * quanto;
      };
      encher(anc.barriga, 0.26 * p.ar.barriga, 0.05 * p.ar.barriga, LARGURA.barriga);
      encher(anc.peito, 0.085 * p.ar.peito, 0.03 * p.ar.peito, LARGURA.peito);
      encher(anc.diaf, 0.15 * p.ar.barriga + 0.06 * p.ar.peito, 0.04 * p.ar.barriga, LARGURA.diaf);

      // rosto: a mandíbula desce e a boca abre junto
      const abre = limitar(p.rosto.mandibula, 0, 1.3);
      jMand.rotation.x = 0.30 * abre;
      const aberta = abre > 0.12;
      bocaFechada.visible = !aberta;
      bocaAberta.visible = aberta;
      if (aberta) {
        const alto = 0.004 + 0.019 * abre;
        bocaAberta.scale.set(0.0165 - 0.002 * abre, alto, 0.006);
        bocaAberta.position.set(0, BOCA + 0.002 - alto * 0.85, 0.0905 - 0.007 * abre);
      }

      const o = p.rosto.olhos;                                 // 0 fechado, 0.5 normal, 1 arregalado
      const sb = p.rosto.sobrancelha;                          // 1 lá em cima, -1 franzida
      const olhar = limitar(p.rosto.olhar || 0, -1, 1);
      for (const e of olhos) {
        const fechou = o < 0.12;
        e.fechado.visible = fechou;
        e.borda.visible = e.branco.visible = e.pupila.visible = !fechou;
        if (!fechou) {
          // normal: quase só a pupila, com um pouco de branco dos lados; arregalado: branco em volta
          const larg = 0.0142 + 0.0030 * Math.max(0, o - 0.5) * 2;
          const alto = Math.max(0.0022, 0.0166 * o);
          e.branco.scale.set(larg, alto, 0.0022);
          e.borda.scale.set(larg + 0.0026, alto + 0.0026, 0.0018);
          e.borda.position.z = -0.0006;
          const pup = Math.min(0.0070 - 0.0014 * Math.max(0, o - 0.5) * 2, alto * 0.97);
          e.pupila.scale.set(pup, pup, 0.0018);
          // o olhar: pro alto da cabeça (-1) ou pros pés (1)
          // os olhos ficam um pouco virados pra fora (a cabeça é redonda): a pupila compensa indo pro lado do nariz
          e.pupila.position.set(-e.lado * 0.0016, -olhar * Math.max(0.0012, alto - pup) * 0.9, 0.0012);
        }
        const y = 0.037 + (sb > 0 ? 0.017 * sb : 0.006 * sb);
        const x = e.lado * (0.036 + 0.004 * Math.min(0, sb));
        e.sobr.position.set(x, y, naPele(x, y) + 0.0032);
        e.sobr.rotation.set(0, e.lado * 0.36, e.lado * (0.05 + 0.34 * Math.max(0, -sb) - 0.03 * Math.max(0, sb)));
      }

      // ombros encolhidos sobem pro lado da cabeça
      ancoras.ombroD.position.x = ancoras.ombroE.position.x = 0.052 - 0.045 * p.ombros;

      corpo.updateMatrixWorld(true);
      calcaQuadril.atualizar(p.ar);
      camiseta.atualizar(p.ar);

      for (const lado of ['D', 'E']) {
        const mm = membros[lado];

        // braço: ombro → cotovelo → pulso
        const mao = p['mao' + lado];
        ancoras['ombro' + lado].getWorldPosition(S);
        onde(mao, T);
        polo.fromArray(mao.polo);
        doisOssos(M.braco, M.antebraco);
        ligar(mm.braco, S, meio);
        ligar(mm.antebraco, meio, fim);
        // a mão segue o antebraço; apoiada em algo, deita na superfície
        dir.copy(fim).sub(meio).normalize();
        if (mao.em !== 'solta') { dir.y *= 0.12; dir.normalize(); }
        nor.set(0, 1, 0);
        lat.crossVectors(dir, nor).normalize();
        nor.crossVectors(lat, dir).normalize();
        m4.makeBasis(dir, nor, lat);
        mm.mao.quaternion.setFromRotationMatrix(m4);
        mm.mao.position.copy(fim).addScaledVector(dir, 0.048);

        // perna: quadril → joelho → tornozelo
        const pe = p['pe' + lado];
        ancoras['quadril' + lado].getWorldPosition(S);
        T.fromArray(pe.p);
        polo.fromArray(pe.polo);
        doisOssos(M.coxa, M.canela);
        ligar(mm.coxa, S, meio);
        ligar(mm.canela, meio, fim);
        dir.fromArray(pe.dir).normalize();
        nor.set(0, 1, 0).addScaledVector(dir, -dir.y).normalize();   // a sola olha pra baixo
        S.copy(fim).addScaledVector(dir, -0.035).addScaledVector(nor, -0.036);
        T.copy(fim).addScaledVector(dir, 0.115).addScaledVector(nor, -0.036);
        ligar(mm.pe, S, T);
      }
    }

    /* ---------- em volta do corpo: lâmpada, linha do olhar, aro e sopro ----------
       São marcas de movimento, na cor do segmento do exercício. Ficam sempre por cima
       do corpo (sem profundidade), pra dar pra ver de qualquer lado. */
    const corMarca = new THREE.Color(TINTA);
    const corAro = new THREE.Color(TINTA);
    const marca = (opacidade) => new THREE.MeshBasicMaterial({
      color: corMarca, transparent: true, opacity: opacidade, depthTest: false, depthWrite: false
    });
    const porCima = (m, ordem) => { m.castShadow = false; m.receiveShadow = false; m.renderOrder = ordem; m.visible = false; cena3d.add(m); return m; };

    // a lâmpada do teto: o ponto "longe"
    const lampada = new THREE.Group();
    (function () {
      const fio = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.9, 8), new THREE.MeshBasicMaterial({ color: '#8D90A3' }));
      fio.position.y = 0.55;
      const cupula = peca(new THREE.ConeGeometry(0.09, 0.08, 32, 1, false), tinta(['#EEEBF6', '#D9D5E6']), lampada, 1);
      cupula.position.y = 0.072;
      cupula.castShadow = false;
      const luz = peca(geoBola, tinta(['#F7E4A2', '#EBCF7C']), lampada, 0.5);
      luz.scale.setScalar(0.034);
      luz.position.y = 0.018;
      luz.castShadow = false;
      lampada.add(fio);
      lampada.visible = false;
      cena3d.add(lampada);
    })();

    const QTD_OLHARES = 2;
    const PONTOS = 14;
    const PASSO_OLHAR = 0.052;   // distância entre os pontinhos da linha
    const geoPonto = new THREE.SphereGeometry(0.0105, 10, 8);
    const olhares = [];
    for (let i = 0; i < QTD_OLHARES; i++) {
      const material = marca(0);
      const pontos = [];
      for (let k = 0; k < PONTOS; k++) pontos.push(porCima(new THREE.Mesh(geoPonto, material), 20));
      olhares.push({ mat: material, pontos });
    }

    const QTD_AROS = 2;
    const geoAro = new THREE.RingGeometry(0.93, 1, 56);
    const geoDisco = new THREE.CircleGeometry(0.93, 40);
    const aros = [];
    for (let i = 0; i < QTD_AROS; i++) {
      const matAro = new THREE.MeshBasicMaterial({ color: corAro, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
      const matDisco = matAro.clone();
      aros.push({
        matAro, matDisco,
        aro: porCima(new THREE.Mesh(geoAro, matAro), 12),
        disco: porCima(new THREE.Mesh(geoDisco, matDisco), 11)
      });
    }

    const SOPROS = 3;
    const geoSopro = new THREE.SphereGeometry(0.016, 12, 10);
    const sopros = [];
    for (let i = 0; i < SOPROS; i++) {
      const material = marca(0);
      sopros.push({ mat: material, bola: porCima(new THREE.Mesh(geoSopro, material), 21) });
    }

    // onde fica um alvo: 'lampada', 'maoD', 'maoE', 'boca' ou [x, y, z]
    function lugar(alvo, saida) {
      if (Array.isArray(alvo)) return saida.fromArray(alvo);
      if (alvo === 'lampada') return saida.copy(lampada.position).setY(lampada.position.y + 0.018);
      if (alvo === 'maoD') return saida.copy(membros.D.mao.position);
      if (alvo === 'maoE') return saida.copy(membros.E.mao.position);
      if (alvo === 'boca') return pontoBoca.getWorldPosition(saida);
      return saida.set(0, 0, 0);
    }

    const de = V(), ate = V(), rumo = V();
    /* c (tudo opcional):
         lampada: [x, y, z]
         olhares: [{ ate, forca }]        linha pontilhada dos olhos até o alvo
         aros:    [{ em, raio, forca }]   aro em volta do alvo
         sopro:   0 a 1                   ar saindo da boca
         t:       segundos, pra linha e o sopro andarem
       Chamar depois de pose(): os alvos 'maoD', 'maoE' e 'boca' seguem o corpo. */
    function cena(c) {
      c = c || {};
      const t = c.t || 0;

      lampada.visible = !!c.lampada;
      if (c.lampada) lampada.position.fromArray(c.lampada);

      olhares.forEach((olhar, i) => {
        const o = c.olhares && c.olhares[i];
        const forca = o ? limitar(o.forca, 0, 1) : 0;
        olhar.mat.opacity = forca;
        if (forca <= 0.01) { olhar.pontos.forEach((pt) => { pt.visible = false; }); return; }
        pontoOlhar.getWorldPosition(de);
        lugar(o.ate, ate);
        rumo.copy(ate).sub(de);
        const comprimento = Math.max(0, rumo.length() - (o.folga === undefined ? 0.07 : o.folga));
        rumo.normalize();
        const corre = (t * 0.085) % PASSO_OLHAR;   // os pontinhos andam dos olhos pro alvo
        olhar.pontos.forEach((pt, k) => {
          const dist = 0.03 + k * PASSO_OLHAR + corre;
          pt.visible = dist <= comprimento;
          if (pt.visible) pt.position.copy(de).addScaledVector(rumo, dist);
        });
      });

      aros.forEach((a, i) => {
        const o = c.aros && c.aros[i];
        const forca = o ? limitar(o.forca, 0, 1) : 0;
        a.aro.visible = a.disco.visible = forca > 0.01;
        if (!a.aro.visible) return;
        lugar(o.em, ate);
        const raio = o.raio || 0.1;
        a.aro.position.copy(ate);
        a.disco.position.copy(ate);
        a.aro.scale.setScalar(raio);
        a.disco.scale.setScalar(raio);
        a.matAro.opacity = forca;
        a.matDisco.opacity = 0.2 * forca;
      });

      const sopro = limitar(c.sopro || 0, 0, 1);
      sopros.forEach((s, i) => {
        s.bola.visible = sopro > 0.01;
        if (!s.bola.visible) return;
        lugar('boca', de);
        const fase = (t * 0.55 + i / SOPROS) % 1;   // cada bolinha sobe, cresce e some, indo um pouco pro lado do peito
        s.bola.position.set(de.x + 0.07 * fase + 0.012 * Math.sin(fase * 5 + i * 2.1), de.y + 0.015 + 0.17 * fase, de.z);
        s.bola.scale.setScalar(0.6 + 0.9 * fase);
        s.mat.opacity = 0.7 * sopro * Math.sin(Math.PI * fase);
      });
    }

    /* ---------- a cor das marcas: a do segmento do exercício ---------- */
    function destacar(seg) {
      const base = cores[seg] || TINTA;
      corMarca.set(base).lerp(new THREE.Color(TINTA), 0.42);
      corAro.set(base);
      olhares.forEach((olhar) => olhar.mat.color.copy(corMarca));
      sopros.forEach((s) => s.mat.color.copy(corMarca));
      aros.forEach((a) => { a.matAro.color.copy(corAro); a.matDisco.color.copy(corAro); });
    }

    /* ---------- câmera ----------
       Dois jeitos de olhar:
       - de lado (o padrão): uma mesa giratória. az gira em volta do corpo, el sobe a câmera.
       - 'retrato': de cima, com o rosto de frente e o alto da cabeça pra cima da tela.
         az roda em volta do corpo (o rosto vira pros lados) e el inclina pro lado dos pés. */
    const cam = { az: -0.4, el: 0.36, dist: 4.75, alvo: V(0.53, 0.15, 0), retrato: false };
    const camAlvo = { az: cam.az, el: cam.el, dist: cam.dist, alvo: cam.alvo.clone() };

    function vista(nova, animar) {
      const retrato = nova.modo === 'retrato';
      if (retrato !== cam.retrato) { cam.retrato = retrato; animar = false; }
      if (nova.az !== undefined) {
        // gira pelo caminho mais curto
        let az = nova.az;
        while (az - cam.az > Math.PI) az -= 2 * Math.PI;
        while (az - cam.az < -Math.PI) az += 2 * Math.PI;
        camAlvo.az = az;
      }
      if (nova.el !== undefined) camAlvo.el = nova.el;
      if (nova.dist !== undefined) camAlvo.dist = nova.dist;
      if (nova.alvo) camAlvo.alvo.fromArray(nova.alvo);
      if (!animar) { cam.az = camAlvo.az; cam.el = camAlvo.el; cam.dist = camAlvo.dist; cam.alvo.copy(camAlvo.alvo); }
    }

    // no retrato a câmera roda pro outro lado, pra figura sempre seguir o dedo
    function girar(dAz) {
      if (cam.retrato) dAz = -dAz;
      camAlvo.az += dAz;
      cam.az += dAz;
    }

    // a câmera ainda está andando até a vista pedida?
    function andando() {
      return Math.abs(camAlvo.az - cam.az) > 0.002 || Math.abs(camAlvo.el - cam.el) > 0.002 ||
        Math.abs(camAlvo.dist - cam.dist) > 0.004 || cam.alvo.distanceToSquared(camAlvo.alvo) > 0.000004;
    }

    // acerta o desenho no tamanho da prancha; só refaz quando o tamanho muda. false: ainda sem tamanho
    let proporcao = 1;
    const medida = { w: 0, h: 0, razao: 0 };
    function ajustar() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      const razao = Math.min(window.devicePixelRatio || 1, 2);
      if (w === medida.w && h === medida.h && razao === medida.razao) return true;
      medida.w = w; medida.h = h; medida.razao = razao;
      renderer.setPixelRatio(razao);
      renderer.setSize(w, h, false);
      proporcao = w / h;
      camera.aspect = proporcao;
      camera.updateProjectionMatrix();
      return true;
    }

    function desenhar() {
      const k = 0.2;
      cam.az += (camAlvo.az - cam.az) * k;
      cam.el += (camAlvo.el - cam.el) * k;
      cam.dist += (camAlvo.dist - cam.dist) * k;
      cam.alvo.lerp(camAlvo.alvo, k);
      // numa tela estreita (em pé) afasta um pouco pra o corpo caber de lado
      const folga = proporcao < 1 ? 1 / proporcao : 1;
      const dd = cam.dist * folga;
      if (cam.retrato) {
        camera.up.set(-1, 0, 0);
        camera.position.set(
          cam.alvo.x + dd * Math.sin(cam.el),
          cam.alvo.y + dd * Math.cos(cam.el) * Math.cos(cam.az),
          cam.alvo.z + dd * Math.cos(cam.el) * Math.sin(cam.az)
        );
      } else {
        camera.up.set(0, 1, 0);
        camera.position.set(
          cam.alvo.x + dd * Math.sin(cam.az) * Math.cos(cam.el),
          cam.alvo.y + dd * Math.sin(cam.el),
          cam.alvo.z + dd * Math.cos(cam.az) * Math.cos(cam.el)
        );
      }
      camera.lookAt(cam.alvo);
      // os aros olham sempre pra quem vê
      aros.forEach((a) => {
        if (!a.aro.visible) return;
        a.aro.quaternion.copy(camera.quaternion);
        a.disco.quaternion.copy(camera.quaternion);
      });
      renderer.render(cena3d, camera);
      return andando();   // true: a câmera ainda está se acomodando, desenha de novo
    }

    pose(BASE);
    cena(null);
    destacar('todos');
    ajustar();

    return { pose, cena, destacar, vista, girar, ajustar, desenhar, camera: cam };
  }

  return { criar, montar, mistura, BASE, CORES, ORDEM, MEDIDAS: M };
})();
