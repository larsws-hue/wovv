# Wovv plukkliste – egen drift på Hostinger

Next.js-app (Node.js 22.13+). Data lagres i SQLite (`node:sqlite`) og en dokumentmappe
i `WOVV_DATA_DIR` (standard `~/wovv-data`), utenfor nettstedmappen.

- Bygg: `npm run build` · Start: `npm start`
- Første administrator opprettes på `/login` med oppsettkoden i miljøvariabelen `WOVV_SETUP_CODE`.
- Brukere administreres på `/brukere`, eget passord på `/konto`.
