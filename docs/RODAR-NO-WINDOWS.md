# Rodar no Windows

1. Instale o **Node.js** (versão LTS ou mais nova) em https://nodejs.org e o **Git** em https://git-scm.com.
2. Abra o PowerShell e baixe o projeto:

```powershell
git clone https://github.com/isaaceullen/partygamer.git
```

```powershell
cd partygamer
```

3. Instale as dependências:

```powershell
npm install
```

4. Crie o arquivo de configuração e preencha conforme [SUPABASE.md](SUPABASE.md):

```powershell
Copy-Item .env.example .env.local
```

```powershell
notepad .env.local
```

5. Ligue o site:

```powershell
npm run dev
```

Abra http://localhost:3000. Para parar, aperte `Ctrl + C`.

Para simular vários amigos, use uma janela normal e uma anônima, ou navegadores diferentes. Cada um é uma identidade.

## Testes em navegador

Usam o Microsoft Edge já instalado e criam uma sala de teste no seu Supabase (apagada no final):

```powershell
npm run test:e2e
```
