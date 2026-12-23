// Três navegadores independentes: anfitrião, convidado no computador e convidado no celular.
// Cria dados reais no Supabase; a sala de teste é excluída no final.
import { devices, expect, test, type Page } from "@playwright/test";

const ROOM = `Sala E2E ${Date.now()}`;

async function join(page: Page, invite: string, nickname: string) {
  await page.goto(`/entrar/${invite}`);
  await page.getByLabel("Seu apelido").fill(nickname);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test("criar, convidar, votar em segredo, revelar e recuperar", async ({ browser, page: host }) => {
  await host.goto("/criar");
  await host.getByLabel("Nome da sala").fill(ROOM);
  await host.getByLabel("Seu apelido").fill("Ana");
  await host.getByRole("button", { name: "Criar sala" }).click();
  const recovery = (await host.getByTestId("recovery-code").innerText()).trim();
  await host.getByLabel("Guardei em um lugar seguro").check();
  await host.getByRole("button", { name: "Continuar para a sala" }).click();
  const invite = (await host.getByTestId("invite-code").innerText()).trim();
  const roomUrl = host.url();

  const bia = await (await browser.newContext()).newPage();
  const caio = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();

  // Apelido repetido é recusado.
  await join(bia, invite, "ana");
  await expect(bia.getByText("Este apelido já está em uso")).toBeVisible();
  await join(bia, invite, "Bia");
  await join(caio, invite, "Caio");
  await expect(host.getByText("3 online de 3")).toBeVisible();

  await host.goto(`${roomUrl}/jogos`);
  for (const name of ["Jogo Alfa", "Jogo Beta"]) {
    await host.getByLabel("Nome", { exact: true }).fill(name);
    await host.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(host.getByRole("heading", { name })).toBeVisible();
  }

  await host.goto(roomUrl);
  await host.getByRole("button", { name: "Iniciar sessão" }).click();
  // A chave só muda quando o banco confirma.
  await host.getByLabel("Voto secreto").click();
  await expect(host.getByLabel("Voto secreto")).toBeChecked();
  await host.getByRole("button", { name: "Adicionar todos" }).click();
  for (const guest of [bia, caio]) {
    await guest.goto(`${roomUrl}/sessao`);
    await guest.getByRole("button", { name: "Confirmar presença" }).click();
  }
  await expect(host.getByText("(3 de 3)")).toBeVisible();
  await host.getByRole("button", { name: "Começar" }).click();

  await host.getByRole("button", { name: "Votar em Jogo Alfa" }).click();
  await bia.getByRole("button", { name: "Votar em Jogo Alfa" }).click();
  // Atualizar a página no meio da votação mantém o voto.
  await bia.reload();
  await expect(bia.getByRole("button", { name: "Seu voto" })).toBeVisible();
  await expect(bia.getByText("voto(s)")).toHaveCount(0);
  await caio.getByRole("button", { name: "Votar em Jogo Beta" }).click();

  for (const p of [host, bia, caio]) {
    await expect(p.getByTestId("winner")).toHaveText("Jogo Alfa", { timeout: 20_000 });
  }

  // Quem não é membro não vê a sala.
  const intruder = await (await browser.newContext()).newPage();
  await intruder.goto(roomUrl);
  await expect(intruder.getByRole("heading", { name: ROOM })).toHaveCount(0);

  // Recuperação em outro navegador; o código usado deixa de valer.
  const other = await (await browser.newContext()).newPage();
  for (const [attempt, nickname] of [[1, "Ana nova"], [2, "Outra"]] as const) {
    const p = attempt === 1 ? other : intruder;
    await p.goto("/recuperar");
    await p.getByLabel("Código de convite da sala").fill(invite);
    await p.getByLabel("Código de recuperação").fill(recovery);
    await p.getByLabel("Seu apelido").fill(nickname);
    await p.getByRole("button", { name: "Recuperar" }).click();
    if (attempt === 1) await expect(p.getByTestId("recovery-code")).toBeVisible();
    else await expect(p.getByText("Convite ou código de recuperação incorreto.")).toBeVisible();
  }

  await other.goto(`${roomUrl}/configuracoes`);
  await other.getByLabel("Nome da sala").fill(ROOM);
  await other.getByRole("button", { name: "Excluir definitivamente" }).click();
  await expect(other).toHaveURL(/\/$/);
});
