const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { io: connect } = require("socket.io-client");
const { server, io } = require("../server");
const { games } = require("../game/gameLoop");
const { localWordsContaining } = require("../game/dictionary");

test("room mode is validated, shared with joining players, and used for Math turns", async (t) => {
    const clients = [];
    t.after(async () => {
        for (const game of games.values()) clearTimeout(game.timer);
        games.clear();
        for (const socket of clients) socket.disconnect();
        await new Promise((resolve) => io.close(resolve));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${server.address().port}`;

    async function client() {
        const socket = connect(url, { transports: ["websocket"], forceNew: true });
        clients.push(socket);
        await once(socket, "connect", { signal: AbortSignal.timeout(3000) });
        return socket;
    }

    async function response(socket, event, action) {
        const result = once(socket, event, { signal: AbortSignal.timeout(3000) });
        action();
        return (await result)[0];
    }

    const [host, guest] = await Promise.all([client(), client()]);
    const invalid = await response(host, "join-error", () => {
        host.emit("create-room", { playerId: "host", name: "Alice", gameMode: "unknown" });
    });
    assert.match(invalid.message, /Word Bomb or Math/);

    const room = await response(host, "room-update", () => {
        host.emit("create-room", { playerId: "host", name: "Alice", gameMode: "math" });
    });
    assert.equal(room.gameMode, "math");
    const joined = await response(guest, "room-update", () => {
        guest.emit("join-room", { playerId: "guest", name: "Bob", roomCode: room.code, gameMode: "word" });
    });
    assert.equal(joined.gameMode, "math");

    const turn = await response(host, "turn-start", () => host.emit("start-game"));
    assert.match(turn.prompt, /^\d+ [+−×÷] \d+$/);
    assert.equal("answer" in turn, false);
    assert.equal(turn.duration, 8000);
    const [a, operation, b] = turn.prompt.split(" ");
    const answer = {
        "+": () => Number(a) + Number(b),
        "−": () => Number(a) - Number(b),
        "×": () => Number(a) * Number(b),
        "÷": () => Number(a) / Number(b)
    }[operation]();
    const active = turn.activeId === "host" ? host : guest;
    const rejected = await response(active, "word-rejected", () => {
        active.emit("submit-word", { word: String(answer + 1) });
    });
    assert.equal(rejected.reason, "wrong-answer");
    const accepted = await response(active, "word-accepted", () => {
        active.emit("submit-word", { word: String(answer) });
    });
    assert.equal(accepted.word, String(answer));

    await guest.timeout(3000).emitWithAck("leave-room");
    const lobby = await response(host, "room-update", () => host.emit("play-again"));
    assert.equal(lobby.gameMode, "math");
    assert.equal(lobby.status, "lobby");

    const wordRoom = await response(guest, "room-update", () => {
        guest.emit("create-room", { playerId: "guest", name: "Bob" });
    });
    assert.equal(wordRoom.gameMode, "word");

    // The existing mode must still accept dictionary words through the same events.
    t.mock.method(globalThis, "fetch", async () => ({ ok: true, json: async () => [] }));
    await response(host, "room-update", () => {
        host.emit("join-room", { playerId: "host", name: "Alice", roomCode: wordRoom.code });
    });
    const wordTurn = await response(guest, "turn-start", () => guest.emit("start-game"));
    assert.match(wordTurn.prompt, /^[a-z]+$/);
    const word = [...localWordsContaining(wordTurn.prompt)].find((candidate) => candidate !== wordTurn.prompt);
    assert.ok(word);
    const wordPlayer = wordTurn.activeId === "host" ? host : guest;
    const wordResult = await response(wordPlayer, "word-accepted", () => {
        wordPlayer.emit("submit-word", { word });
    });
    assert.equal(wordResult.word, word);
});
