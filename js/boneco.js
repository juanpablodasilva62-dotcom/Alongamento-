/* =========================================================
   Alongamento — boneco.js

   A figura dos sete segmentos em 3D: o mesmo corpo deitado do
   início do app, só que em volume. Aqui é só o desenho: o que o
   boneco faz em cada exercício fica em movimentos.js, e quem liga
   ele na prancha da sessão é o palco3d.js.

   Cada fatia do corpo é um segmento, com a cor dele:
     ocular (cabeça de cima), oral (cabeça de baixo), cervical (pescoço),
     torácico (peito, braços e mãos), diafragmático, abdominal,
     pélvico (pelve, pernas e pés).

   Boneco.criar(canvas) devolve:
     pose(p)            põe o corpo numa pose (ver Boneco.BASE)
     cena(c)            o que aparece em volta: lâmpada, linha do olhar, aro, sopro
     destacar(seg)      acende um segmento; 'todos' acende os sete
     vista(v, animar)   muda a câmera: { az, el, dist, alvo:[x,y,z] }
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
  const APAGADO = '#DADDE5';       // pra onde vai a cor de um segmento apagado
  const QUANTO_APAGA = 0.7;
  const TINTA = '#2B2D3E';

  const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ---------- medidas ---------- */
  const M = {
    peito:   { comp: 0.300, ry: 0.100, rz: 0.192 },
    diaf:    { comp: 0.075, ry: 0.097, rz: 0.178 },
    barriga: { comp: 0.165, ry: 0.093, rz: 0.170 },
    pelve:   { comp: 0.205, ry: 0.097, rz: 0.184 },
    vao: 0.012,
    pescoco: { comp: 0.055, r: 0.047 },
    cabeca:  { r: 0.114, topo: 0.128, queixo: 0.104, vao: 0.007 },
    braco: 0.270, antebraco: 0.245,
    coxa: 0.420, canela: 0.400
  };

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

    // as cores dos segmentos vêm do CSS, pra tela e boneco nunca discordarem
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

    /* ---------- formas ---------- */

    const P = (x, y) => new THREE.Vector2(x, y);

    // gira um perfil em volta do eixo e deita ele em X (sentido -1: cresce pro lado da cabeça)
    function girarPerfil(pontos, sentido) {
      const g = new THREE.LatheGeometry(pontos, 44);
      g.rotateZ(sentido === -1 ? Math.PI / 2 : -Math.PI / 2);
      return g;
    }

    // uma fatia do corpo: disco grosso de bordas redondas, de x = 0 a x = comp.
    // com "cupula", o fim vira uma ponta redonda (cabeça, fim da pelve).
    function geoFatia(r0, r1, comp, borda, cupula, sentido) {
      const pts = [P(0, 0)];
      for (let i = 0; i <= 6; i++) {
        const a = -Math.PI / 2 + (Math.PI / 2) * (i / 6);
        pts.push(P(r0 - borda + borda * Math.cos(a), borda + borda * Math.sin(a)));
      }
      if (cupula) {
        const base = comp - cupula;
        if (base > borda + 0.002) {
          for (let i = 1; i <= 4; i++) { const t = i / 4; pts.push(P(r0 + (r1 - r0) * t, borda + (base - borda) * t)); }
        }
        const inicio = Math.max(base, borda);
        for (let i = 1; i <= 16; i++) {
          const a = (Math.PI / 2) * (i / 16);
          pts.push(P(r1 * Math.cos(a), inicio + (comp - inicio) * Math.sin(a)));
        }
      } else {
        for (let i = 1; i < 6; i++) { const t = i / 6; pts.push(P(r0 + (r1 - r0) * t, borda + (comp - 2 * borda) * t)); }
        for (let i = 0; i <= 6; i++) {
          const a = (Math.PI / 2) * (i / 6);
          pts.push(P(r1 - borda + borda * Math.cos(a), comp - borda + borda * Math.sin(a)));
        }
        pts.push(P(0, comp));
      }
      return girarPerfil(pts, sentido);
    }

    /* ---------- luz ---------- */
    cena3d.add(new THREE.HemisphereLight(0xffffff, 0xc9cedb, 1.55));
    const sol = new THREE.DirectionalLight(0xffffff, 1.75);
    sol.position.set(-1.1, 4.2, 2.6);
    sol.target.position.set(0.5, 0, 0);
    sol.castShadow = true;
    sol.shadow.mapSize.set(1024, 1024);
    const sc = sol.shadow.camera;
    sc.left = -1.5; sc.right = 1.5; sc.top = 1.3; sc.bottom = -1.3; sc.near = 0.5; sc.far = 12;
    sol.shadow.bias = -0.0004;
    sol.shadow.normalBias = 0.012;
    cena3d.add(sol, sol.target);

    /* ---------- o tapete ---------- */
    (function tapete() {
      const w = 1.88, h = 0.72, r = 0.06;
      const f = new THREE.Shape();
      f.moveTo(-w / 2 + r, -h / 2);
      f.lineTo(w / 2 - r, -h / 2); f.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
      f.lineTo(w / 2, h / 2 - r); f.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
      f.lineTo(-w / 2 + r, h / 2); f.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
      f.lineTo(-w / 2, -h / 2 + r); f.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
      const geo = new THREE.ExtrudeGeometry(f, { depth: 0.014, bevelEnabled: false, curveSegments: 10 });
      geo.rotateX(Math.PI / 2);            // deita: a face de cima fica em y = 0
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#C9CED9', roughness: 0.95 }));
      m.position.set(0.53, 0, 0);
      m.receiveShadow = true;
      cena3d.add(m);
    })();

    /* ---------- materiais: um por segmento ---------- */
    const mats = {};
    const coresAlvo = {};
    for (const id of ORDEM) {
      mats[id] = new THREE.MeshStandardMaterial({ color: cores[id], roughness: 0.78, metalness: 0 });
      coresAlvo[id] = new THREE.Color(cores[id]);
    }
    const matTinta = new THREE.MeshStandardMaterial({ color: TINTA, roughness: 0.55 });
    const matBranco = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.45 });
    const matBoca = new THREE.MeshStandardMaterial({ color: '#53323A', roughness: 0.95 });

    const corpo = new THREE.Group();
    cena3d.add(corpo);

    const malha = (geo, mat, pai) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      (pai || corpo).add(m);
      return m;
    };
    const junta = (pai, x, y) => {
      const j = new THREE.Group();
      j.position.set(x || 0, y || 0, 0);
      pai.add(j);
      return j;
    };

    /* ---------- tronco: peito → diafragma → barriga → pelve ---------- */
    const torax = junta(corpo);
    const fatia = (m, mat, pai, opcoes) => {
      const o = opcoes || {};
      const fim = o.fim === undefined ? 0.96 : o.fim;
      const g = geoFatia(m.ry, m.ry * fim, m.comp, o.borda || 0.026, o.cupula);
      const peca = malha(g, mat, pai);
      peca.scale.z = m.rz / m.ry;
      return peca;
    };
    const peito = fatia(M.peito, mats.toracico, torax, { borda: 0.034 });
    const jDiaf = junta(torax, M.peito.comp + M.vao);
    const diaf = fatia(M.diaf, mats.diafragmatico, jDiaf, { borda: 0.022, fim: 0.97 });
    const jBarriga = junta(jDiaf, M.diaf.comp + M.vao);
    const barriga = fatia(M.barriga, mats.abdominal, jBarriga, { fim: 1.02 });
    const jPelve = junta(jBarriga, M.barriga.comp + M.vao);
    const pelve = fatia(M.pelve, mats.pelvico, jPelve, { cupula: 0.085, fim: 0.98 });

    /* ---------- pescoço e cabeça ---------- */
    const jPescoco = junta(torax);
    const geoPescoco = new THREE.CapsuleGeometry(M.pescoco.r, M.pescoco.comp + 0.05, 6, 20);
    geoPescoco.rotateZ(Math.PI / 2);
    const pescoco = malha(geoPescoco, mats.cervical, jPescoco);
    pescoco.position.x = -M.pescoco.comp / 2;

    const C = M.cabeca;
    const jCabeca = junta(jPescoco, -M.pescoco.comp, C.r - 0.100);

    // metade de baixo (oral): abre como uma mandíbula, girando perto da nuca
    const EIXO_MAND = -0.03;
    const jMand = junta(jCabeca, -C.queixo, EIXO_MAND);
    const queixo = malha(geoFatia(C.r, C.r, C.queixo, 0.012, C.queixo - 0.012), mats.oral, jMand);
    queixo.position.y = -EIXO_MAND;
    const ceuQueixo = malha(new THREE.CircleGeometry(C.r - 0.014, 36), matBoca, jMand);
    ceuQueixo.rotation.y = -Math.PI / 2;
    ceuQueixo.position.set(-0.0012, -EIXO_MAND, 0);
    ceuQueixo.castShadow = false;

    // metade de cima (ocular): olhos, sobrancelhas, nariz
    const topo = junta(jCabeca, -C.queixo - C.vao);
    malha(geoFatia(C.r, C.r, C.topo, 0.012, C.topo - 0.012, -1), mats.ocular, topo);
    const ceuTopo = malha(new THREE.CircleGeometry(C.r - 0.014, 36), matBoca, topo);
    ceuTopo.rotation.y = Math.PI / 2;
    ceuTopo.position.x = 0.0012;
    ceuTopo.castShadow = false;

    // onde fica a superfície da metade de cima, a uma distância "a" do corte
    const raioTopo = (a) => C.r * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, a - 0.012) / (C.topo - 0.012), 2)));
    const naPele = (a, z) => Math.sqrt(Math.max(0, Math.pow(raioTopo(a), 2) - z * z));

    const nariz = malha(new THREE.SphereGeometry(0.0165, 20, 14), mats.ocular, topo);
    nariz.scale.set(1.25, 0.95, 0.9);
    nariz.position.set(-0.012, raioTopo(0.012) + 0.002, 0);

    const corOcular = new THREE.Color(cores.ocular);
    const matSobr = new THREE.MeshStandardMaterial({ color: corOcular.clone().lerp(new THREE.Color(TINTA), 0.45), roughness: 0.7 });
    const OLHO = { a: 0.038, z: 0.043 };
    const olhos = [];
    for (const lado of [1, -1]) {
      const y = naPele(OLHO.a, OLHO.z);
      const branco = malha(new THREE.SphereGeometry(0.0255, 24, 16), matBranco, topo);
      branco.position.set(-OLHO.a, y - 0.0085, lado * OLHO.z);
      branco.castShadow = false;
      const pupila = malha(new THREE.SphereGeometry(0.0148, 20, 14), matTinta, topo);
      pupila.position.set(-OLHO.a, y - 0.001, lado * OLHO.z);
      pupila.castShadow = false;
      const geoS = new THREE.CapsuleGeometry(0.0046, 0.024, 4, 10);
      geoS.rotateX(Math.PI / 2);
      const sobr = malha(geoS, matSobr, topo);
      sobr.castShadow = false;
      olhos.push({ lado, branco, pupila, sobr });
    }
    // de onde sai o olhar (entre os olhos) e de onde sai o ar (a boca), na pele
    const pontoOlhar = new THREE.Object3D();
    pontoOlhar.position.set(-OLHO.a, naPele(OLHO.a, 0) + 0.012, 0);
    topo.add(pontoOlhar);
    const pontoBoca = new THREE.Object3D();
    pontoBoca.position.set(-C.queixo, C.r + 0.012, 0);
    jCabeca.add(pontoBoca);

    /* ---------- braços e pernas: cápsulas entre as juntas ---------- */
    const osso = (r, comp, mat) => malha(new THREE.CapsuleGeometry(r, comp, 8, 22), mat);
    const membros = {};
    const ancoras = {};
    for (const lado of ['D', 'E']) {
      const s = lado === 'D' ? 1 : -1;
      ancoras['ombro' + lado] = new THREE.Object3D();
      ancoras['ombro' + lado].position.set(0.052, 0, s * 0.214);
      torax.add(ancoras['ombro' + lado]);
      ancoras['quadril' + lado] = new THREE.Object3D();
      ancoras['quadril' + lado].position.set(0.125, 0.002, s * 0.094);
      jPelve.add(ancoras['quadril' + lado]);

      const mao = malha(new THREE.SphereGeometry(0.041, 20, 14), mats.toracico);
      mao.scale.set(1.3, 0.52, 0.95);
      membros[lado] = {
        braco: osso(0.043, M.braco, mats.toracico),
        antebraco: osso(0.037, M.antebraco, mats.toracico),
        mao,
        coxa: osso(0.068, M.coxa, mats.pelvico),
        canela: osso(0.052, M.canela, mats.pelvico),
        pe: osso(0.038, 0.165, mats.pelvico)
      };
    }

    const PARTES = { peito, barriga, diaf, pelve, cabeca: topo };

    /* ---------- contas ---------- */
    const EIXO_Y = new THREE.Vector3(0, 1, 0);
    const v = () => new THREE.Vector3();
    const S = v(), T = v(), meio = v(), fim = v(), polo = v(), d = v(), perp = v(), dir = v(), nor = v(), lat = v(), aux = v();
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

    function ligar(peca, a, b) {
      peca.position.copy(a).add(b).multiplyScalar(0.5);
      aux.copy(b).sub(a).normalize();
      peca.quaternion.setFromUnitVectors(EIXO_Y, aux);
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

      // respiração: a fatia cresce pra frente e as costas ficam no lugar
      const encher = (peca, m, quanto, largura) => {
        const sy = 1 + quanto;
        peca.scale.y = sy;
        peca.scale.z = (m.rz / m.ry) * (1 + (largura || 0));
        peca.position.y = m.ry * (sy - 1);
      };
      encher(barriga, M.barriga, 0.26 * p.ar.barriga, 0.05 * p.ar.barriga);
      encher(peito, M.peito, 0.085 * p.ar.peito, 0.03 * p.ar.peito);
      encher(diaf, M.diaf, 0.15 * p.ar.barriga + 0.06 * p.ar.peito, 0.04 * p.ar.barriga);

      // rosto
      jMand.rotation.z = -0.55 * limitar(p.rosto.mandibula, 0, 1.2);
      const abre = p.rosto.olhos;                              // 0 fechado, 0.5 normal, 1 arregalado
      const susto = limitar((abre - 0.55) / 0.45, 0, 1);       // quanto do branco aparece
      const sb = p.rosto.sobrancelha;                          // 1 lá em cima, -1 franzida
      const desvio = 0.007 * limitar(p.rosto.olhar || 0, -1, 1);
      for (const o of olhos) {
        o.branco.visible = susto > 0.02;
        o.branco.scale.set(1.12 * susto, 0.6, 1.02 * susto);
        o.pupila.scale.set(abre < 0.5 ? 0.14 + 1.5 * abre : 0.89 + 0.2 * (abre - 0.5), 0.6, 1);
        o.pupila.position.x = -OLHO.a + desvio;
        const a = OLHO.a + 0.030 + (sb > 0 ? 0.02 * sb : 0.008 * sb);
        const z = OLHO.z + 0.002 + 0.005 * Math.min(0, sb);
        o.sobr.position.set(-a, naPele(a, z) + 0.0015, o.lado * z);
        o.sobr.rotation.set(0, o.lado * (0.12 + 0.45 * Math.max(0, -sb)), o.lado * -(0.3 + 0.25 * (a - OLHO.a - 0.030) / 0.02));
      }

      // ombros encolhidos sobem pro lado da cabeça
      ancoras.ombroD.position.x = ancoras.ombroE.position.x = 0.052 - 0.045 * p.ombros;

      corpo.updateMatrixWorld(true);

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
        mm.mao.position.copy(fim).addScaledVector(dir, 0.045);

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
        S.copy(fim).addScaledVector(dir, -0.035).addScaledVector(nor, -0.03);
        T.copy(fim).addScaledVector(dir, 0.13).addScaledVector(nor, -0.03);
        ligar(mm.pe, S, T);
      }
    }

    /* ---------- em volta do corpo: lâmpada, linha do olhar, aro e sopro ----------
       São marcas de movimento, na cor do segmento aceso. Ficam sempre por cima
       do corpo (sem profundidade), pra dar pra ver de qualquer lado. */
    const corMarca = new THREE.Color(TINTA);
    const corAro = new THREE.Color(APAGADO);
    const marca = (opacidade) => new THREE.MeshBasicMaterial({
      color: corMarca, transparent: true, opacity: opacidade, depthTest: false, depthWrite: false
    });
    const porCima = (m, ordem) => { m.castShadow = false; m.receiveShadow = false; m.renderOrder = ordem; m.visible = false; cena3d.add(m); return m; };

    // a lâmpada do teto: o ponto "longe"
    const lampada = new THREE.Group();
    (function () {
      const matFio = new THREE.MeshStandardMaterial({ color: '#9A9DB0', roughness: 0.9 });
      const matCupula = new THREE.MeshStandardMaterial({ color: '#E9E6F3', roughness: 0.85, side: THREE.DoubleSide });
      const matLuz = new THREE.MeshStandardMaterial({ color: '#F6E3A1', emissive: '#F3DE9B', emissiveIntensity: 0.55, roughness: 0.6 });
      const fio = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.9, 8), matFio);
      fio.position.y = 0.55;
      const cupula = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.075, 32, 1, true), matCupula);
      cupula.position.y = 0.07;
      const luz = new THREE.Mesh(new THREE.SphereGeometry(0.034, 20, 14), matLuz);
      luz.position.y = 0.018;
      lampada.add(fio, cupula, luz);
      lampada.visible = false;
      cena3d.add(lampada);
    })();

    const QTD_OLHARES = 2;
    const PONTOS = 14;
    const PASSO_OLHAR = 0.052;   // distância entre os pontinhos da linha
    const geoPonto = new THREE.SphereGeometry(0.0105, 10, 8);
    const olhares = [];
    for (let i = 0; i < QTD_OLHARES; i++) {
      const mat = marca(0);
      const pontos = [];
      for (let k = 0; k < PONTOS; k++) pontos.push(porCima(new THREE.Mesh(geoPonto, mat), 20));
      olhares.push({ mat, pontos });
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
      const mat = marca(0);
      sopros.push({ mat, bola: porCima(new THREE.Mesh(geoSopro, mat), 21) });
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

    const de = v(), ate = v(), rumo = v();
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

      olhares.forEach((linha, i) => {
        const o = c.olhares && c.olhares[i];
        const forca = o ? limitar(o.forca, 0, 1) : 0;
        linha.mat.opacity = forca;
        if (forca <= 0.01) { linha.pontos.forEach((pt) => { pt.visible = false; }); return; }
        pontoOlhar.getWorldPosition(de);
        lugar(o.ate, ate);
        rumo.copy(ate).sub(de);
        const comprimento = Math.max(0, rumo.length() - (o.folga === undefined ? 0.07 : o.folga));
        rumo.normalize();
        const corre = (t * 0.085) % PASSO_OLHAR;   // os pontinhos andam dos olhos pro alvo
        linha.pontos.forEach((pt, k) => {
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

    /* ---------- cor ---------- */
    const corApagada = new THREE.Color(APAGADO);
    function destacar(seg, naHora) {
      for (const id of ORDEM) {
        coresAlvo[id].set(cores[id]);
        if (seg !== 'todos' && seg !== id) coresAlvo[id].lerp(corApagada, QUANTO_APAGA);
        if (naHora) mats[id].color.copy(coresAlvo[id]);
      }
      // as marcas de movimento vêm na cor do segmento aceso: a linha mais escura, o aro na cor cheia
      const base = cores[seg] || TINTA;
      corMarca.set(base).lerp(new THREE.Color(TINTA), 0.42);
      corAro.set(base);
      olhares.forEach((linha) => linha.mat.color.copy(corMarca));
      sopros.forEach((s) => s.mat.color.copy(corMarca));
      aros.forEach((a) => { a.matAro.color.copy(corAro); a.matDisco.color.copy(corAro); });
    }

    /* ---------- câmera: uma mesa giratória ---------- */
    const cam = { az: -0.4, el: 0.36, dist: 4.75, alvo: new THREE.Vector3(0.53, 0.15, 0) };
    const camAlvo = { az: cam.az, el: cam.el, dist: cam.dist, alvo: cam.alvo.clone() };

    function vista(nova, animar) {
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

    function girar(dAz) {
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
      camera.position.set(
        cam.alvo.x + dd * Math.sin(cam.az) * Math.cos(cam.el),
        cam.alvo.y + dd * Math.sin(cam.el),
        cam.alvo.z + dd * Math.cos(cam.az) * Math.cos(cam.el)
      );
      camera.lookAt(cam.alvo);
      // os aros olham sempre pra quem vê
      aros.forEach((a) => {
        if (!a.aro.visible) return;
        a.aro.quaternion.copy(camera.quaternion);
        a.disco.quaternion.copy(camera.quaternion);
      });
      let mudando = false;
      for (const id of ORDEM) {
        if (!mats[id].color.equals(coresAlvo[id])) {
          mats[id].color.lerp(coresAlvo[id], 0.25);
          const c = mats[id].color, a = coresAlvo[id];
          if (Math.abs(c.r - a.r) + Math.abs(c.g - a.g) + Math.abs(c.b - a.b) < 0.004) c.copy(a);
          else mudando = true;
        }
      }
      renderer.render(cena3d, camera);
      return mudando || andando();   // true: ainda tem coisa se acomodando, desenha de novo
    }

    pose(BASE);
    cena(null);
    destacar('todos', true);
    ajustar();

    return { pose, cena, destacar, vista, girar, ajustar, desenhar, camera: cam };
  }

  return { criar, montar, mistura, BASE, CORES, ORDEM, MEDIDAS: M };
})();
