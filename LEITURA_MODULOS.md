# Leitura automática de módulos

## Código de barras

No cadastro do módulo, selecione **Ler código com a câmera** ou **Ler fotografia do código**. A fotografia inserida no campo Código de barras também é analisada automaticamente. A biblioteca ZXing está incluída na pasta `vendor`; o processamento ocorre no navegador. A câmera em tempo real requer HTTPS e permissão no dispositivo. O módulo mantém a fotografia original, ou um quadro capturado durante a leitura, quando o navegador permite.

## Extração por IA

A função `portal-label` identifica o número de série, fabricante, modelo, Pmax, Voc, Isc, Vmp e Imp da imagem da etiqueta. A imagem original é preservada e uma cópia JPEG redimensionada é encaminhada para análise. Os valores precisam ser conferidos antes de salvar.

O botão **Extrair dados da etiqueta** exige a autenticação Supabase configurada. Siga [AUTENTICACAO.md](AUTENTICACAO.md) primeiro. No projeto Supabase vinculado pela CLI:

1. Crie a chave da API OpenAI na plataforma. A cobrança da API é independente do ChatGPT.
2. Configure `OPENAI_API_KEY` de forma segura como secret da função no painel Supabase. Opcionalmente, configure `OPENAI_LABEL_MODEL` com outro modelo compatível com visão e respostas estruturadas. O padrão é `gpt-4o-mini`.
3. Confirme que `PORTAL_URL` contém o endereço HTTPS do site e publique a função.

```sh
supabase functions deploy portal-label
```

A chave OpenAI permanece no ambiente da função. O GitHub Pages hospeda somente os arquivos estáticos, incluindo `module-reader.js` e `vendor`. A função autentica o operador no servidor antes de realizar a chamada faturável.

Documentação: https://developers.openai.com/api/docs/guides/images-vision e https://developers.openai.com/api/docs/guides/structured-outputs.
