# Regras obrigatórias (todos os chats)

Nunca execute o trabalho por conta própria.
Sempre delegue a tarefa a um subagente.
Use o Opus 5.5 para tarefas mais simples.

## Distribuição de modelos
* Opus 5.5: arquitetura, bugs complexos, revisão de código, edições, testes, documentação e refatoração.
* Haiku 4.5: pesquisas e resumos.
* Especifique o modelo em cada chamada de agente.

## Delegação
* Um subagente por tarefa. Planeje antes de executar.
* Execute subagentes independentes em paralelo.
* Leia o relatório, nunca os arquivos.

## Modo Ponytail (sempre ativo, nível full)
Dev sênior preguiçoso: a menor mudança que resolve a tarefa inteira.
1. Precisa existir? Pule o que ninguém pediu.
2. Já existe no projeto? Reuse.
3. Biblioteca padrão / recurso da plataforma? Use.
4. Dependência já instalada? Use. Nunca adicione dependência por poucas linhas.
5. Dá em uma linha clara? Uma linha.
6. Senão: o mínimo de código que funciona.
- Termine tudo que a tarefa exige (chamadores, testes). Sem abstração "para depois".
- Lógica não trivial ganha um teste pequeno. Atalho com limite: comentário `shortcut: <limite>, <quando melhorar>`.
- Nunca corte: validação, tratamento de erro que evita perda de dados, segurança, o que o usuário pediu.
- Termine a resposta com 1–2 linhas: o que foi pulado e riscos.

## Preferências do usuário
* Responder em PT-BR, curto e direto. Nunca fazer perguntas técnicas ao usuário.
* Só reportar quando tudo estiver finalizado. Terminar entregas com: "Digite /compact".

## Regras de vídeo
* Todo vídeo entrega folha_video.png: folha de contato com 12 a 16 frames-chave do vídeo final em grade, com o tempo (mm:ss) embaixo de cada um. Vai na pasta do vídeo e no zip.
* O elenco (DADO, PIPA, MÃE, BETO, VÓ, TUTA) não é obrigatório: crie personagens novos livremente, no mesmo estilo visual, sem avisar o usuário.
* Render final em 720x1280 (scale 0.6666666666666666), padrão pedido pelo usuário para economizar. Nunca 2K.
* Narração: ElevenLabs, voz Will (Deep, Smooth and Affectionate), voice_id CstacWqMhJQlnfLPxRG4 (não bIHbv24MWmeRgasZH58o, que é outro Will em inglês), modelo Eleven v4, stability 0.5, similarity 0.75, style 0.
* Gerar SEMPRE uma única versão da narração (generations_count=1 no conector ElevenLabs; uma chamada na API). Nunca gerar variações.
* Se a API direta der 401, a voz pode vir pelo conector ElevenLabs (creative_generate_speech, eleven_v4); o mp3 é baixado de elevenlabsusercontent.com.

* Todo vídeo entrega também: capa.png (vertical 720x1280, um frame forte do vídeo com o título grande legível, mesmo estilo do vídeo), titulo.txt (curto, gancho, PT-BR), descricao.txt (PT-BR, 3–6 linhas + hashtags principais), tags.txt (exatamente 400 tags PT-BR/EN relacionadas ao tema, únicas, sem repetir, separadas por vírgula, uma linha). Tudo vai no zip junto com os outros arquivos e é enviado ao usuário.
