# Conectar sua IA (MCP)

- Quadro `McpConnectGuide` em **Ajustes › Apps conectados**, visível para todo membro. Dados dos passos e comandos em `src/lib/mcp/connect-guides.ts` (Claude, ChatGPT, Gemini).
- O endereço é `BETTER_AUTH_URL + /api/mcp`, calculado no servidor.
- O selo "Conectado" usa os grants do próprio usuário (`/api/users/me/integration-grants`) e o `redirectHost` aprovado na tela de consentimento, nunca o nome que o app declara. Gemini CLI conecta por loopback e não é distinguível, então não tem selo.
- O fluxo OAuth e o servidor MCP não mudaram (ADR 0032 e 0033).
