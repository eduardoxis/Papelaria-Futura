# Papelaria Futura

Sistema de orçamentos, vendas, caixa, comissões, ordens de serviço, entregas e administração.

Consulte o [manual do projeto](docs/MANUAL.md) para publicar, configurar permissões, operar os módulos e recuperar backups.

O site utiliza HTML, CSS e JavaScript com Firebase Authentication e Firestore. As configurações de publicação permanecem em `vercel.json` e `firebase.json`.

| Pasta | Conteúdo |
|---|---|
| `js/`, `css/`, `img/`, `os/` | Aplicação |
| `firebase/` | Regras e índices do banco |
| `data/` | Catálogos auxiliares |
| `docs/` | Manual consolidado |
| `tests/` | Verificações locais |
| `tools/` | Ferramentas de manutenção |

## Listas Escolares

O endereço `/listas-escolares` oferece orçamento a clientes com uma sessão de visitante do Firebase. O histórico desse acesso depende do mesmo navegador e pode ser perdido se os dados do site forem apagados. No painel da equipe, o menu **Listas Escolares** abre o mesmo fluxo com a conta autenticada. Em **Administração → Produtos Escolares**, cadastre nome, unidade e valor unitário. Em **Administração → Orçamentos Escolares**, acompanhe, revise, reabra, finalize ou exclua os registros.

### Ativação no ambiente publicado

A Vercel publica o site estático. A seção usa o SDK do Firebase e a configuração pública que o projeto já possui. As regras do Firestore conferem quem pode administrar o catálogo e ver cada orçamento. Cada preço registrado no orçamento é conferido contra o catálogo pelas regras do banco.

1. Publique as regras e os índices no projeto `papelaria-futura` com `firebase deploy --only firestore:rules,firestore:indexes --project papelaria-futura`. Aguarde a construção do índice `escolar_orcamentos`.
2. Para disponibilizar `/listas-escolares` a visitantes, habilite **Anônimo** em **Firebase Authentication → Métodos de login** depois da publicação das regras. No painel, a equipe usa o login de sempre.
3. Cadastre ou importe os materiais. O catálogo começa vazio.

### Leitura, arquivos e orçamento

- PDF.js extrai texto de PDFs. O Tesseract.js lê páginas digitalizadas e imagens em português no navegador. O primeiro uso precisa de conexão para baixar bibliotecas e modelo de idioma. O texto gravado no Firestore é limitado aos trechos tratados como materiais. Os arquivos originais são enviados separadamente mediante seleção de **Guardar os originais**.
- O limite de leitura é de 12 arquivos, 20 MB no total, 25 páginas e 150 materiais por orçamento. O armazenamento opcional aceita até 2 MB de originais por orçamento. A importação de catálogo aceita até 200 itens por arquivo, com teto de 2.000 produtos.
- Fotos desfocadas, listas manuscritas e layouts com colunas ou tabelas irregulares podem exigir revisão. Confira quantidades, materiais pendentes e páginas sinalizadas antes de finalizar. Um orçamento parcial inclui no total apenas os itens associados.
- A exclusão do orçamento apaga os originais vinculados. Só arquive documentos necessários à cotação. A equipe deve definir e executar o prazo de retenção conforme a finalidade de uso dos dados.
- Preços antigos ficam congelados nos itens gravados. **Atualizar preços do orçamento** consulta o catálogo atual após confirmação. A calculadora da lista escolar funciona sem serviço pago de OCR, respeitando os limites de uso do Firestore, do Firebase Auth e da hospedagem.

Use `npm run test:escolar` para verificar reconhecimento, conversões, importação e cálculos. Para testar as regras e os fluxos com um emulador, instale `firebase` e `@firebase/rules-unit-testing` em um diretório de testes e execute `node --test tests/escolar-firestore-check.mjs` com `FIRESTORE_EMULATOR_HOST` e `ESCOLAR_TEST_NODE_MODULES` apontando para o emulador e para o caminho absoluto de `node_modules` desse diretório.
