import { loadHumanBossConfig } from "./config.js";

const config = loadHumanBossConfig(process.env);

process.stdout.write(`HumanBoss configured for ${config.listen.hostname}:${config.listen.port}\n`);
