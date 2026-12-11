const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require('socket.io');

const port = process.env.PORT || 3000;
const hostname = "0.0.0.0";

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
});

app.use(express.static(path.join(__dirname, "public")));

const { rooms, makeRoomCode, leaveRoom, restoreRooms } = require("./game/rooms");
const { startGame, submitWord, games } = require("./game/gameLoop");
const store = require("./db/roomStore");
const DISCONNECT_GRACE = Number(process.env.DISCONNECT_GRACE_MS) || 5000;     // how long a disconnected player keeps their seat


function normalizeRoomCode(value) {
    if (typeof value !== "string") return "";
    const code = value.trim().toUpperCase();
    return /^[A-Z]{4}$/.test(code) ? code : "";
}

function isValidPlayer(playerId, name) {
    return typeof playerId === "string" && playerId.trim().length > 0 &&
        typeof name === "string" && name.trim().length > 0 && name.trim().length <= 20;
}

io.on('connection', (socket) => {
    console.log(`User connect on socket ${socket.id}`);


    socket.on("create-room", (details) => {
        const { playerId, name, gameMode = "word" } = details || {};
        if (!isValidPlayer(playerId, name)) {
            socket.emit("join-error", { message: "Enter a name between 1 and 20 characters." });
            return;
        }

        if (gameMode !== "word" && gameMode !== "math") {
            socket.emit("join-error", { message: "Choose Word Bomb or Math." });
            return;
        }

        leaveRoom(io, socket);
        const code = makeRoomCode();
        const room = {
            code,
            hostId: playerId,
            status: "lobby",
            gameMode,
            players: [{
                id: playerId,
                name: name.trim(),
                socketId: socket.id
            }]
        };
        rooms.set(code, room);
        store.saveRoom(room);

        socket.join(code);
        socket.data.roomCode = code;
        socket.data.playerId = playerId;

        io.to(code).emit("room-update", room);
    })

    // checks if a room can be joined
    socket.on("check-room", (details) => {
        const code = normalizeRoomCode(details?.roomCode);
        if (!code) {
            socket.emit("join-error", { message: "Enter a four-letter room code." });
            return;
        }
        const room = rooms.get(code);

        if (!room) {
            socket.emit("join-error", { message: "The following room does not exist" });
            return;
        }
        if (room.players.length >= 8) {
            socket.emit("join-error", { message: "The existing room is full" });
            return;
        }
        socket.emit("room-ok");
    });

    socket.on("join-room", (details) => {
        const { roomCode, playerId, name } = details || {};
        const code = normalizeRoomCode(roomCode);
        if (!code || !isValidPlayer(playerId, name)) {
            socket.emit("join-error", { message: "Enter your name and a four-letter room code." });
            return;
        }

        const room = rooms.get(code);

        if (!room) {
            socket.emit("join-error", { message: "The following room does not exist" });
            return;
        }

        // this socket is already in the room as a different player
        if (socket.data.roomCode === code && socket.data.playerId !== playerId) {
            socket.emit("join-error", { message: "You are already in this room." });
            return;
        }

        const existing = room.players.find(p => p.id === playerId);

        if (!existing && room.players.length >= 8) {
            socket.emit("join-error", { message: "The existing room is full" });
            return;
        }

        if (socket.data.roomCode && socket.data.roomCode !== code) {
            leaveRoom(io, socket);
        }

        if (existing) {
            // A replaced socket must stop receiving this room's chat.
            const previousSocket = io.sockets.sockets.get(existing.socketId);
            if (previousSocket && previousSocket !== socket) {
                previousSocket.leave(code);
                previousSocket.data.roomCode = undefined;
                previousSocket.data.playerId = undefined;
            }
            existing.socketId = socket.id;
        }
        else {
            const player = {
                id: playerId,
                name: name.trim(),
                socketId: socket.id,
                spectating: room.status === "playing"
            };

            room.players.push(player);
            store.addPlayer(code, player);
        }

        socket.join(code);
        socket.data.roomCode = code;
        socket.data.playerId = playerId;

        io.to(code).emit("room-update", room);

        const game = games.get(code);
        if (game && game.deadline) {
            const timeLeft = game.deadline - Date.now();
            if (timeLeft > 0) {
                socket.emit("turn-start", {
                    activeId: game.activeId,
                    prompt: game.prompt,
                    duration: timeLeft,
                    hearts: game.hearts
                });
            }
        }
    });

    socket.on("leave-room", (reply) => {
        leaveRoom(io, socket);
        if (typeof reply === "function") reply();
    });

    socket.on("chat", (message) => {
        const code = socket.data.roomCode;
        const room = rooms.get(code);
        const player = room?.players.find(p => p.id === socket.data.playerId);
        if (!player || player.socketId !== socket.id || typeof message?.text !== "string") return;

        const text = message.text.trim();
        if (!text || text.length > 500) return;

        io.to(code).emit("chat", { user: player.name, text });
    });

    socket.on("start-game", () => {
        const code = socket.data.roomCode;
        const playerId = socket.data.playerId;
        const room = rooms.get(code);

        if (!room) {
            return;
        }

        if (room.hostId !== playerId) {
            socket.emit("start-error", { message: "Only the host can start the game" });
            return;
        }

        if (room.players.length < 2) {
            socket.emit("start-error", { message: "Need at least 2 players to start" });
            return;
        }

        if (room.status === "playing") {
            return;
        }

        room.status = "playing";
        store.setStatus(code, "playing");
        io.to(code).emit("room-update", room);
        startGame(io, room);
    });

    socket.on("play-again", () => {
        const code = socket.data.roomCode;
        const room = rooms.get(code);
        if (!room) {
            return;
        }

        if (room.hostId !== socket.data.playerId){
            socket.emit("start-error", { message: "Only the host can start a new game"});
            return;
        }

        if (games.has(code)){
            return;
        }

        room.status = "lobby";
        for (const player of room.players){
            player.spectating = false;
        }
        store.setStatus(code, "lobby");

        io.to(code).emit("room-update", room);
    })

    socket.on("submit-word", (details) => {
        const { word } = details || {};
        if (typeof word !== "string") {
            return;
        }

        const room = rooms.get(socket.data.roomCode);

        if(!room){
            return;
        }

        submitWord(io, room, socket.data.playerId, word);
    });

    socket.on("typing", (details) => {
        const { text } = details || {};
        if (typeof text !== "string") {
            return;
        }

        const code = socket.data.roomCode;
        if (!code){
            return;
        }

        socket.to(code).emit("typing", {
            playerId: socket.data.playerId,
            text: text.slice(0, 30)
        });
    });

    socket.on("disconnect", (reason) => {
        console.log(`User disconnected on ${socket.id}, reason: ${reason}`);
        setTimeout(() => leaveRoom(io, socket), DISCONNECT_GRACE);
    })
});

async function start() {
    try {
        const restored = await restoreRooms(io);
        if (restored.length > 0) {
            console.log(`Restored ${restored.length} room(s) from the database`);
        }
    } catch (err) {
        console.error("Couldn't load rooms from the database, starting without them:", err.message);
    }

    server.listen(port, hostname, () => {
        console.log(`Listening at: http://${hostname}:${port}`);
    });
}

if (require.main === module) {
    start();
}

module.exports = { server, io };
