# MKX FPS ONLINE

FPS 3D em primeira pessoa, pensado primeiro para celular Android e também jogável no navegador do PC.

## Recursos desta primeira build

- Arena 3D feita com Three.js, com iluminação, neblina, paredes, contêineres e coberturas.
- Visão em primeira pessoa e rifle 3D no campo de visão.
- Controles de toque: analógico virtual, área de câmera, disparo, recarga e pulo.
- Teclado e mouse no computador.
- Modo treino offline com bots que perseguem, atiram, recebem dano e reaparecem.
- Modo online deathmatch com jogadores reais via Socket.IO/WebSocket.
- Vida, munição, recarga, eliminações, mortes e placar.
- Servidor Node.js com verificações básicas de cadência e distância dos disparos.
- Configuração de deploy no Render e Docker.

## Executar localmente

Requisitos: Node.js 20 ou superior.

1. Clone este repositório.
2. Abra um terminal dentro da pasta do projeto.
3. Execute npm install.
4. Execute npm start.
5. Abra http://localhost:3000.

Para testar no celular pela mesma rede Wi-Fi, abra http://IP-DO-COMPUTADOR:3000 no navegador do aparelho. O firewall do computador precisa permitir a porta 3000.

## Multiplayer pela internet

O arquivo render.yaml prepara o serviço.

1. Crie uma conta no Render.
2. Escolha New + e depois Blueprint.
3. Conecte este repositório.
4. O Render lê render.yaml e cria o serviço web.
5. Quando o deploy terminar, abra a URL fornecida pelo Render.

O jogo e o servidor ficam no mesmo domínio, então o Socket.IO é configurado automaticamente. No plano gratuito, o serviço pode entrar em repouso depois de um período sem acessos e demorar para acordar.

## Controles

Celular:
- Analógico esquerdo: andar.
- Arrastar o lado direito: olhar.
- FIRE: atirar.
- RECARREGAR: recarregar.
- PULO: saltar.

PC:
- WASD: andar.
- Mouse: mirar.
- Clique esquerdo: atirar.
- R: recarregar.
- Espaço: pular.
- Shift: correr.
- Esc: liberar o mouse.

## Estado do projeto

Esta é a primeira build jogável, não um FPS competitivo de produção. Ainda faltam autenticação, matchmaking persistente, anticheat robusto, banco de dados, ranking global, chat por voz, equipes, mapas extras e testes de carga. Não coloque senhas ou tokens no repositório.

## Estrutura

- public/: jogo 3D e interface.
- server.js: servidor e regras básicas do multiplayer.
- render.yaml: configuração de deploy.
- .github/workflows/ci.yml: verificação automática.

Licença: MIT.


## Serviço online atual

- Jogo: https://mkx-fps-online.onrender.com
- Saúde do servidor: https://mkx-fps-online.onrender.com/health
- O serviço usa Node.js + Socket.IO no Render e pode adormecer no plano gratuito quando fica sem tráfego.
- O servidor valida velocidade de movimento, limites e obstáculos; os disparos são verificados por direção, alcance e linha de visão.

## APK Android

O workflow **Build Android APK** compila o aplicativo Android em tela cheia e publica o APK em GitHub Actions e Releases. Abra a aba Actions no repositório e baixe o artefato `MKX-FPS-Android-APK` ou use a última Release Android. O app precisa de internet e do serviço online acima.

## Testes

Execute `npm install` e `npm test`. A suíte valida sintaxe, colisões, nomes, direção/oclusão de tiros e um fluxo multiplayer real com dois clientes Socket.IO.
