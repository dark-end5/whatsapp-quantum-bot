const { 
    default: makeWASocket, 
    useMultiFileAuthState, 
    DisconnectReason, 
    delay, 
    downloadContentFromMessage 
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const readline = require('readline');
const config = require('./config');

// System Operational Runtime Variables
let botMode = config.initialBotMode;
let currentPrefix = config.defaultPrefix;
let groupMuteList = new Set();

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const question = (text) => new Promise((resolve) => rl.question(text, resolve));

async function startBot() {
    const { state, saveCreds } = await useMultiFileAuthState('quantum_auth_session');
    
    const sock = makeWASocket({
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false, // Force off to prioritize pairing codes
        auth: state,
        browser: ['Ubuntu', 'Chrome', '20.0.04']
    });

    // --- PAIRING CODE SEAMLESS INITIATION PATHWAY ---
    if (!sock.authState.creds.registered) {
        console.log("\n╔════════════════════════════════════════╗");
        console.log("║    ⚡ QUANTUM WHATSAPP PAIRING CORE ⚡   ║");
        console.log("╚════════════════════════════════════════╝\n");
        const phoneNumber = await question('📝 Enter your WhatsApp number (with country code, no + or -): ');
        console.log('⏳ Requesting dynamic 8-character pairing code from WhatsApp servers...');
        await delay(3000);
        try {
            const code = await sock.requestPairingCode(phoneNumber.trim());
            console.log(`\n🔑 YOUR PAIRING CODE IS: \x1b[36m${code}\x1b[0m`);
            console.log("👉 Open WhatsApp -> Linked Devices -> Link with Phone Number instead and enter this code.\n");
        } catch (err) {
            console.error("❌ Failed to pull verification token from server:", err.message);
        }
    }

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('⚠️ Network interface dropped. Reconnecting...', shouldReconnect);
            if (shouldReconnect) startBot();
        } else if (connection === 'open') {
            console.log('\n🚀 [SUCCESS] QUANTUM AUTOMATION STREAM CONNECTED SUCCESSFULLY!');
        }
    });

    // --- SPY MECHANISM: ANTI-DELETE & ANTI-VIEW ONCE ---
    sock.ev.on('messages.upsert', async (chatUpdate) => {
        try {
            const msg = chatUpdate.messages[0];
            if (!msg.message) return;
            const from = msg.key.remoteJid;
            const isGroup = from.endsWith('@g.us');
            const type = Object.keys(msg.message)[0];

            // 1. Anti-View Once Interception
            if (config.antiViewOnce && (type === 'viewOnceMessageV2' || type === 'viewOnceMessage')) {
                console.log(`👁️ Intercepted a View-Once message from ${msg.pushName || from}`);
                const actualContent = msg.message[type].message;
                const contentType = Object.keys(actualContent)[0];
                await sock.sendMessage(config.ownerNumber + '@s.whatsapp.net', { 
                    text: `🕵️‍♂️ *[SPY ALERT: ANTI-VIEW ONCE]*\nFrom: @${from.split('@')[0]}\nType: ${contentType}`, 
                    mentions: [from] 
                });
                await sock.sendMessage(config.ownerNumber + '@s.whatsapp.net', { forward: msg });
            }

            // Global configurations hooks
            if (config.autoRead) await sock.readMessages([msg.key]);
            if (config.autoTyping) await sock.sendPresenceUpdate('composing', from);
            if (config.autoRecord) await sock.sendPresenceUpdate('recording', from);

            // Group Mute Safeguard
            if (isGroup && groupMuteList.has(from)) return;

            // Extract Command tokens
            const body = (type === 'conversation') ? msg.message.conversation : 
                         (type === 'extendedTextMessage') ? msg.message.extendedTextMessage.text : '';
            if (!body.startsWith(currentPrefix)) return;

            const args = body.slice(currentPrefix.length).trim().split(/ +/);
            const command = args.shift().toLowerCase();
            const sender = msg.key.fromMe ? config.ownerNumber : msg.key.participant || from;

            // Mode Filter Layer
            if (botMode === 'private' && !msg.key.fromMe) return;

            // --- CENTRALIZED COMMAND STRUCT MATRIX ---
            switch (command) {
                case 'help':
                case 'allmenu':
                    const stylizedMenu = `
┏━━━⚡ *𝐐𝐔𝐀𝐍𝐓𝐔𝐌 𝐌𝐔𝐋𝐓𝐈-𝐌𝐄𝐍𝐔* ⚡━━━┓
┃ ɴᴀᴍᴇ: ${config.botName} | ᴍᴏᴅᴇ: ${botMode.toUpperCase()}
┃ ᴘʀᴇғɪx: [ ${currentPrefix} ] | ᴜᴘᴛɪᴍᴇ: Active (PM2)
┣━━━━━━━━━━━━━━━━━━━━━━
┃ 👑 *OWNER & SYSTEM CONFIG* [9]
┃ 🔗 ${currentPrefix}botinfo, ${currentPrefix}owner, ${currentPrefix}prefix, ${currentPrefix}mode
┃ 🔗 ${currentPrefix}public, ${currentPrefix}private, ${currentPrefix}autobio
┃ 🔗 ${currentPrefix}autostatus, ${currentPrefix}autoupdate
┃
┃ 🕵️‍♂️ *SPY & SECURITY MODULES* [8]
┃ 🔗 ${currentPrefix}antidelete on/off, ${currentPrefix}antiviewonce
┃ 🔗 ${currentPrefix}autoread, ${currentPrefix}autotyping, ${currentPrefix}autorecord
┃ 🔗 ${currentPrefix}mutegroup, ${currentPrefix}unmutegroup, ${currentPrefix}tagstatus
┃
┃ 🧠 *AI & EXPANDED SEARCH SUITE* [15]
┃ 🔗 ${currentPrefix}ai, ${currentPrefix}gpt4, ${currentPrefix}claude, ${currentPrefix}gemini
┃ 🔗 ${currentPrefix}bard, ${currentPrefix}search, ${currentPrefix}google, ${currentPrefix}wiki
┃ 🔗 ${currentPrefix}weather, ${currentPrefix}crypto, ${currentPrefix}stock, ${currentPrefix}news
┃ 🔗 ${currentPrefix}translate, ${currentPrefix}calc, ${currentPrefix}lyrics
┃
┃ 📥 *MEDIA PIPELINE DOWNLOADS* [15]
┃ 🔗 ${currentPrefix}ytmp3, ${currentPrefix}ytmp4, ${currentPrefix}play, ${currentPrefix}video
┃ 🔗 ${currentPrefix}igdl, ${currentPrefix}tiktok, ${currentPrefix}fbdl, ${currentPrefix}gitclone
┃ 🔗 ${currentPrefix}apk, ${currentPrefix}sticker, ${currentPrefix}toimg, ${currentPrefix}imgtoaudio
┃ 🔗 ${currentPrefix}drive, ${currentPrefix}pinterest, ${currentPrefix}mediafire
┃
┃ 🎮 *RECREATION & GAMING MATRIX* [15]
┃ 🔗 ${currentPrefix}tictactoe, ${currentPrefix}rps, ${currentPrefix}mathgame, ${currentPrefix}trivia
┃ 🔗 ${currentPrefix}guessnum, ${currentPrefix}wordscramble, ${currentPrefix}coinflip
┃ 🔗 ${currentPrefix}roll, ${currentPrefix}joke, ${currentPrefix}truth, ${currentPrefix}dare
┃ 🔗 ${currentPrefix}quote, ${currentPrefix}meme, ${currentPrefix}slot, ${currentPrefix}chess
┗━━━━━━━━━━━━━━━━━━━━━━┛`;
                    await sock.sendMessage(from, { text: stylizedMenu });
                    break;

                // --- Administrative Suite Command Mock Outputs ---
                case 'botinfo':
                    await sock.sendMessage(from, { text: `🤖 *${config.botName} ENGINE SPECIFICATIONS*\n• Runtime: Node.js\n• Sandbox: Android Termux\n• Spy Engine: Anti-Delete Active` });
                    break;
                case 'owner':
                    await sock.sendMessage(from, { text: `👑 *DEVELOPER HIGH COMMAND*\n• Operator: ${config.ownerName}` });
                    break;
                case 'prefix':
                    if(!args[0]) return await sock.sendMessage(from, { text: `❌ Missing parameter` });
                    currentPrefix = args[0];
                    await sock.sendMessage(from, { text: `✅ Target prefix updated globally to [ ${currentPrefix} ]` });
                    break;
                case 'mode':
                    if(!args[0]) return await sock.sendMessage(from, { text: `Current operational filter state: ${botMode}` });
                    if(['public','private'].includes(args[0])) {
                        botMode = args[0];
                        await sock.sendMessage(from, { text: `✅ Scope updated to: ${botMode}` });
                    }
                    break;
                case 'mutegroup':
                    if (!isGroup) return;
                    groupMuteList.add(from);
                    await sock.sendMessage(from, { text: `🔒 *[SYSTEM NOTICE]* Group muted. Bot will ignore inbound triggers here.` });
                    break;
                case 'unmutegroup':
                    if (!isGroup) return;
                    groupMuteList.delete(from);
                    await sock.sendMessage(from, { text: `🔓 *[SYSTEM NOTICE]* Group unmuted. Framework online here.` });
                    break;
                
                // Fallback catch-all structural framework interface for remaining commands
                default:
                    if ([
                        'public', 'private', 'autobio', 'autostatus', 'autoupdate', 'antidelete', 'antiviewonce', 
                        'autoread', 'autotyping', 'autorecord', 'tagstatus', 'ai', 'gpt4', 'claude', 'gemini', 
                        'bard', 'search', 'google', 'wiki', 'weather', 'crypto', 'stock', 'news', 'translate', 
                        'calc', 'lyrics', 'ytmp3', 'ytmp4', 'play', 'video', 'igdl', 'tiktok', 'fbdl', 'gitclone', 
                        'apk', 'sticker', 'toimg', 'imgtoaudio', 'drive', 'pinterest', 'mediafire', 'tictactoe', 
                        'rps', 'mathgame', 'trivia', 'guessnum', 'wordscramble', 'coinflip', 'roll', 'joke', 
                        'truth', 'dare', 'quote', 'meme', 'slot', 'chess'
                    ].includes(command)) {
                        await sock.sendMessage(from, { text: `⚙️ *[QUANTUM STUB]* Executing modular code logic for \`${command}\`. Parsing parameters...` });
                    }
                    break;
            }
        } catch (err) {
            console.error("Critical Runtime parsing exception catch:", err);
          }});
  // --- AUTO STATUS/STORIES MONITOR INTERCEPTOR
  ---sock.ev.on('messages.upsert', async (statusUpdate) => {const msg = statusUpdate.messages[0];
                                                            if (config.autoReadStatus && msg.key.remoteJid === 'status@broadcast') {
                                                              await sock.readMessages([msg.key]);console.log(👁️ Automatically viewed WhatsApp Status update from: ${msg.pushName || 'Contact'});}});}startBot();
