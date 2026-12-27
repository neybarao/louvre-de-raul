# Louvre de Raul

Estudo de arquitetura em Three.js: um passeio navegável e simplificado pelo Louvre, modelado inteiramente em código.

## Ambientes

- **Cour Napoléon**: o pátio com a pirâmide de vidro (18 divisões por lado, em losangos), as três pirâmides menores, os espelhos d'água e as alas Richelieu, Denon e Sully em relevo: arcadas, colunas coríntias, estátuas, balaustradas, frontões, telhados de ardósia com lucarnas e pavilhões em cúpula. Ao fundo, o Arco do Carrossel e as árvores das Tulherias.
- **Grande Galerie**: 288 m por 13 m, em 24 vãos, com abóbada em caixotões, claraboias, arcos sobre colunas duplas, parquet em ponto de Hungria encerado e 96 molduras para receber desenhos.

Chegue perto da pirâmide para entrar na galeria, e perto da porta da galeria para voltar ao pátio. O **Mapa** pula direto para nove pontos.

## O que é medida real e o que é estimado

- Real (aproximado): base (~35 m) e altura (~21,6 m) da pirâmide; comprimento (~288 m) e largura (~13 m) da Grande Galerie ([Wikipedia](https://en.wikipedia.org/wiki/Grande_Galerie)); estátuas de ~3,15 m a ~12 m do chão ([Louvre](https://www.louvre.fr/decouvrir/vie-du-musee/les-grands-hommes-de-la-cour-napoleon)).
- Estimado: altura da galeria, ritmo dos vãos, desenho dos ornamentos, cores e dimensões das alas. As estátuas são figuras genéricas, não retratos. A ligação pátio/galeria é esquemática.

## Controles

- Celular: toque no chão para caminhar até lá, ou use o polegar esquerdo como direcional; arraste no resto da tela para olhar.
- Computador: clique para olhar com o mouse, WASD ou setas andam, Shift corre, M abre o mapa, E entra/sai, Esc solta o mouse.
- Quadros: toque num quadro para colocar uma imagem, ou use "Desenhos" para várias. As imagens ficam só no aparelho.

## Como fica realista e leve

- A luz indireta é calculada antes, com raios e cinco rebatidas (`tools/bake.cpp`), e gravada por vértice e em mapas pequenos. No aparelho não há custo de iluminação global.
- O parquet reflete a galeria com uma conta analítica no shader, sem desenhar a cena duas vezes. Vidro e água usam um cubo de reflexos capturado uma vez.
- A sombra do sol é desenhada uma vez só. O céu é um panorama com nuvens calculado em `tools/sky.cpp`.
- Peças repetidas são instanciadas, com versão simples para o que está longe. A resolução se ajusta sozinha à velocidade do aparelho.

## Código

Sem build. Three.js 0.170 via CDN (import map).

- `js/main.js`: renderer, troca de ambientes, mapa, interface, resolução adaptativa
- `js/controls.js`: primeira pessoa com inércia (teclado, mouse, toque)
- `js/courtyard.js`, `js/gallery.js`: os dois ambientes
- `js/geo/`: geometria em JS puro, usada pelo site e pelo cálculo de luz
- `js/baked.js`: carga de texturas e materiais com luz pré-calculada
- `tools/`: geração de `assets/`

**Mudou algo em `js/geo/`?** A luz é casada com a ordem dos vértices, então é preciso recalcular:

```
g++ -O3 -march=native -pthread -o /tmp/bake tools/bake.cpp
node tools/bake.mjs /tmp/bake            # tudo, cerca de 1 minuto
python3 tools/textures.py                # texturas (numpy e Pillow)
g++ -O3 -march=native -ffast-math -pthread -o /tmp/sky tools/sky.cpp && /tmp/sky /tmp/sky.raw 3072 768 && python3 tools/sky.py /tmp/sky.raw 3072 768
```

`?debug` no endereço para o laço e expõe `__shot(ponto)`, usado para tirar screenshots.

Deploy automático no GitHub Pages via `.github/workflows/pages.yml`.
