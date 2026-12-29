# nwiki-lsp

`.nwiki`용 stdio LSP 서버. [vscode-nwiki](../vscode-nwiki/src/) 프로바이더를 `vscode` shim으로 그대로 실행합니다.

```bash
npm install
npm run build
npm test
node bin/nwiki-lsp.js --stdio
```

Zed 연동은 [zed-nwiki/README.md](../zed-nwiki/README.md)를 참고하세요.