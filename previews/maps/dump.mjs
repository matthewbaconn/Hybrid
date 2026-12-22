import fs from "node:fs"; import {open, b, srv, meOf, DATA} from "./base.mjs";
const x = await open({}); await x.ctx.close(); fs.writeFileSync(new URL("./mock.json", import.meta.url), JSON.stringify({me: meOf(), ...DATA})); await b.close(); srv.close(); process.exit(0);
