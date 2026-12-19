# Evento ao Vivo

Painel da equipe para qualquer evento, sincronizado em tempo real entre os celulares. Funciona em qualquer navegador, sem instalar nada e sem precisar do Claude.

**Link:** https://carlinhosttl-glitch.github.io/Mega-investidura/

## Como usar

1. **Organizador:** abra o link e toque em **Criar programa do evento**.
   - **Evento:** nome, data, horário de início e local.
   - **Funções:** adicione as funções da equipe. A função com ★ controla o avanço do programa.
   - **Programa:** envie o arquivo da programação (PDF, Word .docx, TXT, CSV, Markdown) ou digite/cole o texto e toque em **Gerar programa**. Confira e ajuste horários, durações e tarefas por função.
   - **Publicar:** gera o código da sala e o link para enviar à equipe.
2. **Equipe:** abre o link (ou digita o código da sala), escolhe sua função e vê a tarefa de cada item.
3. **Tela de tempo:** botão **Abrir tela de contagem de tempo**, ou acrescente `?tela=tempo` antes do `#` no link, para um aparelho só de cronômetro.

## Como escrever a programação

```
19h00 Abertura e boas-vindas (5 min)
Som: microfone do dirigente aberto
Recepção: receber os convidados
19h05 Louvor congregacional
19h25 a 20h05 Mensagem - Pr. João
20h05 Encerramento 10 min
```

- Um item por linha, começando pelo horário (`19h00`, `19:00`, `19h`). A duração vem do próximo horário, de um intervalo (`19h25 a 20h05`) ou de `(5 min)`.
- Sem horários, cada linha vira um item e os horários são calculados a partir do início.
- `Função: tarefa`, na linha abaixo de um item, vai para aquela função.
- Tabelas (Word, planilha colada ou CSV) com uma coluna por função também funcionam.
- Os horários ficam sempre encadeados: mudar a duração de um item ajusta os seguintes.

## Arquivos

- `index.html`, `app.js`: o app.
- `parser.js`: leitura da programação (sem IA, roda no navegador).
- `vendor/`: bibliotecas de PDF (pdf.js), Word (mammoth) e sincronização (MQTT).
- `mega/`: versão anterior, exclusiva da Mega Investidura de 19/12/2026.

A sincronização usa servidores públicos gratuitos (HiveMQ e EMQX, com ntfy.sh de reserva).
