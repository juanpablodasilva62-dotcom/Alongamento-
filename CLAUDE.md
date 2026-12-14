# Alongamento: instruções pro Claude

App de alongamento e respiração baseado nos 7 segmentos de Reich. HTML, CSS e JavaScript puros, sem build nem npm, publicado pelo GitHub Pages a partir da `main` (raiz). O Juan usa só celular e tablet, então o teste final é sempre no celular.

## Estrutura
- `index.html`: página única com todas as telas.
- `css/estilo.css`: visual (cores por segmento, tipografia, celular deitado).
- `js/rotina.js`: só dados: segmentos, exercícios, textos, tempos e a rota Curta.
- `js/app.js`: lógica da sessão, guia de respiração, contadores, voz do aparelho, Aterrar, Ficar e PWA.
- `js/falas.js`: voz gravada: tocador, legenda, pré-carregamento e "Baixar todos os áudios".
- `js/checkin.js`: "Antes de começar", check-in de tensão, histórico e feedback.
- `js/figuras.js`: desenhos do próprio app: ícones dos botões e a figura deitada com os sete segmentos.
- `js/boneco.js`: a pessoa em 3D, a mesma das ilustrações, pintada chapada e com contorno (corpo, rosto, câmera e marcas de movimento). `js/movimentos.js`: só o movimento de cada exercício em 3D e a vista da câmera. `js/palco3d.js`: liga a pessoa em 3D na prancha da sessão.
- `js/three.module.min.js`: three.js 0.158.0, guardado no app e carregado só quando a sessão tem exercício em 3D. Não editar.
- `js/inicio.js`: liga o app.
- `fontes/`: Zen Maru Gothic (500 e 700) e a licença `OFL.txt`. O app não busca nada fora do repositório.
- `sw.js`: service worker (cache offline). `manifest.webmanifest`: instalação na tela inicial.
- Telas e funcionamento em detalhe: `README.md`.

## Ids
- **Exercício:** o `id` em `js/rotina.js` (39 ao todo, ex.: `soltar-o-ar`, `bascula`).
- **Imagem:** `img/<id>.webp` (nova, quadrada, fundo branco). Se não existir, o app usa `img/<id>.svg`. Imagem nova subida em `img/` aparece sozinha, sem mudar código; pra aparecer também sem internet, entra na lista `ARQUIVOS` do `sw.js`.
- **Pessoa em 3D:** o exercício que tem movimento em `js/movimentos.js` mostra a pessoa em 3D no lugar da imagem (6 hoje: `longe-e-perto`, `mandibula-pesada`, `soltar-o-ar-todo`, `barriga-primeiro`, `bascula`, `ponte`). Sem 3D no aparelho, volta a imagem.
- **Áudio:** `audio/<id>.mp3`, listados em `audio/falas.json` como `{id, bloco, tipo, segmento, texto, duracao}`.
  - Exercício: `<id>` e, em alguns, `<id>-meio`.
  - Segmento: `<segmento>-intro` e `<segmento>-fim` (ocular, oral, cervical, toracico, diafragmatico, abdominal, pelvico).
  - Gerais: `abertura`, `chegar-intro`, `soltar-o-ar-som`, `seguir-o-ponto-lados`, `ficar`, `ficar-fim`, `fim`, `sinais-normais`, `pausa-aterrar`, `pausa-aterrar-meio`, `pausa-aterrar-fim`.
  - Deixas: `entra-1` a `entra-3`, `solta-1` a `solta-3`, `espera-1` a `espera-3`, `outro-lado-1`, `outro-lado-2`, `ultima`.

## Regras
- Não mudar textos, exercícios, ordem nem tempos da rotina sem o Juan pedir.
- A ordem dos segmentos é fixa: ocular, oral, cervical, torácico, diafragmático, abdominal, pélvico. A pelve é sempre a última.
- Commits pequenos, com mensagem em português.
- Testar a 360 px de largura, inclusive em tela baixa (360×640), e deitado (800×360), antes de dar como pronto.
- A pessoa em 3D segue o relógio da sessão (`Sessao.atualizar` chama `Palco3D.quadro`): nada de animação rodando solta. Movimento novo: conferir a pose em vários instantes da contagem, girar, abrir a tela cheia e pausar.
- O visual da pessoa em 3D (cores, contorno, proporções) só muda com o Juan vendo antes: é o padrão das imagens do app.
- Mudou arquivo do app (HTML, CSS, JS ou SVG): sobe a `VERSAO` no `sw.js`. Trocou um mp3: muda o nome do cache `AUDIO` no `sw.js`.
- Falar com o Juan em português simples e direto: ele não é programador e usa só celular e tablet.
