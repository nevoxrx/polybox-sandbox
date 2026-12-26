# The relay

Players connect directly to each other. Many mobile and company networks do not allow that. Then the game goes through this relay: a small program that passes the messages between the host and the other players on. It stores nothing.

It runs on the free plan of Cloudflare Workers.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/nevoxrx/polybox-sandbox/tree/main/relay)

After that, Cloudflare shows an address that ends in `.workers.dev`. Opening it says "The PolyBox relay is running". Put it into `RELAY` near the top of `link.js` in the main folder, starting with `wss://` instead of `https://`.

`ORIGINS` in `wrangler.jsonc` lists the websites that may use the relay.

To try it on your own computer: `npm install`, then `npx wrangler dev --port 8787 --var ORIGINS:*` in this folder, and open the game with `?relay=localhost:8787`.
