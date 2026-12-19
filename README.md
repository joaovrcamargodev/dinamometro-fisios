# Dinamômetro FisiOS

App web (PWA) para dinamometria com ESP32 + HX711 via Bluetooth: pacientes, protocolos, medições salvas no banco, histórico e relatório em PDF com silhueta e semáforo de assimetria.

- Front: HTML/JS puro, sem build. Hospedado no GitHub Pages (https, exigido pelo Web Bluetooth).
- Back: Supabase (Postgres + login por e-mail + RLS). Cada usuário só enxerga os próprios dados.
- Aparelho: `firmware/dinamometro_ble/` (somente Bluetooth; Wi-Fi desativado).

## Publicar
1. Crie o repositório no GitHub (ex.: `dinamometro-fisios`) e envie estes arquivos.
2. Settings > Pages > Source: `main` / root. A URL fica `https://SEU-USUARIO.github.io/dinamometro-fisios/`.
3. No Supabase (Authentication > URL Configuration), coloque essa URL em Site URL e Redirect URLs.
4. Opcional: desative "Confirm email" em Authentication > Providers > Email se não quiser confirmar por e-mail.

## Domínio gratuito
- Sem domínio próprio: a URL do GitHub Pages já é grátis e com https.
- Com domínio que você já tem (ex.: o do FisiOS): crie um CNAME `dinamometro` apontando para `SEU-USUARIO.github.io`, depois em Pages > Custom domain digite `dinamometro.seudominio.com.br` e marque Enforce HTTPS.
- Alternativas grátis: Cloudflare Pages (`*.pages.dev`), Netlify, Vercel.

## Limites
- Web Bluetooth: Chrome no Android, Mac e Windows. No iPhone/iPad não existe; use "Digitar valor".
- Calibração e tara ficam na memória do ESP32; todas as medições vão direto para o banco.
- Dados de pacientes são dados de saúde (LGPD): use senhas fortes e só quem precisa deve ter conta.
- Demo sem login: `?local=1` (grava só no navegador).

## Segurança

- A chave do Supabase no `js/config.js` é a publicável: ela é pública por desenho. Quem protege os dados é o banco (RLS): cada conta só lê e grava as próprias linhas, e sem login não há acesso a nada.
- Cadastro fechado: só cria conta quem estiver em `private.emails_permitidos`. Para liberar alguém, rode no SQL Editor do Supabase:
  `insert into private.emails_permitidos (email) values ('pessoa@email.com');`
- Limite de gravações por conta (por minuto e total) e de tamanho dos campos ficam no banco (migração `seguranca_reforco`).
- O app sai sozinho depois de 7 dias sem ser aberto (`OCIOSO_MS` em `js/app.js`).
- Nunca coloque a chave `service_role` / `sb_secret_...` neste repositório.
