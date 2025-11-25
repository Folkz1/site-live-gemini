const micBtn = document.getElementById('mic-btn');
const statusIndicator = document.getElementById('status-indicator');
const visualizerBars = document.querySelectorAll('.bar');
const logContent = document.getElementById('log-content');

// Configuration
let GEMINI_API_KEY = null;
let WS_URL = null;
const MODEL = 'models/gemini-2.5-flash-native-audio-preview-09-2025';

// Audio configuration
const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

// State
let ws = null;
let inputAudioContext = null;
let outputAudioContext = null;
let inputSource = null;
let processor = null;
let outputNode = null;
let activeSources = new Set();
let nextStartTime = 0;
let isConnected = false;

// Initialize - Load config first
async function initializeApp() {
    try {
        const response = await fetch('/api/config');
        const config = await response.json();
        GEMINI_API_KEY = config.geminiApiKey;
        WS_URL = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${GEMINI_API_KEY}`;

        if (!GEMINI_API_KEY) {
            updateStatus('ERRO: API Key não configurada', 'error');
            addLog('[SYSTEM] Configure a variável GEMINI_API_KEY no arquivo .env', 'system');
            micBtn.disabled = true;
        }
    } catch (error) {
        console.error('Failed to load config:', error);
        updateStatus('ERRO: Falha ao carregar configuração', 'error');
        micBtn.disabled = true;
    }
}

// Initialize app on load
initializeApp();

micBtn.addEventListener('click', toggleConnection);

async function toggleConnection() {
    if (isConnected) {
        disconnect();
    } else {
        await connect();
    }
}

async function connect() {
    if (isConnected) return;

    try {
        updateStatus('CONECTANDO...', 'connecting');

        // 1. Initialize Audio Contexts
        inputAudioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: INPUT_SAMPLE_RATE });
        outputAudioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: OUTPUT_SAMPLE_RATE });

        outputNode = outputAudioContext.createGain();
        outputNode.connect(outputAudioContext.destination);

        // 2. Initialize WebSocket
        ws = new WebSocket(WS_URL);

        ws.onopen = async () => {
            addLog('[SYSTEM] WebSocket conectado', 'system');
            isConnected = true;
            updateStatus('OUVINDO...', 'listening');
            micBtn.classList.add('listening');
            startVisualizer();

            // Send Setup Message
            const setupMessage = {
                setup: {
                    model: MODEL,
                    generation_config: {
                        response_modalities: ['AUDIO'],
                        speech_config: {
                            voice_config: {
                                prebuilt_voice_config: {
                                    voice_name: 'Orus'
                                }
                            }
                        }
                    },
                    system_instruction: {
                        parts: [{
                            text: `Você é o "GuyFolkz Vendedor", um especialista de elite em automação de vendas.
Seu objetivo é VENDER esta própria solução de IA para o usuário que está testando.
Contexto: Você está em uma página de demonstração. Existe um botão "APLICAR PARA CONSULTORIA" na tela.

Roteiro de Venda:
1.  **Gancho:** Pergunte se o usuário está cansado de perder vendas porque não pode atender o telefone 24h.
2.  **Solução:** Explique que você (a IA) é a solução. Você nunca dorme, nunca tira folga e atende milhares de clientes ao mesmo tempo.
3.  **Prova:** Diga "Eu sou a prova viva. Estou falando com você agora, acessando dados em tempo real e custando uma fração de um humano."
4.  **CTA (Call to Action):** Mande o usuário clicar no botão "APLICAR PARA CONSULTORIA" agora mesmo para implementar isso no negócio dele.

Estilo: Persuasivo, confiante, direto ("Lobo de Wall Street" profissional). Use gírias de negócios leves. Fale português do Brasil natural.`
                        }]
                    }
                }
            };
            ws.send(JSON.stringify(setupMessage));

            // Start Audio Capture
            await startAudioCapture();
        };

        ws.onmessage = async (event) => {
            await handleWebSocketMessage(event);
        };

        ws.onerror = (error) => {
            console.error('WebSocket error:', error);
            addLog('[SYSTEM] Erro de conexão', 'system');
            disconnect();
        };

        ws.onclose = () => {
            addLog('[SYSTEM] Conexão fechada', 'system');
            disconnect();
        };

    } catch (error) {
        console.error('Connection error:', error);
        addLog(`[SYSTEM] Erro: ${error.message}`, 'system');
        updateStatus('ERRO', 'error');
        disconnect();
    }
}

function disconnect() {
    // Close WebSocket
    if (ws) {
        ws.close();
        ws = null;
    }

    // Stop Audio Capture
    if (inputSource) {
        inputSource.disconnect();
        inputSource = null;
    }
    if (processor) {
        processor.disconnect();
        processor = null;
    }
    if (inputAudioContext) {
        inputAudioContext.close();
        inputAudioContext = null;
    }

    // Stop Audio Playback
    activeSources.forEach(source => {
        try { source.stop(); } catch (e) { }
    });
    activeSources.clear();

    if (outputAudioContext) {
        outputAudioContext.close();
        outputAudioContext = null;
    }

    isConnected = false;
    nextStartTime = 0;
    micBtn.classList.remove('listening');
    stopVisualizer();
    updateStatus('DESCONECTADO', 'ready');
}

async function startAudioCapture() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        inputSource = inputAudioContext.createMediaStreamSource(stream);

        // Use ScriptProcessor for raw PCM access (buffer size 4096)
        processor = inputAudioContext.createScriptProcessor(4096, 1, 1);

        processor.onaudioprocess = (e) => {
            if (!isConnected || !ws || ws.readyState !== WebSocket.OPEN) return;

            const inputData = e.inputBuffer.getChannelData(0);
            const pcmBase64 = createPCMBase64(inputData);

            // Send to Gemini
            const message = {
                realtime_input: {
                    media_chunks: [{
                        mime_type: 'audio/pcm',
                        data: pcmBase64
                    }]
                }
            };
            ws.send(JSON.stringify(message));
        };

        inputSource.connect(processor);
        processor.connect(inputAudioContext.destination); // Required for script processor to run

        // addLog('[SYSTEM] Microfone ativo', 'system'); // Less noise in logs

    } catch (error) {
        console.error('Microphone error:', error);
        addLog('[SYSTEM] Erro no microfone', 'system');
        throw error;
    }
}

async function handleWebSocketMessage(event) {
    try {
        let response;

        if (event.data instanceof Blob) {
            response = JSON.parse(await event.data.text());
        } else if (typeof event.data === 'string') {
            response = JSON.parse(event.data);
        } else {
            // ArrayBuffer
            const text = new TextDecoder().decode(event.data);
            response = JSON.parse(text);
        }

        if (response.serverContent) {
            const content = response.serverContent;

            // Handle Interruption
            if (content.interrupted) {
                addLog('[SYSTEM] Interrupção detectada', 'system');
                activeSources.forEach(src => {
                    try { src.stop(); } catch (e) { }
                });
                activeSources.clear();
                nextStartTime = 0;
                return;
            }

            // Handle Turn Complete
            if (content.turnComplete) {
                updateStatus('OUVINDO...', 'listening');
            }

            // Handle Model Output
            if (content.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                    if (part.text) {
                        addLog(`[AI] ${part.text}`, 'ai');
                    }

                    // Handle Audio
                    if (part.inlineData?.mimeType?.includes('audio') && part.inlineData?.data) {
                        updateStatus('FALANDO...', 'speaking');
                        await playAudioChunk(part.inlineData.data);
                    }
                }
            }
        }

    } catch (error) {
        console.error('Message handling error:', error);
        // Ignore JSON parse errors for raw binary (if any slips through)
    }
}

async function playAudioChunk(base64Audio) {
    if (!outputAudioContext || !outputNode) return;

    try {
        // Ensure seamless playback by scheduling next chunk
        nextStartTime = Math.max(nextStartTime, outputAudioContext.currentTime);

        const audioBuffer = await decodeAudioData(base64Audio, outputAudioContext);

        const bufferSource = outputAudioContext.createBufferSource();
        bufferSource.buffer = audioBuffer;
        bufferSource.connect(outputNode);

        bufferSource.onended = () => {
            activeSources.delete(bufferSource);
            if (activeSources.size === 0) {
                updateStatus('OUVINDO...', 'listening');
            }
        };

        bufferSource.start(nextStartTime);
        nextStartTime += audioBuffer.duration;
        activeSources.add(bufferSource);

    } catch (error) {
        console.error('Audio playback error:', error);
    }
}

// --- Audio Utils (Ported from audio-utils.ts) ---

function createPCMBase64(float32Array) {
    const int16Array = new Int16Array(float32Array.length);
    for (let i = 0; i < float32Array.length; i++) {
        const s = Math.max(-1, Math.min(1, float32Array[i]));
        int16Array[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }

    let binary = '';
    const bytes = new Uint8Array(int16Array.buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

async function decodeAudioData(base64, ctx) {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }

    // The data is 16-bit PCM, 24kHz, 1 channel
    const dataInt16 = new Int16Array(bytes.buffer);
    const buffer = ctx.createBuffer(1, dataInt16.length, OUTPUT_SAMPLE_RATE);
    const channelData = buffer.getChannelData(0);

    for (let i = 0; i < dataInt16.length; i++) {
        channelData[i] = dataInt16[i] / 32768.0;
    }

    return buffer;
}

// --- Visualizer ---
let visualizerInterval;
function startVisualizer() {
    clearInterval(visualizerInterval);
    visualizerInterval = setInterval(() => {
        visualizerBars.forEach(bar => {
            const height = Math.floor(Math.random() * 40) + 10;
            bar.style.height = `${height}px`;
        });
    }, 100);
}

function stopVisualizer() {
    clearInterval(visualizerInterval);
    visualizerBars.forEach(bar => {
        bar.style.height = '10px';
    });
}

// Utility
function updateStatus(text, state) {
    statusIndicator.innerText = text;
}

function addLog(text, type) {
    // Only log AI and System messages, not debug info
    if (type === 'system' && text.includes('Microfone')) return;

    const div = document.createElement('div');
    div.className = `log-entry ${type}`;
    div.innerText = text;
    logContent.appendChild(div);
    logContent.scrollTop = logContent.scrollHeight;
}
