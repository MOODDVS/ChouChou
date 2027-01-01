export const nome = "Accesso";
export default async function ({ B, apri, passo }) {
  const p = await apri({ chi: null });
  await passo("senza login, l'admin manda al login", async () => {
    await p.goto(`${B}/admin/orders`);
    await p.waitForURL("**/admin/login");
  });
  await passo("password sbagliata: lo dice e non entra", async () => {
    await p.fill("#email", "capo@prova.test"); await p.fill("#password", "no"); await p.click("#submit-btn");
    await p.locator("#error:not(:empty)").waitFor();
  });
  await passo("password giusta: si arriva in Accueil", async () => {
    await p.fill("#password", "prova-prova-1"); await p.click("#submit-btn");
    await p.waitForURL("**/admin"); await p.locator(".admin-nav").waitFor();
  });
}
