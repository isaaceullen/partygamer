// Roleta, Battle Royale, Match e Caos Total, com um anfitrião no computador e um convidado no celular.
import { devices, expect, test, type Page } from "@playwright/test";

const ROOM = `Sala E2E modos ${Date.now()}`;
const GAMES = ["Jogo Alfa", "Jogo Beta", "Jogo Gama"];

test("roleta, battle royale, match e caos", async ({ browser, page: host }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const guest = await (await browser.newContext({ ...devices["Pixel 7"] })).newPage();
  for (const p of [host, guest]) p.on("pageerror", (e) => errors.push(e.message));

  await host.goto("/criar");
  await host.getByLabel("Nome da sala").fill(ROOM);
  await host.getByLabel("Seu apelido").fill("Ana");
  await host.getByRole("button", { name: "Criar sala" }).click();
  await host.getByLabel("Guardei em um lugar seguro").check();
  await host.getByRole("button", { name: "Continuar para a sala" }).click();
  const invite = (await host.getByTestId("invite-code").innerText()).trim();
  const roomUrl = host.url();

  await guest.goto(`/entrar/${invite}`);
  await guest.getByLabel("Seu apelido").fill("Bia");
  await guest.getByRole("button", { name: "Entrar" }).click();
  await expect(host.getByText("2 online de 2")).toBeVisible();

  await host.goto(`${roomUrl}/jogos`);
  for (const name of GAMES) {
    await host.getByLabel("Nome", { exact: true }).fill(name);
    await host.getByRole("button", { name: "Adicionar", exact: true }).click();
    await expect(host.getByRole("heading", { name })).toBeVisible();
  }

  await host.goto(`${roomUrl}/sessao`);
  await guest.goto(`${roomUrl}/sessao`);

  async function start(mode: string, first = false) {
    await host.getByRole("button", { name: first ? "Iniciar sessão" : "Nova sessão" }).click();
    await host.getByLabel("Modo de votação").selectOption(mode);
    await expect(host.getByLabel("Modo de votação")).toHaveValue(mode);
    await host.getByRole("button", { name: "Adicionar todos" }).click();
    await guest.getByRole("button", { name: "Confirmar presença" }).click();
    await expect(host.getByText("(2 de 2)")).toBeVisible();
    await expect(host.getByText("Candidatos (3)")).toBeVisible();
    await host.getByRole("button", { name: "Começar" }).click();
  }

  async function sameWinner() {
    await expect(host.getByTestId("winner")).toBeVisible({ timeout: 25_000 });
    const name = await host.getByTestId("winner").innerText();
    await expect(guest.getByTestId("winner")).toHaveText(name, { timeout: 25_000 });
    return name;
  }

  await test.step("roleta", async () => {
    await start("wheel", true);
    await expect(guest.getByRole("img", { name: "Roleta de jogos" })).toBeVisible();
    await sameWinner();
    await expect(host.getByText("33.3%")).toHaveCount(3);
  });

  await test.step("battle royale", async () => {
    await start("battle");
    const pick = (p: Page) => p.locator("button[aria-pressed]").filter({ hasText: "Jogo" }).first();
    await expect(host.getByText("Folga nesta rodada")).toBeVisible();
    await pick(host).click();
    await pick(guest).click();
    await expect(host.getByText("Rodada 2", { exact: true })).toBeVisible();
    await expect(host.getByText("Folga nesta rodada")).toHaveCount(0);
    await pick(host).click();
    await pick(guest).click();
    await sameWinner();
  });

  await test.step("match", async () => {
    await start("match");
    for (let i = 1; i <= GAMES.length; i++) {
      await host.getByRole("button", { name: "Jogaria", exact: true }).click();
      if (i < GAMES.length) await expect(host.getByText(`${i} de 3 respondidos`)).toBeVisible();
    }
    for (let i = 1; i <= GAMES.length; i++) {
      await expect(guest.getByText(`${i - 1} de 3 respondidos`)).toBeVisible();
      await guest.keyboard.press("ArrowRight");
    }
    await expect(host.getByText("Final entre os mais compatíveis")).toBeVisible();
    await host.getByRole("button", { name: "Votar em Jogo Beta" }).click();
    await guest.getByRole("button", { name: "Votar em Jogo Beta" }).click();
    expect(await sameWinner()).toBe("Jogo Beta");
    await expect(host.getByText("Todos jogariam")).toHaveCount(3);
  });

  await test.step("caos", async () => {
    await start("chaos");
    await sameWinner();
  });

  await test.step("histórico, estatísticas e excluir", async () => {
    await host.goto(`${roomUrl}/historico`);
    await expect(host.locator("time")).toHaveCount(4);
    await host.goto(`${roomUrl}/estatisticas`);
    await expect(host.getByText("4 sessão(ões) no total")).toBeVisible();
    await guest.goto(`${roomUrl}/historico`);
    await expect(guest.locator("time")).toHaveCount(4);
    await expect(guest.getByRole("button", { name: "Excluir" })).toHaveCount(0);
    await host.goto(`${roomUrl}/historico`);
    await host.getByRole("button", { name: "Excluir" }).first().click();
    await host.getByRole("button", { name: "Excluir sessão" }).click();
    await expect(host.locator("time")).toHaveCount(3);
    await host.goto(`${roomUrl}/configuracoes`);
    await host.getByLabel("Nome da sala").fill(ROOM);
    await host.getByRole("button", { name: "Excluir definitivamente" }).click();
    await expect(host).toHaveURL(/\/$/);
  });

  expect(errors).toEqual([]);
});
