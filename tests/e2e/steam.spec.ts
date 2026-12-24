// Busca, detalhes e validação de perfil com a Steam real. Exige as chaves configuradas no servidor.
// Usa um perfil inexistente de propósito, para não ler dados de ninguém.
import { expect, test } from "@playwright/test";

const ROOM = `Sala E2E steam ${Date.now()}`;

test("buscar na Steam, ver detalhes e validar perfil", async ({ page }) => {
  await page.goto("/criar");
  await page.getByLabel("Nome da sala").fill(ROOM);
  await page.getByLabel("Seu apelido").fill("Ana");
  await page.getByRole("button", { name: "Criar sala" }).click();
  await page.getByLabel("Guardei em um lugar seguro").check();
  await page.getByRole("button", { name: "Continuar para a sala" }).click();
  await expect(page.getByTestId("invite-code")).toBeVisible();
  const roomUrl = page.url();

  await page.goto(`${roomUrl}/jogos`);
  await page.getByLabel("Nome do jogo").fill("Portal 2");
  await page.getByRole("button", { name: "Buscar" }).click();
  // A capa do resultado precisa carregar de verdade.
  const cover = page.getByRole("listitem").filter({ has: page.getByRole("button", { name: "Adicionar Portal 2", exact: true }) }).locator("img");
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const details = page.waitForResponse((r) => r.url().includes("/api/steam/details"));
  await page.getByRole("button", { name: "Adicionar Portal 2", exact: true }).click();
  expect((await details).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Portal 2" })).toBeVisible();
  await page.getByRole("button", { name: "Detalhes" }).click();
  await expect(page.getByRole("dialog").getByText("Gêneros")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("620", { exact: true })).toBeVisible();

  await page.goto(`${roomUrl}/biblioteca`);
  await page.getByLabel("URL do perfil, SteamID64 ou nome personalizado").fill("perfil_inexistente_pg_9x7q2");
  await page.getByRole("button", { name: "Importar biblioteca" }).click();
  await expect(page.getByText("Perfil não encontrado.")).toBeVisible({ timeout: 20_000 });

  await page.goto(`${roomUrl}/configuracoes`);
  await page.getByLabel("Nome da sala").fill(ROOM);
  await page.getByRole("button", { name: "Excluir definitivamente" }).click();
  await expect(page).toHaveURL(/\/$/);
});
