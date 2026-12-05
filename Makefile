.PHONY: dev test deploy

dev:
	node --env-file=.env.local -e 'const r = require("node:child_process").spawnSync("npx", ["vercel", "dev"], { stdio: "inherit" }); if (r.error) throw r.error; process.exitCode = r.status ?? 1;'

test: 
	vitest run

deploy:
	npx vercel deploy --prod