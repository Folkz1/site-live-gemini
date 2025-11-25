# Site de Demonstração - Gemini Live API

Site de demonstração interativo para vendas de soluções de IA usando a API Gemini Live.

## 🚀 Funcionalidades

- Interface de voz interativa com Gemini AI
- Visualizador de áudio em tempo real
- Sistema de logs de conversação
- Design moderno e responsivo

## 📋 Pré-requisitos

- Node.js (v14 ou superior)
- Chave de API do Google Gemini

## 🔧 Instalação

1. Clone o repositório:
```bash
git clone https://github.com/Folkz1/site-live-gemini.git
cd site-live-gemini
```

2. Instale as dependências:
```bash
npm install
```

3. Configure as variáveis de ambiente:
```bash
# Copie o arquivo de exemplo
cp .env.example .env

# Edite o arquivo .env e adicione sua chave de API
# GEMINI_API_KEY=sua_chave_aqui
```

## ▶️ Como Usar

1. Inicie o servidor:
```bash
npm start
```

2. Abra o navegador em `http://localhost:3000`

3. Clique no botão do microfone para iniciar a conversa com a IA

## ⚠️ Segurança

**IMPORTANTE:** Nunca compartilhe sua chave de API do Google Gemini publicamente.

- A chave de API deve estar no arquivo `.env` (que está no `.gitignore`)
- O arquivo `.env.example` serve apenas como template
- Para produção, use variáveis de ambiente do servidor/plataforma de hospedagem

## 🛠️ Tecnologias

- Node.js + Express
- Google Gemini Live API
- Web Audio API
- WebSocket

## 📝 Licença

Este projeto é de código aberto para fins educacionais.
