# Zapchat — como colocar no ar com números e pessoas reais

**Bate-papo interativo. Encontre pessoas e se conecte.**

O Zapchat tem três partes, e todas usam o mesmo projeto Firebase:

| Parte | Pasta | Para quê |
|---|---|---|
| Site | `web/` | Testar já, por link, em qualquer celular (GitHub Pages) |
| Servidor | `functions/` + `firestore.rules` + `storage.rules` | Libera o WhatsApp com segurança, modera e limpa contas excluídas |
| App Android | raiz do projeto (`App.tsx`, `src/`) | Versão para a Play Store |

Como funciona:
1. A pessoa entra com o número do celular e recebe um **código por SMS de verdade**.
2. O primeiro acesso fica salvo. Depois disso ela continua conectada naquele aparelho, sem novo SMS.
3. Ela monta o perfil: foto (obrigatória), vídeo de até 30 s (opcional), bio, interesses e as salas onde quer aparecer.
4. Nas salas, ela vê quem está online e quem passou por lá nas últimas 24 h.
5. Se a pessoa ativou **"Pode me chamar no WhatsApp"**, o botão **Chamar no WhatsApp** abre a conversa direto.

---

## 1. Criar o projeto Firebase (uma vez)

1. Entre em https://console.firebase.google.com e clique em **Adicionar projeto**. Nome: `zapchat`.
2. **Mude para o plano Blaze** (pago conforme o uso). Ele é obrigatório para enviar SMS e para as Cloud Functions.
   - O Firebase cobra **cada SMS enviado**. Veja o preço atual na página de preços do Firebase.
   - Em Google Cloud › Faturamento › **Orçamentos e alertas**, crie um alerta de, por exemplo, R$ 50 por mês. Assim nada te surpreende.
3. **Authentication** › Começar › **Telefone** › Ativar.
4. **Authentication** › Configurações › **Política de região de SMS**: escolha **Permitir** só **Brasil**. Isso protege contra fraude de SMS, quando robôs pedem códigos para números de outros países para gerar cobrança.
5. **Authentication** › Configurações › **Domínios autorizados**: adicione `viktor2555.github.io`.
6. **Firestore Database** › Criar banco › local `southamerica-east1 (São Paulo)` › modo produção.
7. **Storage** › Começar › mesma região.
8. Para testar sem gastar SMS: Authentication › Telefone › **Números de telefone para teste**. Adicione, por exemplo, `+55 11 90000-0001` com o código `123456`.

## 2. Publicar regras, índice e Cloud Functions

No computador (precisa do Node.js 22):

```bash
npm install -g firebase-tools
firebase login
cd zapchat                    # a pasta deste projeto
firebase use --add            # escolha o projeto zapchat
cd functions && npm install && cd ..
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```

Isso publica:
- **Regras do Firestore e do Storage:** cada um só edita o próprio perfil. Foto até 3 MB, vídeo até 30 MB.
- **Índice** de presença nas salas. Ele leva alguns minutos para ficar pronto. Até lá, as salas mostram um erro de índice.
- **`abrirWhatsApp`:** lê o número direto do login (ele nunca fica no banco de dados), confere se a pessoa permitiu e se não te bloqueou, e limita a 30 chamadas por dia por usuário. Isso impede robôs de coletar números.
- **`moderarPerfil`:** oculta perfis com palavrões.
- **`contarDenuncias`:** oculta o perfil a partir de 3 denúncias.
- **`limparConta`:** apaga foto, vídeo e dados quando alguém exclui a conta.

## 3. Colocar o site no ar (GitHub Pages)

1. No Firebase: Configurações do projeto › **Seus apps** › ícone **</>** (Web) › registre `zapchat-web`. Copie o objeto `firebaseConfig`.
2. Cole esses valores em `web/firebase-config.js`.
3. Crie o repositório `viktor2555/zapchat` no GitHub e envie **o conteúdo da pasta `web/`**: `index.html`, `app.js`, `firebase-config.js` e `logo.png`.
4. No repositório: Settings › Pages › Branch `main` / pasta `/ (root)` › Save.
5. Em alguns minutos o site abre em **https://viktor2555.github.io/zapchat/**

Mande esse link para os amigos testarem. No celular, use **Adicionar à tela inicial** para virar um ícone.

## 4. App Android

1. No Firebase: Configurações › Seus apps › **Android** › pacote `com.seudominio.zapchat`. Troque esse nome no `app.json` se quiser outro.
2. Cadastre as digitais **SHA-1 e SHA-256**:
   - **Para o APK de teste:** use as que aparecem com `eas credentials`.
   - **Para a Play Store:** use as do **Play Console** › Integridade do app.

   Sem elas, o SMS não chega no Android.
3. Baixe o `google-services.json` para a raiz do projeto.
4. Instale e gere o APK de teste:
   ```bash
   npm install
   npx expo install --fix
   npm install -g eas-cli && eas login
   eas build -p android --profile preview      # gera um APK para instalar
   ```
5. Para a Play Store: `eas build -p android` (gera o arquivo .aab) e envie no Play Console.

## 5. Checklist do Google Play

- **Formulário Segurança dos dados.** Declare que o app coleta: número de telefone (login), fotos e vídeos (perfil), nome e bio, e que os dados podem ser excluídos.
- **Exclusão de conta.** Ela já existe dentro do app. O Play também pede uma **URL na web** para o pedido de exclusão: pode ser uma página simples no seu GitHub Pages.
- **Política de Privacidade publicada.** Troque as URLs de exemplo em `src/screens/TermsScreen.tsx`.
- **Classificação etária e público-alvo:** maiores de 18 anos. Conteúdo gerado por usuários: sim (com denúncia e bloqueio).
- **Nome e ícone sem a marca WhatsApp.** "Zapchat" e o seu ícone estão ok.
- **Moderação.** Defina quem revisa as denúncias. Elas ficam na coleção `reports`, e os perfis ocultados têm `hidden: true` em `users`. Para reativar um perfil, mude `hidden` para `false` no console.

## Custos para ter em mente

- **SMS:** cada login novo envia 1 SMS. Quem já entrou não recebe outro naquele aparelho.
- **Vídeos:** ocupam espaço no Storage e geram tráfego quando alguém assiste. O limite de 30 s / 30 MB ajuda a segurar o custo.
- **Presença:** cada pessoa com o app aberto grava 1 sinal por minuto no Firestore. A cota gratuita é de 20 mil gravações por dia: dá para cerca de 160 horas de uso somadas por dia. Passando disso, o custo é baixo, mas acompanhe pelo alerta de orçamento.
