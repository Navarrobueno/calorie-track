<div align="center">

# CalorieTrack

**Diário alimentar em português para acompanhar refeições, macronutrientes e peso.**

![Node.js](https://img.shields.io/badge/Node.js-24-367A45?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-222222?logo=express&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8%2B-00618A?logo=mysql&logoColor=white)

[Como executar](#como-executar) · [Banco de dados](#banco-de-dados) · [E-mail](#e-mail) · [Testes](#testes)

</div>

![Painel mensal do CalorieTrack com totais de calorias, carboidratos, proteínas e gorduras e gráfico por dia](docs/painel.png)

O CalorieTrack calcula os nutrientes de cada porção e reúne os registros em um painel diário, mensal ou anual. A busca local inclui **582 alimentos da tabela brasileira TACO** e funciona mesmo quando o catálogo externo está indisponível.

<details>
<summary><strong>Ver o diário alimentar</strong></summary>

![Diário com pesagem e alimentos organizados por refeição](docs/diario.png)

As capturas usam uma conta fictícia e dados de demonstração.

</details>

## O que você pode fazer

| Tela | Recursos |
| --- | --- |
| **Diário** | Buscar alimentos, informar porções em gramas, lançar valores do rótulo e registrar o peso do dia. |
| **Painel** | Alternar entre calorias, carboidratos, proteínas, gorduras e peso. Explorar o ano por mês, o mês por dia e o dia por refeição. |
| **Histórico** | Reabrir uma data, conferir os lançamentos e excluir itens para corrigir o diário. |
| **Conta** | Criar uma conta, receber as boas-vindas e redefinir a senha por e-mail. |

### Como os valores são calculados

Uma porção de 150 g de um alimento com 120 kcal por 100 g acrescenta **180 kcal** ao diário. O servidor aplica a mesma proporção aos macronutrientes e salva os valores calculados. Atualizações no catálogo preservam o histórico.

Cada conta pode registrar **uma pesagem por data**. Salvar novamente atualiza a medição. A média considera apenas os dias com pesagem e dá a cada um deles a mesma importância. O painel também mostra o último peso do período e a data correspondente.

## Como executar

Instale [Node.js 24](https://nodejs.org/) com npm e um servidor MySQL 8 ou superior. Os comandos abaixo usam PowerShell na raiz do projeto.

### 1. Instale as dependências e prepare o ambiente

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Cole o valor gerado em `JWT_SECRET` no arquivo `.env`. Em uma instalação existente, mantenha a chave atual para preservar as sessões.

### 2. Configure o MySQL

Em uma instalação nova, execute o SQL abaixo como administrador. Substitua a senha de exemplo.

```sql
CREATE DATABASE calorie_track CHARACTER SET utf8mb4;
CREATE USER 'calorie'@'127.0.0.1' IDENTIFIED BY 'substitua-por-uma-senha-forte';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES
ON calorie_track.* TO 'calorie'@'127.0.0.1';
```

Configure o mesmo usuário e senha no `.env`.

```dotenv
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=calorie_track
DB_USER=calorie
DB_PASSWORD=substitua-por-uma-senha-forte
```

Se o servidor usar uma autoridade certificadora própria, informe em `DB_CA` o caminho do certificado da autoridade para a conexão TLS.

### 3. Inicie a aplicação

```powershell
npm run iniciar
```

No VS Code, abra o Explorador e clique em **iniciar** na seção **Scripts NPM** ou pressione **Ctrl + Shift + B**. O comando compila o TypeScript, inicia o servidor e abre o navegador padrão. Se o CalorieTrack já estiver ativo, ele abre a página existente. Para encerrar, pressione Ctrl + C no terminal do servidor.

Para iniciar sem abrir o navegador, execute `npm run build` e depois `npm start`. Acesse [localhost:3000](http://localhost:3000), crie uma conta e entre com sua senha. Para desenvolver com recarga automática, use `npm run dev`. Se alterar `PORT`, ajuste também `APP_URL`.

> [!IMPORTANT]
> Mantenha o arquivo `.env`, as mensagens em `.mail/`, os certificados privados e os backups fora do Git. Em produção, configure `NODE_ENV=production`, HTTPS, uma origem pública em `APP_URL` e o servidor SMTP.

## Banco de dados

As tabelas são criadas automaticamente na primeira inicialização.

| Tabela | Conteúdo |
| --- | --- |
| `TB_USUARIOS` | Nome, e-mail único e hash da senha |
| `TB_REGISTROS_ALIMENTARES` | Data, refeição, alimento, porção e valores nutricionais |
| `TB_PESOS` | Peso em kg, com chave composta por usuário e data |
| `TB_REDEFINICOES_SENHA` | Hash do código de recuperação, validade e referência à senha anterior |

<details>
<summary>Instalações antigas e particularidades do Windows</summary>

Em bancos MySQL com os nomes antigos em inglês, pare a aplicação, faça um backup e execute [001_portugues.sql](migrations/001_portugues.sql) uma única vez no esquema correto, com privilégios administrativos.

O MySQL com `lower_case_table_names=1` exibe as tabelas em minúsculas. No Windows, o início automático opcional exige uma instância previamente configurada em `%LOCALAPPDATA%\CalorieTrack\MySQL\my.ini`, `DB_HOST=127.0.0.1` e `MYSQL_LOCAL_EXE` apontando para `mysqld.exe`. Deixe essa variável ausente ao usar um servidor gerenciado separadamente.

</details>

## E-mail

Em desenvolvimento, deixe `SMTP_HOST` vazio para salvar mensagens de teste em `.mail/`. Para testar a recuperação, clique em **Esqueci minha senha** e abra o link do arquivo mais recente. O link vence em 30 minutos e só pode ser usado uma vez. A troca de senha invalida as sessões anteriores.

Para entrega real, configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` e `APP_URL`. O endereço de `APP_URL` precisa estar acessível ao destinatário. O remetente padrão é `SMTP_USER` e pode ser alterado em `SMTP_FROM`.

Para Gmail, use `smtp.gmail.com`, porta `465` e uma [senha de app](https://myaccount.google.com/apppasswords). Execute `npm run mail:check` para verificar a conexão e a autenticação sem enviar mensagens.

## Fontes nutricionais

- **TACO · NEPA/Unicamp** — [dados em JSON](https://github.com/marcelosanto/tabela_taco/blob/main/tabela_alimentos.json) adaptados em [src/taco.json](src/taco.json). Valores por 100 g com até três casas decimais. Traços e pequenos resíduos negativos foram tratados como zero. Registros incompletos foram excluídos.
- **[Open Food Facts](https://br.openfoodfacts.org/)** — busca de produtos de marca, com dados sob [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Defina `OFF_CONTACT` com o contato do responsável. A aplicação mantém cache de 15 minutos e limita as buscas externas a dez por minuto por processo. Para várias instâncias, consulte os [limites da API](https://openfoodfacts.github.io/openfoodfacts-server/api/).

Confira os valores do rótulo antes de salvar. Para produtos rotulados por volume, converta as medidas para massa conforme a densidade do alimento.

## Organização do projeto

| Caminho | Responsabilidade |
| --- | --- |
| [public/](public/) | Interface responsiva em HTML, CSS e JavaScript |
| [src/server.ts](src/server.ts) | Configuração e inicialização do servidor |
| [src/app.ts](src/app.ts) | Rotas Express, validações, autenticação e cálculos |
| [src/db.ts](src/db.ts) | Consultas parametrizadas e pool de conexões MySQL com mysql2 |
| [src/food.ts](src/food.ts) | Pesquisa local e integração com o Open Food Facts |
| [src/mail.ts](src/mail.ts) | Envio por SMTP com Nodemailer e entrega local de teste |
| [tests/](tests/) | Testes de integração e navegador |

A aplicação usa bcrypt com custo 12 e JWT em cookie HttpOnly com SameSite Strict. As consultas usam o identificador da conta autenticada para separar os registros.

## Testes

Crie um banco separado uma única vez com a conta administrativa. Ajuste o usuário e o host se necessário.

```sql
CREATE DATABASE calorie_track_testes CHARACTER SET utf8mb4;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, REFERENCES
ON calorie_track_testes.* TO 'calorie'@'127.0.0.1';
```

```powershell
npm test
node tests/browser.cjs
```

O primeiro comando compila o TypeScript e executa os testes de API com Supertest. O segundo requer Microsoft Edge e valida o painel em larguras de 390 e 1280 pixels. Ambos usam MySQL no banco exclusivo `calorie_track_testes`, portas locais temporárias e envio de e-mail simulado. Cada cenário desfaz suas gravações ao terminar.
