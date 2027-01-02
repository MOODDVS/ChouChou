/** La build delle prove: quella vera, piu' una pagina `/order` se questo repo
 *  non ne ha una sua (i siti dei clienti ce l'hanno, e si prova quella). */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vera from "../astro.config.mjs";

const haOrder = ["order.astro", "order/index.astro"].some((f) => existsSync(new URL(`../src/pages/${f}`, import.meta.url)));
export default {
  ...vera,
  integrations: [
    ...(vera.integrations ?? []),
    ...(haOrder ? [] : [{
      name: "prova-order",
      hooks: {
        "astro:config:setup": ({ injectRoute }) =>
          injectRoute({ pattern: "/order", entrypoint: fileURLToPath(new URL("./pagine/order.astro", import.meta.url)), prerender: false }),
      },
    }]),
  ],
};
